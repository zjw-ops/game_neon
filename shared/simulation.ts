/**
 * 角色运动与战斗模拟 —— 服务器权威计算，客户端用于本地预测。
 * 两端必须调用同一份实现，避免手感与判定漂移。
 */

import { ARENA, COMBAT, type AttackConfig, type FighterStats } from './balance';
import { guardShieldOf, shieldContact } from './guard';
import { MAX_LIGHT_PRESSES, type AttackPhase, type CombatState, type PlayerInput } from './protocol';

export interface SimState {
  /** 脚底坐标 */
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  hp: number;
  maxHp: number;
  /** 当前战斗状态 */
  state: CombatState;
  /** 已在当前状态停留的时间（秒） */
  stateTime: number;
  attackKind: 'LIGHT' | 'HEAVY' | null;
  attackPhase: AttackPhase | null;
  /** 轻攻击连段段数 1~3；重攻击为 0 */
  attackStage: 0 | 1 | 2 | 3;
  /** 本次挥砍是否已经命中，避免一刀多次结算 */
  attackHasHit: boolean;
  /** 连段期间已按下、等待下一段的轻击次数。 */
  queuedLightPresses: number;
  comboWindow: number;
  dodgeCooldown: number;
  /** 无敌剩余时间（秒） */
  invuln: number;
  hitstun: number;
  /** 在剩余硬直期间应完成的定距击退，带方向。 */
  knockbackRemaining: number;
  /** 本次格挡已持续时间 */
  blockTime: number;
  blockCooldown: number;
}

export interface HitEvent {
  attackerSlot: number;
  defenderSlot: number;
  damage: number;
  blocked: boolean;
  heavy: boolean;
  /** 命中特效位置（世界坐标） */
  x: number;
  y: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PendingHit {
  attackerSlot: number;
  defenderSlot: number;
  damage: number;
  knockback: number;
  knockbackDistance: number;
  blocked: boolean;
  heavy: boolean;
  /** 攻击者相对 defender 的方向（1 = 在右侧） */
  attackerDir: 1 | -1;
  impactX: number;
  impactY: number;
}

const HIT_DECELERATION = ARENA.friction * 0.35 * COMBAT.knockbackDistanceMultiplier;

function approach(current: number, target: number, maxDelta: number): number {
  const diff = target - current;
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

export function createSim(x: number, y: number, stats: FighterStats): SimState {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: true,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    state: 'IDLE',
    stateTime: 0,
    attackKind: null,
    attackPhase: null,
    attackStage: 0,
    attackHasHit: false,
    queuedLightPresses: 0,
    comboWindow: 0,
    dodgeCooldown: 0,
    invuln: 0,
    hitstun: 0,
    knockbackRemaining: 0,
    blockTime: 0,
    blockCooldown: 0,
  };
}

export function spawnSim(slot: 0 | 1, facing: 1 | -1, stats: FighterStats): SimState {
  const sim = createSim(ARENA.spawn[slot], ARENA.groundY, stats);
  sim.facing = facing;
  return sim;
}

/**
 * 单角色预测：客户端本地使用，不结算命中。
 * @param dt 秒
 */
export function stepSim(
  sim: SimState,
  input: PlayerInput,
  stats: FighterStats,
  dt: number,
  opponent?: { x: number; y: number; bodyWidth: number },
): void {
  faceOpponent(sim, opponent?.x);
  const previousX = sim.x;
  stepPlayer(sim, input, stats, dt, !opponent);
  if (opponent && bodyOverlap(sim, opponent, stats.bodyWidth + opponent.bodyWidth) > 0) {
    const minGap = (stats.bodyWidth + opponent.bodyWidth) * 0.42;
    const side = previousX === opponent.x ? -sim.facing : Math.sign(previousX - opponent.x);
    sim.x = clampX(opponent.x + side * minGap, sim);
  }
  faceOpponent(sim, opponent?.x);
}

/**
 * 双人同步推进并结算命中。训练时槽位 1 保留生命值，仍会承受终结技和重击的击退。
 */
export function stepMatch(
  sims: [SimState, SimState],
  inputs: [PlayerInput, PlayerInput],
  stats: [FighterStats, FighterStats],
  dt: number,
  options?: { trainingDummy: boolean; dummyGuard?: boolean },
): HitEvent[] {
  faceOpponent(sims[0], sims[1].x);
  faceOpponent(sims[1], sims[0].x);
  stepPlayer(sims[0], inputs[0], stats[0], dt, false);
  stepPlayer(sims[1], inputs[1], stats[1], dt, false, options?.trainingDummy && options.dummyGuard);

  // 角色身体软碰撞：避免两人完全重叠在一起（保留贴身缠斗空间）
  if (sims[0].state !== 'DEAD' && sims[1].state !== 'DEAD') {
    const overlap = bodyOverlap(sims[0], sims[1], stats[0].bodyWidth + stats[1].bodyWidth);
    if (overlap > 0) {
      const dir = sims[1].x >= sims[0].x ? 1 : -1;
      if (options?.trainingDummy) {
        sims[0].x = clampX(sims[0].x - dir * overlap, sims[0]);
      } else {
        const push = overlap * 0.5;
        sims[0].x = clampX(sims[0].x - dir * push, sims[0]);
        sims[1].x = clampX(sims[1].x + dir * push, sims[1]);
      }
    }
  }

  // 位移和身体碰撞完成后更新面向，攻击判定与当前画面使用同一方向。
  faceOpponent(sims[0], sims[1].x);
  faceOpponent(sims[1], sims[0].x);

  // 先收集双方命中再统一结算，保证同帧对拼公平
  const pending: PendingHit[] = [];
  const hit01 = collectHit(sims[0], stats[0], sims[1], stats[1], 0, 1);
  if (hit01) pending.push(hit01);
  const hit10 = collectHit(sims[1], stats[1], sims[0], stats[0], 1, 0);
  if (hit10) pending.push(hit10);

  const events: HitEvent[] = [];
  for (const hit of pending) {
    const hitsDummy = options?.trainingDummy === true && hit.defenderSlot === 1;
    applyHit(sims, hit, events, hitsDummy, dt);
  }
  return events;
}

function bodyOverlap(a: Pick<SimState, 'x' | 'y'>, b: Pick<SimState, 'x' | 'y'>, totalWidth: number): number {
  if (Math.abs(a.y - b.y) >= 90) return 0;
  return Math.max(0, totalWidth * 0.42 - Math.abs(a.x - b.x));
}

function stepPlayer(sim: SimState, input: PlayerInput, stats: FighterStats, dt: number, freeFacing: boolean, holdGuard = false): void {
  sim.stateTime += dt;
  sim.dodgeCooldown = Math.max(0, sim.dodgeCooldown - dt);
  sim.invuln = Math.max(0, sim.invuln - dt);
  sim.blockCooldown = Math.max(0, sim.blockCooldown - dt);
  sim.comboWindow = Math.max(0, sim.comboWindow - dt);

  if (sim.state === 'DEAD') {
    sim.vx = approach(sim.vx, 0, ARENA.friction * dt);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    return;
  }

  if (sim.state === 'HIT') {
    const previousStun = sim.hitstun;
    sim.hitstun = Math.max(0, previousStun - dt);
    // 初速与减速使用相同倍率，按相同节奏停住并放大位移。
    sim.vx = approach(sim.vx, 0, HIT_DECELERATION * dt);
    if (sim.knockbackRemaining !== 0) {
      // 逐步衰减剩余位移，最后一帧补足距离。场地边缘仍会截断击退。
      const fractionLeft = sim.hitstun / previousStun;
      const distance = sim.knockbackRemaining * (1 - fractionLeft ** 2);
      sim.knockbackRemaining -= distance;
      sim.x += distance;
    }
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    if (sim.hitstun <= 0) {
      setNeutral(sim);
      if (holdGuard && sim.grounded) startBlock(sim);
    }
    return;
  }

  if (sim.state === 'DODGE') {
    // 起步直接给满推力，随后逐渐收掉速度，结束时停住。
    const progress = Math.min(1, sim.stateTime / stats.dodgeDuration);
    sim.vx = Math.sign(sim.vx) * stats.dodgeSpeed * (1 - progress ** 3);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    if (progress === 1) setNeutral(sim);
    return;
  }

  if (sim.state === 'LIGHT' || sim.state === 'HEAVY') {
    updateAttack(sim, input, stats, freeFacing);
    if (sim.state === 'LIGHT' || sim.state === 'HEAVY') {
      sim.vx = approach(sim.vx, 0, ARENA.friction * 1.6 * dt);
      integrate(sim, dt);
      sim.x = clampX(sim.x, sim);
    }
    return;
  }

  if (sim.state === 'BLOCK') {
    sim.blockTime += dt;
    sim.vx = approach(sim.vx, 0, ARENA.friction * dt);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    if (!holdGuard && (!input.block || sim.blockTime >= COMBAT.blockMaxHold)) {
      sim.blockCooldown = COMBAT.blockCooldown;
      setNeutral(sim);
    }
    return;
  }

  // 中立状态：按优先级响应动作
  const dir = movementDirection(input);
  if (input.dodge && sim.grounded && sim.dodgeCooldown <= 0) {
    if (freeFacing && dir !== 0) sim.facing = dir;
    startDodge(sim, dir || sim.facing, stats);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    return;
  }
  const lightPresses = input.lightPresses ?? Number(input.light);
  if (lightPresses > 0 && sim.grounded) {
    if (freeFacing && dir !== 0) sim.facing = dir;
    sim.queuedLightPresses = Math.min(MAX_LIGHT_PRESSES, lightPresses) - 1;
    startLightStage(sim, 1);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    return;
  }
  if (input.heavy && sim.grounded) {
    if (freeFacing && dir !== 0) sim.facing = dir;
    startHeavy(sim);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    return;
  }
  if (sim.grounded && (holdGuard || (input.block && sim.blockCooldown <= 0))) {
    startBlock(sim);
    sim.vx = approach(sim.vx, 0, ARENA.accel * dt);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    return;
  }

  const targetVx = dir * stats.moveSpeed;
  const rate = dir !== 0 ? ARENA.accel : ARENA.friction;
  sim.vx = approach(sim.vx, targetVx, rate * dt);
  if (freeFacing && dir !== 0) sim.facing = dir;

  if (input.jump && sim.grounded) {
    sim.vy = stats.jumpVelocity;
    sim.grounded = false;
  }

  integrate(sim, dt);
  sim.x = clampX(sim.x, sim);

  sim.state = sim.grounded ? (Math.abs(sim.vx) > 5 ? 'MOVE' : 'IDLE') : 'JUMP';
}

function integrate(sim: SimState, dt: number): void {
  sim.vy += ARENA.gravity * dt;
  sim.x += sim.vx * dt;
  sim.y += sim.vy * dt;

  if (sim.y >= ARENA.groundY) {
    sim.y = ARENA.groundY;
    sim.vy = 0;
    sim.grounded = true;
  } else {
    sim.grounded = false;
  }
}

function clampX(x: number, sim: SimState): number {
  if (x < ARENA.leftBound) {
    if (sim.vx < 0) sim.vx = 0;
    return ARENA.leftBound;
  }
  if (x > ARENA.rightBound) {
    if (sim.vx > 0) sim.vx = 0;
    return ARENA.rightBound;
  }
  return x;
}

function movementDirection(input: PlayerInput): -1 | 0 | 1 {
  if (input.right === input.left) return 0;
  return input.right ? 1 : -1;
}

function faceOpponent(sim: SimState, opponentX?: number): void {
  if (opponentX === undefined || opponentX === sim.x || sim.state === 'DEAD') return;
  sim.facing = opponentX > sim.x ? 1 : -1;
}

function startLightStage(sim: SimState, stage: 1 | 2 | 3): void {
  sim.state = 'LIGHT';
  sim.stateTime = 0;
  sim.attackKind = 'LIGHT';
  sim.attackPhase = 'WINDUP';
  sim.attackStage = stage;
  sim.attackHasHit = false;
  sim.comboWindow = 0;
  sim.blockTime = 0;
  sim.vx *= 0.2;
}

function startHeavy(sim: SimState): void {
  sim.state = 'HEAVY';
  sim.stateTime = 0;
  sim.attackKind = 'HEAVY';
  sim.attackPhase = 'WINDUP';
  sim.attackStage = 0;
  sim.attackHasHit = false;
  sim.comboWindow = 0;
  sim.blockTime = 0;
  sim.vx *= 0.2;
}

function startBlock(sim: SimState): void {
  sim.state = 'BLOCK';
  sim.stateTime = 0;
  sim.blockTime = 0;
  sim.attackKind = null;
  sim.attackPhase = null;
  sim.attackStage = 0;
}

function startDodge(sim: SimState, dir: 1 | -1, stats: FighterStats): void {
  sim.state = 'DODGE';
  sim.stateTime = 0;
  sim.vx = dir * stats.dodgeSpeed;
  sim.invuln = Math.max(COMBAT.dodgeInvuln, stats.dodgeDuration * 0.8);
  sim.dodgeCooldown = stats.dodgeCooldown;
  sim.attackKind = null;
  sim.attackPhase = null;
  sim.attackStage = 0;
  sim.attackHasHit = false;
  sim.comboWindow = 0;
  sim.blockTime = 0;
}

function updateAttack(sim: SimState, input: PlayerInput, stats: FighterStats, freeFacing: boolean): void {
  const cfg = sim.attackKind === 'LIGHT' ? stats.light : stats.heavy;

  // 前摇和有效帧接收预输入，进入原有收招衔接窗口后逐段消费。
  if (sim.attackKind === 'LIGHT' && sim.attackStage < MAX_LIGHT_PRESSES) {
    const pressed = input.lightPresses ?? Number(input.light);
    sim.queuedLightPresses = Math.min(MAX_LIGHT_PRESSES - sim.attackStage, sim.queuedLightPresses + pressed);
    if (sim.attackPhase === 'RECOVERY' && sim.queuedLightPresses > 0) {
      const dir = movementDirection(input);
      if (freeFacing && dir !== 0) sim.facing = dir;
      sim.queuedLightPresses -= 1;
      startLightStage(sim, sim.attackStage === 1 ? 2 : 3);
      return;
    }
  }

  const phase = sim.attackPhase;
  const duration = phase === 'WINDUP' ? cfg.windup : phase === 'ACTIVE' ? cfg.active : cfg.recovery;
  if (sim.stateTime < duration) return;

  if (phase === 'WINDUP') {
    sim.attackPhase = 'ACTIVE';
    sim.stateTime = 0;
    sim.attackHasHit = false;
  } else if (phase === 'ACTIVE') {
    sim.attackPhase = 'RECOVERY';
    sim.stateTime = 0;
    if (sim.attackKind === 'LIGHT') sim.comboWindow = stats.comboWindow;
  } else {
    setNeutral(sim);
  }
}

function setNeutral(sim: SimState): void {
  sim.state = sim.grounded ? 'IDLE' : 'JUMP';
  sim.stateTime = 0;
  sim.attackKind = null;
  sim.attackPhase = null;
  sim.attackStage = 0;
  sim.attackHasHit = false;
  sim.queuedLightPresses = 0;
  sim.comboWindow = 0;
  sim.blockTime = 0;
}

function attackConfig(sim: SimState, stats: FighterStats): AttackConfig | null {
  if (!sim.attackKind) return null;
  return sim.attackKind === 'LIGHT' ? stats.light : stats.heavy;
}

function hitboxOf(sim: SimState, stats: FighterStats): Rect | null {
  if (sim.attackPhase !== 'ACTIVE') return null;
  const cfg = attackConfig(sim, stats);
  if (!cfg) return null;
  return {
    x: sim.facing === 1 ? sim.x + 6 : sim.x - 6 - cfg.range,
    y: sim.y + cfg.yOffset,
    w: cfg.range,
    h: cfg.height,
  };
}

function hurtboxOf(sim: SimState, stats: FighterStats): Rect {
  return {
    x: sim.x - stats.bodyWidth / 2,
    y: sim.y - stats.bodyHeight,
    w: stats.bodyWidth,
    h: stats.bodyHeight,
  };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function collectHit(
  attacker: SimState,
  attackerStats: FighterStats,
  defender: SimState,
  defenderStats: FighterStats,
  attackerSlot: number,
  defenderSlot: number,
): PendingHit | null {
  if (attacker.state !== 'LIGHT' && attacker.state !== 'HEAVY') return null;
  if (attacker.attackPhase !== 'ACTIVE' || attacker.attackHasHit) return null;
  if (defender.state === 'DEAD' || defender.invuln > 0) return null;

  const hitbox = hitboxOf(attacker, attackerStats);
  if (!hitbox) return null;
  const hurtbox = hurtboxOf(defender, defenderStats);

  const cfg = attackConfig(attacker, attackerStats);
  if (!cfg) return null;

  const attackerDir: 1 | -1 = attacker.x >= defender.x ? 1 : -1;
  const guard = defender.state === 'BLOCK' && defender.grounded && defender.facing === attackerDir
    ? shieldContact(hitbox, guardShieldOf(defender.x, defender.y, defender.facing, defender.stateTime, defenderStats))
    : null;
  if (!guard && !overlaps(hitbox, hurtbox)) return null;

  let damage = cfg.damage;
  let knockback = cfg.knockback;
  const finisher = attacker.attackKind === 'LIGHT' && attacker.attackStage === 3;
  const heavy = attacker.attackKind === 'HEAVY';
  if (finisher) damage *= COMBAT.comboStage3DamageMul;
  const strongKnockback = heavy || finisher;
  let knockbackBodyWidths = attackerStats.bonusKnockbackBodyWidths;
  if (strongKnockback) {
    knockback = 0;
    knockbackBodyWidths += COMBAT.strongKnockbackBodyWidths;
  }
  if (attacker.attackKind === 'LIGHT' && !finisher) {
    knockback *= attackerStats.lightOpenerKnockbackMul;
    knockbackBodyWidths *= attackerStats.lightOpenerKnockbackMul;
  }
  damage *= 1 - defenderStats.damageReduction;

  return {
    attackerSlot,
    defenderSlot,
    damage: guard ? 0 : Math.max(1, Math.round(damage)),
    knockback: knockback * COMBAT.knockbackDistanceMultiplier,
    knockbackDistance: knockbackBodyWidths * defenderStats.bodyWidth * COMBAT.knockbackDistanceMultiplier,
    blocked: guard !== null,
    heavy,
    attackerDir,
    impactX: guard?.x ?? defender.x,
    impactY: guard?.y ?? hurtbox.y + hurtbox.h * 0.45,
  };
}

/** 离散刹车的位移之和，与普通受击逐帧积分的顺序相同。 */
function velocityKnockbackDistance(speed: number, stun: number, dt: number): number {
  const speedLoss = HIT_DECELERATION * dt;
  const frames = Math.min(Math.floor(speed / speedLoss), Math.ceil(stun / dt));
  return frames * (speed - speedLoss * (frames + 1) / 2) * dt;
}

function applyHit(sims: [SimState, SimState], hit: PendingHit, events: HitEvent[], hitsDummy: boolean, dt: number): void {
  const attacker = sims[hit.attackerSlot];
  const defender = sims[hit.defenderSlot];
  if (defender.state === 'DEAD') return;

  attacker.attackHasHit = true;
  if (!hitsDummy) defender.hp = Math.max(0, defender.hp - hit.damage);

  defender.state = 'HIT';
  defender.stateTime = 0;
  defender.attackKind = null;
  defender.attackPhase = null;
  defender.attackStage = 0;
  defender.attackHasHit = false;
  defender.queuedLightPresses = 0;
  defender.comboWindow = 0;
  defender.blockTime = 0;
  const hitstun = hit.heavy ? COMBAT.hitstunHeavy : COMBAT.hitstunLight;
  const speed = hitsDummy ? 0 : hit.knockback;
  defender.hitstun = hit.blocked ? COMBAT.blockStun : hitstun;
  if (hit.blocked) {
    const directDistance = hit.knockbackDistance + velocityKnockbackDistance(speed, hitstun, dt);
    defender.knockbackRemaining = -hit.attackerDir * directDistance * COMBAT.blockKnockbackMul;
    defender.vx = 0;
  } else {
    defender.knockbackRemaining = -hit.attackerDir * hit.knockbackDistance;
    defender.vx = -hit.attackerDir * speed;
  }

  if (!hit.blocked && hit.heavy) {
    defender.vy = COMBAT.knockbackUpHeavy;
    defender.grounded = false;
  }

  if (defender.hp <= 0) {
    // KO 结束战斗模拟，直接结算剩余的水平击退。
    defender.x = clampX(defender.x + defender.knockbackRemaining, defender);
    defender.state = 'DEAD';
    defender.hitstun = 0;
    defender.knockbackRemaining = 0;
    defender.vx = 0;
  }

  events.push({
    attackerSlot: hit.attackerSlot,
    defenderSlot: hit.defenderSlot,
    damage: hit.damage,
    blocked: hit.blocked,
    heavy: hit.heavy,
    x: hit.impactX,
    y: hit.impactY,
  });
}

/**
 * 角色运动与战斗模拟 —— 服务器权威计算，客户端用于本地预测。
 * 两端必须调用同一份实现，避免手感与判定漂移。
 */

import { ARENA, COMBAT, type AttackConfig, type FighterStats } from './balance';
import type { AttackPhase, CombatState, PlayerInput } from './protocol';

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
  comboWindow: number;
  dodgeCooldown: number;
  /** 无敌剩余时间（秒） */
  invuln: number;
  hitstun: number;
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
  blocked: boolean;
  heavy: boolean;
  /** 攻击者相对 defender 的方向（1 = 在右侧） */
  attackerDir: 1 | -1;
  impactX: number;
  impactY: number;
}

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
    comboWindow: 0,
    dodgeCooldown: 0,
    invuln: 0,
    hitstun: 0,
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
export function stepSim(sim: SimState, input: PlayerInput, stats: FighterStats, dt: number): void {
  stepPlayer(sim, input, stats, dt);
}

/**
 * 双人同步推进并结算命中。训练时槽位 1 保持原位和生命值，仍报告伤害和播放受击。
 */
export function stepMatch(
  sims: [SimState, SimState],
  inputs: [PlayerInput, PlayerInput],
  stats: [FighterStats, FighterStats],
  dt: number,
  options?: { trainingDummy: boolean },
): HitEvent[] {
  stepPlayer(sims[0], inputs[0], stats[0], dt);
  stepPlayer(sims[1], inputs[1], stats[1], dt);

  // 角色身体软碰撞：避免两人完全重叠在一起（保留贴身缠斗空间）
  if (sims[0].state !== 'DEAD' && sims[1].state !== 'DEAD') {
    const minGap = (stats[0].bodyWidth + stats[1].bodyWidth) * 0.42;
    const dx = sims[1].x - sims[0].x;
    const overlap = minGap - Math.abs(dx);
    if (overlap > 0 && Math.abs(sims[0].y - sims[1].y) < 90) {
      const dir = dx >= 0 ? 1 : -1;
      if (options?.trainingDummy) {
        sims[0].x = clampX(sims[0].x - dir * overlap, sims[0]);
      } else {
        const push = overlap * 0.5;
        sims[0].x = clampX(sims[0].x - dir * push, sims[0]);
        sims[1].x = clampX(sims[1].x + dir * push, sims[1]);
      }
    }
  }

  // 先收集双方命中再统一结算，保证同帧对拼公平
  const pending: PendingHit[] = [];
  const hit01 = collectHit(sims[0], stats[0], sims[1], stats[1], 0, 1);
  if (hit01) pending.push(hit01);
  const hit10 = collectHit(sims[1], stats[1], sims[0], stats[0], 1, 0);
  if (hit10) pending.push(hit10);

  const events: HitEvent[] = [];
  for (const hit of pending) {
    const hitsDummy = options?.trainingDummy === true && hit.defenderSlot === 1;
    applyHit(sims, hit, events, hitsDummy);
  }
  return events;
}

function stepPlayer(sim: SimState, input: PlayerInput, stats: FighterStats, dt: number): void {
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
    sim.hitstun = Math.max(0, sim.hitstun - dt);
    sim.vx = approach(sim.vx, 0, ARENA.friction * 0.35 * dt);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    if (sim.hitstun <= 0) setNeutral(sim);
    return;
  }

  if (sim.state === 'DODGE') {
    sim.vx = sim.facing * stats.dodgeSpeed;
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    if (sim.stateTime >= stats.dodgeDuration) setNeutral(sim);
    return;
  }

  if (sim.state === 'LIGHT' || sim.state === 'HEAVY') {
    updateAttack(sim, input, stats);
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
    if (!input.block || sim.blockTime >= COMBAT.blockMaxHold) {
      sim.blockCooldown = COMBAT.blockCooldown;
      setNeutral(sim);
    }
    return;
  }

  // 中立状态：按优先级响应动作
  if (input.dodge && sim.grounded && sim.dodgeCooldown <= 0) {
    startDodge(sim, input, stats);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    return;
  }
  if (input.light && sim.grounded) {
    startLightStage(sim, input, 1);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    return;
  }
  if (input.heavy && sim.grounded) {
    startHeavy(sim, input);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    return;
  }
  if (input.block && sim.grounded && sim.blockCooldown <= 0) {
    sim.state = 'BLOCK';
    sim.stateTime = 0;
    sim.blockTime = 0;
    sim.attackKind = null;
    sim.attackPhase = null;
    sim.attackStage = 0;
    sim.vx = approach(sim.vx, 0, ARENA.accel * dt);
    integrate(sim, dt);
    sim.x = clampX(sim.x, sim);
    return;
  }

  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const targetVx = dir * stats.moveSpeed;
  const rate = dir !== 0 ? ARENA.accel : ARENA.friction;
  sim.vx = approach(sim.vx, targetVx, rate * dt);
  if (dir !== 0) sim.facing = dir as 1 | -1;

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

function faceFromInput(sim: SimState, input: PlayerInput): void {
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir !== 0) sim.facing = dir as 1 | -1;
}

function startLightStage(sim: SimState, input: PlayerInput, stage: 1 | 2 | 3): void {
  faceFromInput(sim, input);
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

function startHeavy(sim: SimState, input: PlayerInput): void {
  faceFromInput(sim, input);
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

function startDodge(sim: SimState, input: PlayerInput, stats: FighterStats): void {
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir !== 0) sim.facing = dir as 1 | -1;
  sim.state = 'DODGE';
  sim.stateTime = 0;
  sim.vx = sim.facing * stats.dodgeSpeed;
  sim.invuln = Math.max(COMBAT.dodgeInvuln, stats.dodgeDuration * 0.8);
  sim.dodgeCooldown = stats.dodgeCooldown;
  sim.attackKind = null;
  sim.attackPhase = null;
  sim.attackStage = 0;
  sim.attackHasHit = false;
  sim.comboWindow = 0;
  sim.blockTime = 0;
}

function updateAttack(sim: SimState, input: PlayerInput, stats: FighterStats): void {
  const cfg = sim.attackKind === 'LIGHT' ? stats.light : stats.heavy;

  // 轻攻击在收招阶段可以衔接下一段
  if (sim.attackKind === 'LIGHT' && sim.attackPhase === 'RECOVERY' && input.light && sim.attackStage < 3) {
    startLightStage(sim, input, (sim.attackStage + 1) as 2 | 3);
    return;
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
  if (!overlaps(hitbox, hurtbox)) return null;

  const cfg = attackConfig(attacker, attackerStats);
  if (!cfg) return null;

  const attackerDir: 1 | -1 = attacker.x >= defender.x ? 1 : -1;
  const blocked = defender.state === 'BLOCK' && defender.facing === attackerDir;

  let damage = cfg.damage;
  let knockback = cfg.knockback;
  if (attacker.attackKind === 'LIGHT' && attacker.attackStage === 3) {
    damage *= COMBAT.comboStage3DamageMul;
    knockback *= COMBAT.comboStage3KnockbackMul;
  }
  // 常驻伤害减免（防御强化）先于格挡减免结算
  damage *= 1 - defenderStats.damageReduction;
  if (blocked) {
    damage *= 1 - defenderStats.blockReduction;
    knockback *= COMBAT.blockKnockbackMul;
  }

  return {
    attackerSlot,
    defenderSlot,
    damage: Math.max(1, Math.round(damage)),
    knockback,
    blocked,
    heavy: attacker.attackKind === 'HEAVY',
    attackerDir,
    impactX: defender.x,
    impactY: hurtbox.y + hurtbox.h * 0.45,
  };
}

function applyHit(sims: [SimState, SimState], hit: PendingHit, events: HitEvent[], hitsDummy: boolean): void {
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
  defender.comboWindow = 0;
  defender.blockTime = 0;
  defender.hitstun = hit.blocked ? COMBAT.blockStun : hit.heavy ? COMBAT.hitstunHeavy : COMBAT.hitstunLight;
  defender.vx = hitsDummy ? 0 : -hit.attackerDir * hit.knockback;

  if (!hitsDummy && !hit.blocked && hit.heavy) {
    defender.vy = COMBAT.knockbackUpHeavy;
    defender.grounded = false;
  }

  if (defender.hp <= 0) {
    defender.state = 'DEAD';
    defender.hitstun = 0;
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

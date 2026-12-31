import { isArena, type ArenaId } from '../shared/arenas';
import type { WebSocket } from 'ws';
import {
  ARENA,
  COMBAT,
  COUNTDOWN_TIME,
  ROUND_TIME,
  SNAPSHOT_RATE,
  TICK_MS,
  TICK_RATE,
  type FighterKind,
  type FighterStats,
} from '../shared/balance';
import {
  EMPTY_INPUT,
  MAX_LIGHT_PRESSES,
  PROTOCOL_VERSION,
  type ClientMessage,
  type CombatState,
  type CombatStats,
  type CrystalPouch,
  type ExplorationReport,
  type GamePhase,
  type MatchMode,
  type MatchResult,
  type PlayerInput,
  type PlayerSnapshot,
  type ServerMessage,
  type Slot,
  type Snapshot,
} from '../shared/protocol';
import {
  emptyLevels,
  sanitizeLevels,
  statsForRuleset,
  type RuleSet,
  type UpgradeLevels,
} from '../shared/progression';
import { spawnSim, stepMatch, stepSim, type HitEvent, type SimState } from '../shared/simulation';

interface TrackedCombat {
  totalDamage: number;
  hits: number;
  swings: number;
  combo: number;
  maxCombo: number;
  lastHitAt: number;
  dodges: number;
  blocks: number;
}

export interface RoomPlayer {
  ws: WebSocket;
  id: string;
  name: string;
  slot: Slot;
  fighter: FighterKind;
  /** 本场探索中拾取晶块选择的强化等级（仅本场有效，不跨局保存） */
  tempLevels: UpgradeLevels;
  /** 本场探索结果（FULL MATCH 阶段一） */
  explore: ExplorationReport | null;
  /** 按当前竞技规则结算出的实际战斗属性 */
  stats: FighterStats;
  ready: boolean;
  sim: SimState;
  input: PlayerInput;
  /** 最近一次收到输入的时间，用于判断输入是否断流 */
  lastInputAt: number;
  ping: number;
  /** 本场战斗统计（README 9.3） */
  combat: TrackedCombat;
}

const MAX_PLAYERS = 2;
const INPUT_TIMEOUT_MS = 2000;
/** 定时器检查间隔（实际触发受系统粒度影响，模拟步长始终固定） */
const LOOP_INTERVAL_MS = 4;
const MAX_FRAME_MS = 250;
const MAX_STEPS_PER_LOOP = 8;

let nextPlayerId = 1;

function createCombat(): TrackedCombat {
  return {
    totalDamage: 0,
    hits: 0,
    swings: 0,
    combo: 0,
    maxCombo: 0,
    lastHitAt: 0,
    dodges: 0,
    blocks: 0,
  };
}

function sanitizeCount(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(max, Math.floor(value));
}

/** 客户端消息运行时校验。将缺失的轻击次数兼容为旧版的布尔输入。 */
function sanitizeInput(raw: unknown): PlayerInput {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const lightPresses = Math.max(Number(source.light === true), sanitizeCount(source.lightPresses, MAX_LIGHT_PRESSES));
  return {
    left: source.left === true,
    right: source.right === true,
    jump: source.jump === true,
    light: lightPresses > 0,
    lightPresses,
    heavy: source.heavy === true,
    dodge: source.dodge === true,
    block: source.block === true,
  };
}

/** 探索报告数值验证：客户端上报的数据必须收敛到合理范围 */
function sanitizeReport(raw: unknown): ExplorationReport {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawCrystals = (source.crystals && typeof source.crystals === 'object' ? source.crystals : {}) as Record<
    string,
    unknown
  >;
  const crystals: CrystalPouch = {
    BLUE: sanitizeCount(rawCrystals.BLUE, 40),
    PURPLE: sanitizeCount(rawCrystals.PURPLE, 40),
    GOLD: sanitizeCount(rawCrystals.GOLD, 40),
  };
  return {
    score: sanitizeCount(source.score, 100000),
    elapsedMs: sanitizeCount(source.elapsedMs, 3_600_000),
    crystals,
    collected: sanitizeCount(source.collected, 50),
    puzzles: sanitizeCount(source.puzzles, 5),
    hiddenAreaFound: source.hiddenAreaFound === true,
    skipped: sanitizeCount(source.skipped, 5),
  };
}

export class Room {
  readonly code: string;
  readonly players: RoomPlayer[] = [];

  private phase: GamePhase = 'LOBBY';
  private countdown = COUNTDOWN_TIME;
  private roundTime = ROUND_TIME;
  private result: MatchResult | null = null;
  /** 房间模式：由第一名玩家加入时确定 */
  private mode: MatchMode = 'CLASH';
  /** 竞技规则：GROWTH 使用本场探索中获得的强化，FAIR 忽略强化 */
  private arena: ArenaId = 'core';
  private ruleset: RuleSet = 'GROWTH';
  private tick = 0;
  private timer: NodeJS.Timeout | null = null;
  /** 累加器驱动固定步长：Windows 定时器粒度可能是 15.6ms，直接 setInterval(TICK_MS) 会跑不到 60Hz */
  private accumulator = 0;
  private lastLoopAt = 0;

  constructor(code: string) {
    this.code = code;
  }

  get size(): number {
    return this.players.length;
  }

  get freeSlot(): Slot | null {
    if (this.players.length >= MAX_PLAYERS) return null;
    const used = new Set(this.players.map((p) => p.slot));
    return used.has(0) ? 1 : 0;
  }

  get matchMode(): MatchMode {
    return this.mode;
  }

  get currentPhase(): GamePhase {
    return this.phase;
  }

  addPlayer(ws: WebSocket, name: string, mode?: MatchMode): RoomPlayer | null {
    const slot = this.freeSlot;
    if (slot === null) return null;

    // 房间模式由第一名加入的玩家决定，避免双方进入不同流程
    if (this.players.length === 0) this.mode = mode === 'FULL' ? 'FULL' : 'CLASH';

    const fighter: FighterKind = slot === 0 ? 'VOLT' : 'TITAN';
    const safeName = (typeof name === 'string' ? name : '').trim().slice(0, 16) || `PLAYER ${slot + 1}`;
    const initialLevels = emptyLevels();
    const initialStats = statsForRuleset(fighter, initialLevels, this.ruleset);
    const player: RoomPlayer = {
      ws,
      id: `p${nextPlayerId++}`,
      name: safeName,
      slot,
      fighter,
      tempLevels: initialLevels,
      explore: null,
      stats: initialStats,
      ready: false,
      sim: spawnSim(slot, slot === 0 ? 1 : -1, initialStats),
      input: { ...EMPTY_INPUT },
      lastInputAt: Date.now(),
      ping: 0,
      combat: createCombat(),
    };
    this.players.push(player);

    this.send(player, {
      t: 'welcome',
      playerId: player.id,
      slot,
      room: this.code,
      mode: this.mode,
      tickRate: TICK_RATE,
      snapshotRate: SNAPSHOT_RATE,
    });
    this.broadcastNotice('joined', `${player.name} 已加入房间`);
    this.ensureLoop();
    return player;
  }

  removePlayer(player: RoomPlayer): void {
    const index = this.players.indexOf(player);
    if (index === -1) return;
    const decidingPhase = this.phase === 'COMBAT' || this.phase === 'COUNTDOWN';
    this.players.splice(index, 1);
    this.broadcastNotice('left', `${player.name} 离开了房间`);

    if (this.players.length === 0) {
      this.stopLoop();
      return;
    }

    // 战斗中掉线：对手直接获胜
    if (decidingPhase) {
      // 掉线方已从房间移除，但结算仍需保留双方姓名、角色、探索与战斗统计。
      this.finishMatch('FORFEIT', player);
    } else {
      // 回到等待状态，避免带着残缺数据开战
      this.resetToLobby(true);
    }
  }

  handleMessage(player: RoomPlayer, msg: ClientMessage): void {
    switch (msg.t) {
      case 'input': {
        const input = sanitizeInput(msg.input);
        const now = Date.now();
        const pending = now - player.lastInputAt <= INPUT_TIMEOUT_MS ? player.input.lightPresses ?? 0 : 0;
        const lightPresses = Math.min(MAX_LIGHT_PRESSES, pending + (input.lightPresses ?? 0));
        // 同一模拟步可能收到多个包，后到的松键包不能覆盖未消费的轻击。
        player.input = { ...input, light: lightPresses > 0, lightPresses };
        player.lastInputAt = now;
        break;
      }
      case 'select': {
        if (this.phase !== 'LOBBY' && this.phase !== 'RESULT') return;
        player.fighter = msg.fighter === 'TITAN' ? 'TITAN' : 'VOLT';
        this.refreshPlayerStats(player);
        break;
      }
      case 'arena': {
        if (this.phase !== 'LOBBY' || player !== this.players[0]) return;
        if (!isArena(msg.arena) || this.arena === msg.arena) return;
        this.arena = msg.arena;
        for (const p of this.players) p.ready = false;
        break;
      }
      case 'ruleset': {
        // FULL MATCH 始终使用永久成长 + 本场临时强化，不允许切到公平规则
        if (this.mode === 'FULL') break;
        if (this.phase !== 'LOBBY' && this.phase !== 'RESULT') return;
        const mode: RuleSet = msg.mode === 'FAIR' ? 'FAIR' : 'GROWTH';
        if (mode === this.ruleset) break;
        this.ruleset = mode;
        // 规则变化后双方需要重新确认准备，避免在不知情的情况下开赛
        for (const p of this.players) {
          p.ready = false;
          this.refreshPlayerStats(p);
        }
        break;
      }
      case 'explore': {
        if (this.mode !== 'FULL') break;
        if (this.phase !== 'LOBBY' && this.phase !== 'RESULT') return;
        player.explore = sanitizeReport(msg.report);
        player.ready = false;
        break;
      }
      case 'temp': {
        if (this.mode !== 'FULL') break;
        if (this.phase !== 'LOBBY' && this.phase !== 'RESULT') return;
        player.tempLevels = sanitizeLevels(msg.levels);
        player.ready = false;
        this.refreshPlayerStats(player);
        break;
      }
      case 'reset': {
        // 结算界面「返回角色选择 / 重新准备」：保留本场探索结果，清空临时强化
        if (this.phase !== 'RESULT') return;
        this.resetToLobby(false);
        break;
      }
      case 'ready': {
        // FULL MATCH 必须先上报探索结果才能准备
        if (msg.ready && this.mode === 'FULL' && !player.explore) return;
        player.ready = msg.ready === true;
        this.tryStart();
        break;
      }
      case 'ping': {
        this.send(player, { t: 'pong', clientTime: msg.clientTime, serverTime: Date.now() });
        break;
      }
      default:
        break;
    }
  }

  private tryStart(): void {
    if (this.phase === 'RESULT') {
      // 再来一局：双方重新准备后开赛
      if (this.players.length === MAX_PLAYERS && this.players.every((p) => p.ready)) {
        this.startCountdown();
      }
      return;
    }
    if (this.phase !== 'LOBBY') return;
    if (this.players.length < MAX_PLAYERS) return;
    if (!this.players.every((p) => p.ready)) return;
    this.startCountdown();
  }

  private startCountdown(): void {
    this.phase = 'COUNTDOWN';
    this.countdown = COUNTDOWN_TIME;
    this.roundTime = ROUND_TIME;
    this.result = null;
    for (const p of this.players) {
      p.sim = spawnSim(p.slot, p.slot === 0 ? 1 : -1, p.stats);
      p.input = { ...EMPTY_INPUT };
      p.lastInputAt = Date.now();
      p.combat = createCombat();
    }
  }

  /** 实际用于结算属性的等级：只取本场探索中获得的强化（已收敛到上限） */
  private effectiveLevels(player: RoomPlayer): UpgradeLevels {
    return sanitizeLevels(player.tempLevels);
  }

  /** 角色、竞技规则或临时强化变化后重新结算属性；大厅阶段同步重置模拟状态。 */
  private refreshPlayerStats(player: RoomPlayer): void {
    player.stats = statsForRuleset(player.fighter, this.effectiveLevels(player), this.ruleset);
    if (this.phase === 'LOBBY') {
      player.sim = spawnSim(player.slot, player.slot === 0 ? 1 : -1, player.stats);
    }
  }

  private startCombat(): void {
    this.phase = 'COMBAT';
    this.roundTime = ROUND_TIME;
  }

  private resetToLobby(clearExplore: boolean): void {
    this.phase = 'LOBBY';
    this.result = null;
    this.countdown = COUNTDOWN_TIME;
    this.roundTime = ROUND_TIME;
    for (const p of this.players) {
      p.ready = false;
      if (clearExplore) {
        p.tempLevels = emptyLevels();
        p.explore = null;
      }
      p.combat = createCombat();
      this.refreshPlayerStats(p);
    }
  }

  private finishMatch(reason: MatchResult['reason'], departed?: RoomPlayer): void {
    if (this.phase === 'RESULT') return;
    const resultSources = departed ? [...this.players, departed] : this.players;
    const players = resultSources.map((p) => {
      const hp = Math.max(0, Math.round(this.hpOf(p)));
      const stats: CombatStats = {
        totalDamage: p.combat.totalDamage,
        hits: p.combat.hits,
        swings: p.combat.swings,
        maxCombo: p.combat.maxCombo,
        dodges: p.combat.dodges,
        blocks: p.combat.blocks,
        hp,
        maxHp: p.stats.maxHp,
      };
      return {
        slot: p.slot,
        name: p.name,
        fighter: p.fighter,
        hp,
        maxHp: p.stats.maxHp,
        stats,
        explore: p.explore,
      };
    }).sort((a, b) => a.slot - b.slot);

    let winnerSlot: Slot | null = null;
    if (players.length === 2) {
      const ordered = [...players].sort((a, b) => a.slot - b.slot);
      const [a, b] = ordered;
      if (reason === 'FORFEIT') {
        const survivor = this.players[0];
        winnerSlot = survivor ? survivor.slot : null;
      } else if (a.hp !== b.hp) {
        winnerSlot = a.hp > b.hp ? a.slot : b.slot;
      }
    }

    this.result = {
      winnerSlot,
      reason,
      matchTime: Math.max(0, ROUND_TIME - this.roundTime),
      mode: this.mode,
      players,
    };
    this.phase = 'RESULT';
    for (const p of this.players) p.ready = false;
  }

  /** 真实生命值来自模拟状态。 */
  private hpOf(player: RoomPlayer): number {
    return Math.max(0, player.sim.hp);
  }

  private ensureLoop(): void {
    if (this.timer) return;
    this.lastLoopAt = performance.now();
    this.accumulator = 0;
    this.timer = setInterval(() => this.loop(), LOOP_INTERVAL_MS);
  }

  private stopLoop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  /** 固定步长主循环：把真实时间累积成 TICK_MS 的整数倍再推进模拟 */
  private loop(): void {
    const now = performance.now();
    let frame = now - this.lastLoopAt;
    this.lastLoopAt = now;
    if (frame > MAX_FRAME_MS) frame = MAX_FRAME_MS;
    this.accumulator += frame;

    let steps = 0;
    while (this.accumulator >= TICK_MS && steps < MAX_STEPS_PER_LOOP) {
      this.accumulator -= TICK_MS;
      this.tickOnce();
      steps += 1;
    }
    // 落后太多就丢弃积压，避免雪崩
    if (steps >= MAX_STEPS_PER_LOOP) this.accumulator = 0;
  }

  private tickOnce(): void {
    this.tick += 1;
    const dt = TICK_MS / 1000;

    switch (this.phase) {
      case 'COUNTDOWN': {
        this.countdown = Math.max(0, this.countdown - dt);
        this.simulatePlayers(dt, false);
        if (this.countdown <= 0) this.startCombat();
        break;
      }
      case 'COMBAT': {
        this.roundTime = Math.max(0, this.roundTime - dt);
        this.simulatePlayers(dt, true);
        if (this.players.some((p) => p.sim.hp <= 0)) this.finishMatch('KO');
        else if (this.roundTime <= 0) this.finishMatch('TIMEOUT');
        break;
      }
      default:
        break;
    }

    if (this.tick % Math.max(1, Math.round(TICK_RATE / SNAPSHOT_RATE)) === 0) {
      this.broadcastSnapshot();
    }
  }

  private simulatePlayers(dt: number, acceptInput: boolean): void {
    const now = Date.now();
    // stepMatch 以数组下标 0/1 区分槽位，必须按槽位排序，避免玩家中途离开后错位
    const ordered = [...this.players].sort((a, b) => a.slot - b.slot);
    const [a, b] = ordered;
    const inputFor = (p: RoomPlayer): PlayerInput =>
      acceptInput && now - p.lastInputAt <= INPUT_TIMEOUT_MS ? p.input : EMPTY_INPUT;

    if (a && b) {
      const prevStates = new Map<RoomPlayer, CombatState>(ordered.map((p) => [p, p.sim.state]));
      const events = stepMatch([a.sim, b.sim], [inputFor(a), inputFor(b)], [a.stats, b.stats], dt);
      if (acceptInput) {
        for (const p of ordered) this.trackActions(p, prevStates.get(p) ?? 'IDLE', dt);
        this.applyCombatEvents(events);
      }
      this.broadcastHits(events);
    } else if (a) {
      stepSim(a.sim, inputFor(a), a.stats, dt);
    }

    // 消费边沿信号，防止过期重放
    for (const p of this.players) {
      p.input = { ...p.input, jump: false, light: false, lightPresses: 0, heavy: false, dodge: false };
    }
  }

  /** 统计闪避次数与出手次数（通过状态机变化识别动作起手） */
  private trackActions(player: RoomPlayer, prevState: CombatState, dt: number): void {
    const sim = player.sim;
    if (sim.state === 'DODGE' && prevState !== 'DODGE') player.combat.dodges += 1;
    const windupStart =
      (sim.state === 'LIGHT' || sim.state === 'HEAVY') &&
      sim.attackPhase === 'WINDUP' &&
      sim.stateTime < dt * 0.5;
    if (windupStart) player.combat.swings += 1;
  }

  /** 命中/格挡事件 → 战斗统计（伤害、命中、最大连击、格挡） */
  private applyCombatEvents(events: HitEvent[]): void {
    const now = Date.now();
    for (const ev of events) {
      const attacker = this.players.find((p) => p.slot === ev.attackerSlot);
      const defender = this.players.find((p) => p.slot === ev.defenderSlot);
      if (!attacker || !defender) continue;

      attacker.combat.totalDamage += ev.damage;
      if (ev.blocked) {
        defender.combat.blocks += 1;
        continue;
      }
      if (now - attacker.combat.lastHitAt > COMBAT.comboWindowMs) attacker.combat.combo = 0;
      attacker.combat.combo += 1;
      attacker.combat.lastHitAt = now;
      attacker.combat.maxCombo = Math.max(attacker.combat.maxCombo, attacker.combat.combo);
      attacker.combat.hits += 1;
      // 被有效命中会中断自己的连击
      defender.combat.combo = 0;
    }
  }

  /** 把命中/格挡事件广播给双方，客户端据此播放音效与特效 */
  private broadcastHits(events: HitEvent[]): void {
    for (const ev of events) {
      const attacker = this.players.find((p) => p.slot === ev.attackerSlot);
      const defender = this.players.find((p) => p.slot === ev.defenderSlot);
      if (!attacker || !defender) continue;

      const msg: ServerMessage = {
        t: 'hit',
        hit: {
          attackerSlot: attacker.slot,
          defenderSlot: defender.slot,
          attackerId: attacker.id,
          defenderId: defender.id,
          damage: ev.damage,
          blocked: ev.blocked,
          heavy: ev.heavy,
          x: ev.x,
          y: ev.y,
        },
      };
      for (const p of this.players) this.send(p, msg);
    }
  }

  private buildSnapshot(): Snapshot {
    return {
      tick: this.tick,
      serverTime: Date.now(),
      phase: this.phase,
      mode: this.mode,
      arena: this.arena,
      hostId: this.players[0]?.id ?? '',
      ruleset: this.ruleset,
      countdown: this.countdown,
      roundTime: this.roundTime,
      result: this.result,
      players: this.players.map<PlayerSnapshot>((p) => ({
        id: p.id,
        slot: p.slot,
        name: p.name,
        fighter: p.fighter,
        x: p.sim.x,
        y: p.sim.y,
        vx: p.sim.vx,
        vy: p.sim.vy,
        facing: p.sim.facing,
        grounded: p.sim.grounded,
        hp: this.hpOf(p),
        maxHp: p.stats.maxHp,
        ready: p.ready,
        state: p.sim.state,
        stateTime: p.sim.stateTime,
        attack: p.sim.attackKind
          ? { kind: p.sim.attackKind, stage: p.sim.attackStage, phase: p.sim.attackPhase ?? 'RECOVERY' }
          : null,
        invulnerable: p.sim.invuln > 0,
        blocking: p.sim.state === 'BLOCK',
        dodgeCooldown: p.sim.dodgeCooldown,
        attackSpeed: p.stats.attackSpeed,
        ping: p.ping,
        levels: this.effectiveLevels(p),
        tempLevels: p.tempLevels,
        explore: p.explore,
      })),
    };
  }

  private broadcastSnapshot(): void {
    const snap = this.buildSnapshot();
    for (const p of this.players) this.send(p, { t: 'snapshot', ...snap });
  }

  private broadcastNotice(kind: 'joined' | 'left' | 'full', message: string): void {
    for (const p of this.players) this.send(p, { t: 'notice', kind, message });
  }

  private send(player: RoomPlayer, msg: ServerMessage): void {
    if (player.ws.readyState !== player.ws.OPEN) return;
    player.ws.send(JSON.stringify(msg));
  }

  /** 提供给 index.ts 做协议版本校验用 */
  static readonly PROTOCOL_VERSION = PROTOCOL_VERSION;
  /** 场地常量暴露给调试接口 */
  static readonly ARENA = ARENA;
}

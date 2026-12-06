import type { WebSocket } from 'ws';
import {
  ARENA,
  COUNTDOWN_TIME,
  FIGHTER_STATS,
  ROUND_TIME,
  SNAPSHOT_RATE,
  TICK_MS,
  TICK_RATE,
  type FighterKind,
} from '../shared/balance';
import {
  EMPTY_INPUT,
  PROTOCOL_VERSION,
  type ClientMessage,
  type GamePhase,
  type MatchResult,
  type PlayerInput,
  type PlayerSnapshot,
  type ServerMessage,
  type Slot,
  type Snapshot,
} from '../shared/protocol';
import { spawnSim, stepMatch, stepSim, type SimState } from '../shared/simulation';

export interface RoomPlayer {
  ws: WebSocket;
  id: string;
  name: string;
  slot: Slot;
  fighter: FighterKind;
  ready: boolean;
  sim: SimState;
  input: PlayerInput;
  /** 最近一次收到输入的时间，用于判断输入是否断流 */
  lastInputAt: number;
  ping: number;
}

const MAX_PLAYERS = 2;
const INPUT_TIMEOUT_MS = 2000;
/** 定时器检查间隔（实际触发受系统粒度影响，模拟步长始终固定） */
const LOOP_INTERVAL_MS = 4;
const MAX_FRAME_MS = 250;
const MAX_STEPS_PER_LOOP = 8;

let nextPlayerId = 1;

export class Room {
  readonly code: string;
  readonly players: RoomPlayer[] = [];

  private phase: GamePhase = 'LOBBY';
  private countdown = COUNTDOWN_TIME;
  private roundTime = ROUND_TIME;
  private result: MatchResult | null = null;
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

  addPlayer(ws: WebSocket, name: string): RoomPlayer | null {
    const slot = this.freeSlot;
    if (slot === null) return null;

    const player: RoomPlayer = {
      ws,
      id: `p${nextPlayerId++}`,
      name: name.slice(0, 16) || `PLAYER ${slot + 1}`,
      slot,
      fighter: slot === 0 ? 'VOLT' : 'TITAN',
      ready: false,
      sim: spawnSim(slot, slot === 0 ? 1 : -1, slot === 0 ? 'VOLT' : 'TITAN'),
      input: { ...EMPTY_INPUT },
      lastInputAt: Date.now(),
      ping: 0,
    };
    this.players.push(player);

    this.send(player, {
      t: 'welcome',
      playerId: player.id,
      slot,
      room: this.code,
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
    this.players.splice(index, 1);
    this.broadcastNotice('left', `${player.name} 离开了房间`);

    if (this.players.length === 0) {
      this.stopLoop();
      return;
    }

    // 战斗中掉线：对手直接获胜
    if (this.phase === 'COMBAT' || this.phase === 'COUNTDOWN') {
      this.finishMatch('FORFEIT');
    } else {
      // 回到等待状态，避免带着残缺数据开战
      this.resetToLobby();
    }
  }

  handleMessage(player: RoomPlayer, msg: ClientMessage): void {
    switch (msg.t) {
      case 'input': {
        player.input = msg.input;
        player.lastInputAt = Date.now();
        // 边沿信号只允许消费一次
        break;
      }
      case 'select': {
        if (this.phase !== 'LOBBY' && this.phase !== 'RESULT') return;
        player.fighter = msg.fighter === 'TITAN' ? 'TITAN' : 'VOLT';
        break;
      }
      case 'ready': {
        player.ready = msg.ready;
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
      p.sim = spawnSim(p.slot, p.slot === 0 ? 1 : -1, p.fighter);
      p.input = { ...EMPTY_INPUT };
      p.lastInputAt = Date.now();
    }
  }

  private startCombat(): void {
    this.phase = 'COMBAT';
    this.roundTime = ROUND_TIME;
  }

  private resetToLobby(): void {
    this.phase = 'LOBBY';
    this.result = null;
    this.countdown = COUNTDOWN_TIME;
    this.roundTime = ROUND_TIME;
    for (const p of this.players) {
      p.ready = false;
      p.sim = spawnSim(p.slot, p.slot === 0 ? 1 : -1, p.fighter);
    }
  }

  private finishMatch(reason: MatchResult['reason']): void {
    if (this.phase === 'RESULT') return;
    const players = this.players.map((p) => ({
      slot: p.slot,
      name: p.name,
      fighter: p.fighter,
      hp: Math.max(0, Math.round(this.hpOf(p))),
      maxHp: FIGHTER_STATS[p.fighter].maxHp,
    }));

    let winnerSlot: Slot | null = null;
    if (players.length === 2) {
      const [a, b] = players;
      if (reason === 'FORFEIT') {
        const survivor = this.players[0];
        winnerSlot = survivor ? survivor.slot : null;
      } else if (a.hp !== b.hp) {
        winnerSlot = a.hp > b.hp ? a.slot : b.slot;
      }
    }

    this.result = { winnerSlot, reason, players };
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
    const [a, b] = this.players;
    const inputFor = (p: RoomPlayer): PlayerInput =>
      acceptInput && now - p.lastInputAt <= INPUT_TIMEOUT_MS ? p.input : EMPTY_INPUT;

    if (a && b) {
      stepMatch([a.sim, b.sim], [inputFor(a), inputFor(b)], [a.fighter, b.fighter], dt);
    } else if (a) {
      stepSim(a.sim, inputFor(a), a.fighter, dt);
    }

    // 消费边沿信号，防止过期重放
    for (const p of this.players) {
      p.input = { ...p.input, jump: false, light: false, heavy: false, dodge: false };
    }
  }

  private buildSnapshot(): Snapshot {
    return {
      tick: this.tick,
      serverTime: Date.now(),
      phase: this.phase,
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
        maxHp: FIGHTER_STATS[p.fighter].maxHp,
        ready: p.ready,
        state: p.sim.state,
        stateTime: p.sim.stateTime,
        attack: p.sim.attackKind
          ? { kind: p.sim.attackKind, stage: p.sim.attackStage, phase: p.sim.attackPhase ?? 'RECOVERY' }
          : null,
        invulnerable: p.sim.invuln > 0,
        blocking: p.sim.state === 'BLOCK',
        dodgeCooldown: p.sim.dodgeCooldown,
        ping: p.ping,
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

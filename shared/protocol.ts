import type { ArenaId } from './arenas';
/**
 * 客户端 <-> 服务器 通信协议。
 * 只包含纯类型与常量，不依赖任何运行时库（浏览器与 Node 都能安全导入）。
 */

import type { FighterKind } from './balance';
import type { RuleSet, UpgradeLevels } from './progression';

export const PROTOCOL_VERSION = 4;
export const MAX_LIGHT_PRESSES = 3;

/**
 * 单个 tick 的输入。
 * jump / light / heavy / dodge 为「本帧按下」的边沿信号（true 只持续一帧），
 * 其余为按键保持状态。
 */
export interface PlayerInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  light: boolean;
  /** 同一模拟步收到的轻击按下次数。旧客户端的 light=true 表示一次。 */
  lightPresses?: number;
  heavy: boolean;
  dodge: boolean;
  block: boolean;
}

export const EMPTY_INPUT: PlayerInput = {
  left: false,
  right: false,
  jump: false,
  light: false,
  heavy: false,
  dodge: false,
  block: false,
};

export type Slot = 0 | 1;

export type GamePhase = 'LOBBY' | 'COUNTDOWN' | 'COMBAT' | 'RESULT';

/** 房间模式：CLASH 为直接对战；FULL 为探索 + 准备 + 对战完整比赛（README 2.1C） */
export type MatchMode = 'CLASH' | 'FULL';

/** 三色晶块数量 */
export interface CrystalPouch {
  BLUE: number;
  PURPLE: number;
  GOLD: number;
}

/**
 * 单场探索结果（FULL MATCH 阶段一）。
 * 只属于本场比赛，不写入玩家的永久档案。
 */
export interface ExplorationReport {
  score: number;
  elapsedMs: number;
  /** 本场收集到的晶块，作为比赛奖励用于赛前临时强化 */
  crystals: CrystalPouch;
  collected: number;
  puzzles: number;
  hiddenAreaFound: boolean;
  skipped: number;
}

/** 单场战斗统计（README 9.3） */
export interface CombatStats {
  totalDamage: number;
  /** 有效命中次数（未被格挡） */
  hits: number;
  /** 出手次数（轻/重攻击起手） */
  swings: number;
  maxCombo: number;
  dodges: number;
  /** 成功格挡次数 */
  blocks: number;
  hp: number;
  maxHp: number;
}

/** 角色战斗状态机 */
export type CombatState = 'IDLE' | 'MOVE' | 'JUMP' | 'LIGHT' | 'HEAVY' | 'DODGE' | 'BLOCK' | 'HIT' | 'DEAD';

/** 攻击阶段 */
export type AttackPhase = 'WINDUP' | 'ACTIVE' | 'RECOVERY';

export interface AttackSnapshot {
  kind: 'LIGHT' | 'HEAVY';
  /** 轻攻击连段段数 1~3；重攻击为 0 */
  stage: number;
  phase: AttackPhase;
}

export interface PlayerSnapshot {
  id: string;
  slot: Slot;
  name: string;
  fighter: FighterKind;
  /** 脚底坐标 */
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  hp: number;
  maxHp: number;
  ready: boolean;
  /** 战斗状态与已在当前状态停留的时间（秒） */
  state: CombatState;
  stateTime: number;
  /** 正在进行的攻击；非攻击状态为 null */
  attack: AttackSnapshot | null;
  /** 闪避无敌中 */
  invulnerable: boolean;
  /** 正在格挡 */
  blocking: boolean;
  /** 闪避剩余冷却（秒） */
  dodgeCooldown: number;
  /** 攻击速度倍率（1.0 为基准），用于按真实节奏播放挥剑表现 */
  attackSpeed: number;
  /** 网络延迟估计（ms），仅本地玩家有效，由客户端填充 */
  ping: number;
  /** 服务器实际用于结算属性的成长等级（永久 + 本场临时，已收敛） */
  levels: UpgradeLevels;
  /** 本场临时强化等级（仅 FULL MATCH） */
  tempLevels: UpgradeLevels;
  /** 本场探索结果（仅 FULL MATCH） */
  explore: ExplorationReport | null;
}

/** GET /health 返回的房间摘要，用做画布房间列表与快速加入 */
export interface RoomSummary {
  code: string;
  players: number;
  maxPlayers: number;
  mode: MatchMode;
  phase: GamePhase;
  joinable: boolean;
  slots: Array<{ slot: number; name: string; ready: boolean }>;
}

export interface Snapshot {
  arena: ArenaId;
  hostId: string;
  tick: number;
  /** 服务器单调时间（ms） */
  serverTime: number;
  phase: GamePhase;
  /** 房间模式（直接对战 / 完整比赛） */
  mode: MatchMode;
  /** 当前房间的竞技规则（成长 / 公平） */
  ruleset: RuleSet;
  /** 剩余倒计时（秒，仅 COUNTDOWN 有效） */
  countdown: number;
  /** 剩余比赛时间（秒，仅 COMBAT 有效） */
  roundTime: number;
  /** 结算信息（仅 RESULT 有效） */
  result: MatchResult | null;
  players: PlayerSnapshot[];
}

export interface MatchResultPlayer {
  slot: Slot;
  name: string;
  fighter: FighterKind;
  hp: number;
  maxHp: number;
  stats: CombatStats;
  explore: ExplorationReport | null;
}

export interface MatchResult {
  winnerSlot: Slot | null;
  reason: 'KO' | 'TIMEOUT' | 'FORFEIT';
  /** 战斗阶段实际用时（秒） */
  matchTime: number;
  mode: MatchMode;
  players: MatchResultPlayer[];
}

/** 一次命中/格挡事件，服务器在结算后广播给双方用于打击反馈 */
export interface HitInfo {
  attackerSlot: Slot;
  defenderSlot: Slot;
  attackerId: string;
  defenderId: string;
  damage: number;
  blocked: boolean;
  heavy: boolean;
  /** 命中特效世界坐标 */
  x: number;
  y: number;
}

export type ClientMessage =
  | {
      t: 'join';
      room: string;
      name: string;
      version: number;
      levels?: UpgradeLevels;
      mode?: MatchMode;
    }
  | { t: 'input'; seq: number; input: PlayerInput }
  | { t: 'select'; fighter: FighterKind }
  | { t: 'arena'; arena: ArenaId }
  | { t: 'ruleset'; mode: RuleSet }
  | { t: 'ready'; ready: boolean }
  | { t: 'explore'; report: ExplorationReport }
  | { t: 'temp'; levels: UpgradeLevels }
  | { t: 'reset' }
  | { t: 'ping'; clientTime: number }
  | { t: 'leave' };

export type ServerMessage =
  | {
      t: 'welcome';
      playerId: string;
      slot: Slot;
      room: string;
      mode: MatchMode;
      tickRate: number;
      snapshotRate: number;
    }
  | ({ t: 'snapshot' } & Snapshot)
  | { t: 'hit'; hit: HitInfo }
  | { t: 'pong'; clientTime: number; serverTime: number }
  | { t: 'notice'; kind: 'joined' | 'left' | 'full'; message: string }
  | { t: 'error'; code: string; message: string };

/** 竞技场地面线等渲染常量在 shared/balance.ts 中，这里只做协议相关定义。 */

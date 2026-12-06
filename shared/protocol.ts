/**
 * 客户端 <-> 服务器 通信协议。
 * 只包含纯类型与常量，不依赖任何运行时库（浏览器与 Node 都能安全导入）。
 */

import type { FighterKind } from './balance';

export const PROTOCOL_VERSION = 1;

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
  /** 网络延迟估计（ms），仅本地玩家有效，由客户端填充 */
  ping: number;
}

export interface Snapshot {
  tick: number;
  /** 服务器单调时间（ms） */
  serverTime: number;
  phase: GamePhase;
  /** 剩余倒计时（秒，仅 COUNTDOWN 有效） */
  countdown: number;
  /** 剩余比赛时间（秒，仅 COMBAT 有效） */
  roundTime: number;
  /** 结算信息（仅 RESULT 有效） */
  result: MatchResult | null;
  players: PlayerSnapshot[];
}

export interface MatchResult {
  winnerSlot: Slot | null;
  reason: 'KO' | 'TIMEOUT' | 'FORFEIT';
  players: Array<{ slot: Slot; name: string; fighter: FighterKind; hp: number; maxHp: number }>;
}

export type ClientMessage =
  | { t: 'join'; room: string; name: string; version: number }
  | { t: 'input'; seq: number; input: PlayerInput }
  | { t: 'select'; fighter: FighterKind }
  | { t: 'ready'; ready: boolean }
  | { t: 'ping'; clientTime: number }
  | { t: 'leave' };

export type ServerMessage =
  | { t: 'welcome'; playerId: string; slot: Slot; room: string; tickRate: number; snapshotRate: number }
  | ({ t: 'snapshot' } & Snapshot)
  | { t: 'pong'; clientTime: number; serverTime: number }
  | { t: 'notice'; kind: 'joined' | 'left' | 'full'; message: string }
  | { t: 'error'; code: string; message: string };

/** 竞技场地面线等渲染常量在 shared/balance.ts 中，这里只做协议相关定义。 */

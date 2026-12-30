/**
 * 战斗数值与场地常量 —— 客户端与服务器共用。
 * 所有数值必须配置化，禁止写死在实体/场景代码里。
 */

export type FighterKind = 'VOLT' | 'TITAN';

export const VIEWPORT = { width: 1280, height: 720 } as const;
export const MAP_WIDTH_MULTIPLIER = 1.2;
const DODGE_DISTANCE_MULTIPLIER = 1.4;
const ARENA_WIDTH = VIEWPORT.width * MAP_WIDTH_MULTIPLIER;
const ARENA_EDGE_MARGIN = 90 * MAP_WIDTH_MULTIPLIER;

export interface AttackConfig {
  /** 前摇（秒） */
  windup: number;
  /** 判定激活（秒） */
  active: number;
  /** 后摇（秒） */
  recovery: number;
  /** 命中伤害 */
  damage: number;
  /** 攻击判定水平长度 (px) */
  range: number;
  /** 攻击判定高度 (px) */
  height: number;
  /** 判定框顶部相对脚底的偏移（负数向上） */
  yOffset: number;
  /** 击退速度 (px/s) */
  knockback: number;
}

export interface FighterStats {
  /** 最大生命值 */
  maxHp: number;
  /** 移动速度 (px/s) */
  moveSpeed: number;
  /** 起跳初速度 (px/s，向上为负) */
  jumpVelocity: number;
  /** 受击盒宽度 / 高度 (px) */
  bodyWidth: number;
  bodyHeight: number;
  /** 闪避速度、持续时间、冷却（秒） */
  dodgeSpeed: number;
  dodgeDuration: number;
  dodgeCooldown: number;
  /** 攻击速度倍率（1.0 为基准，永久成长后 >1） */
  attackSpeed: number;
  /** 常驻伤害减免比例 (0~1)，与格挡减免叠乘 */
  damageReduction: number;
  /** 格挡盾牌的中心偏移和半径（世界像素）。 */
  guard: { offsetX: number; offsetY: number; radiusX: number; radiusY: number };
  /** 轻攻击第一、二段的水平击退倍率。 */
  lightOpenerKnockbackMul: number;
  /** 每次攻击附加的水平击退距离，以受击者身位为单位。 */
  bonusKnockbackBodyWidths: number;
  /** 轻攻击连段输入窗口（秒） */
  comboWindow: number;
  light: AttackConfig;
  heavy: AttackConfig;
}

export const FIGHTER_STATS: Record<FighterKind, FighterStats> = {
  VOLT: {
    maxHp: 100,
    moveSpeed: 220,
    jumpVelocity: -780,
    bodyWidth: 46,
    bodyHeight: 104,
    dodgeSpeed: 620 * DODGE_DISTANCE_MULTIPLIER,
    dodgeDuration: 0.22,
    dodgeCooldown: 1.8,
    attackSpeed: 1,
    damageReduction: 0,
    guard: { offsetX: 39, offsetY: -69, radiusX: 21, radiusY: 38 },
    lightOpenerKnockbackMul: 1,
    bonusKnockbackBodyWidths: 0,
    comboWindow: 0.3,
    light: { windup: 0.06, active: 0.09, recovery: 0.15, damage: 10, range: 80, height: 60, yOffset: -100, knockback: 150 },
    heavy: { windup: 0.22, active: 0.12, recovery: 0.3, damage: 20, range: 108, height: 80, yOffset: -112, knockback: 340 },
  },
  TITAN: {
    maxHp: 100,
    moveSpeed: 180,
    jumpVelocity: -720,
    bodyWidth: 62,
    bodyHeight: 124,
    dodgeSpeed: 540 * DODGE_DISTANCE_MULTIPLIER,
    dodgeDuration: 0.24,
    dodgeCooldown: 2.2,
    attackSpeed: 1,
    damageReduction: 0,
    guard: { offsetX: 49, offsetY: -79, radiusX: 27.56, radiusY: 45.58 },
    lightOpenerKnockbackMul: 0,
    bonusKnockbackBodyWidths: 0.5,
    comboWindow: 0.34,
    light: { windup: 0.1, active: 0.12, recovery: 0.27, damage: 16, range: 104, height: 72, yOffset: -116, knockback: 200 },
    heavy: { windup: 0.32, active: 0.16, recovery: 0.44, damage: 30, range: 140, height: 96, yOffset: -132, knockback: 440 },
  },
};

/** 战斗通用常量（服务器与客户端共用） */
export const COMBAT = {
  /** 轻攻击 / 重攻击命中硬直（秒） */
  hitstunLight: 0.18,
  hitstunHeavy: 0.34,
  /** 格挡成功后的硬直 */
  blockStun: 0.08,
  /** 重攻击命中后的向上速度 */
  knockbackUpHeavy: -140,
  /** 闪避无敌时间（秒） */
  dodgeInvuln: 0.18,
  /** 连续格挡最长时间，超过后强制冷却 */
  blockMaxHold: 0.8,
  blockCooldown: 0.45,
  /** 连击统计窗口（毫秒）：客户端实时 HUD 与服务器结算共用 */
  comboWindowMs: 1500,
  /** 命中后水平击退距离的全局倍率。 */
  knockbackDistanceMultiplier: 2,
  /** 格挡时保留的直击水平位移比例。 */
  blockKnockbackMul: 0.75,
  /** 终结技与重击的水平击退距离按受击者身体宽度计算。 */
  strongKnockbackBodyWidths: 1,
  /** 轻攻击第三段终结技倍率 */
  comboStage3DamageMul: 1.4,
} as const;

export const FIGHTER_LABEL: Record<FighterKind, string> = {
  VOLT: 'VOLT // ENERGY BLADE',
  TITAN: 'TITAN // HEAVY BLADE',
};

/** 竞技场与模拟常量（服务器权威） */
export const ARENA = {
  /** 逻辑分辨率 */
  width: ARENA_WIDTH,
  height: VIEWPORT.height,
  /** 地面线（角色脚底 y） */
  groundY: 620,
  /** 有效战斗边界 */
  leftBound: ARENA_EDGE_MARGIN,
  rightBound: ARENA_WIDTH - ARENA_EDGE_MARGIN,
  /** 重力 (px/s^2) */
  gravity: 2400,
  /** 水平加速度 (px/s^2) */
  accel: 3600,
  /** 无输入时的水平减速度 (px/s^2) */
  friction: 3000,
  /** 出生点（左右对称） */
  spawn: {
    0: ARENA_WIDTH / 2 - 260,
    1: ARENA_WIDTH / 2 + 260,
  },
} as const;

/** 单局时间（秒） */
export const ROUND_TIME = 120;

/** 开赛倒计时（秒） */
export const COUNTDOWN_TIME = 3;

/** 模拟固定步长 */
export const TICK_RATE = 60;
export const TICK_MS = 1000 / TICK_RATE;

/** 状态快照下发频率 */
export const SNAPSHOT_RATE = 30;

/** 默认服务器端口（Windows 主机） */
export const DEFAULT_SERVER_PORT = 8080;

/** 默认房间号 */
export const DEFAULT_ROOM = 'NEON';

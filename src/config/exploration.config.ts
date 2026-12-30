/**
 * PHASE 01 — CRYSTAL HUNT 区域与跳区规则配置。
 *
 * 跳区机制：
 *   玩家在某个区域停留达到 skipUnlockMs 后，「跳过本区」选项解锁，
 *   按下跳过键即可进入下一区。
 *   跳区会计入成绩惩罚（puzzle/crystal 分数按已获得保留，但失去时间奖励与
 *   「无跳区通关」奖励），避免玩家用跳区换取更高总分。
 */

import { MAP_WIDTH_MULTIPLIER, VIEWPORT } from '@shared/balance';
import type { CrystalKind } from '@shared/progression';

export type { CrystalKind };

export interface CrystalHuntZone {
  id: string;
  code: 'A' | 'B' | 'C' | 'D' | 'E';
  name: string;
  /** 该区域建议时长（秒），用于评分基准 */
  parTimeSec: number;
  /** 进入该区后多少毫秒解锁跳区 */
  skipUnlockMs: number;
  /** 跳区是否可用（教学区 A 不可跳过以外的基础规则） */
  allowSkip: boolean;
  /** 跳区扣除的分数 */
  skipPenalty: number;
}

export interface ExplorationTuning {
  worldWidth: number;
  worldHeight: number;
  groundY: number;
  gravity: number;
  moveSpeed: number;
  jumpVelocity: number;
  playerWidth: number;
  playerHeight: number;
  interactRange: number;
  collectRange: number;
}

export interface ExplorationZoneLayout {
  startX: number;
  endX: number;
  accent: number;
  objective: string;
}

export const ZONES: CrystalHuntZone[] = [
  { id: 'entry', code: 'A', name: 'ENTRY ZONE', parTimeSec: 60, skipUnlockMs: 90_000, allowSkip: true, skipPenalty: 50 },
  { id: 'energy-lab', code: 'B', name: 'ENERGY LAB', parTimeSec: 120, skipUnlockMs: 150_000, allowSkip: true, skipPenalty: 100 },
  { id: 'phase-chamber', code: 'C', name: 'PHASE CHAMBER', parTimeSec: 120, skipUnlockMs: 150_000, allowSkip: true, skipPenalty: 100 },
  { id: 'mech-vault', code: 'D', name: 'MECHANICAL VAULT', parTimeSec: 150, skipUnlockMs: 180_000, allowSkip: true, skipPenalty: 120 },
  { id: 'core-room', code: 'E', name: 'CORE ROOM', parTimeSec: 180, skipUnlockMs: 240_000, allowSkip: true, skipPenalty: 150 },
];

/** 跳区解锁提示提前多少秒开始闪烁 */
export const SKIP_HINT_LEAD_SEC = 15;

/** 探索阶段评分表（与 README 3.5 对应） */
export const EXPLORE_SCORE = {
  normalCrystal: 100,
  hiddenCrystal: 200,
  puzzleSolved: 150,
  hiddenAreaFound: 100,
  /** 少于 parTime 秒内完成本区的额外奖励系数（每秒） */
  speedBonusPerSec: 5,
  /** 全程未跳区通关奖励 */
  noSkipBonus: 500,
} as const;

const ORIGINAL_ZONE_WIDTH = VIEWPORT.width;
const ZONE_WIDTH = ORIGINAL_ZONE_WIDTH * MAP_WIDTH_MULTIPLIER;

/** 在每个区域末尾加宽走廊，保留区域内的跳台间距。 */
export function explorationX(originalX: number): number {
  return originalX + Math.floor(originalX / ORIGINAL_ZONE_WIDTH) * (ZONE_WIDTH - ORIGINAL_ZONE_WIDTH);
}

export const PHASE_BRIDGE = { x: explorationX(3140), y: 604, width: 400 } as const;

/** 探索阶段运动与碰撞参数。逻辑分辨率仍为 1280x720，世界横向滚动。 */
export const EXPLORATION_TUNING: ExplorationTuning = {
  worldWidth: ZONES.length * ZONE_WIDTH,
  worldHeight: 840,
  groundY: 620,
  gravity: 2200,
  moveSpeed: 260,
  jumpVelocity: -760,
  playerWidth: 38,
  playerHeight: 92,
  interactRange: 112,
  collectRange: 46,
};

/** 每个区域在世界中的范围、主色与目标提示。 */
export const EXPLORATION_LAYOUT: Record<string, ExplorationZoneLayout> = {
  entry: {
    startX: 0,
    endX: ZONE_WIDTH * 1,
    accent: 0x22e6ff,
    objective: '收集 3 枚能源晶块，熟悉移动与跳跃',
  },
  'energy-lab': {
    startX: ZONE_WIDTH * 1,
    endX: ZONE_WIDTH * 2,
    accent: 0x36a7ff,
    objective: '按 III → I → II 启动能源电路',
  },
  'phase-chamber': {
    startX: ZONE_WIDTH * 2,
    endX: ZONE_WIDTH * 3,
    accent: 0xb14dff,
    objective: '切换相位，越过断桥并取得相位核心',
  },
  'mech-vault': {
    startX: ZONE_WIDTH * 3,
    endX: ZONE_WIDTH * 4,
    accent: 0xffb84d,
    objective: '按 II → I → III 拉动机械杠杆',
  },
  'core-room': {
    startX: ZONE_WIDTH * 4,
    endX: ZONE_WIDTH * 5,
    accent: 0xff4bd8,
    objective: '按 II → III → I 校准核心，再启动能源核心',
  },
};

export const CRYSTAL_SCORE: Record<CrystalKind, number> = {
  BLUE: EXPLORE_SCORE.normalCrystal,
  PURPLE: EXPLORE_SCORE.normalCrystal,
  GOLD: EXPLORE_SCORE.normalCrystal,
};

/** 第一章全部晶块目录：场景布置、续关校验与计分共用同一份索引。 */
export const EXPLORATION_CRYSTAL_CATALOG: ReadonlyArray<{
  id: string;
  kind: CrystalKind;
  hidden: boolean;
}> = [
  { id: 'entry-1', kind: 'BLUE', hidden: false },
  { id: 'entry-2', kind: 'BLUE', hidden: false },
  { id: 'entry-3', kind: 'BLUE', hidden: false },
  { id: 'energy-1', kind: 'BLUE', hidden: false },
  { id: 'energy-hidden', kind: 'GOLD', hidden: true },
  { id: 'phase-1', kind: 'PURPLE', hidden: false },
  { id: 'phase-core', kind: 'PURPLE', hidden: false },
  { id: 'mech-1', kind: 'GOLD', hidden: false },
  { id: 'mech-2', kind: 'BLUE', hidden: false },
  { id: 'core-1', kind: 'BLUE', hidden: false },
  { id: 'core-2', kind: 'GOLD', hidden: false },
];

export const EXPLORATION_CRYSTAL_BY_ID: ReadonlyMap<string, { kind: CrystalKind; hidden: boolean }> = new Map(
  EXPLORATION_CRYSTAL_CATALOG.map((crystal) => [crystal.id, { kind: crystal.kind, hidden: crystal.hidden }]),
);

export function getZone(code: string): CrystalHuntZone | undefined {
  return ZONES.find((z) => z.code === code);
}

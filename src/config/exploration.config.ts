/**
 * PHASE 01 — CRYSTAL HUNT 区域与跳区规则配置。
 *
 * 跳区机制：
 *   玩家在某个区域停留达到 skipUnlockMs 后，「跳过本区」选项解锁，
 *   按下跳过键即可进入下一区。
 *   跳区会计入成绩惩罚（puzzle/crystal 分数按已获得保留，但失去时间奖励与
 *   「无跳区通关」奖励），避免玩家用跳区换取更高总分。
 */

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

export const ZONES: CrystalHuntZone[] = [
  { id: 'entry', code: 'A', name: 'ENTRY ZONE', parTimeSec: 60, skipUnlockMs: 90_000, allowSkip: true, skipPenalty: 50 },
  { id: 'energy-lab', code: 'B', name: 'ENERGY LAB', parTimeSec: 120, skipUnlockMs: 150_000, allowSkip: true, skipPenalty: 100 },
  { id: 'phase-chamber', code: 'C', name: 'PHASE CHAMBER', parTimeSec: 120, skipUnlockMs: 150_000, allowSkip: true, skipPenalty: 100 },
  { id: 'mech-vault', code: 'D', name: 'MECHANICAL VAULT', parTimeSec: 150, skipUnlockMs: 180_000, allowSkip: true, skipPenalty: 120 },
  { id: 'core-room', code: 'E', name: 'CORE ROOM', parTimeSec: 180, skipUnlockMs: 240_000, allowSkip: true, skipPenalty: 150 },
];

/** 跳区解锁提示提前多少秒开始闪烁 */
export const SKIP_HINT_LEAD_SEC = 15;

/** 跳过键（探索阶段单独一套，不与战斗键冲突） */
export const SKIP_KEY = 'TAB';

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

export function getZone(code: string): CrystalHuntZone | undefined {
  return ZONES.find((z) => z.code === code);
}

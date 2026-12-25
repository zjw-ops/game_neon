/**
 * 局内强化配置 —— 客户端与服务器共用。
 *
 * 没有永久角色成长：每次探索都是全新的一局，拾取晶块时立即从对应的两项
 * 强化中选择一项，所选等级只在本局探索 / 本场比赛中生效。
 * 强化上限与每级效果集中配置在这里，服务器会用 sanitizeLevels 做数值验证。
 */

import { FIGHTER_STATS, type AttackConfig, type FighterKind, type FighterStats } from './balance';

export type CrystalKind = 'BLUE' | 'PURPLE' | 'GOLD';

export const CRYSTAL_KINDS: CrystalKind[] = ['BLUE', 'PURPLE', 'GOLD'];

export const CRYSTAL_LABEL: Record<CrystalKind, string> = {
  BLUE: '能源晶块',
  PURPLE: '相位晶块',
  GOLD: '防护晶块',
};

export type UpgradeId = 'atk' | 'atkSpd' | 'moveSpd' | 'dodgeCd' | 'hp' | 'def';

export type UpgradeLevels = Record<UpgradeId, number>;

export interface UpgradeTrack {
  id: UpgradeId;
  /** 强化项目名称 */
  name: string;
  /** 影响的属性 */
  stat: string;
  /** 对应可拾取的晶块类型 */
  crystal: CrystalKind;
  /** 每升一级的数值变化（单位见 unit） */
  perLevel: number;
  /** perLevel 的显示单位 */
  unit: string;
  /** 等级上限：禁止属性无限增长 */
  maxLevel: number;
}

export const UPGRADE_TRACKS: Record<UpgradeId, UpgradeTrack> = {
  atk: { id: 'atk', name: '攻击强化', stat: 'ATK', crystal: 'BLUE', perLevel: 1, unit: '', maxLevel: 4 },
  atkSpd: { id: 'atkSpd', name: '攻速强化', stat: 'ATK SPD', crystal: 'BLUE', perLevel: 4, unit: '%', maxLevel: 4 },
  moveSpd: { id: 'moveSpd', name: '速度强化', stat: 'MOVE SPD', crystal: 'PURPLE', perLevel: 5, unit: 'px/s', maxLevel: 3 },
  dodgeCd: { id: 'dodgeCd', name: '闪避强化', stat: 'DODGE CD', crystal: 'PURPLE', perLevel: 0.1, unit: 's', maxLevel: 3 },
  hp: { id: 'hp', name: '生命强化', stat: 'HP', crystal: 'GOLD', perLevel: 10, unit: '', maxLevel: 4 },
  def: { id: 'def', name: '防御强化', stat: 'DEF', crystal: 'GOLD', perLevel: 2, unit: '%', maxLevel: 4 },
};

/** 界面展示顺序 */
export const UPGRADE_ORDER: UpgradeId[] = ['atk', 'atkSpd', 'moveSpd', 'dodgeCd', 'hp', 'def'];

/** 每类晶块拾取后可供玩家二选一的强化 */
export const CRYSTAL_UPGRADE_OPTIONS: Record<CrystalKind, UpgradeId[]> = {
  BLUE: ['atk', 'atkSpd'],
  PURPLE: ['moveSpd', 'dodgeCd'],
  GOLD: ['hp', 'def'],
};

export const UPGRADE_DESCRIPTIONS: Record<UpgradeId, string> = {
  atk: '轻击 / 重击伤害提升',
  atkSpd: '攻击前摇、判定与后摇缩短',
  moveSpd: '探索与战斗移动速度提升',
  dodgeCd: '闪避冷却时间缩短',
  hp: '最大生命值提升',
  def: '常驻伤害减免提升',
};

/** 属性数值验证用的硬性边界 */
export const STAT_LIMITS = {
  minDodgeCooldown: 0.8,
  maxDamageReduction: 0.5,
  maxAttackSpeed: 1.5,
} as const;

/** 竞技规则：GROWTH 使用本场获得的强化，FAIR 忽略强化、双方使用同一基础属性。 */
export type RuleSet = 'GROWTH' | 'FAIR';

export function emptyLevels(): UpgradeLevels {
  return { atk: 0, atkSpd: 0, moveSpd: 0, dodgeCd: 0, hp: 0, def: 0 };
}

/** 数值验证：把任意输入收敛成合法等级（0 ~ maxLevel 的整数）。 */
export function sanitizeLevels(raw: unknown): UpgradeLevels {
  const levels = emptyLevels();
  if (!raw || typeof raw !== 'object') return levels;
  const source = raw as Record<string, unknown>;
  for (const id of UPGRADE_ORDER) {
    const value = source[id];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    levels[id] = Math.min(UPGRADE_TRACKS[id].maxLevel, Math.max(0, Math.floor(value)));
  }
  return levels;
}

/** 返回该类晶块当前仍可提升的强化项。 */
export function availableUpgrades(kind: CrystalKind, levels: UpgradeLevels): UpgradeId[] {
  const current = sanitizeLevels(levels);
  return CRYSTAL_UPGRADE_OPTIONS[kind].filter((id) => current[id] < UPGRADE_TRACKS[id].maxLevel);
}

/** 选择强化：对应等级 +1，不超过上限。返回新对象，不修改传入值。 */
export function addUpgradeLevel(levels: UpgradeLevels, id: UpgradeId): UpgradeLevels {
  const next = sanitizeLevels(levels);
  next[id] = Math.min(UPGRADE_TRACKS[id].maxLevel, next[id] + 1);
  return next;
}

/** 已获得强化的简洁文本，例如“攻击 2 · 生命 1”。 */
export function formatUpgradeSummary(levels: UpgradeLevels): string {
  const lv = sanitizeLevels(levels);
  const parts = UPGRADE_ORDER.filter((id) => lv[id] > 0).map((id) => `${UPGRADE_TRACKS[id].name.replace('强化', '')} ${lv[id]}`);
  return parts.length > 0 ? parts.join(' · ') : '暂无强化';
}

/** 把强化等级套用到角色基础数值上，得到本局实际属性。 */
export function resolveFighterStats(fighter: FighterKind, levels: UpgradeLevels): FighterStats {
  const base = FIGHTER_STATS[fighter];
  const lv = sanitizeLevels(levels);

  const attackSpeed = Math.min(
    STAT_LIMITS.maxAttackSpeed,
    base.attackSpeed + (UPGRADE_TRACKS.atkSpd.perLevel / 100) * lv.atkSpd,
  );
  const atkBonus = UPGRADE_TRACKS.atk.perLevel * lv.atk;
  const scaleAttack = (cfg: AttackConfig): AttackConfig => ({
    ...cfg,
    damage: cfg.damage + atkBonus,
    windup: cfg.windup / attackSpeed,
    active: cfg.active / attackSpeed,
    recovery: cfg.recovery / attackSpeed,
  });

  return {
    ...base,
    maxHp: base.maxHp + UPGRADE_TRACKS.hp.perLevel * lv.hp,
    moveSpeed: base.moveSpeed + UPGRADE_TRACKS.moveSpd.perLevel * lv.moveSpd,
    dodgeCooldown: Math.max(
      STAT_LIMITS.minDodgeCooldown,
      base.dodgeCooldown - UPGRADE_TRACKS.dodgeCd.perLevel * lv.dodgeCd,
    ),
    damageReduction: Math.min(
      STAT_LIMITS.maxDamageReduction,
      base.damageReduction + (UPGRADE_TRACKS.def.perLevel / 100) * lv.def,
    ),
    attackSpeed,
    light: scaleAttack(base.light),
    heavy: scaleAttack(base.heavy),
  };
}

/** 按竞技规则取战斗属性：公平竞技忽略强化，双方使用同一基准。 */
export function statsForRuleset(fighter: FighterKind, levels: UpgradeLevels, ruleset: RuleSet): FighterStats {
  return ruleset === 'FAIR' ? FIGHTER_STATS[fighter] : resolveFighterStats(fighter, levels);
}

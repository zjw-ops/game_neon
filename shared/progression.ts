/**
 * 永久成长配置 —— 客户端与服务器共用（README 4）。
 *
 * 晶块只强化角色自身属性，不提供主动技能。
 * 升级成本、每级效果与等级上限全部配置在这里，禁止写死在界面或战斗代码中。
 * 服务器在接收玩家等级时必须调用 sanitizeLevels 做数值验证。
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
  /** 升级项目名称 */
  name: string;
  /** 影响的属性（README 4.2） */
  stat: string;
  /** 消耗的晶块类型 */
  crystal: CrystalKind;
  /** 每升一级的数值变化（单位见 unit） */
  perLevel: number;
  /** perLevel 的显示单位 */
  unit: string;
  /** 等级上限：禁止属性无限增长 */
  maxLevel: number;
  /** 升到第 n 级（数组下标 n-1）需要消耗的晶块数量 */
  costs: number[];
}

export const UPGRADE_TRACKS: Record<UpgradeId, UpgradeTrack> = {
  atk: {
    id: 'atk',
    name: '攻击强化',
    stat: 'ATK',
    crystal: 'BLUE',
    perLevel: 1,
    unit: '',
    maxLevel: 4,
    costs: [2, 3, 4, 5],
  },
  atkSpd: {
    id: 'atkSpd',
    name: '攻速强化',
    stat: 'ATK SPD',
    crystal: 'BLUE',
    perLevel: 4,
    unit: '%',
    maxLevel: 4,
    costs: [2, 3, 4, 5],
  },
  moveSpd: {
    id: 'moveSpd',
    name: '速度强化',
    stat: 'MOVE SPD',
    crystal: 'PURPLE',
    perLevel: 5,
    unit: 'px/s',
    maxLevel: 3,
    costs: [1, 2, 3],
  },
  dodgeCd: {
    id: 'dodgeCd',
    name: '闪避强化',
    stat: 'DODGE CD',
    crystal: 'PURPLE',
    perLevel: 0.1,
    unit: 's',
    maxLevel: 3,
    costs: [1, 2, 3],
  },
  hp: {
    id: 'hp',
    name: '生命强化',
    stat: 'HP',
    crystal: 'GOLD',
    perLevel: 10,
    unit: '',
    maxLevel: 4,
    costs: [1, 2, 3, 4],
  },
  def: {
    id: 'def',
    name: '防御强化',
    stat: 'DEF',
    crystal: 'GOLD',
    perLevel: 2,
    unit: '%',
    maxLevel: 4,
    costs: [2, 4, 6, 8],
  },
};

/** 界面展示顺序 */
export const UPGRADE_ORDER: UpgradeId[] = ['atk', 'atkSpd', 'moveSpd', 'dodgeCd', 'hp', 'def'];

/** 属性数值验证用的硬性边界 */
export const STAT_LIMITS = {
  minDodgeCooldown: 0.8,
  maxDamageReduction: 0.5,
  maxAttackSpeed: 1.5,
} as const;

/** 竞技规则：成长竞技使用永久属性，公平竞技把双方标准化到同一基准（README 4.6） */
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

/** 升到下一级的成本；已满级返回 null。 */
export function upgradeCost(id: UpgradeId, level: number): number | null {
  const track = UPGRADE_TRACKS[id];
  if (level < 0 || level >= track.maxLevel) return null;
  return track.costs[level] ?? null;
}

/** 把升级等级套用到角色基础数值上，得到实际战斗属性。 */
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

/** 合并永久成长与本场临时强化（FULL MATCH 赛前准备），逐项相加后收敛到等级上限。 */
export function combineLevels(base: UpgradeLevels, bonus: UpgradeLevels): UpgradeLevels {
  const a = sanitizeLevels(base);
  const b = sanitizeLevels(bonus);
  const merged = emptyLevels();
  for (const id of UPGRADE_ORDER) merged[id] = a[id] + b[id];
  return sanitizeLevels(merged);
}

/** 按竞技规则取战斗属性：公平竞技忽略成长，双方使用同一基准。 */
export function statsForRuleset(fighter: FighterKind, levels: UpgradeLevels, ruleset: RuleSet): FighterStats {
  return ruleset === 'FAIR' ? FIGHTER_STATS[fighter] : resolveFighterStats(fighter, levels);
}

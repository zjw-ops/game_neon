import type { FighterKind } from '@shared/balance';
import {
  EXPLORATION_CRYSTAL_BY_ID,
  EXPLORATION_TUNING,
  ZONES,
  type CrystalKind,
} from '@/config/exploration.config';
import {
  CRYSTAL_KINDS,
  UPGRADE_TRACKS,
  emptyLevels,
  sanitizeLevels,
  upgradeCost,
  type UpgradeId,
  type UpgradeLevels,
} from '@shared/progression';

export interface ExplorationProfile {
  version: 2;
  name: string;
  fighter: FighterKind;
  bestScore: number;
  bestTimeMs: number | null;
  totalCrystals: number;
  completedZones: string[];
  /** 晶块库存（永久成长资源） */
  crystals: Record<CrystalKind, number>;
  /** 属性升级等级（永久成长） */
  upgrades: UpgradeLevels;
  lastPlayedAt: number;
}

export interface ExplorationRun {
  version: 1;
  zoneIndex: number;
  resumeX: number;
  elapsedMs: number;
  zoneElapsedMs: number;
  collectedIds: string[];
  solvedPuzzles: string[];
  skippedZones: string[];
  crystals: Record<CrystalKind, number>;
  hiddenAreaFound: boolean;
  phaseInverted: boolean;
  scoreEvents: number;
}

export type PurchaseResult =
  | { ok: true; profile: ExplorationProfile }
  | { ok: false; reason: 'MAX' | 'COST'; profile: ExplorationProfile };

const PROFILE_PREFIX = 'neon-rush:profile:v2:';
const PROFILE_PREFIX_V1 = 'neon-rush:profile:v1:';
const RUN_PREFIX = 'neon-rush:run:v1:';
const LAST_PROFILE_KEY = 'neon-rush:last-profile';

export function normalizeProfileName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, 14).toUpperCase() || 'PLAYER 01';
}

function profileKey(name: string): string {
  return `${PROFILE_PREFIX}${encodeURIComponent(normalizeProfileName(name))}`;
}

function profileKeyV1(name: string): string {
  return `${PROFILE_PREFIX_V1}${encodeURIComponent(normalizeProfileName(name))}`;
}

function runKey(name: string): string {
  return `${RUN_PREFIX}${encodeURIComponent(normalizeProfileName(name))}`;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 隐私模式或存储已满时仍允许完成当前流程。
  }
}

function toCount(value: unknown, max = 999_999): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(max, Math.floor(value));
}

function emptyCrystals(): Record<CrystalKind, number> {
  return { BLUE: 0, PURPLE: 0, GOLD: 0 };
}

/**
 * 存档完整性检查：把读到的任意数据收敛成合法档案。
 * v1 档案（没有晶块库存与升级等级）会自动迁移。
 */
function normalizeProfile(
  raw: RawProfile | null,
  name: string,
  fighter: FighterKind,
): ExplorationProfile {
  const rawCrystals = (raw?.crystals ?? {}) as Partial<Record<CrystalKind, unknown>>;
  const crystals = emptyCrystals();
  for (const kind of CRYSTAL_KINDS) crystals[kind] = toCount(rawCrystals[kind]);

  const bestTime = raw?.bestTimeMs;
  const validZoneCodes: ReadonlySet<string> = new Set(ZONES.map((zone) => zone.code));
  const completedZones = Array.isArray(raw?.completedZones)
    ? [
        ...new Set(
          raw.completedZones.filter(
            (zone): zone is string => typeof zone === 'string' && validZoneCodes.has(zone),
          ),
        ),
      ]
    : [];
  return {
    version: 2,
    name,
    fighter,
    bestScore: toCount(raw?.bestScore),
    bestTimeMs: typeof bestTime === 'number' && Number.isFinite(bestTime) && bestTime > 0 ? bestTime : null,
    totalCrystals: toCount(raw?.totalCrystals),
    completedZones,
    crystals,
    upgrades: sanitizeLevels(raw?.upgrades ?? emptyLevels()),
    lastPlayedAt:
      typeof raw?.lastPlayedAt === 'number' && Number.isFinite(raw.lastPlayedAt)
        ? raw.lastPlayedAt
        : Date.now(),
  };
}

export function createProfile(name: string, fighter: FighterKind): ExplorationProfile {
  return normalizeProfile(null, normalizeProfileName(name), fighter);
}

type RawProfile = Partial<Omit<ExplorationProfile, 'version'>> & { version?: number };

export function loadProfile(name: string, fighter?: FighterKind): ExplorationProfile {
  const normalized = normalizeProfileName(name);
  const saved =
    readJson<RawProfile>(profileKey(normalized)) ?? readJson<RawProfile>(profileKeyV1(normalized));
  if (!saved || (saved.version !== 1 && saved.version !== 2) || typeof saved.name !== 'string') {
    return createProfile(normalized, fighter ?? 'VOLT');
  }
  const savedFighter = saved.fighter === 'TITAN' ? 'TITAN' : saved.fighter === 'VOLT' ? 'VOLT' : null;
  return normalizeProfile(saved, normalized, fighter ?? savedFighter ?? 'VOLT');
}

export function saveProfile(profile: ExplorationProfile): void {
  const normalizedName = normalizeProfileName(profile.name);
  const normalized = {
    ...normalizeProfile(profile, normalizedName, profile.fighter),
    lastPlayedAt: Date.now(),
  };
  writeJson(profileKey(normalized.name), normalized);
  try {
    window.localStorage.setItem(LAST_PROFILE_KEY, normalized.name);
  } catch {
    // 当前流程不依赖“最近玩家”记忆。
  }
}

/** 消耗库存晶块购买一级属性升级，并立即写入存档。 */
export function purchaseUpgrade(profile: ExplorationProfile, id: UpgradeId): PurchaseResult {
  const track = UPGRADE_TRACKS[id];
  const level = profile.upgrades[id];
  const cost = upgradeCost(id, level);
  if (cost === null) return { ok: false, reason: 'MAX', profile };
  if (profile.crystals[track.crystal] < cost) return { ok: false, reason: 'COST', profile };

  const next: ExplorationProfile = {
    ...profile,
    crystals: { ...profile.crystals, [track.crystal]: profile.crystals[track.crystal] - cost },
    upgrades: { ...profile.upgrades, [id]: level + 1 },
  };
  saveProfile(next);
  return { ok: true, profile: next };
}

export function loadLastProfileName(): string {
  try {
    return normalizeProfileName(window.localStorage.getItem(LAST_PROFILE_KEY) ?? 'PLAYER 01');
  } catch {
    return 'PLAYER 01';
  }
}

export function loadRun(name: string): ExplorationRun | null {
  const saved = readJson<unknown>(runKey(name));
  if (!saved || typeof saved !== 'object') return null;
  const source = saved as Record<string, unknown>;
  if (source.version !== 1) return null;
  return normalizeRun(source);
}

export function saveRun(name: string, run: ExplorationRun): void {
  writeJson(runKey(name), normalizeRun(run as unknown as Record<string, unknown>));
}

export function clearRun(name: string): void {
  try {
    window.localStorage.removeItem(runKey(name));
  } catch {
    // 清空失败只影响下次是否继续，不影响本次结算。
  }
}

export function createRun(): ExplorationRun {
  return {
    version: 1,
    zoneIndex: 0,
    resumeX: 190,
    elapsedMs: 0,
    zoneElapsedMs: 0,
    collectedIds: [],
    solvedPuzzles: [],
    skippedZones: [],
    crystals: emptyCrystals(),
    hiddenAreaFound: false,
    phaseInverted: false,
    scoreEvents: 0,
  };
}

const VALID_SOLVED_PUZZLES = new Set([
  'entry-power',
  'energy-circuit',
  'phase-core',
  'mechanical-vault',
  'core-calibration',
]);
const VALID_SKIP_CODES: ReadonlySet<string> = new Set(ZONES.map((zone) => zone.code));
const MAX_RUN_MS = 7 * 24 * 60 * 60 * 1000;

function finiteCount(value: unknown, fallback: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(0, Math.floor(value)))
    : fallback;
}

/**
 * 续关存档完整性检查。
 * 未知晶块、非法谜题/跳区、重复项和前后不一致的晶块计数都会被收敛，
 * 因此损坏或旧版本的 localStorage 数据不会让关卡创建过程崩溃。
 */
function normalizeRun(source: Record<string, unknown>): ExplorationRun {
  const zoneIndex = finiteCount(source.zoneIndex, 0, ZONES.length - 1);

  const collectedIds: string[] = [];
  if (Array.isArray(source.collectedIds)) {
    for (const value of source.collectedIds) {
      if (
        typeof value === 'string' &&
        EXPLORATION_CRYSTAL_BY_ID.has(value) &&
        !collectedIds.includes(value)
      ) {
        collectedIds.push(value);
      }
    }
  }

  // 晶块数量由已收集 ID 推导，避免人为篡改计数造成库存不一致。
  const crystals = emptyCrystals();
  for (const id of collectedIds) {
    const crystal = EXPLORATION_CRYSTAL_BY_ID.get(id);
    if (crystal) crystals[crystal.kind] += 1;
  }

  const solvedPuzzles: string[] = [];
  if (Array.isArray(source.solvedPuzzles)) {
    for (const value of source.solvedPuzzles) {
      if (
        typeof value === 'string' &&
        VALID_SOLVED_PUZZLES.has(value) &&
        !solvedPuzzles.includes(value)
      ) {
        solvedPuzzles.push(value);
      }
    }
  }
  // 已取得相位核心等价于完成相位谜题，修复中途退出可能留下的不一致状态。
  if (collectedIds.includes('phase-core') && !solvedPuzzles.includes('phase-core')) {
    solvedPuzzles.push('phase-core');
  }

  const skippedZones: string[] = [];
  if (Array.isArray(source.skippedZones)) {
    for (const value of source.skippedZones) {
      if (
        typeof value === 'string' &&
        VALID_SKIP_CODES.has(value) &&
        !skippedZones.includes(value)
      ) {
        skippedZones.push(value);
      }
    }
  }

  return {
    version: 1,
    zoneIndex,
    resumeX: finiteCount(source.resumeX, 190, EXPLORATION_TUNING.worldWidth),
    elapsedMs: finiteCount(source.elapsedMs, 0, MAX_RUN_MS),
    zoneElapsedMs: finiteCount(source.zoneElapsedMs, 0, MAX_RUN_MS),
    collectedIds,
    solvedPuzzles,
    skippedZones,
    crystals,
    hiddenAreaFound: collectedIds.includes('energy-hidden'),
    phaseInverted: source.phaseInverted === true,
    scoreEvents: 0,
  };
}

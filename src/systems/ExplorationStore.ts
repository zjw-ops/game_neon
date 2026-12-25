import type { FighterKind } from '@shared/balance';
import { ZONES, type CrystalKind } from '@/config/exploration.config';
import { emptyLevels, type UpgradeLevels } from '@shared/progression';

/**
 * 探索档案只保存成绩记录与角色偏好，不保存任何可继承的晶块库存或升级等级。
 * 升级只属于当前这一局（ExplorationRun.upgrades），新开一局即清空。
 */
export interface ExplorationProfile {
  version: 3;
  name: string;
  fighter: FighterKind;
  bestScore: number;
  bestTimeMs: number | null;
  /** 累计拾取晶块数量（仅成就记录，不是可消费库存） */
  totalCrystals: number;
  completedZones: string[];
  lastPlayedAt: number;
}

export interface ExplorationRun {
  version: 2;
  zoneIndex: number;
  resumeX: number;
  elapsedMs: number;
  zoneElapsedMs: number;
  collectedIds: string[];
  solvedPuzzles: string[];
  skippedZones: string[];
  crystals: Record<CrystalKind, number>;
  /** 本局拾取晶块时选择的强化，只在本局有效 */
  upgrades: UpgradeLevels;
  hiddenAreaFound: boolean;
  phaseInverted: boolean;
  scoreEvents: number;
}

const PROFILE_PREFIX = 'neon-rush:profile:v2:';
const PROFILE_PREFIX_V1 = 'neon-rush:profile:v1:';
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

type RawProfile = Partial<Omit<ExplorationProfile, 'version'>> & { version?: number };

/**
 * 档案完整性检查：把读到的任意数据收敛成合法档案。
 * 旧版档案里的永久晶块库存与升级等级会被丢弃，只保留成绩记录与角色偏好。
 */
function normalizeProfile(raw: RawProfile | null, name: string, fighter: FighterKind): ExplorationProfile {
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
    version: 3,
    name,
    fighter,
    bestScore: toCount(raw?.bestScore),
    bestTimeMs: typeof bestTime === 'number' && Number.isFinite(bestTime) && bestTime > 0 ? bestTime : null,
    totalCrystals: toCount(raw?.totalCrystals),
    completedZones,
    lastPlayedAt:
      typeof raw?.lastPlayedAt === 'number' && Number.isFinite(raw.lastPlayedAt)
        ? raw.lastPlayedAt
        : Date.now(),
  };
}

export function createProfile(name: string, fighter: FighterKind): ExplorationProfile {
  return normalizeProfile(null, normalizeProfileName(name), fighter);
}

export function loadProfile(name: string, fighter?: FighterKind): ExplorationProfile {
  const normalized = normalizeProfileName(name);
  const saved =
    readJson<RawProfile>(profileKey(normalized)) ?? readJson<RawProfile>(profileKeyV1(normalized));
  if (!saved || typeof saved.version !== 'number' || typeof saved.name !== 'string') {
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

export function loadLastProfileName(): string {
  try {
    return normalizeProfileName(window.localStorage.getItem(LAST_PROFILE_KEY) ?? 'PLAYER 01');
  } catch {
    return 'PLAYER 01';
  }
}

export function createRun(): ExplorationRun {
  return {
    version: 2,
    zoneIndex: 0,
    resumeX: 190,
    elapsedMs: 0,
    zoneElapsedMs: 0,
    collectedIds: [],
    solvedPuzzles: [],
    skippedZones: [],
    crystals: emptyCrystals(),
    upgrades: emptyLevels(),
    hiddenAreaFound: false,
    phaseInverted: false,
    scoreEvents: 0,
  };
}

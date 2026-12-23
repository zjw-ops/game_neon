import type { CrystalPouch, ExplorationReport } from '@shared/protocol';
import {
  UPGRADE_TRACKS,
  emptyLevels,
  upgradeCost,
  type UpgradeId,
  type UpgradeLevels,
} from '@shared/progression';

/**
 * FULL MATCH 客户端会话状态（README 2.1C）。
 * 本场探索奖励与临时强化只属于当前比赛，绝不写入玩家的永久档案。
 */
export interface FullMatchSession {
  report: ExplorationReport | null;
  /** 尚未花费的比赛晶块 */
  remaining: CrystalPouch;
  /** 本场临时强化等级（与永久成长分开存储） */
  tempLevels: UpgradeLevels;
  /** 本场探索报告是否已上报服务器 */
  submitted: boolean;
}

export type TempPurchaseResult =
  | { ok: true; cost: number }
  | { ok: false; reason: 'MAX' | 'COST' | 'NO_REPORT'; cost?: number };

function emptyPouch(): CrystalPouch {
  return { BLUE: 0, PURPLE: 0, GOLD: 0 };
}

function createSession(): FullMatchSession {
  return { report: null, remaining: emptyPouch(), tempLevels: emptyLevels(), submitted: false };
}

let session: FullMatchSession = createSession();

export function getFullMatchSession(): FullMatchSession {
  return session;
}

/** 新连接 / 重新开始完整比赛时清空会话 */
export function resetFullMatchSession(): void {
  session = createSession();
}

/** 探索关卡完成：记录本场探索结果，并把收集到的晶块作为比赛奖励 */
export function setFullMatchReport(report: ExplorationReport): void {
  session = {
    report,
    remaining: { ...report.crystals },
    tempLevels: emptyLevels(),
    submitted: false,
  };
}

/** 服务器已有本场探索结果但本地会话为空时（例如重连后同步）恢复状态 */
export function syncFullMatchReport(report: ExplorationReport): void {
  if (session.report) return;
  session = {
    report,
    remaining: { ...report.crystals },
    tempLevels: emptyLevels(),
    submitted: true,
  };
}

export function markReportSubmitted(): void {
  session.submitted = true;
}

/** 结算界面「返回角色选择 / 重新准备」：保留探索结果，清空临时强化并返还比赛晶块 */
export function resetFullMatchPrep(): void {
  session.tempLevels = emptyLevels();
  session.remaining = session.report ? { ...session.report.crystals } : emptyPouch();
}

/** 消耗比赛晶块购买一级临时强化（等级上限与永久成长共用） */
export function purchaseTempUpgrade(id: UpgradeId, permanent: UpgradeLevels): TempPurchaseResult {
  if (!session.report) return { ok: false, reason: 'NO_REPORT' };
  const track = UPGRADE_TRACKS[id];
  const current = permanent[id] + session.tempLevels[id];
  const cost = upgradeCost(id, current);
  if (cost === null) return { ok: false, reason: 'MAX' };
  if (session.remaining[track.crystal] < cost) return { ok: false, reason: 'COST', cost };

  session.remaining = { ...session.remaining, [track.crystal]: session.remaining[track.crystal] - cost };
  session.tempLevels = { ...session.tempLevels, [id]: session.tempLevels[id] + 1 };
  return { ok: true, cost };
}

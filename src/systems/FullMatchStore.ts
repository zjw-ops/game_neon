import type { ExplorationReport } from '@shared/protocol';
import { emptyLevels, sanitizeLevels, type UpgradeLevels } from '@shared/progression';

/**
 * FULL MATCH 客户端会话状态。
 * 本场探索结果与探索中拾取晶块选择的强化只属于当前比赛，不写入任何永久档案。
 */
export interface FullMatchSession {
  report: ExplorationReport | null;
  /** 本场探索中获得的强化等级（带入接下来的战斗） */
  tempLevels: UpgradeLevels;
  /** 本场探索报告是否已上报服务器 */
  submitted: boolean;
}

function createSession(): FullMatchSession {
  return { report: null, tempLevels: emptyLevels(), submitted: false };
}

let session: FullMatchSession = createSession();

export function getFullMatchSession(): FullMatchSession {
  return session;
}

/** 新连接 / 重新开始完整比赛时清空会话 */
export function resetFullMatchSession(): void {
  session = createSession();
}

/** 探索关卡完成：记录本场探索结果与已选择的强化 */
export function setFullMatchReport(report: ExplorationReport, levels: UpgradeLevels): void {
  session = {
    report,
    tempLevels: sanitizeLevels(levels),
    submitted: false,
  };
}

/** 服务器已有本场探索结果但本地会话为空时（例如重新进入页面）恢复状态 */
export function syncFullMatchReport(report: ExplorationReport, levels: UpgradeLevels): void {
  if (session.report) return;
  session = {
    report,
    tempLevels: sanitizeLevels(levels),
    submitted: true,
  };
}

export function markReportSubmitted(): void {
  session.submitted = true;
}

/** 结算界面返回整备：保留本场探索结果与强化；新一局探索会重新生成强化 */
export function resetFullMatchPrep(): void {
  session.submitted = session.report !== null;
}

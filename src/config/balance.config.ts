/**
 * 战斗数值配置入口。
 * 真正的数值定义放在 shared/balance.ts —— 服务器与客户端必须共用同一份，
 * 这里只做再导出，方便游戏内代码统一从 @/config 引入。
 */

export {
  ARENA,
  COUNTDOWN_TIME,
  FIGHTER_LABEL,
  FIGHTER_STATS,
  ROUND_TIME,
  TICK_RATE,
  type FighterKind,
  type FighterStats,
} from '@shared/balance';

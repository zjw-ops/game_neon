/**
 * art.md 色彩体系（§2）与美术垂直切片常量。
 * 新素材必须使用这里的色值，不再使用 utils/textures.ts 里的占位色。
 */
export const ART = {
  // 基础环境色
  spaceBlack: 0x10151e,
  industrialDark: 0x202b38,
  steelBlueGray: 0x39485a,
  deepNavy: 0x111d30,
  lightGray: 0xaebbcb,
  // 角色与能量色
  voltCyan: 0x00d9ff,
  voltBlue: 0x168bff,
  titanPurple: 0x965bff,
  titanViolet: 0x7138d8,
  energyWhite: 0xf4f7ff,
  // 功能强调色
  rewardGold: 0xf5c451,
  dangerRed: 0xff5d72,
  successGreen: 0x65e6a5,
} as const;

export const ART_CSS = {
  spaceBlack: '#10151E',
  industrialDark: '#202B38',
  steelBlueGray: '#39485A',
  deepNavy: '#111D30',
  lightGray: '#AEBBCB',
  voltCyan: '#00D9FF',
  voltBlue: '#168BFF',
  energyWhite: '#F4F7FF',
  rewardGold: '#F5C451',
  successGreen: '#65E6A5',
} as const;

/** art.md §8：简洁无衬线字体（含中文回退）。 */
export const UI_FONT = "'Segoe UI', 'Microsoft YaHei', 'PingFang SC', 'Helvetica Neue', Arial, sans-serif";

/** 仅数字计时、分数等使用等宽字体，保证对齐。 */
export const MONO_FONT = "'Consolas', 'Cascadia Mono', 'Courier New', monospace";

/** 美术垂直切片（art.md §13 第一阶段验收目标）的运行参数。 */
export const SLICE = {
  tileSize: 64,
  gravity: 1800,
  runSpeed: 330,
  jumpVelocity: -740,
  coyoteMs: 90,
  jumpBufferMs: 110,
  playerBodyWidth: 34,
  playerBodyHeight: 96,
  hpMax: 10,
} as const;

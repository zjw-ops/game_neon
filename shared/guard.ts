import type { FighterStats } from './balance';

export interface GuardShield {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
  facing: 1 | -1;
}

/** 返回以圆弧朝前的半椭圆，盾牌绘制与格挡判定共用其展开过程。 */
export function guardShieldOf(
  x: number, y: number, facing: 1 | -1, stateTime: number, stats: FighterStats, scale = 1,
): GuardShield {
  const unfold = 1 - (1 - Math.min(1, Math.max(0, stateTime / 0.09))) ** 3;
  const size = (0.74 + 0.26 * unfold) * scale;
  return {
    x: x + (stats.guard.offsetX + 9 * (1 - unfold)) * scale * facing,
    y: y + (stats.guard.offsetY + 16 * (1 - unfold)) * scale,
    radiusX: stats.guard.radiusX * size,
    radiusY: stats.guard.radiusY * size,
    facing,
  };
}

export function shieldContact(
  box: { x: number; y: number; w: number; h: number }, shield: GuardShield,
): { x: number; y: number } | null {
  const nearX = shield.facing === 1 ? box.x - shield.x : shield.x - (box.x + box.w);
  const farX = nearX + box.w;
  if (farX <= 0) return null;
  const dy = Math.max(box.y - shield.y, Math.min(0, box.y + box.h - shield.y));
  const dx = Math.max(0, nearX);
  const heightRatio = dy / shield.radiusY;
  if ((dx / shield.radiusX) ** 2 + heightRatio ** 2 >= 1) return null;
  const rimX = shield.radiusX * Math.sqrt(1 - heightRatio ** 2);
  return { x: shield.x + rimX * shield.facing, y: shield.y + dy };
}

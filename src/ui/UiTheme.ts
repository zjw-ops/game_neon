import Phaser from 'phaser';
import { ART, UI_FONT, MONO_FONT } from '@/config/art.config';
import { RENDER_SCALE } from '@/systems/RenderResolution';

export { UI_FONT, MONO_FONT };

/**
 * Minimal Futuristic Interface（art.md §8）：
 * 深色面板、细线框与阶梯切角。
 */
export interface PanelOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 左侧强调条颜色（不传则不画） */
  accent?: number;
  cut?: number;
  alpha?: number;
  fill?: number;
  borderAlpha?: number;
}

/** 在指定 Graphics 上画一块阶梯切角面板。 */
export function drawChamferPanel(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  options: Partial<Pick<PanelOptions, 'accent' | 'cut' | 'alpha' | 'fill' | 'borderAlpha'>> = {},
): void {
  const step = Math.max(0, Math.floor(Math.min(options.cut ?? 12, w / 3, h / 3) / 3));
  const r = x + w;
  const b = y + h;
  const pts = [
    { x, y }, { x: r - step * 3, y }, { x: r - step * 3, y: y + step },
    { x: r - step * 2, y: y + step }, { x: r - step * 2, y: y + step * 2 },
    { x: r - step, y: y + step * 2 }, { x: r - step, y: y + step * 3 },
    { x: r, y: y + step * 3 }, { x: r, y: b }, { x: x + step * 3, y: b },
    { x: x + step * 3, y: b - step }, { x: x + step * 2, y: b - step },
    { x: x + step * 2, y: b - step * 2 }, { x: x + step, y: b - step * 2 },
    { x: x + step, y: b - step * 3 }, { x, y: b - step * 3 },
  ];
  const fill = options.fill ?? ART.spaceBlack;
  const alpha = options.alpha ?? 0.88;
  g.fillStyle(fill, alpha);
  if (step > 0) g.fillPoints(pts, true);
  else g.fillRect(x, y, w, h);
  g.lineStyle(1, ART.steelBlueGray, options.borderAlpha ?? 0.85);
  if (step > 0) g.strokePoints(pts, true, true);
  else g.strokeRect(x, y, w, h);
  if (options.accent !== undefined) {
    g.fillStyle(options.accent, 0.95);
    g.fillRect(x, y + 4, 3, Math.max(0, h - step * 3 - 8));
  }
}

/** 创建独立容器面板：root 原点在左上角 (x, y) */
export function createPanel(scene: Phaser.Scene, options: PanelOptions, parent?: Phaser.GameObjects.Container): Phaser.GameObjects.Container {
  const root = scene.add.container(options.x, options.y);
  const g = scene.add.graphics();
  drawChamferPanel(g, 0, 0, options.w, options.h, options);
  root.add(g);
  parent?.add(root);
  return root;
}

export function textStyle(size: number, color = '#F4F7FF', bold = false): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: UI_FONT,
    fontSize: `${size}px`,
    fontStyle: bold ? 'bold' : 'normal',
    color,
    resolution: RENDER_SCALE,
  };
}

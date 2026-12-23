import Phaser from 'phaser';
import { ART, UI_FONT, MONO_FONT } from '@/config/art.config';

export { UI_FONT, MONO_FONT };

/**
 * Minimal Futuristic Interface（art.md §8）：
 * 深色面板、1px 细线框、切角几何、少量强调色条，禁止每个按钮都发光。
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

export function panelPolygon(x: number, y: number, w: number, h: number, cut: number): Phaser.Math.Vector2[] {
  const c = Math.max(0, Math.min(cut, w / 3, h / 3));
  return [
    new Phaser.Math.Vector2(x, y),
    new Phaser.Math.Vector2(x + w - c, y),
    new Phaser.Math.Vector2(x + w, y + c),
    new Phaser.Math.Vector2(x + w, y + h),
    new Phaser.Math.Vector2(x + c, y + h),
    new Phaser.Math.Vector2(x, y + h - c),
  ];
}

/** 在指定 Graphics 上画一块切角面板（相对坐标传入即可，返回坐标不变） */
export function drawChamferPanel(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  options: Partial<Pick<PanelOptions, 'accent' | 'cut' | 'alpha' | 'fill' | 'borderAlpha'>> = {},
): void {
  const cut = options.cut ?? 10;
  const pts = panelPolygon(x, y, w, h, cut);
  const fill = options.fill ?? ART.spaceBlack;
  const alpha = options.alpha ?? 0.88;
  g.fillStyle(fill, alpha);
  g.fillPoints(pts, true);
  g.lineStyle(1, ART.steelBlueGray, options.borderAlpha ?? 0.85);
  g.strokePoints(pts, true, true);
  if (options.accent !== undefined) {
    g.fillStyle(options.accent, 0.95);
    g.fillRect(x, y + cut * 0.4, 3, h - cut * 0.8 - cut * 0.4);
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
  };
}

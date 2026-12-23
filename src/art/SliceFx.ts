import Phaser from 'phaser';
import { ART } from '@/config/art.config';

/**
 * 全程序化特效（art.md §7）：
 * 几何碎片 + 白色核心 + 方向性线条，不使用贴图素材，也不使用随机粒子系统。
 */

const ADD = Phaser.BlendModes.ADD;

/** 在 Graphics 上绘制一条带厚度的月牙弧（剑气 / 刀光）。 */
function fillCrescent(
  g: Phaser.GameObjects.Graphics,
  radius: number,
  thickness: number,
  start: number,
  end: number,
  color: number,
  alpha: number,
  segments = 20,
): void {
  const outer: Phaser.Math.Vector2[] = [];
  const inner: Phaser.Math.Vector2[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = start + (end - start) * t;
    const half = (thickness * Math.pow(Math.sin(Math.PI * t), 0.75)) / 2;
    outer.push(new Phaser.Math.Vector2(Math.cos(a) * (radius + half), Math.sin(a) * (radius + half)));
    inner.push(new Phaser.Math.Vector2(Math.cos(a) * (radius - half), Math.sin(a) * (radius - half)));
  }
  g.fillStyle(color, alpha);
  g.fillPoints([...outer, ...inner.reverse()], true);
}

/** 单次斩击的刀光：外层蓝色光晕 + 青色主体 + 白色核心 + 方向性速度线。 */
export function spawnSlash(scene: Phaser.Scene, x: number, y: number, facing: number, heavy: boolean): void {
  const radius = heavy ? 104 : 78;
  const thickness = heavy ? 34 : 24;
  const start = heavy ? -1.55 : -1.35;
  const end = heavy ? 1.05 : 0.8;

  const g = scene.add.graphics().setPosition(x, y).setDepth(12).setBlendMode(ADD);
  fillCrescent(g, radius + 2, thickness + 16, start, end, ART.voltBlue, 0.35);
  fillCrescent(g, radius, thickness, start, end, ART.voltCyan, 0.95);
  fillCrescent(g, radius + thickness * 0.16, thickness * 0.36, start + 0.08, end - 0.08, ART.energyWhite, 0.95);

  // 方向性线条：沿挥砍切线方向的细长线条
  const lines = heavy ? 5 : 3;
  for (let i = 0; i < lines; i++) {
    const t = 0.25 + (i / Math.max(1, lines - 1)) * 0.62;
    const a = start + (end - start) * t;
    const r0 = radius + thickness * 0.35;
    const r1 = radius + thickness * 0.35 + (heavy ? 26 : 16);
    g.lineStyle(2, ART.energyWhite, 0.75);
    g.lineBetween(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1);
  }

  g.setScale(facing, 1);
  scene.tweens.add({
    targets: g,
    alpha: 0,
    scaleX: facing * 1.14,
    scaleY: 1.14,
    duration: heavy ? 260 : 170,
    ease: 'Cubic.Out',
    onComplete: () => g.destroy(),
  });

  // 几何火花：小菱形沿挥砍外缘飞出
  const sparks = heavy ? 5 : 3;
  for (let i = 0; i < sparks; i++) {
    const t = 0.55 + (i / sparks) * 0.42;
    const a = start + (end - start) * t;
    const spark = scene.add.graphics().setPosition(x, y).setDepth(13).setBlendMode(ADD);
    const s = heavy ? 5 : 4;
    spark.fillStyle(ART.energyWhite, 0.95);
    spark.fillPoints(
      [
        new Phaser.Math.Vector2(0, -s),
        new Phaser.Math.Vector2(s, 0),
        new Phaser.Math.Vector2(0, s),
        new Phaser.Math.Vector2(-s, 0),
      ],
      true,
    );
    const tx = x + Math.cos(a) * (radius + 34) * facing;
    const ty = y + Math.sin(a) * (radius + 34);
    scene.tweens.add({
      targets: spark,
      x: tx,
      y: ty,
      alpha: 0,
      scale: 0.2,
      duration: heavy ? 280 : 200,
      ease: 'Cubic.Out',
      onComplete: () => spark.destroy(),
    });
  }
}

/** 重斩释放的剑气波：月牙形能量向前飞行并淡出。 */
export function spawnSwordWave(scene: Phaser.Scene, x: number, y: number, facing: number): void {
  const g = scene.add.graphics().setPosition(x, y).setDepth(11).setBlendMode(ADD);
  const radius = 54;
  const thickness = 22;
  const start = -1.02;
  const end = 1.02;
  const offsetX = -20;

  const build = (r: number, th: number, color: number, alpha: number, ox: number): void => {
    const outer: Phaser.Math.Vector2[] = [];
    const inner: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const a = start + (end - start) * t;
      const half = (th * Math.pow(Math.sin(Math.PI * t), 0.7)) / 2;
      outer.push(new Phaser.Math.Vector2(ox + Math.cos(a) * (r + half), Math.sin(a) * (r + half)));
      inner.push(new Phaser.Math.Vector2(ox + Math.cos(a) * (r - half), Math.sin(a) * (r - half)));
    }
    g.fillStyle(color, alpha);
    g.fillPoints([...outer, ...inner.reverse()], true);
  };

  build(radius + 2, thickness + 16, ART.voltBlue, 0.35, offsetX);
  build(radius, thickness, ART.voltCyan, 0.95, offsetX);
  build(radius + 3, thickness * 0.34, ART.energyWhite, 0.95, offsetX);

  // 尾迹线条：向后的方向性线条
  for (let i = -1; i <= 1; i++) {
    const y0 = i * 18;
    g.lineStyle(2, ART.voltCyan, 0.55);
    g.lineBetween(offsetX - 6, y0, offsetX - 34 - Math.abs(i) * 6, y0);
  }

  g.setScale(facing, 1);
  scene.tweens.add({
    targets: g,
    x: x + facing * 380,
    alpha: { from: 1, to: 0 },
    scaleX: facing * 1.18,
    scaleY: 1.18,
    duration: 430,
    ease: 'Cubic.Out',
    onComplete: () => g.destroy(),
  });
}

/** 晶块收集特效（art.md §7.3）：高亮 → 几何碎片向中心聚集 → 环形能量反馈 → 白色核心。 */
export function spawnCrystalPickup(scene: Phaser.Scene, x: number, y: number): void {
  // 1) 几何碎片向中心聚集
  const count = 6;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.35;
    const dist = 42;
    const g = scene.add
      .graphics()
      .setPosition(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist)
      .setDepth(12)
      .setBlendMode(ADD);
    const long = i % 2 === 0 ? 9 : 7;
    const short = 2.2;
    g.fillStyle(i % 2 === 0 ? ART.voltCyan : ART.voltBlue, 0.95);
    g.fillPoints(
      [
        new Phaser.Math.Vector2(long, 0),
        new Phaser.Math.Vector2(0, -short),
        new Phaser.Math.Vector2(-long * 0.5, 0),
        new Phaser.Math.Vector2(0, short),
      ],
      true,
    );
    g.fillStyle(ART.energyWhite, 0.95);
    g.fillPoints(
      [
        new Phaser.Math.Vector2(long * 0.7, 0),
        new Phaser.Math.Vector2(0, -short * 0.45),
        new Phaser.Math.Vector2(-long * 0.2, 0),
        new Phaser.Math.Vector2(0, short * 0.45),
      ],
      true,
    );
    g.setRotation(angle + Math.PI);
    scene.tweens.add({
      targets: g,
      x,
      y,
      alpha: 0,
      scale: 0.4,
      duration: 240,
      ease: 'Cubic.In',
      onComplete: () => g.destroy(),
    });
  }

  // 2) 环形能量反馈：细线圆环 + 外层淡环
  const ring = scene.add.graphics().setPosition(x, y).setDepth(11).setBlendMode(ADD).setScale(0.3);
  ring.lineStyle(2.5, ART.voltCyan, 0.95);
  ring.strokeCircle(0, 0, 44);
  ring.lineStyle(1, ART.energyWhite, 0.8);
  ring.strokeCircle(0, 0, 37);
  scene.tweens.add({
    targets: ring,
    scale: 1.25,
    alpha: 0,
    duration: 340,
    ease: 'Cubic.Out',
    onComplete: () => ring.destroy(),
  });

  // 3) 白色核心：菱形闪光
  const core = scene.add.graphics().setPosition(x, y).setDepth(13).setBlendMode(ADD);
  core.fillStyle(ART.voltCyan, 0.55);
  core.fillPoints(
    [
      new Phaser.Math.Vector2(0, -22),
      new Phaser.Math.Vector2(16, 0),
      new Phaser.Math.Vector2(0, 22),
      new Phaser.Math.Vector2(-16, 0),
    ],
    true,
  );
  core.fillStyle(ART.energyWhite, 0.95);
  core.fillPoints(
    [
      new Phaser.Math.Vector2(0, -13),
      new Phaser.Math.Vector2(8, 0),
      new Phaser.Math.Vector2(0, 13),
      new Phaser.Math.Vector2(-8, 0),
    ],
    true,
  );
  scene.tweens.add({
    targets: core,
    scale: 1.6,
    alpha: 0,
    duration: 240,
    ease: 'Quad.Out',
    onComplete: () => core.destroy(),
  });
}

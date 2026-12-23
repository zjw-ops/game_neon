import Phaser from 'phaser';
import { ART } from '@/config/art.config';

/** 程序化实验室装饰物（不使用贴图素材），与角色保持同一套几何矢量风格。 */

type Pt = [number, number];
const V = (x: number, y: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(x, y);

function poly(g: Phaser.GameObjects.Graphics, color: number, alpha: number, pts: Pt[]): void {
  g.fillStyle(color, alpha);
  g.fillPoints(pts.map((p) => V(p[0], p[1])), true);
}

const DARK = 0x18222f;
const DARKER = 0x101821;
const STEEL = ART.steelBlueGray;
const STEEL_L = 0x5c7189;

function makePart(scene: Phaser.Scene, x: number, y: number, draw: (g: Phaser.GameObjects.Graphics) => void): Phaser.GameObjects.Container {
  const container = scene.add.container(x, y);
  const g = scene.add.graphics();
  draw(g);
  container.add(g);
  return container;
}

/** 能量储罐：底座 + 玻璃舱 + 能量液 + 脉动光晕。 */
export function createEnergyTank(scene: Phaser.Scene, x: number, floorY: number): Phaser.GameObjects.Container {
  const c = makePart(scene, x, floorY, (g) => {
    // 底座
    poly(g, DARKER, 1, [[-36, 0], [-30, -14], [30, -14], [36, 0]]);
    poly(g, STEEL, 1, [[-33, -3], [-28, -13], [28, -13], [33, -3]]);
    g.fillStyle(ART.voltCyan, 0.85);
    g.fillRect(-14, -8, 28, 2);
    // 玻璃舱
    g.fillStyle(ART.voltCyan, 0.1);
    g.fillRoundedRect(-20, -166, 40, 152, 12);
    g.fillStyle(ART.voltBlue, 0.22);
    g.fillRoundedRect(-17, -96, 34, 80, 10);
    g.fillStyle(ART.voltCyan, 0.35);
    g.fillRoundedRect(-17, -64, 34, 48, 10);
    g.fillStyle(ART.energyWhite, 0.22);
    g.fillRoundedRect(-10, -156, 6, 134, 3);
    // 金属框架
    poly(g, STEEL, 1, [[-26, -14], [-18, -14], [-18, -168], [-26, -168]]);
    poly(g, STEEL, 1, [[18, -14], [26, -14], [26, -168], [18, -168]]);
    poly(g, STEEL_L, 0.7, [[-25, -14], [-23, -14], [-23, -168], [-25, -168]]);
    // 顶部与抱箍
    poly(g, DARK, 1, [[-30, -166], [30, -166], [22, -186], [-22, -186]]);
    poly(g, STEEL, 1, [[-27, -170], [27, -170], [21, -184], [-21, -184]]);
    g.fillStyle(ART.voltCyan, 0.9);
    g.fillRect(-8, -180, 16, 2.5);
    for (const y of [-132, -58]) {
      g.fillStyle(DARK, 1);
      g.fillRect(-22, y, 44, 7);
      g.fillStyle(STEEL_L, 0.8);
      g.fillRect(-22, y, 44, 1.5);
    }
    // 侧面管线
    poly(g, DARK, 1, [[-36, -40], [-26, -40], [-26, -28], [-36, -28]]);
    poly(g, DARK, 1, [[26, -40], [36, -40], [36, -28], [26, -28]]);
  });

  const glow = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  glow.fillStyle(ART.voltCyan, 0.32);
  glow.fillEllipse(0, -70, 30, 70);
  glow.fillStyle(ART.energyWhite, 0.22);
  glow.fillEllipse(0, -52, 14, 40);
  c.add(glow);
  scene.tweens.add({
    targets: glow,
    alpha: { from: 0.45, to: 1 },
    duration: 1600,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  return c.setDepth(3);
}

/** 能源核心：大型八边形机座 + 旋转环 + 脉动核心。 */
export function createEnergyCore(scene: Phaser.Scene, x: number, floorY: number): Phaser.GameObjects.Container {
  const c = makePart(scene, x, floorY, (g) => {
    // 底座
    poly(g, DARKER, 1, [[-128, 0], [-114, -30], [114, -30], [128, 0]]);
    poly(g, DARK, 1, [[-118, -6], [-108, -26], [108, -26], [118, -6]]);
    poly(g, STEEL, 1, [[-96, -26], [96, -26], [90, -36], [-90, -36]]);
    g.fillStyle(ART.voltCyan, 0.8);
    g.fillRect(-30, -33, 60, 2.5);
    // 两侧导管
    for (const dir of [-1, 1]) {
      poly(g, DARK, 1, [[dir * 86, -78], [dir * 150, -78], [dir * 150, -58], [dir * 86, -58]]);
      poly(g, STEEL, 1, [[dir * 86, -76], [dir * 150, -76], [dir * 150, -66], [dir * 86, -66]]);
      g.fillStyle(STEEL_L, 0.6);
      g.fillRect(Math.min(dir * 86, dir * 150), -75, 64, 1.5);
      g.fillStyle(ART.voltCyan, 0.8);
      g.fillRect(dir > 0 ? 140 : -148, -72, 8, 4);
    }
    // 八边形外壳
    const outer: Pt[] = [[-100, -116], [-78, -168], [-40, -194], [40, -194], [78, -168], [100, -116], [78, -64], [40, -38], [-40, -38], [-78, -64]];
    poly(g, DARKER, 1, outer.map(([px, py]) => [px * 1.04, py - 2]));
    poly(g, DARK, 1, outer);
    // 外壳高光切面
    poly(g, STEEL, 0.55, [[-78, -168], [-40, -194], [40, -194], [20, -176], [-52, -152]]);
    poly(g, STEEL, 0.35, [[-100, -116], [-78, -168], [-56, -152], [-78, -108]]);
    // 环
    g.fillStyle(STEEL, 1);
    g.fillCircle(0, -116, 64);
    g.fillStyle(0x253242, 1);
    g.fillCircle(0, -116, 58);
    g.lineStyle(3, STEEL_L, 0.7);
    g.strokeCircle(0, -116, 54);
    g.fillStyle(DARKER, 1);
    g.fillCircle(0, -116, 46);
    // 放射卡爪
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const x0 = Math.cos(a) * 46;
      const y0 = Math.sin(a) * 46;
      const x1 = Math.cos(a) * 58;
      const y1 = Math.sin(a) * 58;
      g.lineStyle(6, STEEL, 1);
      g.lineBetween(x0, y0 - 116, x1, y1 - 116);
    }
  });

  // 核心光晕与本体（独立 Graphics 便于脉动）
  const halo = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  halo.fillStyle(ART.voltBlue, 0.28);
  halo.fillCircle(0, -116, 52);
  halo.fillStyle(ART.voltCyan, 0.32);
  halo.fillCircle(0, -116, 34);
  c.add(halo);

  const core = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  core.fillStyle(ART.voltCyan, 1);
  core.fillCircle(0, -116, 24);
  core.fillStyle(ART.energyWhite, 1);
  core.fillCircle(0, -116, 14);
  poly(core, ART.energyWhite, 1, [[0, -140], [10, -116], [0, -92], [-10, -116]]);
  c.add(core);

  scene.tweens.add({
    targets: halo,
    alpha: { from: 0.5, to: 1 },
    scale: { from: 0.94, to: 1.08 },
    duration: 1700,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  scene.tweens.add({
    targets: core,
    alpha: { from: 0.82, to: 1 },
    duration: 900,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  return c.setDepth(3);
}

/** 实验台：金属台面 + 分析仪 + 样本容器。 */
export function createLabBench(scene: Phaser.Scene, x: number, floorY: number): Phaser.GameObjects.Container {
  const c = makePart(scene, x, floorY, (g) => {
    // 桌腿
    poly(g, DARKER, 1, [[-88, 0], [-70, 0], [-62, -76], [-80, -76]]);
    poly(g, DARKER, 1, [[88, 0], [70, 0], [62, -76], [80, -76]]);
    poly(g, STEEL, 0.8, [[-74, -6], [-70, 0], [-74, 0], [-78, -6]]);
    // 横梁
    poly(g, DARK, 1, [[-70, -62], [70, -62], [70, -52], [-70, -52]]);
    g.fillStyle(STEEL, 0.5);
    g.fillRect(-70, -62, 140, 1.5);
    // 台面
    poly(g, DARKER, 1, [[-102, -76], [102, -76], [94, -92], [-94, -92]]);
    poly(g, STEEL, 1, [[-98, -78], [98, -78], [90, -91], [-90, -91]]);
    poly(g, STEEL_L, 0.75, [[-90, -91], [90, -91], [88, -88], [-88, -88]]);
    // 分析仪
    g.fillStyle(DARK, 1);
    g.fillRoundedRect(-48, -118, 52, 27, 4);
    g.fillStyle(STEEL, 1);
    g.fillRoundedRect(-46, -116, 48, 8, 2);
    g.fillStyle(ART.voltCyan, 0.9);
    g.fillRoundedRect(-42, -104, 24, 10, 2);
    g.fillStyle(ART.energyWhite, 0.85);
    g.fillRect(-40, -101, 14, 1.6);
    g.fillStyle(ART.voltCyan, 0.85);
    g.fillCircle(-6, -100, 2);
    g.fillStyle(ART.successGreen, 0.9);
    g.fillCircle(0, -100, 2);
    // 样本容器
    g.fillStyle(STEEL, 1);
    g.fillRoundedRect(22, -104, 16, 12, 2);
    g.fillStyle(ART.voltCyan, 0.75);
    g.fillRoundedRect(25, -116, 10, 14, 3);
    g.fillStyle(ART.energyWhite, 0.75);
    g.fillRect(27, -113, 2.5, 8);
    // 小设备
    g.fillStyle(DARK, 1);
    g.fillRoundedRect(52, -104, 24, 13, 3);
    g.fillStyle(ART.voltCyan, 0.8);
    g.fillRect(56, -100, 12, 2);
    g.fillStyle(ART.lightGray, 0.6);
    g.fillRect(56, -96, 16, 1.5);
  });
  return c.setDepth(3);
}

/** 壁挂控制台：屏幕 + 状态条 + 指示灯。 */
export function createControlPanel(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container {
  const c = makePart(scene, x, y, (g) => {
    g.fillStyle(DARKER, 1);
    g.fillRoundedRect(-50, -38, 100, 76, 7);
    g.fillStyle(DARK, 1);
    g.fillRoundedRect(-47, -35, 94, 70, 5);
    g.fillStyle(STEEL, 0.9);
    g.fillRoundedRect(-45, -33, 90, 6, 3);
    g.fillStyle(0x0d1620, 1);
    g.fillRoundedRect(-40, -24, 80, 42, 3);
    g.fillStyle(ART.voltCyan, 0.16);
    g.fillRoundedRect(-38, -22, 76, 38, 2);
    // 屏幕图形
    g.fillStyle(ART.voltCyan, 0.85);
    g.fillRect(-32, -16, 26, 3);
    g.fillRect(-32, -10, 40, 2);
    g.fillStyle(ART.voltCyan, 0.55);
    g.fillRect(-32, -4, 18, 2);
    for (let i = 0; i < 5; i++) {
      g.fillStyle(i < 3 ? ART.voltCyan : ART.steelBlueGray, i < 3 ? 0.85 : 0.5);
      g.fillRect(14 + i * 5, 6 - i * 4, 3, 4 + i * 4);
    }
    // 指示灯
    g.fillStyle(ART.successGreen, 0.95);
    g.fillCircle(-36, 27, 2.2);
    g.fillStyle(ART.voltCyan, 0.95);
    g.fillCircle(-27, 27, 2.2);
    g.fillStyle(ART.rewardGold, 0.9);
    g.fillCircle(-18, 27, 2.2);
    g.fillStyle(STEEL, 0.7);
    g.fillRect(12, 25, 28, 3);
  });
  return c.setDepth(3);
}

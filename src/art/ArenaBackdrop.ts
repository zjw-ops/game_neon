import { ARENA } from '@shared/balance';
import type { ArenaId } from '@shared/arenas';
import { buildThemedArena } from './ThemedArena';
import Phaser from 'phaser';
import { ART } from '@/config/art.config';

/**
 * NEON CORE 竞技场美术（art.md §8.1：未来能源核心、蓝紫霓虹、深色背景、平坦战斗地面、动态背景灯光）。
 *
 * 分层：
 *  - FAR  深海军蓝天幕 + 远景大厅剪影
 *  - MID  能源核心中央反应炉 + 对称能量输送管道 + 两侧能量立柱
 *  - NEAR 地面金属甲板（左青右紫的克制边缘灯带，无地面光污染）+ 两侧力场边界
 *  中央背景核心亮度集中在上半部，角色脚下与地面区域干净清晰。
 */

type Pt = [number, number];
const V = (x: number, y: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(x, y);
function poly(g: Phaser.GameObjects.Graphics, color: number, alpha: number, pts: Pt[]): void {
  g.fillStyle(color, alpha);
  g.fillPoints(pts.map((p) => V(p[0], p[1])), true);
}
function ringBand(g: Phaser.GameObjects.Graphics, cx: number, cy: number, rOut: number, rIn: number, sides: number, color: number, rot = 0): void {
  const outer: Phaser.Math.Vector2[] = [];
  const inner: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    outer.push(V(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut));
    inner.push(V(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn));
  }
  g.fillStyle(color, 1);
  g.fillPoints(outer, true);
  g.fillStyle(0x101a28, 1);
  g.fillPoints(inner, true);
}

export interface ArenaBackdropHandle {
  update(time: number): void;
  destroy(): void;
}

export function buildArena(scene: Phaser.Scene, id: ArenaId): ArenaBackdropHandle {
  const { width, height, groundY, leftBound, rightBound } = ARENA;
  const backdrop = id === 'core' ? buildNeonCoreArena(scene) : buildThemedArena(scene, id);

  // 两侧能量立柱（NEAR 装饰，位于战斗边界外侧附近）
  const pillars = scene.add.graphics().setDepth(4);
  for (const [px, color] of [[72, ART.voltCyan], [width - 72, ART.titanPurple]] as const) {
    // 基座
    poly(pillars, 0x1b2836, 1, [[px - 42, groundY], [px + 42, groundY], [px + 34, groundY - 46], [px - 34, groundY - 46]]);
    pillars.lineStyle(1.5, 0x465c74, 0.7);
    pillars.strokeRect(px - 26, groundY - 260, 52, 218);
    pillars.fillStyle(0x15202d, 1);
    pillars.fillRect(px - 26, groundY - 260, 52, 218);
    // 内部竖向能量槽（窄而克制）
    pillars.fillStyle(color, 0.22);
    pillars.fillRect(px - 11, groundY - 246, 22, 190);
    pillars.fillStyle(color, 0.75);
    pillars.fillRect(px - 4, groundY - 242, 8, 182);
    // 顶部金属帽
    poly(pillars, 0x2b3a4e, 1, [[px - 32, groundY - 260], [px - 24, groundY - 282], [px + 24, groundY - 282], [px + 32, groundY - 260]]);
    pillars.fillStyle(color, 0.9);
    pillars.fillRect(px - 16, groundY - 278, 32, 3);
  }

  // 地面：复用模块金属地板，左右两侧金属包边 + 克制的能量灯带
  const groundG = scene.add.graphics().setDepth(6);
  const floorBottom = height + 110;
  groundG.fillStyle(0x101822).fillRect(0, groundY, width, floorBottom - groundY);
  if (scene.textures.exists('mod_floor')) {
    scene.add.tileSprite(0, groundY, width, floorBottom - groundY, 'mod_floor').setOrigin(0, 0).setDepth(6);
  }
  groundG.fillStyle(0x6d849c, 0.55);
  groundG.fillRect(0, groundY, width, 2);
  // 地面浅灯带（左青右紫，细条、嵌入地面金属中）
  groundG.fillStyle(ART.voltCyan, 0.45);
  groundG.fillRect(0, groundY + 6, width / 2, 2);
  groundG.fillStyle(ART.titanPurple, 0.45);
  groundG.fillRect(width / 2, groundY + 6, width / 2, 2);
  groundG.fillStyle(0x090e15, 0.7);
  groundG.fillRect(0, groundY + 26, width, 4);

  // 战斗边界力场（边界线极细，玩家不会误认成可站立物）
  const bounds = scene.add.graphics().setDepth(5);
  bounds.lineStyle(1.5, ART.voltCyan, 0.4);
  bounds.lineBetween(leftBound, 140, leftBound, groundY);
  bounds.lineStyle(1.5, ART.titanPurple, 0.4);
  bounds.lineBetween(rightBound, 140, rightBound, groundY);

  // 背景暗角（聚焦战斗中心）
  const vignette = scene.add.graphics().setDepth(7);
  vignette.fillGradientStyle(0x0b121c, 0x0b121c, 0x0b121c, 0x0b121c, 0.45);
  vignette.fillRect(0, 0, width, 54);

  return backdrop;
}

function buildNeonCoreArena(scene: Phaser.Scene): ArenaBackdropHandle {
  const { width, groundY } = ARENA;
  // FAR 背景
  const far = scene.add.graphics().setDepth(0);
  far.fillGradientStyle(0x0b121c, 0x0b121c, 0x132338, 0x132338, 1);
  far.fillRect(0, -180, width, groundY + 180);
  const farKey = scene.textures.exists('lab_far_strip') ? 'lab_far_strip' : 'lab_far';
  scene.add.tileSprite(0, groundY - 250, width, 250, farKey).setOrigin(0, 0).setDepth(0).setAlpha(0.58);
  if (scene.textures.exists('lab_mid_strip')) {
    scene.add.tileSprite(0, groundY - 236, width, 240, 'lab_mid_strip').setOrigin(0, 0).setDepth(1).setAlpha(0.26);
  }

  // MID：大厅墙体与反应炉核心装置
  const mid = scene.add.graphics().setDepth(2);
  if (scene.textures.exists('mod_wall')) {
    scene.add.tileSprite(0, groundY - 256, width, 256, 'mod_wall').setOrigin(0, 0).setDepth(1).setAlpha(0.26);
  }
  if (scene.textures.exists('mod_ceiling')) {
    scene.add.tileSprite(0, 0, width, 64, 'mod_ceiling').setOrigin(0, 0).setDepth(3).setAlpha(0.85);
  }

  const cx = width / 2;
  const cy = groundY - 215;

  // 背景中央柔光池（集中在反应炉周围，地面保持暗净）
  mid.fillStyle(ART.voltBlue, 0.05);
  mid.fillEllipse(cx, cy, 680, 460);
  mid.fillStyle(ART.titanPurple, 0.05);
  mid.fillEllipse(cx, cy + 20, 480, 340);

  // 结构立柱
  for (const x of [150, 350, width - 350, width - 150]) {
    mid.fillStyle(0x162230, 1);
    mid.fillRect(x - 16, 56, 32, groundY - 56);
    mid.fillStyle(0x2c3d50, 0.9);
    mid.fillRect(x - 13, 56, 6, groundY - 56);
    mid.fillStyle(0x0b121c, 0.9);
    mid.fillRect(x + 8, 56, 5, groundY - 56);
  }

  // 左右能量输送总管（左蓝右紫汇入中央核心）
  mid.fillStyle(0x1d2b3b, 1);
  mid.fillRect(100, cy - 16, cx - 100, 32);
  mid.fillRect(cx, cy - 16, cx - 100, 32);
  mid.fillStyle(ART.voltBlue, 0.4);
  mid.fillRect(100, cy - 6, cx - 220, 5);
  mid.fillStyle(ART.titanPurple, 0.4);
  mid.fillRect(cx + 220, cy - 6, cx - 220 - 100, 5);

  // 中央反应炉静态外壳（八角金属框架）
  ringBand(mid, cx, cy, 196, 176, 8, 0x1c2a3b, Math.PI / 8);
  ringBand(mid, cx, cy, 176, 166, 8, 0x3a4e64, Math.PI / 8);
  mid.lineStyle(2, ART.voltCyan, 0.28);
  mid.strokeCircle(cx, cy, 156);
  mid.lineStyle(2, ART.titanPurple, 0.25);
  mid.strokeCircle(cx, cy, 132);

  // 动态反应炉核心与内环（每帧只画这一小块 Graphics）
  const coreFx = scene.add.graphics().setDepth(2).setBlendMode(Phaser.BlendModes.ADD);

  // 顶部横向灯带与对称聚光光锥（低透明度，增强空间纵深感）
  const beams = scene.add.graphics().setDepth(3).setBlendMode(Phaser.BlendModes.ADD);
  for (const [bx, color] of [[280, ART.voltBlue], [width - 280, ART.titanPurple]] as const) {
    beams.fillStyle(color, 0.06);
    beams.fillTriangle(bx - 16, 60, bx + 16, 60, bx + 150, groundY);
    beams.fillTriangle(bx - 16, 60, bx - 180, groundY, bx + 16, 60);
  }

  return {
    update(time: number): void {
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.0022);
      coreFx.clear();
      // 核心光晕
      coreFx.fillStyle(ART.voltBlue, 0.12 + pulse * 0.06);
      coreFx.fillCircle(cx, cy, 120);
      coreFx.fillStyle(ART.voltCyan, 0.22);
      coreFx.fillCircle(cx, cy, 86 - pulse * 4);
      coreFx.fillStyle(ART.titanPurple, 0.2);
      coreFx.fillCircle(cx + Math.sin(time * 0.0014) * 12, cy, 62);
      coreFx.fillStyle(ART.energyWhite, 0.8);
      coreFx.fillCircle(cx, cy, 30 + pulse * 4);

      // 旋转八角内环
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i < 8; i++) {
        const a = time * 0.00045 + (i / 8) * Math.PI * 2 + Math.PI / 8;
        pts.push(V(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112));
      }
      coreFx.lineStyle(2, ART.voltCyan, 0.45);
      coreFx.strokePoints(pts, true);

      // 旋转刻度节点
      for (let i = 0; i < 8; i++) {
        const a = -time * 0.0003 + (i / 8) * Math.PI * 2;
        coreFx.fillStyle(i % 2 === 0 ? ART.voltCyan : ART.titanPurple, 0.75);
        coreFx.fillCircle(cx + Math.cos(a) * 136, cy + Math.sin(a) * 136, 2.6);
      }
    },
    destroy(): void {
      coreFx.destroy();
    },
  };
}

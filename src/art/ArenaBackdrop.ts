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
  // 背景使用 gpt-image-2 重绘的 NEON CORE 反应炉大厅，动态光效叠加在 AI 背景之上
  scene.textures.get('arena-core').setFilter(Phaser.Textures.FilterMode.NEAREST);
  const base = scene.add.image(0, 0, 'arena-core').setOrigin(0).setDepth(0);
  const cx = width / 2;
  const cy = groundY - 357;
  const coreFx = scene.add.graphics().setDepth(2).setBlendMode(Phaser.BlendModes.ADD);

  return {
    update(time: number): void {
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.0022);
      coreFx.clear();
      // 核心呼吸光晕（低透明度，只做轻微脉冲，不盖住 AI 原画细节）
      coreFx.fillStyle(ART.voltBlue, 0.05 + pulse * 0.035);
      coreFx.fillCircle(cx, cy, 108);
      coreFx.fillStyle(ART.voltCyan, 0.07);
      coreFx.fillCircle(cx, cy, 62 - pulse * 4);
      coreFx.fillStyle(ART.energyWhite, 0.16 + pulse * 0.06);
      coreFx.fillCircle(cx, cy, 22 + pulse * 3);

      // 旋转刻度节点
      for (let i = 0; i < 8; i++) {
        const a = -time * 0.0003 + (i / 8) * Math.PI * 2;
        coreFx.fillStyle(i % 2 === 0 ? ART.voltCyan : ART.titanPurple, 0.45);
        coreFx.fillCircle(cx + Math.cos(a) * 132, cy + Math.sin(a) * 132, 2.2);
      }
    },
    destroy(): void {
      base.destroy();
      coreFx.destroy();
    },
  };
}

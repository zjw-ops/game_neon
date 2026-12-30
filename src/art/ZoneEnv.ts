import Phaser from 'phaser';
import { PHASE_BRIDGE } from '@/config/exploration.config';
import { ART, UI_FONT } from '@/config/art.config';
import { createControlPanel, createEnergyCore, createEnergyTank, createLabBench } from '@/art/LabProps';

/**
 * CRYSTAL HUNT 场景美术布局（art.md §3.3 五区设计 / §4 模块化环境 / §9.3 背景与前景规则）。
 *
 * 明度层级：远景剪影最低 → 走廊金属墙板与工业管线 → 各区背景装置 → 地面与平台 → 角色 / 谜题 / 晶块。
 * 环境中不使用大面积霓虹描边；蓝色属于能源、紫色属于相位、金色与晶块只出现在交互奖励上。
 */

type Pt = [number, number];

const V = (x: number, y: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(x, y);

function poly(g: Phaser.GameObjects.Graphics, color: number, alpha: number, pts: Pt[]): void {
  g.fillStyle(color, alpha);
  g.fillPoints(pts.map((p) => V(p[0], p[1])), true);
}

/** 带厚度的多边形环（外圈金属壳 + 内圈深色通道） */
function ringBand(g: Phaser.GameObjects.Graphics, cx: number, cy: number, rOuter: number, rInner: number, sides: number, color: number, alpha = 1, rot = 0): void {
  const outer: Phaser.Math.Vector2[] = [];
  const inner: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    outer.push(V(cx + Math.cos(a) * rOuter, cy + Math.sin(a) * rOuter));
    inner.push(V(cx + Math.cos(a) * rInner, cy + Math.sin(a) * rInner));
  }
  g.fillStyle(color, alpha);
  g.fillPoints(outer, true);
  g.fillStyle(0x0e1620, 1);
  g.fillPoints(inner, true);
}

export function buildCrystalBackdrop(scene: Phaser.Scene, groundY: number, viewWidth: number): { farBg: Phaser.GameObjects.TileSprite; midBg: Phaser.GameObjects.TileSprite } {
  // 天空 / 环境深底色渐变（屏幕固定，最低层）
  const sky = scene.add.graphics().setScrollFactor(0).setDepth(0);
  sky.fillGradientStyle(0x0a1018, 0x0a1018, 0x132235, 0x132235, 1);
  sky.fillRect(0, 0, viewWidth, groundY - 60);
  sky.fillStyle(0x0b121b, 1);
  sky.fillRect(0, groundY - 60, viewWidth, viewWidth);

  // 使用专为横幅视口绘制的像素背景条：完整展示巨构与设备，不再只截到全屏原图的顶部天空
  const farKey = scene.textures.exists('lab_far_strip') ? 'lab_far_strip' : 'lab_far';
  const midKey = scene.textures.exists('lab_mid_strip') ? 'lab_mid_strip' : 'lab_mid';
  const farBg = scene.add
    .tileSprite(0, groundY - 250, viewWidth, 250, farKey)
    .setOrigin(0, 0)
    .setScrollFactor(0)
    .setDepth(1)
    .setAlpha(0.92);

  // 中景：透明底工业设备与管线（视差由场景 update 驱动，压在走廊墙板之后）
  const midBg = scene.add
    .tileSprite(0, groundY - 236, viewWidth, 240, midKey)
    .setOrigin(0, 0)
    .setScrollFactor(0)
    .setDepth(2)
    .setAlpha(0.82);

  return { farBg, midBg };
}

/** 金属地面与坑洞侧壁（视觉与碰撞体范围严格一致） */
export function drawFloorArt(scene: Phaser.Scene, startX: number, endX: number, groundY: number): void {
  const w = endX - startX;
  scene.add.tileSprite(startX, groundY, w, 160, 'mod_floor').setOrigin(0, 0).setDepth(8);
  // 地面下沿暗色封底，避免露出背景渐变
  scene.add.rectangle(startX, groundY + 160, w, 120, 0x090e15).setOrigin(0, 0).setDepth(8);
  // 克制的顶面金属高光（1.5px 浅钢色，不发光）
  const g = scene.add.graphics().setDepth(9);
  g.fillStyle(0x6d849c, 0.45);
  g.fillRect(startX, groundY, w, 1.5);
  // 断层两端切面金属壁
  for (const edgeX of [startX, endX]) {
    g.fillStyle(0x243243, 1);
    g.fillRect(edgeX - 3, groundY, 6, 160);
  }
}

/** 工业平台外观（与单向碰撞体顶面 topY 对齐） */
export function drawPlatformArt(scene: Phaser.Scene, x: number, topY: number, width: number, accent: number): void {
  scene.add.tileSprite(x - width / 2, topY, width, 22, 'mod_platform').setOrigin(0, 0).setDepth(12);
  const g = scene.add.graphics().setDepth(12);
  const left = x - width / 2;
  // 两端金属包边与下方斜撑托架（非浮空色块）
  g.fillStyle(0x2b3a4e, 1);
  g.fillRect(left - 3, topY - 1, 5, 24);
  g.fillRect(left + width - 2, topY - 1, 5, 24);
  for (const bx of [left + 10, left + width - 24]) {
    poly(g, 0x1b2735, 1, [[bx, topY + 22], [bx + 14, topY + 22], [bx, topY + 38]]);
  }
  // 两端极小状态指示灯（点缀，不大面积发光）
  g.fillStyle(accent, 0.65);
  g.fillRect(left + 8, topY + 6, 5, 3);
  g.fillRect(left + width - 13, topY + 6, 5, 3);
}

/** 每区公共的走廊金属墙板、立柱、天花桁架与上部管线 */
function buildCorridorShell(scene: Phaser.Scene, startX: number, endX: number, groundY: number): void {
  const w = endX - startX;
  scene.add.tileSprite(startX, groundY - 266, w, 256, 'mod_wall').setOrigin(0, 0).setDepth(3).setAlpha(0.44);
  scene.add.tileSprite(startX, 92, w, 64, 'mod_ceiling').setOrigin(0, 0).setDepth(5).setAlpha(0.92);

  const g = scene.add.graphics().setDepth(4);
  for (let x = startX; x <= endX; x += 256) {
    // 竖向结构立柱（钢壳倒角 + 侧肋）
    g.fillStyle(0x16212e, 0.95);
    g.fillRect(x - 14, 140, 28, groundY - 140);
    g.fillStyle(0x2c3d50, 0.95);
    g.fillRect(x - 11, 140, 6, groundY - 140);
    g.fillStyle(0x0e1620, 0.9);
    g.fillRect(x + 6, 140, 5, groundY - 140);
    // 柱脚斜撑
    poly(g, 0x1d2a38, 1, [[x - 22, groundY], [x + 22, groundY], [x + 14, groundY - 34], [x - 14, groundY - 34]]);
  }

  // 上部双管线（深色金属管体 + 支架卡箍）
  for (const [py, r] of [[208, 7], [234, 5]] as const) {
    g.fillStyle(0x1c2836, 1);
    g.fillRect(startX, py - r, w, r * 2);
    g.fillStyle(0x3a4d63, 0.85);
    g.fillRect(startX, py - r + 1, w, 2);
    for (let cx = startX + 64; cx < endX; cx += 128) {
      g.fillStyle(0x0f1721, 1);
      g.fillRect(cx - 3, py - r - 2, 6, r * 2 + 4);
      g.fillStyle(0x3a4d63, 0.9);
      g.fillRect(cx - 2, py - r - 2, 1.5, r * 2 + 4);
    }
  }
}

/** 墙面分区铭牌（设施标识牌，不是漂浮大字） */
function drawZonePlaque(scene: Phaser.Scene, startX: number, code: string, name: string, accent: number): void {
  const x = startX + 44;
  const y = 122;
  const w = 360;
  const h = 48;
  const g = scene.add.graphics().setDepth(5);
  poly(g, 0x0d1520, 0.92, [[x, y], [x + w - 12, y], [x + w, y + 12], [x + w, y + h], [x, y + h]]);
  g.lineStyle(1, ART.steelBlueGray, 0.85);
  g.strokeRect(x, y, w - 12, h);
  g.fillStyle(accent, 0.9);
  g.fillRect(x + 10, y + 9, 30, h - 18);
  scene.add
    .text(x + 25, y + h / 2, code, { fontFamily: UI_FONT, fontSize: '18px', fontStyle: 'bold', color: '#10151E' })
    .setOrigin(0.5)
    .setDepth(6);
  scene.add
    .text(x + 54, y + h / 2, name, {
      fontFamily: UI_FONT,
      fontSize: '16px',
      fontStyle: 'bold',
      color: '#C6D2DF',
      letterSpacing: 3,
    })
    .setOrigin(0, 0.5)
    .setDepth(6);
}

/** 交互谜题节点的金属终端外壳（base / lamp 由场景逻辑控制，这里只做静态装饰） */
export function drawTerminalHousing(scene: Phaser.Scene, x: number, y: number, w: number, h: number, accent: number, depth: number): void {
  const g = scene.add.graphics().setDepth(depth - 1);
  const left = x - w / 2 - 7;
  const top = y - h / 2 - 7;
  const W = w + 14;
  const H = h + 14;
  // 底座脚
  g.fillStyle(0x1b2735, 1);
  g.fillRect(x - 18, y + h / 2 + 4, 36, 10);
  // 切角外壳
  poly(g, 0x101a26, 1, [
    [left, top + 8], [left + 8, top], [left + W - 8, top], [left + W, top + 8],
    [left + W, top + H], [left, top + H],
  ]);
  g.lineStyle(1.5, 0x4a6078, 0.9);
  g.strokeRect(left + 3, top + 3, W - 6, H - 6);
  // 屏幕内槽（填充比 base 更深，衬托亮色灯珠）
  g.fillStyle(0x09111b, 1);
  g.fillRect(x - w / 2 + 3, y - h / 2 + 22, w - 6, h - 28);
  // 指示灯金属环
  g.lineStyle(2, 0x4a6078, 1);
  g.strokeCircle(x, y - 15, 15);
  // 顶部状态灯条
  g.fillStyle(accent, 0.5);
  g.fillRect(x - w / 2 + 6, top + 2, w - 12, 2);
}

function makeGear(scene: Phaser.Scene, cx: number, cy: number, r: number, teeth: number, speedMs: number): void {
  const g = scene.add.graphics();
  const pts: Phaser.Math.Vector2[] = [];
  const steps = teeth * 4;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const ro = i % 4 === 1 || i % 4 === 2 ? r : r * 0.82;
    pts.push(V(Math.cos(a) * ro, Math.sin(a) * ro));
  }
  g.fillStyle(0x233142, 1);
  g.fillPoints(pts, true);
  g.lineStyle(1.5, 0x465c74, 0.8);
  g.strokePoints(pts, true);
  g.fillStyle(0x131d29, 1);
  g.fillCircle(0, 0, r * 0.38);
  g.lineStyle(2, 0x465c74, 0.8);
  g.strokeCircle(0, 0, r * 0.38);
  g.setPosition(cx, cy).setDepth(3);
  scene.tweens.add({ targets: g, rotation: Math.PI * 2, duration: speedMs, repeat: -1 });
}

function makePhaseRing(scene: Phaser.Scene, cx: number, cy: number, radius: number): void {
  const outer = scene.add.graphics().setPosition(cx, cy).setDepth(3);
  ringBand(outer, 0, 0, radius + 18, radius + 6, 8, 0x1e2b3a, 1, Math.PI / 8);
  ringBand(outer, 0, 0, radius + 6, radius, 32, 0x39485a, 1);
  outer.lineStyle(2, ART.titanPurple, 0.42);
  outer.strokeCircle(0, 0, radius - 3);
  // 外环固定几何节点
  outer.fillStyle(ART.titanViolet, 0.85);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    outer.fillCircle(Math.cos(a) * (radius + 12), Math.sin(a) * (radius + 12), 3.2);
  }

  const inner = scene.add.graphics().setPosition(cx, cy).setDepth(3);
  inner.lineStyle(2, ART.titanPurple, 0.5);
  inner.strokeCircle(0, 0, radius * 0.68);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * radius * 0.68;
    const y = Math.sin(a) * radius * 0.68;
    poly(inner, ART.titanPurple, 0.9, [[x, y - 7], [x + 6, y], [x, y + 7], [x - 6, y]]);
  }
  scene.tweens.add({ targets: inner, rotation: Math.PI * 2, duration: 26000, repeat: -1 });
}

function makeCrateStack(scene: Phaser.Scene, x: number, floorY: number, layout: number[]): void {
  const g = scene.add.graphics().setDepth(3);
  const size = 56;
  const drawOne = (cx: number, bottom: number): void => {
    const left = cx - size / 2;
    const top = bottom - size;
    g.fillStyle(0x223040, 1);
    g.fillRect(left, top, size, size);
    g.fillStyle(0x2e3f52, 1);
    g.fillRect(left + 4, top + 4, size - 8, size - 8);
    g.lineStyle(3, 0x1a2532, 1);
    g.lineBetween(left + 5, top + 5, left + size - 5, top + size - 5);
    g.lineBetween(left + size - 5, top + 5, left + 5, top + size - 5);
    g.fillStyle(0x0f1822, 1);
    g.fillRect(left, top, size, 4);
    g.fillRect(left, bottom - 4, size, 4);
    g.fillStyle(0x6d849c, 0.55);
    g.fillRect(left + 8, top + 8, 14, 3);
  };
  layout.forEach((count, col) => {
    for (let row = 0; row < count; row++) {
      drawOne(x + col * (size + 6), floorY - row * (size + 2));
    }
  });
}

function drawPhaseBridgeArt(scene: Phaser.Scene, cx: number, cy: number, width: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(8);
  const left = cx - width / 2;
  // 相位桥面：金属分段 + 底部紫色能量场线（激活时整体高亮）
  g.fillStyle(0x2a1f47, 0.95);
  g.fillRect(left, cy - 14, width, 30);
  for (let x = left; x < left + width - 8; x += 26) {
    g.fillStyle(0x4f3480, 0.95);
    g.fillRect(x + 2, cy - 12, 22, 24);
    g.fillStyle(0xc4a8ff, 0.85);
    g.fillRect(x + 4, cy - 11, 18, 2);
  }
  g.lineStyle(2, ART.titanPurple, 0.9);
  g.strokeRect(left, cy - 14, width, 28);
  return g;
}

/** 五区环境装置（art.md §3.3） */
export function buildZoneEnvironment(
  scene: Phaser.Scene,
  zoneId: string,
  code: string,
  name: string,
  startX: number,
  endX: number,
  groundY: number,
): { bridgeArt?: Phaser.GameObjects.Graphics } {
  buildCorridorShell(scene, startX, endX, groundY);
  drawZonePlaque(scene, startX, code, name, zoneId === 'core-room' ? ART.voltCyan : EXPLORATION_ACCENT_FALLBACK(zoneId));

  if (zoneId === 'entry') {
    // A ENTRY ZONE：干净明亮的蓝色引导工业走廊
    const g = scene.add.graphics().setDepth(3);
    for (let x = startX + 96; x < endX - 160; x += 240) {
      // 蓝色墙面导光槽（克制）
      g.fillStyle(0x101a26, 1);
      g.fillRect(x, groundY - 210, 110, 10);
      g.fillStyle(ART.voltCyan, 0.55);
      g.fillRect(x + 4, groundY - 207, 102, 4);
    }
    // 入口教学指示牌（墙装）
    scene.add
      .text(startX + 190, 288, 'MOVE  A / D      JUMP  W      INTERACT  E', {
        fontFamily: UI_FONT,
        fontSize: '12px',
        color: '#7e93ab',
        letterSpacing: 2,
      })
      .setDepth(5);
    // 远端装饰实验台与墙面控制器（不干扰收集物）
    const deco = scene.add.container(0, 0).setDepth(3);
    deco.add([createLabBench(scene, 660, groundY), createControlPanel(scene, 950, 360)]);
    return {};
  }

  if (zoneId === 'energy-lab') {
    // B ENERGY LAB：能源罐体、蓝色电路管线、实验台与控制屏
    const tanks = [startX + 130, startX + 420, startX + 860, startX + 1120];
    const bg = scene.add.container(0, 0).setDepth(3);
    for (const tx of tanks) bg.add(createEnergyTank(scene, tx, groundY));
    bg.add(createControlPanel(scene, startX + 275, 330));
    bg.add(createLabBench(scene, startX + 990, groundY));

    // 顶部蓝色能源汇流管连接到能源罐顶部（背景线路，非可交互）
    const pipes = scene.add.graphics().setDepth(3);
    const busY = groundY - 300;
    pipes.fillStyle(0x1a2b40, 1);
    pipes.fillRect(startX + 40, busY, endX - startX - 80, 12);
    pipes.fillStyle(ART.voltBlue, 0.5);
    pipes.fillRect(startX + 40, busY + 2, endX - startX - 80, 2);
    for (const tx of tanks) {
      pipes.fillStyle(0x1a2b40, 1);
      pipes.fillRect(tx - 5, busY, 10, groundY - 206 - busY);
      pipes.fillStyle(ART.voltCyan, 0.38);
      pipes.fillRect(tx - 2, busY + 4, 4, groundY - 214 - busY);
    }

    // 墙面电路流程提示铭牌（III → I → II）装进干净显示板
    const sx = startX + 330;
    const sy = 272;
    const panel = scene.add.graphics().setDepth(24);
    poly(panel, 0x0c1624, 0.94, [[sx - 160, sy - 22], [sx + 150, sy - 22], [sx + 164, sy - 8], [sx + 164, sy + 22], [sx - 160, sy + 22]]);
    panel.lineStyle(1, 0x168bff, 0.6);
    panel.strokeRect(sx - 160, sy - 22, 324, 44);
    panel.fillStyle(ART.voltBlue, 0.85);
    panel.fillRect(sx - 160, sy - 22, 4, 44);
    scene.add
      .text(sx - 144, sy, 'CIRCUIT SEQUENCE   III → I → II', {
        fontFamily: UI_FONT,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#8fd8ff',
        letterSpacing: 1,
      })
      .setOrigin(0, 0.5)
      .setDepth(25);
    return {};
  }

  if (zoneId === 'phase-chamber') {
    // C PHASE CHAMBER：几何相位环、紫色空间装置与悬浮几何体
    const centers = [startX + 190, startX + 640, startX + 1090];
    for (const cx of centers) {
      makePhaseRing(scene, cx, groundY - 205, 104);
    }
    // 悬浮相位棱柱（缓慢浮动，纯背景）
    for (const [fx, fy, r] of [
      [startX + 400, groundY - 265, 18],
      [startX + 890, groundY - 280, 22],
      [startX + 640, groundY - 150, 14],
    ] as const) {
      const gem = scene.add.graphics();
      poly(gem, ART.titanPurple, 0.55, [[0, -r], [r * 0.7, 0], [0, r], [-r * 0.7, 0]]);
      poly(gem, 0xcbb0ff, 0.6, [[0, -r], [r * 0.35, 0], [0, r * 0.7]]);
      gem.setPosition(fx, fy).setDepth(4);
      scene.tweens.add({ targets: gem, y: fy - 14, duration: 2200 + r * 20, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
    return { bridgeArt: drawPhaseBridgeArt(scene, PHASE_BRIDGE.x, PHASE_BRIDGE.y, PHASE_BRIDGE.width) };
  }

  if (zoneId === 'mech-vault') {
    // D MECHANICAL VAULT：重型工业箱体、齿轮机构、龙门吊架（暗灰钢色，不用金光照墙）
    const g = scene.add.graphics().setDepth(3);
    // 龙门横梁与立柱（顶部重型框架）
    g.fillStyle(0x1b2735, 1);
    g.fillRect(startX + 40, 172, endX - startX - 80, 26);
    g.lineStyle(1.5, 0x465c74, 0.7);
    g.strokeRect(startX + 40, 172, endX - startX - 80, 26);
    for (let x = startX + 60; x < endX - 80; x += 80) {
      poly(g, 0x2b3d52, 0.9, [[x, 172], [x + 40, 198], [x + 26, 198], [x - 14, 172]]);
    }
    // 吊钩钢缆
    g.fillStyle(0x111923, 1);
    g.fillRect(startX + 620, 198, 4, 90);
    g.fillStyle(0x39485a, 1);
    g.fillRoundedRect(startX + 608, 286, 28, 18, 4);

    makeCrateStack(scene, startX + 120, groundY, [2, 1]);
    makeCrateStack(scene, startX + 520, groundY, [1, 2]);
    makeCrateStack(scene, startX + 1000, groundY, [2, 2]);
    makeGear(scene, startX + 360, groundY - 210, 64, 12, 38000);
    makeGear(scene, startX + 438, groundY - 162, 40, 9, 24000);
    makeGear(scene, startX + 920, groundY - 220, 72, 14, 46000);

    // 开关顺序铭牌 II · I · III
    const sx = startX + 760;
    const sy = 286;
    const panel = scene.add.graphics().setDepth(24);
    poly(panel, 0x121a24, 0.94, [[sx - 165, sy - 22], [sx + 155, sy - 22], [sx + 168, sy - 9], [sx + 168, sy + 22], [sx - 165, sy + 22]]);
    panel.lineStyle(1, ART.steelBlueGray, 0.9);
    panel.strokeRect(sx - 165, sy - 22, 333, 44);
    scene.add
      .text(sx - 150, sy, 'LEVER ORDER   II  ·  I  ·  III', {
        fontFamily: UI_FONT,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#c6d2df',
        letterSpacing: 1,
      })
      .setOrigin(0, 0.5)
      .setDepth(25);
    return {};
  }

  // E CORE ROOM：巨大蓝白能源核心（背景视觉焦点）+ 校准台
  const coreX = startX + 500;
  const coreY = groundY - 250;
  const back = scene.add.graphics().setDepth(2);
  // 背景柔和蓝白放射光（层叠椭圆，低透明度）
  back.fillStyle(ART.voltCyan, 0.04);
  back.fillEllipse(coreX, coreY, 780, 620);
  back.fillStyle(ART.voltCyan, 0.05);
  back.fillEllipse(coreX, coreY, 520, 430);
  back.fillStyle(0x153a56, 0.55);
  back.fillRect(coreX - 10, 150, 20, groundY - 150);

  const housing = scene.add.graphics().setDepth(3);
  ringBand(housing, coreX, coreY, 222, 196, 8, 0x1e2c3c, 1, Math.PI / 8);
  ringBand(housing, coreX, coreY, 196, 184, 8, 0x39485a, 1, Math.PI / 8);
  // 对称能源管道汇入核心
  for (const dir of [-1, 1]) {
    housing.fillStyle(0x1e2c3c, 1);
    housing.fillRect(coreX + (dir > 0 ? 190 : -620), coreY - 10, 430, 20);
    housing.fillStyle(ART.voltCyan, 0.35);
    housing.fillRect(coreX + (dir > 0 ? 190 : -620), coreY - 4, 430, 3);
  }

  const coreRing = scene.add.graphics().setPosition(coreX, coreY).setDepth(3);
  coreRing.lineStyle(2.5, ART.voltCyan, 0.45);
  coreRing.strokeCircle(0, 0, 162);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    poly(coreRing, 0x8fd8ff, 0.7, [
      [Math.cos(a) * 162, Math.sin(a) * 162],
      [Math.cos(a + 0.09) * 148, Math.sin(a + 0.09) * 148],
      [Math.cos(a - 0.09) * 148, Math.sin(a - 0.09) * 148],
    ]);
  }
  scene.tweens.add({ targets: coreRing, rotation: Math.PI * 2, duration: 18000, repeat: -1 });

  const glowCore = scene.add.graphics().setPosition(coreX, coreY).setDepth(3);
  glowCore.fillStyle(ART.voltBlue, 0.35);
  glowCore.fillCircle(0, 0, 124);
  glowCore.fillStyle(ART.voltCyan, 0.65);
  glowCore.fillCircle(0, 0, 88);
  glowCore.fillStyle(ART.energyWhite, 0.95);
  glowCore.fillCircle(0, 0, 46);
  scene.tweens.add({ targets: glowCore, scale: { from: 0.96, to: 1.05 }, alpha: { from: 0.85, to: 1 }, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

  const tanks = scene.add.container(0, 0).setDepth(3);
  tanks.add(createEnergyCore(scene, startX + 1130, groundY));
  tanks.add(createEnergyTank(scene, startX + 160, groundY));
  tanks.add(createEnergyTank(scene, startX + 900, groundY));

  const sx = startX + 390;
  const sy = 276;
  const panel = scene.add.graphics().setDepth(24);
  poly(panel, 0x0c1624, 0.94, [[sx - 165, sy - 22], [sx + 155, sy - 22], [sx + 168, sy - 9], [sx + 168, sy + 22], [sx - 165, sy + 22]]);
  panel.lineStyle(1, ART.voltCyan, 0.55);
  panel.strokeRect(sx - 165, sy - 22, 333, 44);
  scene.add
    .text(sx - 150, sy, 'CORE SYNC   II  ·  III  ·  I', {
      fontFamily: UI_FONT,
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#8fd8ff',
      letterSpacing: 1,
    })
    .setOrigin(0, 0.5)
    .setDepth(25);
  return {};
}

function EXPLORATION_ACCENT_FALLBACK(zoneId: string): number {
  if (zoneId === 'energy-lab') return 0x36a7ff;
  if (zoneId === 'phase-chamber') return ART.titanPurple;
  if (zoneId === 'mech-vault') return ART.steelBlueGray;
  return ART.voltCyan;
}

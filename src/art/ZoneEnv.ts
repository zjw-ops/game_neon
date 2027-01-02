import Phaser from 'phaser';
import { PHASE_BRIDGE } from '@/config/exploration.config';
import { ART, UI_FONT } from '@/config/art.config';

/**
 * CRYSTAL HUNT 场景美术布局（art.md §3.3 五区设计 / §9.3 背景与前景规则）。
 *
 * 五区背景由 gpt-image-2 按统一美术方向重绘（public/assets/environments/<zone>.png，1536x620），
 * 按区域贴在世界坐标中；金属地面、平台、谜题终端、门、晶块与分区铭牌仍由代码绘制，保证碰撞与可读性。
 */

type Pt = [number, number];

const V = (x: number, y: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(x, y);

function poly(g: Phaser.GameObjects.Graphics, color: number, alpha: number, pts: Pt[]): void {
  g.fillStyle(color, alpha);
  g.fillPoints(pts.map((p) => V(p[0], p[1])), true);
}

const ZONE_BACKDROPS = ['entry', 'energy-lab', 'phase-chamber', 'mech-vault', 'core-room'] as const;

/** 预加载五区 AI 背景图（CRYSTAL HUNT / ART SLICE 共用） */
export function preloadZoneBackdrops(scene: Phaser.Scene): void {
  for (const id of ZONE_BACKDROPS) {
    const key = 'zone-' + id;
    if (!scene.textures.exists(key)) scene.load.image(key, `assets/environments/${id}.png`);
  }
}

export function buildCrystalBackdrop(
  scene: Phaser.Scene,
  groundY: number,
  viewWidth: number,
): { farBg?: Phaser.GameObjects.TileSprite; midBg?: Phaser.GameObjects.TileSprite } {
  // 屏幕固定深色底：区域背景图未覆盖到的边缘与地面以下区域保持深海军蓝
  const sky = scene.add.graphics().setScrollFactor(0).setDepth(0);
  sky.fillGradientStyle(0x070c14, 0x070c14, 0x101c2c, 0x101c2c, 1);
  sky.fillRect(0, 0, viewWidth, groundY);
  sky.fillStyle(0x090e15, 1);
  sky.fillRect(0, groundY, viewWidth, viewWidth);
  return {};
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

/** 墙装谜题顺序提示板（保持可读性，压在各区 AI 背景之上） */
function drawHintPanel(scene: Phaser.Scene, sx: number, sy: number, text: string, border: number, textColor: string, accent?: number): void {
  const panel = scene.add.graphics().setDepth(24);
  poly(panel, 0x0c1624, 0.94, [[sx - 165, sy - 22], [sx + 155, sy - 22], [sx + 168, sy - 9], [sx + 168, sy + 22], [sx - 165, sy + 22]]);
  panel.lineStyle(1, border, 0.75);
  panel.strokeRect(sx - 165, sy - 22, 333, 44);
  if (accent !== undefined) {
    panel.fillStyle(accent, 0.85);
    panel.fillRect(sx - 165, sy - 22, 4, 44);
  }
  scene.add
    .text(sx - 150, sy, text, {
      fontFamily: UI_FONT,
      fontSize: '14px',
      fontStyle: 'bold',
      color: textColor,
      letterSpacing: 1,
    })
    .setOrigin(0, 0.5)
    .setDepth(25);
}

/** 五区环境装置（art.md §3.3）：AI 区域背景 + 交互/提示层 */
export function buildZoneEnvironment(
  scene: Phaser.Scene,
  zoneId: string,
  _code: string,
  _name: string,
  startX: number,
  endX: number,
  groundY: number,
): { bridgeArt?: Phaser.GameObjects.Graphics } {
  const key = 'zone-' + zoneId;
  if (scene.textures.exists(key)) {
    scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    scene.add.image(startX, 0, key).setOrigin(0, 0).setDisplaySize(endX - startX, groundY).setDepth(1);
    // 顶部轻微压暗：让分区铭牌与 HUD 在明亮背景上依然清晰
    const shade = scene.add.graphics().setDepth(2);
    shade.fillGradientStyle(0x05080f, 0x05080f, 0x05080f, 0x05080f, 0.55, 0.55, 0, 0);
    shade.fillRect(startX, 0, endX - startX, 170);
  }
  if (zoneId === 'entry') {
    // A ENTRY ZONE：干净明亮的蓝色引导工业走廊
    scene.add
      .text(startX + 190, 288, 'MOVE  A / D      JUMP  W      INTERACT  E', {
        fontFamily: UI_FONT,
        fontSize: '12px',
        color: '#7e93ab',
        letterSpacing: 2,
      })
      .setDepth(5);
    return {};
  }

  if (zoneId === 'energy-lab') {
    // B ENERGY LAB：墙面电路流程提示铭牌（III → I → II）
    drawHintPanel(scene, startX + 330, 272, 'CIRCUIT SEQUENCE   III → I → II', 0x168bff, '#8fd8ff', ART.voltBlue);
    return {};
  }

  if (zoneId === 'phase-chamber') {
    // C PHASE CHAMBER：悬浮相位棱镜（缓慢浮动，纯背景装饰）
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
    // D MECHANICAL VAULT：开关顺序铭牌 II · I · III
    drawHintPanel(scene, startX + 760, 286, 'LEVER ORDER   II  ·  I  ·  III', ART.steelBlueGray, '#c6d2df');
    return {};
  }

  // E CORE ROOM：AI 核心位于区域中央，叠加克制的呼吸光晕
  const coreX = startX + 768;
  const coreY = groundY - 348;
  const glow = scene.add.graphics().setDepth(3).setBlendMode(Phaser.BlendModes.ADD);
  glow.fillStyle(ART.voltBlue, 0.1).fillCircle(coreX, coreY, 150);
  glow.fillStyle(ART.voltCyan, 0.14).fillCircle(coreX, coreY, 96);
  glow.fillStyle(ART.energyWhite, 0.24).fillCircle(coreX, coreY, 44);
  scene.tweens.add({
    targets: glow,
    alpha: { from: 0.5, to: 1 },
    scale: { from: 0.96, to: 1.05 },
    duration: 1900,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  drawHintPanel(scene, startX + 390, 276, 'CORE SYNC   II  ·  III  ·  I', ART.voltCyan, '#8fd8ff');
  return {};
}

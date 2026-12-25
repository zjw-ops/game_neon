// 32-bit / Hi-Bit 像素风模块化 tileset（64x64，27 个 tile）。
// 色板锚定 art.md §2：Space Black / Industrial Dark / Steel Blue Gray / Volt Cyan 等；
// 统一左上受光、几何切角、像素阶梯倒角、克制的功能性能量光，不使用模糊渐变。
import sharp from 'sharp';
import { saveSharp, saveText, PALETTE } from './common.mjs';
import { PixelCanvas, rgba, cropPixels } from './pixel-canvas.mjs';

const S = 64;
const P = PALETTE;

export const TILE = {
  floor_metal_top: 0,
  floor_grid_top: 1,
  floor_energy_top: 2,
  floor_body: 3,
  floor_body_seam: 4,
  floor_edge_left_top: 5,
  floor_edge_right_top: 6,
  wall_panel: 7,
  wall_panel_alt: 8,
  wall_base: 9,
  wall_cap: 10,
  wall_light: 11,
  wall_pipe_h: 12,
  wall_pipe_v: 13,
  door_tl: 14,
  door_tr: 15,
  door_ml: 16,
  door_mr: 17,
  door_bl: 18,
  door_br: 19,
  floor_edge_left: 20,
  floor_edge_right: 21,
  fg_strut: 22,
  collision: 23,
  wall_window: 24,
  wall_vent: 25,
  ceiling_beam: 26,
};

// 在 art.md 基础色之间扩展的金属与能量色阶（保持色相一致）。
const C = {
  void: '#070B11',
  m0: '#0D141E',
  m1: P.spaceBlack, // #10151E
  m2: '#182330',
  m3: P.industrialDark, // #202B38
  m4: '#2B3A4B',
  m5: P.steelBlueGray, // #39485A
  m6: '#4C6075',
  m7: '#6B8198',
  m8: P.lightGray, // #AEBBCB
  navy0: '#0B1524',
  navy1: P.deepNavy, // #111D30
  navy2: '#17304A',
  c0: '#064253',
  c1: '#007D9E',
  c2: P.voltCyan, // #00D9FF
  c3: '#8CEFFF',
  b0: '#0E3E72',
  b1: P.voltBlue, // #168BFF
  purple0: '#2B1B50',
  purple1: P.titanViolet,
  purple2: P.titanPurple,
  gold: P.rewardGold,
  white: P.energyWhite,
};

function rivet(img, x, y) {
  img.rect(x, y, 3, 3, C.void);
  img.rect(x, y, 2, 2, C.m6);
  img.set(x, y, C.m8);
}

function bevelPlate(img, x, y, w, h, cut, fill, top = C.m6, bottom = C.m0) {
  img.chamfer(x, y, w, h, cut, C.void);
  img.chamfer(x + 1, y + 1, w - 2, h - 2, Math.max(1, cut - 1), fill);
  img.rect(x + cut, y + 1, w - cut * 2, 1, top);
  img.rect(x + 1, y + cut, 1, h - cut * 2, top);
  img.rect(x + cut, y + h - 2, w - cut * 2, 1, bottom);
  img.rect(x + w - 2, y + cut, 1, h - cut * 2, bottom);
}

function lip(img) {
  img.rect(0, 0, 64, 1, C.m8);
  img.rect(0, 1, 64, 2, C.m6);
  img.rect(0, 3, 64, 3, C.m5);
  img.rect(0, 6, 64, 2, C.m4);
  img.rect(0, 8, 64, 2, C.void);
  img.rect(0, 10, 64, 2, C.m3);
  // 嵌入式导轨节点（暗钢蓝，不大面积发光）
  for (const x of [8, 40]) {
    img.rect(x, 4, 12, 2, C.m2);
    img.rect(x + 2, 4, 6, 1, C.m6);
  }
}

function floorBodyBase(img, variant = 'plain') {
  img.rect(0, 0, 64, 64, C.m1);
  img.rect(0, 0, 64, 2, C.m3);
  img.rect(0, 2, 64, 2, C.m0);
  bevelPlate(img, 3, 7, 58, 49, 4, C.m2, C.m4, C.m0);
  //  brushed metal 的稀疏横向像素纹
  for (const [x, y, w] of [[10, 14, 16], [36, 20, 14], [12, 43, 20], [38, 49, 12]]) {
    img.rect(x, y, w, 1, C.m3);
  }
  // 内部横向加强梁
  img.rect(4, 31, 56, 6, C.m0);
  img.rect(5, 31, 54, 2, C.m4);
  img.rect(5, 33, 54, 2, C.m3);
  img.rect(5, 35, 54, 1, C.m1);
  for (const [x, y] of [[8, 12], [53, 12], [8, 51], [53, 51]]) rivet(img, x, y);

  if (variant === 'seam') {
    // 重型伸缩接缝：左右板都向中央对齐，模块横铺时 64px 周期自然
    img.rect(28, 4, 8, 54, C.void);
    img.rect(28, 4, 2, 54, C.m5);
    img.rect(33, 4, 2, 54, C.m4);
    for (const y of [14, 30, 46]) {
      img.rect(25, y, 14, 5, C.m0);
      img.rect(26, y + 1, 12, 3, C.m5);
      img.set(28, y + 1, C.m8);
      img.set(35, y + 1, C.m8);
    }
  }
}

function edgeCapLeft(img) {
  img.rect(0, 0, 6, 64, C.m0);
  img.rect(1, 0, 3, 64, C.m6);
  img.rect(2, 0, 1, 64, C.m8);
  img.rect(5, 0, 2, 64, C.void);
  img.rect(8, 14, 2, 8, C.c1);
}

function edgeCapRight(img) {
  img.rect(58, 0, 6, 64, C.m0);
  img.rect(60, 0, 3, 64, C.m5);
  img.rect(62, 0, 1, 64, C.m7);
  img.rect(57, 0, 2, 64, C.void);
  img.rect(54, 14, 2, 8, C.c1);
}

function wallBase(img, recessed = true) {
  img.rect(0, 0, 64, 64, C.m2);
  // 上下左右 1px 暗缝保证横纵连续，内板左上高光
  img.rect(0, 0, 64, 1, C.void);
  img.rect(0, 0, 1, 64, C.void);
  img.rect(1, 1, 63, 2, C.m4);
  img.rect(1, 1, 2, 63, C.m4);
  bevelPlate(img, 4, 4, 56, 56, 4, C.m3, C.m5, C.m1);
  if (recessed) {
    img.chamfer(10, 10, 44, 43, 3, C.m2);
    img.rect(13, 11, 38, 1, C.m1);
    img.rect(13, 51, 38, 1, C.m5);
    // 左上漫反射色阶
    img.poly([[13, 12], [45, 12], [13, 38]], C.m4);
    img.dither(13, 12, 32, 24, C.m3, 7);
  }
  for (const [x, y] of [[7, 7], [54, 7], [7, 53], [54, 53]]) rivet(img, x, y);
}

function makeWallPanel() {
  const img = new PixelCanvas(64, 64);
  wallBase(img);
  // 底部微型散热孔与几何铭牌（抽象短线，不生成文字）
  for (const x of [23, 28, 33, 38]) img.rect(x, 43, 2, 5, C.void);
  img.rect(16, 18, 14, 2, C.m6);
  img.rect(16, 22, 8, 1, C.m5);
  return img;
}

function makeWallPanelAlt() {
  const img = new PixelCanvas(64, 64);
  wallBase(img);
  bevelPlate(img, 8, 22, 48, 19, 2, C.m4, C.m6, C.m1);
  img.rect(12, 29, 40, 5, C.m0);
  img.rect(14, 30, 20, 2, C.m5);
  img.rect(39, 30, 9, 2, C.c1);
  img.set(47, 30, C.c2);
  return img;
}

function makeWallWindow() {
  const img = new PixelCanvas(64, 64);
  wallBase(img, false);
  bevelPlate(img, 7, 7, 50, 50, 4, C.m5, C.m7, C.m0);
  img.rect(12, 12, 40, 40, C.navy0);
  // 窗外深邃能源设施色阶与阶梯玻璃反光
  img.rect(12, 28, 40, 24, C.navy1);
  img.dither(12, 24, 40, 10, C.navy1, 8);
  img.poly([[15, 14], [31, 14], [15, 30]], '#1D4765');
  img.poly([[36, 14], [45, 14], [14, 45], [14, 38]], '#1A3D58');
  img.rect(12, 12, 40, 2, C.m1);
  img.rect(30, 12, 3, 40, C.m1);
  img.rect(30, 12, 1, 40, C.m6);
  img.rect(12, 30, 40, 3, C.m1);
  img.rect(12, 30, 40, 1, C.m5);
  img.rect(16, 44, 8, 2, C.c1);
  img.rect(39, 43, 7, 3, C.m5);
  return img;
}

function makeWallVent() {
  const img = new PixelCanvas(64, 64);
  wallBase(img, false);
  bevelPlate(img, 8, 10, 48, 44, 3, C.m4, C.m6, C.m0);
  img.rect(12, 14, 40, 36, C.void);
  for (let y = 16; y <= 43; y += 6) {
    img.rect(13, y, 38, 3, C.m0);
    img.rect(13, y + 3, 38, 2, C.m5);
    img.rect(13, y + 3, 38, 1, C.m6);
  }
  return img;
}

function makeWallBase() {
  const img = new PixelCanvas(64, 64);
  wallBase(img, false);
  img.poly([[0, 48], [64, 48], [64, 64], [0, 64]], C.m1);
  img.rect(0, 48, 64, 2, C.void);
  img.rect(0, 50, 64, 3, C.m6);
  img.rect(0, 53, 64, 8, C.m4);
  img.rect(0, 61, 64, 3, C.m0);
  for (const x of [10, 30, 50]) rivet(img, x, 56);
  return img;
}

function makeWallCap() {
  const img = new PixelCanvas(64, 64);
  wallBase(img, false);
  img.rect(0, 51, 64, 3, C.void);
  img.rect(0, 54, 64, 6, C.m5);
  img.rect(0, 54, 64, 1, C.m7);
  img.rect(0, 60, 64, 3, C.m0);
  return img;
}

function makeWallLight() {
  const img = new PixelCanvas(64, 64);
  wallBase(img, false);
  // 克制的像素阶梯局部照明（非模糊光晕）
  img.dither(19, 10, 26, 44, C.c0, 5);
  img.dither(22, 13, 20, 38, C.c1, 5);
  bevelPlate(img, 21, 11, 22, 42, 3, C.m1, C.m6, C.void);
  img.rect(26, 15, 12, 34, C.c0);
  img.rect(27, 16, 10, 32, C.c2);
  img.rect(29, 18, 6, 28, C.white);
  img.rect(26, 15, 10, 1, C.c3);
  return img;
}

function makePipeH() {
  const img = new PixelCanvas(64, 64);
  wallBase(img, true);
  img.rect(0, 20, 64, 24, C.void);
  img.rect(0, 22, 64, 20, C.m4);
  img.rect(0, 23, 64, 3, C.m7);
  img.rect(0, 24, 64, 1, C.m8);
  img.rect(0, 28, 64, 7, C.m5);
  img.rect(0, 35, 64, 6, C.m2);
  // 中央法兰盘与卡箍螺栓（左右边缘保持纯管体以无缝拼接）
  bevelPlate(img, 26, 17, 12, 30, 2, C.m3, C.m7, C.m0);
  img.rect(31, 19, 2, 26, C.m1);
  img.rect(28, 22, 2, 2, C.m8);
  img.rect(28, 40, 2, 2, C.m8);
  img.rect(29, 27, 6, 3, C.c1);
  return img;
}

function makePipeV() {
  const img = new PixelCanvas(64, 64);
  wallBase(img, true);
  img.rect(20, 0, 24, 64, C.void);
  img.rect(22, 0, 20, 64, C.m4);
  img.rect(23, 0, 3, 64, C.m7);
  img.rect(24, 0, 1, 64, C.m8);
  img.rect(29, 0, 6, 64, C.m5);
  img.rect(35, 0, 5, 64, C.m2);
  bevelPlate(img, 17, 26, 30, 12, 2, C.m3, C.m7, C.m0);
  img.rect(19, 31, 26, 2, C.m1);
  img.rect(22, 28, 2, 2, C.m8);
  img.rect(40, 28, 2, 2, C.m8);
  img.rect(29, 29, 5, 4, C.c1);
  return img;
}

function makeCeilingBeam() {
  const img = new PixelCanvas(64, 64, rgba(C.m1));
  // 深色桁架背景 + 上下主梁 + 交叉斜撑
  img.rect(0, 0, 64, 12, C.m4);
  img.rect(0, 0, 64, 2, C.m7);
  img.rect(0, 10, 64, 3, C.m0);
  img.rect(0, 52, 64, 12, C.m4);
  img.rect(0, 52, 64, 2, C.m6);
  img.rect(0, 62, 64, 2, C.void);
  img.line(10, 13, 50, 51, C.m0, 8);
  img.line(10, 13, 50, 51, C.m5, 5);
  img.line(10, 14, 50, 52, C.m7, 1);
  img.line(54, 13, 14, 51, C.m0, 8);
  img.line(54, 13, 14, 51, C.m3, 5);
  img.line(13, 31, 51, 31, C.m6, 1);
  img.rect(0, 28, 64, 7, C.m0);
  img.rect(0, 29, 64, 5, C.m4);
  img.rect(0, 30, 64, 1, C.m7);
  img.rect(26, 31, 12, 2, C.c0);
  return img;
}

function makeDoor() {
  const img = new PixelCanvas(128, 192, rgba(C.m1));
  // 外部重型门框（128x192，供 2x3 tile 无缝裁切）
  img.chamfer(0, 0, 128, 192, 6, C.void);
  img.chamfer(2, 2, 124, 190, 5, C.m4);
  img.rect(6, 2, 116, 2, C.m7);
  img.rect(2, 6, 2, 178, C.m6);
  img.rect(123, 6, 2, 178, C.m0);
  // 门楣状态舱
  bevelPlate(img, 12, 10, 104, 20, 3, C.m1, C.m6, C.m0);
  img.rect(20, 15, 52, 8, C.void);
  img.rect(23, 17, 46, 4, C.c2);
  img.rect(25, 17, 40, 2, C.white);
  for (const x of [80, 88, 96]) {
    img.rect(x, 16, 4, 6, C.m5);
    img.rect(x, 16, 4, 2, C.c1);
  }

  // 门洞内腔与左右门页
  img.rect(12, 34, 104, 144, C.void);
  for (const [x0, flip] of [[16, false], [66, true]]) {
    img.rect(x0, 36, 46, 140, C.m3);
    img.rect(x0 + (flip ? 42 : 2), 36, 2, 140, C.m6);
    img.rect(x0 + (flip ? 2 : 42), 36, 2, 140, C.m0);
    // 上下装甲嵌板（阶梯斜角）
    img.chamfer(x0 + 5, 44, 36, 52, 4, C.m0);
    img.chamfer(x0 + 7, 46, 32, 48, 3, C.m4);
    img.rect(x0 + 10, 47, 26, 2, C.m6);
    img.poly([[x0 + 9, 50], [x0 + 31, 50], [x0 + 9, 78]], C.m5);
    // 观察窄窗
    bevelPlate(img, x0 + 11, 56, 24, 18, 2, C.m1, C.m6, C.m0);
    img.rect(x0 + 14, 59, 18, 12, C.navy1);
    img.poly([[x0 + 15, 60], [x0 + 25, 60], [x0 + 15, 69]], C.navy2);
    img.rect(x0 + 14, 69, 18, 1, C.c1);

    // 下部踢板与斜向钢纹
    img.chamfer(x0 + 5, 108, 36, 56, 3, C.m1);
    for (let k = 0; k < 4; k++) {
      img.line(x0 + 9 + k * 8, 156, x0 + 21 + k * 8, 120, C.m2, 3);
    }
    img.rect(x0 + 7, 148, 32, 3, C.m5);
    img.rect(x0 + 7, 157, 32, 2, C.m4);
    for (const y of [40, 170]) {
      rivet(img, x0 + 4, y);
      rivet(img, x0 + 39, y);
    }
  }

  // 中缝能量导轨与液压侧柱（门缝在 x=63..64 对称）
  img.rect(61, 36, 6, 140, C.void);
  img.rect(61, 38, 2, 136, C.c2);
  img.rect(65, 38, 2, 136, C.c2);
  img.rect(62, 42, 1, 128, C.white);
  img.rect(65, 42, 1, 128, C.c3);
  for (const x of [6, 115]) {
    img.rect(x, 38, 7, 132, C.m1);
    img.rect(x + 2, 40, 3, 128, C.m6);
    img.rect(x + 1, 64, 5, 8, C.m5);
    img.rect(x + 1, 132, 5, 8, C.m5);
  }

  // 门槛
  img.rect(4, 178, 120, 12, C.m4);
  img.rect(4, 178, 120, 2, C.m7);
  img.rect(14, 182, 100, 3, C.m1);
  for (let x = 20; x < 104; x += 12) img.rect(x, 182, 6, 2, C.c0);
  return img;
}

function makeFgStrut() {
  const img = new PixelCanvas(64, 64);
  // 前景剪影保留透明空隙，不能遮挡主要角色区域
  img.rect(14, 0, 36, 64, C.void);
  img.rect(17, 0, 28, 64, C.m1);
  img.rect(17, 0, 3, 64, C.m4);
  img.rect(20, 0, 1, 64, C.m6);
  img.rect(41, 0, 4, 64, C.m0);
  img.rect(11, 12, 42, 8, C.m0);
  img.rect(13, 14, 38, 4, C.m3);
  img.rect(24, 30, 16, 3, C.c0);
  img.rect(27, 30, 8, 2, C.c1);
  return img;
}

export async function buildTiles() {
  const tiles = new Array(27);

  tiles[TILE.floor_metal_top] = (() => {
    const img = new PixelCanvas(64, 64);
    floorBodyBase(img);
    lip(img);
    return img;
  })();

  tiles[TILE.floor_grid_top] = (() => {
    const img = new PixelCanvas(64, 64);
    floorBodyBase(img);
    lip(img);
    // 工业网格地板：深槽 + 金属格栅齿 + 底部承重梁
    img.rect(0, 11, 64, 21, C.void);
    for (let x = 2; x < 64; x += 8) {
      img.rect(x, 12, 4, 18, C.m5);
      img.rect(x, 12, 4, 1, C.m8);
      img.rect(x, 12, 1, 18, C.m6);
      img.rect(x + 3, 13, 1, 17, C.m1);
    }
    img.rect(0, 20, 64, 2, C.m3);
    img.rect(0, 30, 64, 2, C.m6);
    return img;
  })();

  tiles[TILE.floor_energy_top] = (() => {
    const img = new PixelCanvas(64, 64);
    floorBodyBase(img);
    lip(img);
    // 能源地板：内嵌窄导能槽，光集中在凹槽内部
    bevelPlate(img, 0, 11, 64, 15, 0, C.m1, C.m5, C.m0);
    img.rect(0, 14, 64, 8, C.void);
    img.rect(0, 15, 64, 6, C.c0);
    img.rect(0, 16, 64, 4, C.c2);
    img.rect(0, 17, 64, 2, C.white);
    for (const x of [10, 42]) {
      img.rect(x, 14, 5, 8, C.m4);
      img.rect(x + 1, 15, 3, 6, C.m6);
    }
    return img;
  })();

  tiles[TILE.floor_body] = (() => {
    const img = new PixelCanvas(64, 64);
    floorBodyBase(img);
    return img;
  })();

  tiles[TILE.floor_body_seam] = (() => {
    const img = new PixelCanvas(64, 64);
    floorBodyBase(img, 'seam');
    return img;
  })();

  tiles[TILE.floor_edge_left_top] = (() => {
    const img = new PixelCanvas(64, 64);
    floorBodyBase(img);
    lip(img);
    edgeCapLeft(img);
    return img;
  })();
  tiles[TILE.floor_edge_right_top] = (() => {
    const img = new PixelCanvas(64, 64);
    floorBodyBase(img);
    lip(img);
    edgeCapRight(img);
    return img;
  })();
  tiles[TILE.floor_edge_left] = (() => {
    const img = new PixelCanvas(64, 64);
    floorBodyBase(img);
    edgeCapLeft(img);
    return img;
  })();
  tiles[TILE.floor_edge_right] = (() => {
    const img = new PixelCanvas(64, 64);
    floorBodyBase(img);
    edgeCapRight(img);
    return img;
  })();

  tiles[TILE.wall_panel] = makeWallPanel();
  tiles[TILE.wall_panel_alt] = makeWallPanelAlt();
  tiles[TILE.wall_base] = makeWallBase();
  tiles[TILE.wall_cap] = makeWallCap();
  tiles[TILE.wall_light] = makeWallLight();
  tiles[TILE.wall_pipe_h] = makePipeH();
  tiles[TILE.wall_pipe_v] = makePipeV();
  tiles[TILE.ceiling_beam] = makeCeilingBeam();
  tiles[TILE.wall_window] = makeWallWindow();
  tiles[TILE.wall_vent] = makeWallVent();
  tiles[TILE.fg_strut] = makeFgStrut();
  tiles[TILE.collision] = new PixelCanvas(64, 64);

  const door = makeDoor();
  const doorTiles = [
    [0, 0], [64, 0],
    [0, 64], [64, 64],
    [0, 128], [64, 128],
  ];
  doorTiles.forEach(([x, y], i) => {
    tiles[TILE.door_tl + i] = cropPixels(door, x, y, S, S);
  });

  const cols = 8;
  const rows = Math.ceil(tiles.length / cols);
  const canvas = sharp({
    create: { width: cols * S, height: rows * S, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).composite(
    tiles.map((img, i) => ({
      input: img.data,
      raw: { width: S, height: S, channels: 4 },
      left: (i % cols) * S,
      top: Math.floor(i / cols) * S,
    })),
  );
  await saveSharp(canvas, 'tilesets/lab_tiles.png');

  const meta = {
    image: 'tilesets/lab_tiles.png',
    tileWidth: S,
    tileHeight: S,
    columns: cols,
    rows,
    style: '32-bit Hi-Bit pixel art / art.md palette',
    tiles: TILE,
  };
  await saveText('tilesets/lab_tiles.json', JSON.stringify(meta, null, 2));
  return meta;
}

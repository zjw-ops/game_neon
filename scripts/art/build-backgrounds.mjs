// 32-bit / Hi-Bit 像素风视差背景与宽幅场景背景条。
// 遵循 art.md §2 色板、§9.3 三层视差：Far 巨型建筑结构 / Mid 工业与实验设备 / Foreground 近景钢架剪影。
// 所有图像原生在逻辑像素网格绘制并以 2x 最近邻放大，且按周期图案保证横向无缝循环。
import { OUT_DIR } from './common.mjs';
import { PixelCanvas, rgba, saveHiBit } from './pixel-canvas.mjs';

const PAL = {
  sky0: '#080E18',
  sky1: '#0B1422',
  sky2: '#0F1B2C',
  deepNavy: '#111D30',
  navy2: '#152740',
  navy3: '#19324E',
  haze: '#1D3D5B',
  spaceBlack: '#10151E',
  dark0: '#0A1019',
  dark1: '#131D2A',
  industrial: '#202B38',
  steelDark: '#29384A',
  steel: '#39485A',
  steelLight: '#53677D',
  lightGray: '#AEBBCB',
  cyanDeep: '#06485E',
  cyanDark: '#007F9E',
  cyan: '#00D9FF',
  cyanSoft: '#7CEBFF',
  blue: '#168BFF',
  white: '#F4F7FF',
  red: '#FF5D72',
};

/** 阶梯色带 + Bayer 过渡的天空，比平滑渐变更有 32-bit 像素质感。 */
function paintSky(img, stops, horizonY) {
  const height = img.height;
  for (let y = 0; y < height; y++) {
    const t = Math.min(1, y / Math.max(1, horizonY));
    let s = 0;
    while (s < stops.length - 2 && t > stops[s + 1][0]) s++;
    const [t0, c0] = stops[s];
    const [t1, c1] = stops[s + 1];
    const local = (t - t0) / Math.max(0.0001, t1 - t0);
    const band = Math.floor(local * 6); // 每段量化成 6 个色阶
    const color = band >= 5 ? c1 : c0;
    img.rect(0, y, img.width, 1, color);
  }
  // 过渡区稀疏有序抖动，柔化色阶但不模糊像素
  for (let i = 0; i < stops.length - 1; i++) {
    const y = Math.round(stops[i][0] * horizonY);
    img.dither(0, y - 4, img.width, 8, stops[i + 1][1], 6);
  }
}

/** 远处巨型环状能源设施剪影（几何结构，低对比，不抢角色）。 */
function drawMegaRing(img, cx, cy, r, color, rimColor) {
  img.ring(cx, cy, r + 8, r - 4, color);
  img.ring(cx, cy, r + 2, r - 2, rimColor);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(a) * (r + 4));
    const y = Math.round(cy + Math.sin(a) * (r + 4));
    img.rect(x - 3, y - 3, 6, 6, color);
  }
}

/** 冷却塔 / 反应堆烟囱（像素阶梯轮廓）。 */
function drawCoolingTower(img, cx, baseY, w, h, body, rim, light) {
  const left = Math.round(cx - w / 2);
  const neckW = Math.round(w * 0.72);
  const neckLeft = Math.round(cx - neckW / 2);
  const topY = baseY - h;
  // 用逐行宽度形成双曲线冷却塔轮廓（纯整数像素）
  for (let y = 0; y < h; y++) {
    const t = y / h;
    const rowW = Math.round(neckW + (w - neckW) * (t * t) + (t < 0.12 ? (0.12 - t) * neckW * 1.2 : 0));
    const x = Math.round(cx - rowW / 2);
    img.rect(x, topY + y, rowW, 1, body);
    img.rect(x, topY + y, 2, 1, light);
    if (y % 11 === 0) img.rect(x + 2, topY + y, rowW - 4, 1, rim);
  }
  img.rect(neckLeft, topY, neckW, 3, rim);
  img.rect(neckLeft + 2, topY + 1, neckW - 4, 2, PAL.dark0);
  img.rect(left + 4, baseY - 4, w - 8, 4, body);
}

function drawGantry(img, x, y, w, h, color, accent) {
  img.rect(x, y, 8, h, color);
  img.rect(x + w - 8, y, 8, h, color);
  img.rect(x - 8, y, w + 16, 9, color);
  img.rect(x - 8, y, w + 16, 2, accent);
  for (let k = 0; k < 5; k++) {
    const sx = x + 6 + k * ((w - 12) / 5);
    img.line(sx, y + 9, sx + (w / 10), y + 24, color, 3);
  }
  // 小车与吊索
  img.rect(x + w * 0.55, y + 7, 18, 7, color);
  img.rect(x + w * 0.55 + 8, y + 14, 2, h * 0.42, color);
}

/** 中景储液罐 / 能源容器，像素切角与窄能量液位窗。 */
function drawTank(img, cx, baseY, w, h, withLight = true) {
  const x = Math.round(cx - w / 2);
  const top = Math.round(baseY - h);
  // 支脚
  img.rect(x + 5, baseY - 8, 7, 8, PAL.dark0);
  img.rect(x + w - 12, baseY - 8, 7, 8, PAL.dark0);
  // 罐身（阶梯圆顶 + 切角底）
  img.chamfer(x, top, w, h - 8, 6, PAL.dark0);
  img.chamfer(x + 2, top + 2, w - 4, h - 12, 5, PAL.steelDark);
  img.rect(x + 5, top + 6, 6, h - 22, '#34485D');
  img.rect(x + 11, top + 8, 2, h - 26, '#3D5268');
  img.rect(x + w - 10, top + 6, 6, h - 20, PAL.dark1);
  // 加固箍
  for (const fy of [0.25, 0.55, 0.82]) {
    const yy = Math.round(top + h * fy);
    img.rect(x - 2, yy, w + 4, 5, PAL.dark0);
    img.rect(x - 2, yy, w + 4, 2, PAL.steel);
    img.rect(x + 2, yy + 1, w - 4, 1, PAL.steelLight);
  }
  // 顶部阀管与法兰
  img.rect(cx - 4, top - 12, 8, 12, PAL.steelDark);
  img.rect(cx - 7, top - 14, 14, 4, PAL.steel);
  img.rect(cx - 7, top - 14, 14, 1, PAL.steelLight);
  if (withLight) {
    // 窄液位观察窗，青色克制地点亮局部
    img.rect(x + w - 17, top + 18, 6, Math.round(h * 0.32), PAL.dark0);
    img.rect(x + w - 15, top + 21, 2, Math.round(h * 0.32) - 7, PAL.cyanDark);
    img.rect(x + w - 15, top + 21, 1, 4, PAL.cyanSoft);
  }
}

/** 实验设备机柜：非角色尺寸参照的纯背景几何设备。 */
function drawMachineCabinet(img, x, baseY, w, h, accent = PAL.cyanDark) {
  const top = baseY - h;
  img.chamfer(x, top, w, h, 4, PAL.dark0);
  img.chamfer(x + 2, top + 2, w - 4, h - 2, 3, PAL.industrial);
  img.rect(x + 4, top + 3, w - 10, 1, PAL.steel);
  // 斜切显示屏与散热格栅
  img.poly([[x + 8, top + 10], [x + w - 10, top + 10], [x + w - 15, top + 26], [x + 8, top + 26]], PAL.dark0);
  img.rect(x + 12, top + 14, w - 30, 6, accent);
  img.rect(x + 13, top + 14, w - 34, 2, PAL.cyanSoft);
  for (let yy = top + 34; yy < top + h - 10; yy += 6) {
    img.rect(x + 8, yy, w - 16, 2, PAL.dark0);
    img.rect(x + 8, yy + 2, w - 16, 1, PAL.steelDark);
  }
}

function drawCatwalk(img, x0, x1, y, color, railColor) {
  img.rect(x0, y, x1 - x0, 5, color);
  img.rect(x0, y, x1 - x0, 1, railColor);
  img.rect(x0, y - 15, x1 - x0, 2, color);
  for (let x = x0; x <= x1; x += 16) img.rect(x, y - 15, 2, 15, color);
  for (let x = x0; x < x1 - 20; x += 32) {
    img.line(x, y + 5, x + 24, y + 22, color, 3);
    img.line(x + 24, y + 5, x, y + 22, color, 2);
  }
}

/** 横向跨管线（带支撑环与内部暗色能量线）。 */
function drawPipeRun(img, x0, x1, y, thickness, body, hi, glow) {
  img.rect(x0, y - Math.floor(thickness / 2) - 2, x1 - x0, thickness + 4, PAL.dark0);
  img.rect(x0, y - Math.floor(thickness / 2), x1 - x0, thickness, body);
  img.rect(x0, y - Math.floor(thickness / 2) + 1, x1 - x0, 2, hi);
  if (glow) img.rect(x0, y + 1, x1 - x0, 1, glow);
  for (let x = x0 + 28; x < x1 - 10; x += 56) {
    img.rect(x, y - Math.floor(thickness / 2) - 4, 5, thickness + 8, PAL.dark0);
    img.rect(x + 1, y - Math.floor(thickness / 2) - 3, 3, thickness + 6, PAL.steel);
  }
}

// ---------- 全屏 Far（2560x720，供 ART SLICE 等完整视差背景使用） ----------
function buildFarFull() {
  const W = 1280;
  const H = 360;
  const img = new PixelCanvas(W, H);
  paintSky(img, [[0, PAL.sky0], [0.38, PAL.sky1], [0.72, PAL.deepNavy], [1, PAL.navy2]], H);

  // 极淡的高空结构纵梁与微尘灯点（固定种子图案，按 640 周期重复）
  for (let p = -640; p < W + 640; p += 640) {
    for (const [dx, y, s] of [[42, 28, 1], [188, 64, 1], [316, 36, 1], [522, 78, 1], [590, 22, 1]]) {
      img.rect(p + dx, y, s, s, PAL.navy3);
    }
    // 远景超大型相位/反应堆环与支撑塔
    drawMegaRing(img, p + 330, 118, 86, '#13273D', '#18344E');
    img.rect(p + 316, 190, 28, 170, '#102236');
    drawCoolingTower(img, p + 110, 292, 74, 134, '#112338', '#19324C', '#1C3B57');
    drawCoolingTower(img, p + 172, 296, 52, 102, '#102033', '#172E46', '#1B3650');
    drawCoolingTower(img, p + 510, 292, 84, 152, '#102235', '#19344E', '#1C3A55');
    drawGantry(img, p + 206, 150, 160, 130, '#12263C', '#1A3752');
    drawGantry(img, p + 430, 168, 128, 118, '#112338', '#19324C');
    // 远处尖塔与屋顶
    for (const [dx, w, top] of [[20, 34, 218], [238, 42, 204], [390, 28, 214], [592, 38, 196]]) {
      img.poly([[p + dx, 296], [p + dx, top + 12], [p + dx + w / 2, top], [p + dx + w, top + 12], [p + dx + w, 296]], '#102033');
    }
  }

  // 水平空气透视雾带（色阶过渡，非高斯模糊）
  img.rect(0, 236, W, 2, '#17304A');
  img.dither(0, 238, W, 10, '#152B44', 6);
  img.rect(0, 258, W, 18, PAL.deepNavy);

  // 更近一层的远景工业建筑群剪影（仍在 far 层，低对比）
  for (let p = -640; p < W + 640; p += 640) {
    for (const [dx, w, h] of [[0, 48, 54], [44, 32, 78], [78, 62, 44], [146, 38, 92], [186, 56, 62], [266, 70, 50], [350, 44, 84], [400, 72, 60], [484, 40, 96], [528, 64, 58], [596, 44, 72]]) {
      img.rect(p + dx, 320 - h, w, h, PAL.dark1);
      img.rect(p + dx, 320 - h, w, 2, PAL.navy3);
      img.rect(p + dx + 4, 320 - h + 4, 2, h - 8, '#1A2E45');
      // 稀疏窗灯
      for (let wy = 320 - h + 10; wy < 310; wy += 14) {
        if (((wy + dx) / 2) % 3 === 0) img.rect(p + dx + w - 10, wy, 3, 1, PAL.cyanDeep);
      }
    }
    // 建筑群之间的连桥
    img.rect(p + 60, 270, 130, 5, PAL.dark1);
    img.rect(p + 380, 264, 120, 5, PAL.dark1);
  }
  img.rect(0, 318, W, H - 318, PAL.spaceBlack);
  return img;
}

// ---------- 全屏 Mid（2560x720，透明背景，让 Far 结构透出） ----------
function drawMidUnit(img, p, baseY, dense = true) {
  // 高处汇流总管
  drawPipeRun(img, p - 4, p + 644, baseY - 228, 12, PAL.industrial, PAL.steelLight, PAL.cyanDeep);
  for (const dx of [48, 232, 446, 598]) {
    // 竖向支管与卡箍
    img.rect(p + dx - 6, baseY - 228, 12, 160, PAL.dark0);
    img.rect(p + dx - 4, baseY - 228, 8, 160, PAL.industrial);
    img.rect(p + dx - 3, baseY - 228, 2, 160, PAL.steel);
    for (let y = baseY - 212; y < baseY - 80; y += 38) img.rect(p + dx - 6, y, 12, 4, PAL.steelDark);
  }

  // 实验储罐组与机柜错落排列
  drawTank(img, p + 64, baseY, 62, 154, true);
  drawTank(img, p + 126, baseY, 48, 118, false);
  drawMachineCabinet(img, p + 168, baseY, 54, 88, PAL.cyanDeep);
  drawTank(img, p + 266, baseY, 74, 178, true);
  drawMachineCabinet(img, p + 320, baseY, 62, 104, PAL.cyanDark);
  drawTank(img, p + 414, baseY, 58, 132, true);
  drawTank(img, p + 474, baseY, 44, 104, false);
  drawMachineCabinet(img, p + 512, baseY, 68, 96, PAL.cyanDeep);
  drawTank(img, p + 604, baseY, 54, 142, true);

  // 中层巡检栈桥与连接管线
  drawCatwalk(img, p + 12, p + 250, baseY - 74, PAL.dark0, PAL.steel);
  drawCatwalk(img, p + 340, p + 628, baseY - 62, PAL.dark0, PAL.steelDark);
  drawPipeRun(img, p + 30, p + 320, baseY - 34, 8, PAL.industrial, PAL.steel, null);
  drawPipeRun(img, p + 350, p + 630, baseY - 26, 10, PAL.industrial, PAL.steelLight, PAL.cyanDeep);

  if (dense) {
    // 顶部吊装行车与细钢缆，强化能源实验室纵深
    drawGantry(img, p + 196, baseY - 268, 190, 118, PAL.dark1, PAL.steelDark);
    drawGantry(img, p + 468, baseY - 258, 140, 100, PAL.dark1, PAL.steelDark);
  }
  img.rect(p, baseY - 6, 640, 6, PAL.dark0);
}

function buildMidFull() {
  const W = 1280;
  const H = 360;
  const img = new PixelCanvas(W, H);
  for (let p = -640; p < W + 640; p += 640) drawMidUnit(img, p, 352, true);
  return img;
}

// ---------- 探索 / 竞技场专用宽幅条（避免只显示全图顶部天空） ----------
function buildFarStrip() {
  const W = 1280;
  const H = 125; // 输出 2560x250
  const img = new PixelCanvas(W, H);
  paintSky(img, [[0, PAL.sky0], [0.45, PAL.deepNavy], [1, '#17324D']], H);
  for (let p = -640; p < W + 640; p += 640) {
    drawMegaRing(img, p + 320, 54, 42, '#13273E', '#1B3954');
    drawCoolingTower(img, p + 90, 108, 56, 70, '#102033', '#19344E', '#1C3B56');
    drawCoolingTower(img, p + 138, 110, 38, 52, '#102033', '#19344E', '#1C3B56');
    drawCoolingTower(img, p + 520, 108, 62, 78, '#102033', '#19344E', '#1C3B56');
    drawGantry(img, p + 196, 56, 140, 54, '#12263C', '#1B3954');
    drawGantry(img, p + 420, 62, 110, 48, '#112338', '#19344E');
    for (const [dx, w, h] of [[0, 44, 28], [42, 32, 42], [160, 54, 32], [366, 46, 44], [568, 52, 34]]) {
      img.rect(p + dx, H - 12 - h, w, h, PAL.dark1);
      img.rect(p + dx, H - 12 - h, w, 1, PAL.navy3);
    }
  }
  img.rect(0, H - 14, W, 14, PAL.spaceBlack);
  return img;
}

function buildMidStrip() {
  const W = 1280;
  const H = 120; // 输出 2560x240，透明背景
  const img = new PixelCanvas(W, H);
  for (let p = -640; p < W + 640; p += 640) {
    // 以条带底部 118 为基座调用同一套工业设备语言
    drawMidUnit(img, p, 118, false);
  }
  return img;
}

// ---------- 近景剪影（2560x120，透明，只覆盖地面下方与边缘立柱） ----------
function buildForeground() {
  const W = 1280;
  const H = 60; // 输出 2560x120，对应 ArtSlice 底部 120px 区域
  const img = new PixelCanvas(W, H);
  for (let p = -320; p < W + 320; p += 320) {
    // 稀疏近景立柱、斜撑与底部压梁；上方大块区域透明，不遮挡角色
    img.rect(p + 24, 0, 18, H, '#090E16');
    img.rect(p + 26, 0, 3, H, '#1B2837');
    img.rect(p + 40, 0, 3, H, '#070B11');
    img.poly([[p + 42, 12], [p + 104, 44], [p + 96, 48], [p + 38, 20]], '#0A1019');
    // 顶部悬垂短管与接头
    img.rect(p + 64, 0, 5, 18, '#0A1019');
    img.rect(p + 61, 16, 11, 5, '#111A26');
    // 底部横梁与铆钉剪影
    img.rect(p, 46, 320, 14, '#090E16');
    img.rect(p, 46, 320, 2, '#1D2B3B');
    img.rect(p + 28, 24, 8, 2, PAL.cyanDeep);
    for (let x = p + 72; x < p + 300; x += 48) img.rect(x, 51, 2, 2, PAL.industrial);
  }
  return img;
}

export async function buildBackgrounds() {
  const out = [];
  const save = async (img, rel, scale = 2) => {
    await saveHiBit(img, rel, OUT_DIR, scale);
    out.push(rel);
  };

  await save(buildFarFull(), 'backgrounds/far/lab_far.png');
  await save(buildMidFull(), 'backgrounds/middle/lab_mid.png');
  await save(buildForeground(), 'backgrounds/foreground/lab_foreground.png');

  // 供 CRYSTAL HUNT / NEON CLASH 以固定屏幕高度直接平铺的宽幅条
  await save(buildFarStrip(), 'backgrounds/far/lab_far_strip.png');
  await save(buildMidStrip(), 'backgrounds/middle/lab_mid_strip.png');
  return out;
}

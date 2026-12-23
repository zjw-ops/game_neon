// 美术切片素材管线公共工具：品红抠像、裁剪、缩放、SVG 栅格化。
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..', '..');
export const SRC_DIR = path.join(ROOT, 'assets_src', 'ai');
export const OUT_DIR = path.join(ROOT, 'public', 'assets');

export const PALETTE = {
  spaceBlack: '#10151E',
  industrialDark: '#202B38',
  steelBlueGray: '#39485A',
  deepNavy: '#111D30',
  lightGray: '#AEBBCB',
  voltCyan: '#00D9FF',
  voltBlue: '#168BFF',
  titanPurple: '#965BFF',
  titanViolet: '#7138D8',
  energyWhite: '#F4F7FF',
  rewardGold: '#F5C451',
  dangerRed: '#FF5D72',
  successGreen: '#65E6A5',
};

/** 读取原始 AI 图片为 RGBA 原始缓冲。 */
export async function loadRaw(file) {
  const filePath = path.join(SRC_DIR, file);
  const { data, info } = await sharp(filePath)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: 3 };
}

/** 取四角像素的中位色作为背景色。 */
function estimateBackground(data, width, height) {
  const pts = [
    [2, 2],
    [width - 3, 2],
    [2, height - 3],
    [width - 3, height - 3],
  ];
  const ch = [0, 1, 2].map((c) => pts.map(([x, y]) => data[(y * width + x) * 3 + c]).sort((a, b) => a - b));
  return [ch[0][1], ch[1][1], ch[2][1]];
}

/**
 * 品红背景抠像。
 * 用「品红度」M = min(R,B) - G 判定背景：背景 M 很高，而青/蓝/白/深灰前景 M≈0。
 * 软边后做反混合去掉边缘混入的背景色，并对残留品红做去溢色。
 * exclude: 需要强制清空的矩形（用于去掉右下角水印），单位为原始像素。
 */
export function keyBackground(raw, { low = 18, high = 110, exclude = null } = {}) {
  const { data, width, height } = raw;
  const [br, bg, bb] = estimateBackground(data, width, height);
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const m = Math.min(r, b) - g;
      let a = 1 - Math.min(1, Math.max(0, (m - low) / (high - low)));
      if (exclude && x >= exclude.x0 && y >= exclude.y0) a = 0;
      const o = (y * width + x) * 4;
      if (a <= 0) {
        out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
        continue;
      }
      let fr = r;
      let fg = g;
      let fb = b;
      if (a < 1) {
        // 反混合：p = a*f + (1-a)*bg
        fr = (r - br * (1 - a)) / a;
        fg = (g - bg * (1 - a)) / a;
        fb = (b - bb * (1 - a)) / a;
      }
      // 去溢色：残留品红时把 R/B 压到 G 的水平
      const spill = Math.min(fr, fb) - fg;
      if (spill > 0) {
        fr -= spill;
        fb -= spill;
      }
      out[o] = clamp(fr);
      out[o + 1] = clamp(fg);
      out[o + 2] = clamp(fb);
      out[o + 3] = Math.round(a * 255);
    }
  }
  return { data: out, width, height, channels: 4 };
}

/** 删除面积过小的孤立连通块（AI 噪点、网格线残留）。 */
export function dropSmallBlobs(img, minArea) {
  const { data, width, height } = img;
  const visited = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  for (let start = 0; start < width * height; start++) {
    if (visited[start] || data[start * 4 + 3] <= 24) continue;
    let top = 0;
    let area = 0;
    stack[top++] = start;
    visited[start] = 1;
    const members = [];
    while (top > 0) {
      const p = stack[--top];
      members.push(p);
      area++;
      const x = p % width;
      const y = (p - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const q = ny * width + nx;
          if (visited[q] || data[q * 4 + 3] <= 24) continue;
          visited[q] = 1;
          stack[top++] = q;
        }
      }
    }
    if (area < minArea) {
      for (const p of members) data[p * 4 + 3] = 0;
    }
  }
  return img;
}

function clamp(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/** 计算 alpha>0 的包围盒。 */
export function alphaBounds(img, threshold = 24) {
  const { data, width, height } = img;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { x0: 0, y0: 0, x1: 0, y1: 0, width: 0, height: 0 };
  return { x0, y0, x1, y1, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

export function toSharp(img) {
  return sharp(img.data, { raw: { width: img.width, height: img.height, channels: 4 } });
}

export async function savePng(img, relPath) {
  const target = path.join(OUT_DIR, relPath);
  await mkdir(path.dirname(target), { recursive: true });
  await toSharp(img).png({ compressionLevel: 9 }).toFile(target);
  return target;
}

export async function saveSharp(instance, relPath) {
  const target = path.join(OUT_DIR, relPath);
  await mkdir(path.dirname(target), { recursive: true });
  await instance.png({ compressionLevel: 9 }).toFile(target);
  return target;
}

export async function saveText(relPath, text) {
  const target = path.join(OUT_DIR, relPath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, text, 'utf8');
  return target;
}

/** 把 SVG 字符串栅格化成 RGBA 原始缓冲。 */
export async function renderSvg(svg, width, height) {
  const { data, info } = await sharp(Buffer.from(svg))
    .resize(width, height, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: 4 };
}

/** 把若干 RGBA 原始缓冲按网格拼成一张图。 */
export async function packGrid(cells, cols, cellW, cellH) {
  const rows = Math.ceil(cells.length / cols);
  const canvas = sharp({
    create: { width: cols * cellW, height: rows * cellH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  });
  const composite = cells.map((cell, i) => ({
    input: cell.data,
    raw: { width: cell.width, height: cell.height, channels: 4 },
    left: (i % cols) * cellW,
    top: Math.floor(i / cols) * cellH,
  }));
  return canvas.composite(composite).raw().toBuffer({ resolveWithObject: true });
}

/** 从 RGBA 缓冲里取出矩形区域。 */
export function cropRaw(img, x, y, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let j = 0; j < h; j++) {
    const srcStart = ((y + j) * img.width + x) * 4;
    img.data.copy(out, j * w * 4, srcStart, srcStart + w * 4);
  }
  return { data: out, width: w, height: h, channels: 4 };
}

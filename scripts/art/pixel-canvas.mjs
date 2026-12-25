// 轻量像素画布：所有图形都以整数像素绘制，再按最近邻放大，形成干净的 32-bit / Hi-Bit 像素颗粒。
import sharp from 'sharp';

const colorCache = new Map();

export function rgba(hex, alpha = 255) {
  const key = `${hex}:${alpha}`;
  if (colorCache.has(key)) return colorCache.get(key);
  const s = hex.replace('#', '');
  const value = [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
  const out = [...value, alpha];
  colorCache.set(key, out);
  return out;
}

export class PixelCanvas {
  constructor(width, height, fill = [0, 0, 0, 0]) {
    this.width = width;
    this.height = height;
    this.data = Buffer.alloc(width * height * 4);
    if (fill[3] !== 0) this.rect(0, 0, width, height, fill);
  }

  set(x, y, color, alpha = 1) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const c = Array.isArray(color) ? color : rgba(color);
    const a = (c[3] ?? 255) / 255 * alpha;
    const o = (y * this.width + x) * 4;
    if (a >= 1) {
      this.data[o] = c[0];
      this.data[o + 1] = c[1];
      this.data[o + 2] = c[2];
      this.data[o + 3] = c[3] ?? 255;
      return;
    }
    const inv = 1 - a;
    this.data[o] = Math.round(c[0] * a + this.data[o] * inv);
    this.data[o + 1] = Math.round(c[1] * a + this.data[o + 1] * inv);
    this.data[o + 2] = Math.round(c[2] * a + this.data[o + 2] * inv);
    this.data[o + 3] = Math.min(255, Math.round(255 * a + this.data[o + 3] * inv));
  }

  rect(x, y, w, h, color, alpha = 1) {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) this.set(xx, yy, color, alpha);
    }
  }

  /** 切角矩形（斜角阶梯全部对齐像素网格）。 */
  chamfer(x, y, w, h, cut, color, alpha = 1) {
    const pts = [
      [x + cut, y], [x + w - cut - 1, y],
      [x + w - 1, y + cut], [x + w - 1, y + h - cut - 1],
      [x + w - cut - 1, y + h - 1], [x + cut, y + h - 1],
      [x, y + h - cut - 1], [x, y + cut],
    ];
    this.poly(pts, color, alpha);
  }

  poly(points, color, alpha = 1) {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
    }
    minY = Math.max(0, Math.floor(minY));
    maxY = Math.min(this.height - 1, Math.ceil(maxY));
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      const xs = [];
      for (let i = 0; i < points.length; i++) {
        const [x1, y1] = points[i];
        const [x2, y2] = points[(i + 1) % points.length];
        if ((y1 <= py && y2 > py) || (y2 <= py && y1 > py)) {
          xs.push(x1 + ((py - y1) / (y2 - y1)) * (x2 - x1));
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const x0 = Math.max(0, Math.round(xs[i]));
        const x1 = Math.min(this.width - 1, Math.round(xs[i + 1]) - 1);
        for (let x = x0; x <= x1; x++) this.set(x, y, color, alpha);
      }
    }
  }

  line(x0, y0, x1, y1, color, thickness = 1, alpha = 1) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0);
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    const r = Math.floor(thickness / 2);
    for (;;) {
      this.rect(x0 - r, y0 - r, thickness, thickness, color, alpha);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  circle(cx, cy, r, color, alpha = 1) {
    cx = Math.round(cx);
    cy = Math.round(cy);
    for (let y = -r; y <= r; y++) {
      for (let x = -r; x <= r; x++) {
        if (x * x + y * y <= r * r + r * 0.35) this.set(cx + x, cy + y, color, alpha);
      }
    }
  }

  ring(cx, cy, rOuter, rInner, color, alpha = 1) {
    for (let y = -rOuter; y <= rOuter; y++) {
      for (let x = -rOuter; x <= rOuter; x++) {
        const d = x * x + y * y;
        if (d <= rOuter * rOuter + rOuter * 0.3 && d >= rInner * rInner) this.set(cx + x, cy + y, color, alpha);
      }
    }
  }

  /** 有序 Bayer 抖动，用于金属暗部过渡与远景空气透视，不产生随机噪点。 */
  dither(x, y, w, h, color, threshold = 8) {
    const matrix = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        if (matrix[((y + yy) & 3) * 4 + ((x + xx) & 3)] < threshold) this.set(x + xx, y + yy, color);
      }
    }
  }
}

export function hash2(x, y, seed = 17) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** 最近邻整数放大，保持每个像素块边缘绝对锐利。 */
export function upscale(img, scale = 2) {
  const w = img.width * scale;
  const h = img.height * scale;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const si = (y * img.width + x) * 4;
      for (let sy = 0; sy < scale; sy++) {
        const rowBase = ((y * scale + sy) * w + x * scale) * 4;
        for (let sx = 0; sx < scale; sx++) {
          const di = rowBase + sx * 4;
          out[di] = img.data[si];
          out[di + 1] = img.data[si + 1];
          out[di + 2] = img.data[si + 2];
          out[di + 3] = img.data[si + 3];
        }
      }
    }
  }
  return { data: out, width: w, height: h, channels: 4 };
}

export function cropPixels(img, x, y, w, h) {
  const out = new PixelCanvas(w, h);
  for (let yy = 0; yy < h; yy++) {
    for (let xx = 0; xx < w; xx++) {
      const si = ((y + yy) * img.width + (x + xx)) * 4;
      const di = (yy * w + xx) * 4;
      out.data[di] = img.data[si];
      out.data[di + 1] = img.data[si + 1];
      out.data[di + 2] = img.data[si + 2];
      out.data[di + 3] = img.data[si + 3];
    }
  }
  return out;
}

export async function savePixelCanvas(img, relPath, outDir) {
  const { mkdir } = await import('node:fs/promises');
  const path = await import('node:path');
  const target = path.join(outDir, relPath);
  await mkdir(path.dirname(target), { recursive: true });
  await sharp(img.data, { raw: { width: img.width, height: img.height, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(target);
  return target;
}

/** 写带 2x2 像素块的 RGBA 图（输入为逻辑像素画布）。 */
export async function saveHiBit(img, relPath, outDir, scale = 2) {
  return savePixelCanvas(upscale(img, scale), relPath, outDir);
}

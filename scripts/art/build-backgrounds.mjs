// 视差背景：远景 / 中景来自 AI 生成图；前景为矢量绘制的近距离剪影条。
import sharp from 'sharp';
import { loadRaw, renderSvg, saveSharp, PALETTE } from './common.mjs';

const OUT_W = 1280;
const OUT_H = 720;
const KEEP_TOP = 0.86; // 裁掉底部（含水印与无用的地面带）

async function mirroredLayer(file, brightness, relPath) {
  const raw = await loadRaw(file);
  const cropped = await sharp(raw.data, { raw: { width: raw.width, height: raw.height, channels: 3 } })
    .extract({ left: 0, top: 0, width: raw.width, height: Math.round(raw.height * KEEP_TOP) })
    .resize(OUT_W, OUT_H, { fit: 'fill', kernel: 'lanczos3' })
    .modulate({ brightness })
    .removeAlpha()
    .raw()
    .toBuffer();

  // 左右镜像拼接，保证 TileSprite 横向循环时无缝
  const flipped = await sharp(cropped, { raw: { width: OUT_W, height: OUT_H, channels: 3 } })
    .flop()
    .raw()
    .toBuffer();
  const strip = await sharp({
    create: { width: OUT_W * 2, height: OUT_H, channels: 3, background: { r: 16, g: 21, b: 30 } },
  })
    .composite([
      { input: cropped, raw: { width: OUT_W, height: OUT_H, channels: 3 }, left: 0, top: 0 },
      { input: flipped, raw: { width: OUT_W, height: OUT_H, channels: 3 }, left: OUT_W, top: 0 },
    ])
    .png()
    .toBuffer();
  await saveSharp(sharp(strip), relPath);
  return relPath;
}

function foregroundSvg() {
  const W = 2560;
  const H = 220;
  const dark = '#0A0F17';
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    `<rect x="0" y="176" width="${W}" height="44" fill="${dark}"/>`,
    `<rect x="0" y="72" width="${W}" height="12" fill="${dark}"/>`,
    `<rect x="0" y="92" width="${W}" height="4" fill="${dark}" opacity="0.8"/>`,
  ];
  for (let i = 0; i < 4; i++) {
    const x = i * 640;
    parts.push(`<rect x="${x + 60}" y="0" width="34" height="${H}" fill="${dark}"/>`);
    parts.push(`<rect x="${x + 94}" y="0" width="8" height="${H}" fill="${dark}" opacity="0.85"/>`);
    parts.push(`<polygon points="${x + 60},176 ${x + 190},84 ${x + 204},84 ${x + 78},176" fill="${dark}"/>`);
    parts.push(`<rect x="${x + 420}" y="84" width="120" height="92" fill="${dark}"/>`);
    parts.push(`<rect x="${x + 436}" y="104" width="88" height="6" fill="${PALETTE.voltCyan}" opacity="0.35"/>`);
    parts.push(`<rect x="${x + 66}" y="40" width="22" height="5" fill="${PALETTE.voltCyan}" opacity="0.5"/>`);
    parts.push(
      `<path d="M ${x + 240} 84 Q ${x + 320} 150 ${x + 420} 84" fill="none" stroke="${dark}" stroke-width="6"/>`,
    );
  }
  parts.push('</svg>');
  return parts.join('');
}

export async function buildBackgrounds() {
  const out = [];
  out.push(await mirroredLayer('lab_bg_far_v2.jpg', 0.82, 'backgrounds/far/lab_far.png'));
  out.push(await mirroredLayer('lab_bg_mid_v2.jpg', 0.6, 'backgrounds/middle/lab_mid.png'));

  const svg = foregroundSvg();
  const rendered = await renderSvg(svg, 2560, 220);
  await saveSharp(sharp(rendered.data, { raw: { width: 2560, height: 220, channels: 4 } }), 'backgrounds/foreground/lab_foreground.png');
  out.push('backgrounds/foreground/lab_foreground.png');
  return out;
}

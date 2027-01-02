// ART SLICE 近景剪影条（2560x120，透明，只覆盖地面下方与边缘立柱）。
// 遵循 art.md §2 色板：稀疏近景钢架压住画面底部，上方留空不遮挡角色。
import { OUT_DIR } from './common.mjs';
import { PixelCanvas, saveHiBit } from './pixel-canvas.mjs';

const PAL = {
  industrial: '#202B38',
  cyanDeep: '#06485E',
};

function buildForeground() {
  const W = 1280;
  const H = 60; // 输出 2560x120，对应 ArtSlice 底部 120px 区域
  const img = new PixelCanvas(W, H);
  for (let p = -320; p < W + 320; p += 320) {
    img.rect(p + 24, 0, 18, H, '#090E16');
    img.rect(p + 26, 0, 3, H, '#1B2837');
    img.rect(p + 40, 0, 3, H, '#070B11');
    img.poly([[p + 42, 12], [p + 104, 44], [p + 96, 48], [p + 38, 20]], '#0A1019');
    img.rect(p + 64, 0, 5, 18, '#0A1019');
    img.rect(p + 61, 16, 11, 5, '#111A26');
    img.rect(p, 46, 320, 14, '#090E16');
    img.rect(p, 46, 320, 2, '#1D2B3B');
    img.rect(p + 28, 24, 8, 2, PAL.cyanDeep);
    for (let x = p + 72; x < p + 300; x += 48) img.rect(x, 51, 2, 2, PAL.industrial);
  }
  return img;
}

export async function buildForegrounds() {
  await saveHiBit(buildForeground(), 'backgrounds/foreground/lab_foreground.png', OUT_DIR, 2);
  return ['backgrounds/foreground/lab_foreground.png'];
}

// 晶块收集物：AI 生成图 → 品红抠像 → 裁切缩放。
// 角色、刀光/剑气、晶块收集特效与实验室装饰均已改为代码实时绘制，不再生成对应图片。
import sharp from 'sharp';
import { loadRaw, keyBackground, alphaBounds, cropRaw, saveSharp, dropSmallBlobs } from './common.mjs';

async function cutout(file, box, relPath) {
  const raw = await loadRaw(file);
  const keyed = dropSmallBlobs(
    keyBackground(raw, {
      exclude: { x0: Math.round(raw.width * 0.84), y0: Math.round(raw.height * 0.88) },
    }),
    1500,
  );
  const b = alphaBounds(keyed);
  const body = cropRaw(keyed, b.x0, b.y0, b.width, b.height);
  const resized = await sharp(body.data, { raw: { width: body.width, height: body.height, channels: 4 } })
    .resize(box.width, box.height, { fit: 'inside', kernel: 'lanczos3' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // 输出分辨率下的最终清理：去掉残留品红像素与孤立碎屑
  const out = { data: resized.data, width: resized.info.width, height: resized.info.height, channels: 4 };
  for (let i = 0; i < out.data.length; i += 4) {
    const magenta = Math.min(out.data[i], out.data[i + 2]) - out.data[i + 1];
    if (magenta > 40) out.data[i + 3] = 0;
  }
  dropSmallBlobs(out, 6);
  await saveSharp(sharp(out.data, { raw: { width: out.width, height: out.height, channels: 4 } }), relPath);
  return relPath;
}

export async function buildObjects() {
  return [await cutout('crystal_blue_v2.jpg', { width: 48, height: 48 }, 'objects/crystals/crystal_blue.png')];
}

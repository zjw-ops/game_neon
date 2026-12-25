// 一键重建美术垂直切片素材 → public/assets。
// 说明：角色 VOLT、刀光/剑气、晶块收集特效与实验室装饰由游戏代码实时绘制；
// 本管线生成抠像晶块、32-bit Hi-Bit 像素视差背景/背景条、像素模块化 tileset 与 Tiled 地图。
// 用法：node scripts/build-art-slice.mjs
import { buildObjects } from './art/build-objects.mjs';
import { buildBackgrounds } from './art/build-backgrounds.mjs';
import { buildTiles } from './art/build-tiles.mjs';
import { buildMap } from './art/build-map.mjs';

const started = Date.now();
console.log(`objects: ${(await buildObjects()).length} files`);
console.log(`backgrounds: ${(await buildBackgrounds()).length} files`);
const tiles = await buildTiles();
console.log(`tileset: ${tiles.image} ${tiles.columns}x${tiles.rows}`);
console.log('map:', await buildMap());
console.log(`done in ${Date.now() - started}ms`);

// 一键重建美术垂直切片素材 → public/assets。
// 说明：角色 VOLT/TITAN、刀光/剑气、晶块收集特效与实验室装饰由游戏代码或 AI 重绘素材承担；
// 本管线生成抠像晶块、ArtSlice 近景剪影条、像素模块化 tileset 与 Tiled 地图。
// 用法：node scripts/build-art-slice.mjs
import { buildObjects } from './art/build-objects.mjs';
import { buildForegrounds } from './art/build-foreground.mjs';
import { buildTiles } from './art/build-tiles.mjs';
import { buildMap } from './art/build-map.mjs';

const started = Date.now();
console.log(`objects: ${(await buildObjects()).length} files`);
console.log(`foreground: ${(await buildForegrounds()).length} files`);
const tiles = await buildTiles();
console.log(`tileset: ${tiles.image} ${tiles.columns}x${tiles.rows}`);
console.log('map:', await buildMap());
console.log(`done in ${Date.now() - started}ms`);

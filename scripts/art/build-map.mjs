// 生成 ENERGY LAB 垂直切片的 Tiled JSON 地图（44x12 tile，64x64）。
// 图层遵循 art.md §9.2：Background / Parallax / BackDecoration / Ground / Collision / Objects / Foreground / VFX。
import { saveText } from './common.mjs';
import { TILE } from './build-tiles.mjs';

const W = 44;
const H = 12;
const TS = 64;
const FLOOR_ROW = 9; // 地面顶面所在行
const WALL_ROW = 8; // 墙面最底行（墙脚）

const gid = (t) => (t === null ? 0 : t + 1);

function emptyLayer() {
  return new Array(W * H).fill(0);
}

function set(layer, x, y, t) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  layer[y * W + x] = gid(t);
}

function fill(layer, x0, y0, x1, y1, t) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(layer, x, y, t);
}

function tileLayer(id, name, data, opacity = 1) {
  return { id, name, type: 'tilelayer', width: W, height: H, x: 0, y: 0, opacity, visible: true, data };
}

function imageLayer(id, name, image, opacity = 1) {
  return { id, name, type: 'imagelayer', image, repeatx: true, repeaty: false, x: 0, y: 0, opacity, visible: true };
}

export async function buildMap() {
  const back = emptyLayer();
  const ground = emptyLayer();
  const collision = emptyLayer();
  const fore = emptyLayer();

  // ---- BackDecoration：顶部桁架、管道、后墙、立柱、门 ----
  // 上半部分留空，露出远景 / 中景视差层；后墙占 6..8 行
  fill(back, 1, 0, W - 2, 0, TILE.ceiling_beam);
  // 顶部横向管道（分段出现，避免单调）
  for (const [x0, x1] of [
    [1, 11],
    [18, 28],
    [33, 42],
  ]) {
    fill(back, x0, 1, x1, 1, TILE.wall_pipe_h);
  }
  // 后墙：基础墙板 + 结构变化（窗、通风口、灯带、检修板）
  fill(back, 1, 6, W - 2, 8, TILE.wall_panel);
  fill(back, 1, WALL_ROW, W - 2, WALL_ROW, TILE.wall_base);
  for (let x = 1; x < W - 1; x++) {
    if (x % 4 === 2) set(back, x, 7, TILE.wall_panel_alt);
  }
  // 2x2 观察窗（玻璃透出中景）
  for (const wx of [4, 20, 36]) {
    fill(back, wx, 6, wx + 1, 7, TILE.wall_window);
  }
  // 通风口
  for (const vx of [10, 26, 41]) fill(back, vx, 6, vx, 7, TILE.wall_vent);
  // 壁灯
  for (const lx of [2, 13, 18, 24, 33, 38]) set(back, lx, 6, TILE.wall_light);

  // 侧墙
  for (const x of [0, W - 1]) {
    fill(back, x, 1, x, 8, TILE.wall_panel);
    set(back, x, WALL_ROW, TILE.wall_base);
  }
  // 连接顶部与后墙的管道立柱
  for (const x of [17, 32]) fill(back, x, 2, x, 5, TILE.wall_pipe_v);

  // 两道自动门（装饰，不参与碰撞）
  const doors = [14, 29];
  for (const dx of doors) {
    set(back, dx, 6, TILE.door_tl);
    set(back, dx + 1, 6, TILE.door_tr);
    set(back, dx, 7, TILE.door_ml);
    set(back, dx + 1, 7, TILE.door_mr);
    set(back, dx, 8, TILE.door_bl);
    set(back, dx + 1, 8, TILE.door_br);
  }

  // ---- Ground：地板 ----
  const topTile = (x) => (x <= 13 ? TILE.floor_metal_top : x <= 29 ? TILE.floor_energy_top : TILE.floor_grid_top);
  for (let x = 1; x <= W - 2; x++) {
    set(ground, x, FLOOR_ROW, topTile(x));
    set(ground, x, FLOOR_ROW + 1, x % 4 === 0 ? TILE.floor_body_seam : TILE.floor_body);
    set(ground, x, FLOOR_ROW + 2, TILE.floor_body);
  }
  // 走廊矮障碍（1 tile 高，可跳过）
  const block = (x0, x1, topRow) => {
    set(ground, x0, topRow, TILE.floor_edge_left_top);
    for (let x = x0 + 1; x < x1; x++) set(ground, x, topRow, TILE.floor_metal_top);
    set(ground, x1, topRow, TILE.floor_edge_right_top);
    for (let y = topRow + 1; y <= FLOOR_ROW - 1; y++) {
      set(ground, x0, y, TILE.floor_edge_left);
      for (let x = x0 + 1; x < x1; x++) set(ground, x, y, TILE.floor_body);
      set(ground, x1, y, TILE.floor_edge_right);
    }
    fill(collision, x0, topRow, x1, FLOOR_ROW - 1, TILE.collision);
  };
  block(8, 9, FLOOR_ROW - 1);
  // 出口区高台（2 tile 高）
  block(34, 37, FLOOR_ROW - 2);

  // ---- Collision：天花板、侧墙、地面 ----
  fill(collision, 0, 0, W - 1, 0, TILE.collision);
  fill(collision, 0, 0, 0, H - 1, TILE.collision);
  fill(collision, W - 1, 0, W - 1, H - 1, TILE.collision);
  fill(collision, 1, FLOOR_ROW, W - 2, H - 1, TILE.collision);

  // ---- Foreground：近景立柱，只放在地面以下，不遮挡角色 ----
  for (const x of [5, 16, 24, 33, 40]) fill(fore, x, FLOOR_ROW + 1, x, H - 1, TILE.fg_strut);

  // ---- Objects / VFX ----
  let objectId = 1;
  const objects = [];
  const addObject = (name, kind, x, y, extra = []) => {
    objects.push({
      id: objectId++,
      name,
      type: kind,
      x,
      y,
      width: 0,
      height: 0,
      rotation: 0,
      visible: true,
      point: true,
      properties: [{ name: 'kind', type: 'string', value: kind }, ...extra],
    });
  };
  const px = (col) => col * TS;
  const py = (row) => row * TS;

  addObject('player_spawn', 'spawn', px(3) + 32, py(FLOOR_ROW));
  // 晶块：含 1 个需要跳上矮障碍、1 个在高台上（隐藏位置）
  const crystals = [
    [6, 7],
    [8.5, 6],
    [18, 7],
    [24, 5],
    [27, 7],
    [35.5, 5],
  ];
  for (const [c, r] of crystals) addObject(`crystal_${c}`, 'crystal', px(c), py(r) + 32);

  // 装饰（纯装饰，不参与碰撞）
  addObject('energy_tank', 'deco_tank', px(17), py(FLOOR_ROW));
  addObject('energy_core', 'deco_core', px(22), py(FLOOR_ROW));
  addObject('lab_bench', 'deco_bench', px(26), py(FLOOR_ROW));
  addObject('control_panel', 'deco_panel', px(19) + 32, py(7) + 32);

  const vfx = [];
  const addVfx = (name, kind, x, y) => {
    vfx.push({
      id: objectId++,
      name,
      type: kind,
      x,
      y,
      width: 0,
      height: 0,
      rotation: 0,
      visible: true,
      point: true,
      properties: [{ name: 'kind', type: 'string', value: kind }],
    });
  };
  addVfx('core_pulse', 'core_pulse', px(22), py(FLOOR_ROW) - 115);
  addVfx('tank_pulse', 'tank_pulse', px(17), py(FLOOR_ROW) - 110);

  const map = {
    compressionlevel: -1,
    height: H,
    width: W,
    infinite: false,
    layers: [
      imageLayer(1, 'Background', '../backgrounds/far/lab_far.png', 1),
      imageLayer(2, 'Parallax', '../backgrounds/middle/lab_mid.png', 1),
      imageLayer(3, 'ParallaxNear', '../backgrounds/foreground/lab_foreground.png', 1),
      tileLayer(4, 'BackDecoration', back),
      tileLayer(5, 'Ground', ground),
      tileLayer(6, 'Collision', collision),
      { id: 7, name: 'Objects', type: 'objectgroup', draworder: 'topdown', opacity: 1, visible: true, x: 0, y: 0, objects },
      tileLayer(8, 'Foreground', fore, 0.9),
      { id: 9, name: 'VFX', type: 'objectgroup', draworder: 'topdown', opacity: 1, visible: true, x: 0, y: 0, objects: vfx },
    ],
    nextlayerid: 10,
    nextobjectid: objectId,
    orientation: 'orthogonal',
    renderorder: 'right-down',
    tiledversion: '1.10.2',
    tileheight: TS,
    tilewidth: TS,
    tilesets: [
      {
        columns: 8,
        firstgid: 1,
        image: '../tilesets/lab_tiles.png',
        imageheight: 256,
        imagewidth: 512,
        margin: 0,
        name: 'lab_tiles',
        spacing: 0,
        tilecount: 27,
        tileheight: TS,
        tilewidth: TS,
      },
    ],
    type: 'map',
    version: '1.10',
  };

  await saveText('maps/energy_lab.json', JSON.stringify(map));
  return { width: W, height: H, objects: objects.length, vfx: vfx.length };
}

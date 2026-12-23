// 实验室模块化 tileset（64x64，27 个 tile）。
// 纯矢量 SVG 绘制：渐变金属、倒角高光、克制的青色能量线，统一色板与光照方向（左上）。
import sharp from 'sharp';
import { renderSvg, saveSharp, PALETTE, cropRaw, saveText } from './common.mjs';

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

const lg = (id, stops, vertical = true) => {
  const dir = vertical ? 'x1="0" y1="0" x2="0" y2="1"' : 'x1="0" y1="0" x2="1" y2="0"';
  const body = stops
    .map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`)
    .join('');
  return `<linearGradient id="${id}" ${dir}>${body}</linearGradient>`;
};

const svg = (inner, w = S, h = S) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${inner}</svg>`;

const rivet = (x, y) => `<circle cx="${x}" cy="${y}" r="1.6" fill="#0b1119"/><circle cx="${x - 0.4}" cy="${y - 0.4}" r="0.8" fill="#7d93aa" opacity="0.55"/>`;

const LIP = `
  <defs>${lg('lip', [[0, '#7f95ab'], [0.35, '#465a72'], [1, '#1b2737']])}</defs>
  <rect x="0" y="0" width="64" height="7" fill="url(#lip)"/>
  <rect x="0" y="0" width="64" height="1.2" fill="#d5e2ef" opacity="0.6"/>
  <rect x="0" y="7" width="64" height="2" fill="#060a10" opacity="0.9"/>
  <rect x="0" y="9" width="64" height="1" fill="${P.voltCyan}" opacity="0.22"/>`;

const EDGE_L = `
  <defs>${lg('el', [[0, '#6b8198'], [0.4, '#39485a'], [1, '#151e2b']], false)}</defs>
  <rect x="0" y="0" width="6" height="64" fill="url(#el)"/>
  <rect x="0" y="0" width="1.2" height="64" fill="#d5e2ef" opacity="0.45"/>
  <rect x="6" y="0" width="2" height="64" fill="#060a10" opacity="0.8"/>`;
const EDGE_R = `
  <defs>${lg('er', [[0, '#151e2b'], [0.6, '#39485a'], [1, '#6b8198']], false)}</defs>
  <rect x="58" y="0" width="6" height="64" fill="url(#er)"/>
  <rect x="62.8" y="0" width="1.2" height="64" fill="#d5e2ef" opacity="0.4"/>
  <rect x="56" y="0" width="2" height="64" fill="#060a10" opacity="0.8"/>`;

const FLOOR_BASE = (defs, body) => `
  <defs>${lg('fb', [[0, '#2f4258'], [0.42, '#223247'], [1, '#162131']])}${defs}</defs>
  <rect width="64" height="64" fill="url(#fb)"/>
  <rect x="0" y="12" width="64" height="52" fill="#0b111a" opacity="0.28"/>
  <rect x="32" y="12" width="1.5" height="52" fill="#070c12" opacity="0.5"/>
  <rect x="33.5" y="12" width="1" height="52" fill="#8aa0b6" opacity="0.12"/>
  <rect x="0" y="40" width="64" height="1.5" fill="#070c12" opacity="0.4"/>
  <rect x="0" y="41.5" width="64" height="1" fill="#8aa0b6" opacity="0.1"/>
  ${rivet(10, 20)}${rivet(54, 20)}${rivet(10, 56)}${rivet(54, 56)}
  ${body}`;

const WALL_BASE = (defs, body) => `
  <defs>${lg('wb', [[0, '#2b3a4e'], [0.5, '#202c3d'], [1, '#161f2c']])}${lg('wbp', [[0, '#33455b'], [1, '#1b2635']])}${defs}</defs>
  <rect width="64" height="64" fill="url(#wb)"/>
  <rect x="3" y="3" width="58" height="58" fill="url(#wbp)"/>
  <rect x="3" y="3" width="58" height="1.2" fill="#a9bdd2" opacity="0.28"/>
  <rect x="3" y="3" width="1.2" height="58" fill="#a9bdd2" opacity="0.18"/>
  <rect x="3" y="60" width="58" height="1.5" fill="#070b11" opacity="0.75"/>
  <rect x="60" y="3" width="1.5" height="58" fill="#070b11" opacity="0.7"/>
  <rect x="0" y="0" width="64" height="1" fill="#05080d" opacity="0.9"/>
  <rect x="0" y="0" width="1" height="64" fill="#05080d" opacity="0.9"/>
  ${rivet(8, 8)}${rivet(56, 8)}${rivet(8, 56)}${rivet(56, 56)}
  ${body}`;

const DOOR = svg(
  `
  <defs>
    ${lg('df', [[0, '#35475e'], [1, '#1c2736']])}
    ${lg('dp', [[0, '#2d3e54'], [0.5, '#223146'], [1, '#182231']])}
    ${lg('dg', [[0, P.voltCyan, 0.55], [1, P.voltCyan, 0]])}
  </defs>
  <rect width="128" height="192" fill="#141d29"/>
  <rect x="4" y="4" width="120" height="184" fill="url(#df)"/>
  <rect x="4" y="4" width="120" height="1.5" fill="#b9cde2" opacity="0.4"/>
  <rect x="4" y="4" width="1.5" height="184" fill="#b9cde2" opacity="0.25"/>
  <rect x="14" y="14" width="100" height="14" fill="#131c28"/>
  <rect x="14" y="14" width="100" height="1" fill="#8aa0b6" opacity="0.35"/>
  <rect x="52" y="18" width="24" height="6" fill="${P.voltCyan}" opacity="0.9"/>
  <rect x="56" y="19.5" width="16" height="3" fill="${P.energyWhite}" opacity="0.9"/>
  <rect x="14" y="32" width="100" height="146" fill="#0a1018"/>
  <rect x="16" y="34" width="47" height="142" fill="url(#dp)"/>
  <rect x="65" y="34" width="47" height="142" fill="url(#dp)"/>
  <rect x="16" y="34" width="47" height="1.5" fill="#b9cde2" opacity="0.35"/>
  <rect x="65" y="34" width="47" height="1.5" fill="#b9cde2" opacity="0.35"/>
  <rect x="22" y="44" width="34" height="54" fill="#162130" opacity="0.85"/>
  <rect x="22" y="44" width="34" height="1" fill="#8aa0b6" opacity="0.3"/>
  <rect x="22" y="108" width="34" height="54" fill="#162130" opacity="0.85"/>
  <rect x="22" y="108" width="34" height="1" fill="#8aa0b6" opacity="0.3"/>
  <rect x="72" y="44" width="34" height="54" fill="#162130" opacity="0.85"/>
  <rect x="72" y="44" width="34" height="1" fill="#8aa0b6" opacity="0.3"/>
  <rect x="72" y="108" width="34" height="54" fill="#162130" opacity="0.85"/>
  <rect x="72" y="108" width="34" height="1" fill="#8aa0b6" opacity="0.3"/>
  <rect x="60" y="40" width="3" height="130" fill="${P.voltCyan}" opacity="0.85"/>
  <rect x="65" y="40" width="3" height="130" fill="${P.voltCyan}" opacity="0.85"/>
  <rect x="58" y="36" width="12" height="138" fill="url(#dg)" opacity="0.4"/>
  <rect x="63" y="34" width="2" height="142" fill="#05080d"/>
  <rect x="4" y="176" width="120" height="12" fill="url(#df)"/>
  <rect x="4" y="176" width="120" height="1" fill="#b9cde2" opacity="0.3"/>
  <rect x="14" y="180" width="100" height="3" fill="${P.voltCyan}" opacity="0.35"/>`,
  128,
  192,
);

async function vector(inner) {
  const img = await renderSvg(svg(inner), S, S);
  return img.data;
}

export async function buildTiles() {
  const tiles = new Array(27);

  tiles[TILE.floor_metal_top] = await vector(
    `${FLOOR_BASE(`${lg('lip', [[0, '#7f95ab'], [0.35, '#465a72'], [1, '#1b2737']])}`, '')}
     <rect x="0" y="0" width="64" height="7" fill="url(#lip)"/>
     <rect x="0" y="0" width="64" height="1.2" fill="#d5e2ef" opacity="0.6"/>
     <rect x="0" y="7" width="64" height="2" fill="#060a10" opacity="0.9"/>
     <rect x="0" y="9" width="64" height="1" fill="${P.voltCyan}" opacity="0.22"/>`,
  );
  tiles[TILE.floor_grid_top] = await vector(
    `${FLOOR_BASE('', `
     <rect x="0" y="11" width="64" height="19" fill="#080d14"/>
     ${[6, 15, 24, 33, 42, 51]
       .map(
         (x) =>
           `<rect x="${x}" y="13" width="6" height="15" fill="url(#bar)" />`,
       )
       .join('')}
     <defs>${lg('bar', [[0, '#3d5068'], [1, '#1b2838']])}</defs>
     <rect x="0" y="30" width="64" height="1.5" fill="#05080d"/>`)}
     ${LIP}`,
  );
  tiles[TILE.floor_energy_top] = await vector(
    `${FLOOR_BASE(
      `${lg('eg', [[0, P.voltCyan, 0], [0.5, P.voltCyan, 0.32], [1, P.voltCyan, 0]])}`,
      `<rect x="0" y="10" width="64" height="14" fill="url(#eg)"/>
       <rect x="0" y="15" width="64" height="4" fill="${P.voltCyan}" opacity="0.9"/>
       <rect x="0" y="16.4" width="64" height="1.2" fill="${P.energyWhite}" opacity="0.9"/>
       <rect x="0" y="21" width="64" height="1" fill="${P.voltBlue}" opacity="0.5"/>`,
    )}
     ${LIP}`,
  );
  tiles[TILE.floor_body] = await vector(
    `<defs>${lg('fbd', [[0, '#131c29'], [1, '#0c131d']])}${lg('fb', [[0, '#2f4258'], [0.42, '#223247'], [1, '#162131']])}</defs>
     <rect width="64" height="64" fill="url(#fbd)"/>
     <rect x="0" y="0" width="64" height="10" fill="url(#fb)" opacity="0.35"/>
     <rect x="0" y="0" width="64" height="1" fill="#05080d" opacity="0.8"/>
     <rect x="32" y="0" width="1.5" height="64" fill="#05080d" opacity="0.45"/>
     ${rivet(10, 14)}${rivet(54, 14)}${rivet(10, 50)}${rivet(54, 50)}
     <rect x="0" y="52" width="64" height="12" fill="#080d14" opacity="0.5"/>`,
  );
  tiles[TILE.floor_body_seam] = await vector(
    `<defs>${lg('fbd', [[0, '#131c29'], [1, '#0c131d']])}${lg('fb', [[0, '#2f4258'], [0.42, '#223247'], [1, '#162131']])}</defs>
     <rect width="64" height="64" fill="url(#fbd)"/>
     <rect x="0" y="0" width="64" height="10" fill="url(#fb)" opacity="0.35"/>
     <rect x="0" y="0" width="64" height="1" fill="#05080d" opacity="0.8"/>
     <rect x="29" y="0" width="5" height="64" fill="#05080d" opacity="0.7"/>
     <rect x="34" y="0" width="1.2" height="64" fill="#7d93aa" opacity="0.28"/>
     <rect x="0" y="30" width="64" height="4" fill="#05080d" opacity="0.6"/>
     <rect x="0" y="34" width="64" height="1" fill="#7d93aa" opacity="0.2"/>
     <rect x="0" y="52" width="64" height="12" fill="#080d14" opacity="0.5"/>`,
  );
  tiles[TILE.floor_edge_left_top] = await vector(
    `${FLOOR_BASE('', EDGE_L)}${LIP}`,
  );
  tiles[TILE.floor_edge_right_top] = await vector(
    `${FLOOR_BASE('', EDGE_R)}${LIP}`,
  );
  tiles[TILE.floor_edge_left] = await vector(
    `<defs>${lg('fbd', [[0, '#131c29'], [1, '#0c131d']])}</defs>
     <rect width="64" height="64" fill="url(#fbd)"/>${EDGE_L}
     <rect x="0" y="0" width="64" height="1" fill="#05080d" opacity="0.8"/>`,
  );
  tiles[TILE.floor_edge_right] = await vector(
    `<defs>${lg('fbd', [[0, '#131c29'], [1, '#0c131d']])}</defs>
     <rect width="64" height="64" fill="url(#fbd)"/>${EDGE_R}
     <rect x="0" y="0" width="64" height="1" fill="#05080d" opacity="0.8"/>`,
  );

  tiles[TILE.wall_panel] = await vector(WALL_BASE('', ''));
  tiles[TILE.wall_panel_alt] = await vector(
    WALL_BASE(
      `${lg('wba', [[0, '#3a4d65'], [1, '#202e40']])}`,
      `<rect x="3" y="24" width="58" height="15" fill="url(#wba)"/>
       <rect x="3" y="24" width="58" height="1.2" fill="#c2d4e6" opacity="0.3"/>
       <rect x="3" y="38" width="58" height="1.5" fill="#070b11" opacity="0.75"/>
       <rect x="12" y="30" width="40" height="3" fill="#101a26" opacity="0.8"/>
       <rect x="12" y="30" width="40" height="1" fill="${P.voltCyan}" opacity="0.35"/>`,
    ),
  );
  tiles[TILE.wall_window] = await vector(
    WALL_BASE(
      `${lg('wg', [[0, '#0b1520'], [0.55, '#122a3d'], [1, '#0a121c']])}`,
      `<rect x="10" y="10" width="44" height="44" fill="#0a1018"/>
       <rect x="12" y="12" width="40" height="40" fill="url(#wg)"/>
       <polygon points="12,12 34,12 12,34" fill="#9fd8f5" opacity="0.1"/>
       <polygon points="40,12 52,12 12,52 12,42" fill="${P.voltCyan}" opacity="0.12"/>
       <rect x="12" y="12" width="40" height="1.2" fill="#c2d4e6" opacity="0.35"/>
       <rect x="12" y="50" width="40" height="2" fill="#070b11" opacity="0.8"/>
       <rect x="31" y="12" width="2" height="40" fill="#070b11" opacity="0.8"/>
       <rect x="12" y="31" width="40" height="2" fill="#070b11" opacity="0.8"/>
       <rect x="14" y="14" width="6" height="2" fill="${P.voltCyan}" opacity="0.6"/>`,
    ),
  );
  tiles[TILE.wall_vent] = await vector(
    WALL_BASE(
      '',
      `<rect x="10" y="12" width="44" height="40" fill="#101a26"/>
       ${[17, 24, 31, 38, 45]
         .map(
           (y) =>
             `<rect x="13" y="${y}" width="38" height="3.4" fill="#060a10"/><rect x="13" y="${y + 3.4}" width="38" height="1" fill="#8aa0b6" opacity="0.22"/>`,
         )
         .join('')}`,
    ),
  );
  tiles[TILE.wall_base] = await vector(
    WALL_BASE(
      `${lg('wbs', [[0, '#3c5069'], [1, '#1b2635']])}`,
      `<rect x="0" y="50" width="64" height="14" fill="url(#wbs)"/>
       <rect x="0" y="48" width="64" height="2" fill="#05080d" opacity="0.9"/>
       <rect x="0" y="50" width="64" height="1.2" fill="#c2d4e6" opacity="0.3"/>
       <rect x="0" y="60" width="64" height="4" fill="#0b1119" opacity="0.7"/>`,
    ),
  );
  tiles[TILE.wall_cap] = await vector(
    WALL_BASE(
      `${lg('wct', [[0, '#3c5069'], [1, '#1b2635']])}`,
      `<rect x="0" y="54" width="64" height="10" fill="url(#wct)"/>
       <rect x="0" y="52" width="64" height="2" fill="#05080d" opacity="0.9"/>
       <rect x="0" y="54" width="64" height="1.2" fill="#c2d4e6" opacity="0.3"/>
       <rect x="0" y="63" width="64" height="1" fill="#05080d"/>`,
    ),
  );
  tiles[TILE.wall_light] = await vector(
    WALL_BASE(
      `${lg('wl', [[0, P.voltCyan, 0.35], [1, P.voltCyan, 0]])}`,
      `<rect x="17" y="12" width="30" height="40" fill="url(#wl)" opacity="0.6"/>
       <rect x="22" y="14" width="20" height="36" fill="#0b1119"/>
       <rect x="25" y="17" width="14" height="30" fill="${P.voltCyan}"/>
       <rect x="28" y="20" width="8" height="24" fill="${P.energyWhite}" opacity="0.92"/>
       <rect x="24" y="16" width="16" height="1.2" fill="#c2d4e6" opacity="0.5"/>`,
    ),
  );
  tiles[TILE.wall_pipe_h] = await vector(
    WALL_BASE(
      `${lg('ph', [[0, '#5a7089'], [0.4, '#3b4d63'], [1, '#1b2737']])}`,
      `<rect x="0" y="22" width="64" height="18" fill="url(#ph)"/>
       <rect x="0" y="22" width="64" height="1.2" fill="#d5e2ef" opacity="0.4"/>
       <rect x="0" y="38" width="64" height="2" fill="#05080d" opacity="0.8"/>
       <rect x="27" y="19" width="10" height="24" fill="#18222f"/>
       <rect x="27" y="19" width="1.2" height="24" fill="#c2d4e6" opacity="0.35"/>
       <rect x="28" y="31" width="8" height="2" fill="${P.voltCyan}" opacity="0.5"/>`,
    ),
  );
  tiles[TILE.wall_pipe_v] = await vector(
    WALL_BASE(
      `${lg('pv', [[0, '#5a7089'], [0.4, '#3b4d63'], [1, '#1b2737']], false)}`,
      `<rect x="23" y="0" width="18" height="64" fill="url(#pv)"/>
       <rect x="23" y="0" width="1.2" height="64" fill="#d5e2ef" opacity="0.4"/>
       <rect x="39" y="0" width="2" height="64" fill="#05080d" opacity="0.8"/>
       <rect x="20" y="27" width="24" height="10" fill="#18222f"/>
       <rect x="20" y="27" width="24" height="1.2" fill="#c2d4e6" opacity="0.35"/>
       <rect x="29" y="30" width="6" height="4" fill="${P.voltCyan}" opacity="0.55"/>`,
    ),
  );
  tiles[TILE.ceiling_beam] = await vector(
    `<defs>${lg('cb', [[0, '#2d3e54'], [1, '#131c28']])}</defs>
     <rect width="64" height="64" fill="#0c131d"/>
     <rect x="0" y="0" width="64" height="12" fill="url(#cb)"/>
     <rect x="0" y="0" width="64" height="1.2" fill="#c2d4e6" opacity="0.35"/>
     <rect x="0" y="12" width="64" height="2" fill="#05080d" opacity="0.85"/>
     <rect x="0" y="50" width="64" height="14" fill="url(#cb)"/>
     <rect x="0" y="50" width="64" height="1.2" fill="#c2d4e6" opacity="0.3"/>
     <rect x="0" y="48" width="64" height="2" fill="#05080d" opacity="0.85"/>
     <polygon points="10,14 16,14 42,48 36,48" fill="#2d3e54"/>
     <polygon points="38,14 44,14 18,48 12,48" fill="#1c2838"/>
     <rect x="0" y="28" width="64" height="6" fill="#1b2635"/>
     <rect x="0" y="28" width="64" height="1" fill="${P.voltCyan}" opacity="0.35"/>`,
  );

  const door = await renderSvg(DOOR, 128, 192);
  const doorTiles = [
    [0, 0],
    [64, 0],
    [0, 64],
    [64, 64],
    [0, 128],
    [64, 128],
  ];
  for (const [i, [x, y]] of doorTiles.entries()) {
    tiles[TILE.door_tl + i] = cropRaw(door, x, y, S, S).data;
  }

  tiles[TILE.fg_strut] = await vector(
    `<defs>${lg('fs', [[0, '#182331'], [0.5, '#0b111a'], [1, '#060a10']], false)}</defs>
     <rect x="16" y="0" width="32" height="64" fill="url(#fs)"/>
     <rect x="16" y="0" width="1.5" height="64" fill="#5c7189" opacity="0.5"/>
     <rect x="46" y="0" width="2" height="64" fill="#03060a"/>
     <rect x="22" y="26" width="20" height="3" fill="${P.voltCyan}" opacity="0.45"/>
     <rect x="22" y="32" width="20" height="1" fill="#5c7189" opacity="0.3"/>`,
  );
  tiles[TILE.collision] = Buffer.alloc(S * S * 4);

  const cols = 8;
  const rows = Math.ceil(tiles.length / cols);
  const canvas = sharp({
    create: { width: cols * S, height: rows * S, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).composite(
    tiles.map((data, i) => ({
      input: data,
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
    tiles: TILE,
  };
  await saveText('tilesets/lab_tiles.json', JSON.stringify(meta, null, 2));
  return meta;
}

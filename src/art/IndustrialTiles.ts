import Phaser from 'phaser';

/**
 * 复用项目已有的模块化金属 tileset（public/assets/tilesets/lab_tiles.png，纯矢量 SVG 生成）
 * 与三层视差远景素材，通过 Canvas 预拼成无缝条带纹理，供探索关卡与竞技场直接使用。
 *
 * 这样避免大量零散 Sprite，同时保证金属高光、铆钉、倒角与地面接缝严格一致。
 */

const T = {
  floor_metal_top: 0,
  floor_grid_top: 1,
  floor_energy_top: 2,
  floor_body: 3,
  floor_body_seam: 4,
  wall_panel: 7,
  wall_panel_alt: 8,
  wall_base: 9,
  wall_light: 11,
  wall_pipe_h: 12,
  door_tl: 14,
  ceiling_beam: 26,
  wall_vent: 25,
  wall_window: 24,
} as const;

export function preloadIndustrialAssets(scene: Phaser.Scene): void {
  if (!scene.textures.exists('lab_tiles')) scene.load.image('lab_tiles', 'assets/tilesets/lab_tiles.png');
  if (!scene.textures.exists('lab_far')) scene.load.image('lab_far', 'assets/backgrounds/far/lab_far.png');
  if (!scene.textures.exists('lab_mid')) scene.load.image('lab_mid', 'assets/backgrounds/middle/lab_mid.png');
}

export function buildModularTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('mod_floor')) return;
  const img = scene.textures.get('lab_tiles').getSourceImage() as CanvasImageSource;
  const make = (key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): void => {
    const tex = scene.textures.createCanvas(key, w, h);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, w, h);
    draw(ctx);
    tex.refresh();
  };

  const drawTile = (ctx: CanvasRenderingContext2D, idx: number, dx: number, dy: number, dw = 64, dh = 64): void => {
    const sx = (idx % 8) * 64;
    const sy = Math.floor(idx / 8) * 64;
    ctx.drawImage(img, sx, sy, 64, 64, dx, dy, dw, dh);
  };
  const drawTileTop = (ctx: CanvasRenderingContext2D, idx: number, dx: number, dy: number, dh: number): void => {
    const sx = (idx % 8) * 64;
    const sy = Math.floor(idx / 8) * 64;
    ctx.drawImage(img, sx, sy, 64, dh, dx, dy, 64, dh);
  };

  // 地面条带：金属顶面（偶发网格板）+ 两层地板本体，深金属质感不抢角色色
  make('mod_floor', 256, 160, (ctx) => {
    drawTile(ctx, T.floor_metal_top, 0, 0);
    drawTile(ctx, T.floor_metal_top, 64, 0);
    drawTile(ctx, T.floor_metal_top, 128, 0);
    drawTile(ctx, T.floor_grid_top, 192, 0);
    for (let r = 1; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        drawTile(ctx, r === 1 && c === 2 ? T.floor_body_seam : T.floor_body, c * 64, r * 64);
      }
    }
  });

  // 平台板：22px 高倒角金属板条
  make('mod_platform', 128, 22, (ctx) => {
    drawTileTop(ctx, T.floor_metal_top, 0, 0, 22);
    drawTileTop(ctx, T.floor_metal_top, 64, 0, 22);
  });

  // 墙面拼块：工业墙板 + 局部灯带 / 窗 / 通风口，克制留白
  make('mod_wall', 256, 256, (ctx) => {
    const rows = [
      [T.wall_panel, T.wall_panel, T.wall_panel_alt, T.wall_panel],
      [T.wall_panel_alt, T.wall_pipe_h, T.wall_panel, T.wall_light],
      [T.wall_panel, T.wall_window, T.wall_panel, T.wall_panel_alt],
      [T.wall_base, T.wall_base, T.wall_base, T.wall_base],
    ];
    rows.forEach((row, r) => row.forEach((idx, c) => drawTile(ctx, idx, c * 64, r * 64)));
  });

  // 天花桁架条带
  make('mod_ceiling', 256, 64, (ctx) => {
    for (let c = 0; c < 4; c++) drawTile(ctx, T.ceiling_beam, c * 64, 0);
  });

  // 门体单页（左页 / 右页）：从 door_tl 开始的 2×3 门体中切出左右两列
  make('mod_door_left', 64, 192, (ctx) => {
    drawTile(ctx, T.door_tl, 0, 0);
    drawTile(ctx, T.door_tl + 2, 0, 64);
    drawTile(ctx, T.door_tl + 4, 0, 128);
  });
  make('mod_door_right', 64, 192, (ctx) => {
    drawTile(ctx, T.door_tl + 1, 0, 0);
    drawTile(ctx, T.door_tl + 3, 0, 64);
    drawTile(ctx, T.door_tl + 5, 0, 128);
  });
}

/** 画金属自动门门框（不含门页），供场景和门逻辑共用 */
export function drawDoorFrame(g: Phaser.GameObjects.Graphics, cx: number, floorY: number, width = 160, height = 206, accent = 0x00d9ff): void {
  const top = floorY - height;
  const left = cx - width / 2;
  // 左右立柱、门楣与门槛（中间留给两扇滑动门页，不在上层遮挡门页）
  g.fillStyle(0x2b3a4e, 1);
  g.fillRect(left - 8, top, 14, height);
  g.fillRect(left + width - 6, top, 14, height);
  g.fillStyle(0x465a72, 1);
  g.fillRect(left - 8, top, 2, height);
  g.fillStyle(0x2b3a4e, 1);
  g.fillRect(left - 10, top, width + 20, 12);
  g.fillStyle(0x4c6178, 1);
  g.fillRect(left - 10, top, width + 20, 2);
  // 门楣状态灯
  g.fillStyle(0x101822, 1);
  g.fillRect(cx - 22, top + 2, 44, 6);
  g.fillStyle(accent, 0.85);
  g.fillRect(cx - 18, top + 3, 36, 3);
  // 门槛
  g.fillStyle(0x39485a, 1);
  g.fillRect(left - 10, floorY - 6, width + 20, 6);
}

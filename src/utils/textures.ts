import Phaser from 'phaser';
import { FIGHTER_STATS, type FighterKind } from '@shared/balance';

/**
 * MILESTONE 01/02 阶段使用程序化生成的占位素材。
 * 目的：先让机制跑起来，正式像素素材在美术阶段替换同名纹理即可。
 */

export const BODY_TEXTURE: Record<FighterKind, string> = {
  VOLT: 'body-volt',
  TITAN: 'body-titan',
};

export const BLADE_TEXTURE: Record<FighterKind, string> = {
  VOLT: 'blade-volt',
  TITAN: 'blade-titan',
};

export const COLORS = {
  volt: 0x22e6ff,
  titan: 0xb14dff,
  voltBlade: 0x8ff6ff,
  titanBlade: 0xff7bf0,
  bgDeep: 0x05060f,
  bgMid: 0x0b1230,
  ground: 0x101a3a,
  grid: 0x1d2f6b,
  white: 0xffffff,
} as const;

interface BodyLayout {
  width: number;
  height: number;
  /** 纹理内 body 左上角偏移 */
  pad: number;
}

const BODY_LAYOUT: Record<FighterKind, BodyLayout> = {
  VOLT: { width: 46, height: 104, pad: 6 },
  TITAN: { width: 62, height: 124, pad: 6 },
};

/** 身体纹理以「脚底中点」为原点，用 setOrigin 时直接引用这里的值 */
export const BODY_ORIGIN: Record<FighterKind, { x: number; y: number }> = {
  VOLT: { x: 0.5, y: (BODY_LAYOUT.VOLT.pad + BODY_LAYOUT.VOLT.height) / (BODY_LAYOUT.VOLT.height + BODY_LAYOUT.VOLT.pad * 2) },
  TITAN: { x: 0.5, y: (BODY_LAYOUT.TITAN.pad + BODY_LAYOUT.TITAN.height) / (BODY_LAYOUT.TITAN.height + BODY_LAYOUT.TITAN.pad * 2) },
};

export interface BladeLayout {
  length: number;
  thickness: number;
}

export const BLADE_LAYOUT: Record<FighterKind, BladeLayout> = {
  VOLT: { length: 62, thickness: 8 },
  TITAN: { length: 92, thickness: 15 },
};

export function createProceduralTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists(BODY_TEXTURE.VOLT)) return;

  makeBody(scene, 'VOLT', COLORS.volt);
  makeBody(scene, 'TITAN', COLORS.titan);

  makeBlade(scene, BLADE_TEXTURE.VOLT, BLADE_LAYOUT.VOLT, COLORS.voltBlade);
  makeBlade(scene, BLADE_TEXTURE.TITAN, BLADE_LAYOUT.TITAN, COLORS.titanBlade);

  makeGlow(scene);
  makeSpark(scene);
  makeGround(scene);
  makeOnePixel(scene);
}

function makeBody(scene: Phaser.Scene, fighter: FighterKind, color: number): void {
  const { width: w, height: h, pad } = BODY_LAYOUT[fighter];
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // 外发光
  g.fillStyle(color, 0.12);
  g.fillRect(0, 0, w + pad * 2, h + pad * 2);
  g.fillStyle(color, 0.22);
  g.fillRect(pad * 0.5, pad * 0.5, w + pad, h + pad);

  // 躯干
  g.fillStyle(color, 1);
  g.fillRect(pad, pad, w, h);
  // 暗部
  g.fillStyle(0x000000, 0.28);
  g.fillRect(pad + w * 0.62, pad, w * 0.38, h);
  // 面罩
  g.fillStyle(FIGHTER_STATS[fighter].moveSpeed > 200 ? 0xffffff : 0xffd9ff, 0.9);
  g.fillRect(pad + w * 0.18, pad + h * 0.1, w * 0.64, Math.max(4, h * 0.07));
  // 腰带
  g.fillStyle(0xffffff, 0.35);
  g.fillRect(pad, pad + h * 0.55, w, Math.max(3, h * 0.035));

  g.generateTexture(BODY_TEXTURE[fighter], w + pad * 2, h + pad * 2);
  g.destroy();
}

function makeBlade(scene: Phaser.Scene, key: string, layout: BladeLayout, color: number): void {
  const pad = 4;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const w = layout.length;
  const h = layout.thickness;

  g.fillStyle(color, 0.25);
  g.fillRect(0, 0, w + pad * 2, h + pad * 2);
  g.fillStyle(color, 1);
  g.fillRect(pad, pad, w, h);
  g.fillStyle(0xffffff, 0.85);
  g.fillRect(pad, pad + h * 0.3, w, Math.max(1, h * 0.25));
  // 剑柄
  g.fillStyle(0x8899cc, 1);
  g.fillRect(pad - 2, pad - 4, 6, h + 8);

  g.generateTexture(key, w + pad * 2, h + pad * 2);
  g.destroy();
}

function makeGlow(scene: Phaser.Scene): void {
  const size = 128;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const steps = 24;
  for (let i = steps; i > 0; i--) {
    const r = (size / 2) * (i / steps);
    g.fillStyle(0xffffff, 0.045);
    g.fillCircle(size / 2, size / 2, r);
  }
  g.generateTexture('glow', size, size);
  g.destroy();
}

function makeSpark(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(6, 6, 6);
  g.generateTexture('spark', 12, 12);
  g.destroy();
}

function makeGround(scene: Phaser.Scene): void {
  const w = 128;
  const h = 160;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(COLORS.ground, 1);
  g.fillRect(0, 0, w, h);
  g.fillStyle(0x22e6ff, 0.85);
  g.fillRect(0, 0, w, 3);
  g.lineStyle(1, COLORS.grid, 0.55);
  for (let x = 0; x <= w; x += 32) {
    g.lineBetween(x, 0, x, h);
  }
  for (let y = 0; y <= h; y += 32) {
    g.lineBetween(0, y, w, y);
  }
  g.generateTexture('ground-tile', w, h);
  g.destroy();
}

function makeOnePixel(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xffffff, 1);
  g.fillRect(0, 0, 1, 1);
  g.generateTexture('px', 1, 1);
  g.destroy();
}

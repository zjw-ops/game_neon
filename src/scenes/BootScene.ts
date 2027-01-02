import { preloadArenas } from '@/art/ThemedArena';
import Phaser from 'phaser';
import { createProceduralTextures, COLORS } from '@/utils/textures';
import { buildModularTextures, preloadIndustrialAssets } from '@/art/IndustrialTiles';

/**
 * 启动场景：生成程序化纹理并进入主菜单。
 * 正式素材接入后，这里改为 PreloadScene 加载 atlas + 音效。
 */
export default class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload(): void {
    preloadIndustrialAssets(this);
    preloadArenas(this);
    for (const fighter of ['volt', 'titan']) {
      const key = `${fighter}_sheet`;
      if (!this.textures.exists(key)) {
        this.load.spritesheet(key, `assets/characters/${fighter}/${key}.png`, {
          frameWidth: 512,
          frameHeight: 512,
        });
      }
    }
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.bgDeep);
    createProceduralTextures(this);
    buildModularTextures(this);
    this.scene.start('MainMenuScene');
  }
}

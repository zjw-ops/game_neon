import { preloadArenas } from '@/art/ThemedArena';
import Phaser from 'phaser';
import { createProceduralTextures, COLORS } from '@/utils/textures';
import { buildModularTextures, preloadIndustrialAssets } from '@/art/IndustrialTiles';
import { ART } from '@/config/art.config';
import { drawChamferPanel, textStyle } from '@/ui/UiTheme';

/**
 * 启动场景：生成程序化纹理并进入主菜单。
 * 正式素材接入后，这里改为 PreloadScene 加载 atlas + 音效。
 */
export default class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload(): void {
    const { width, height } = this.scale;
    const x = width / 2 - 160;
    const y = height / 2;
    this.cameras.main.setBackgroundColor(ART.spaceBlack);
    const track = this.add.graphics();
    drawChamferPanel(track, x, y, 320, 16, { cut: 6, alpha: 1, fill: ART.industrialDark });
    const progress = this.add.graphics();
    this.add.text(width / 2, y - 30, '正在载入 NEON RUSH', textStyle(18, '#F4F7FF', true)).setOrigin(0.5);
    this.load.on(Phaser.Loader.Events.PROGRESS, (ratio: number) => {
      progress.clear().fillStyle(ART.voltCyan);
      const blocks = Math.floor(ratio * 39);
      for (let i = 0; i < blocks; i++) progress.fillRect(x + 4 + i * 8, y + 5, 6, 6);
    });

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

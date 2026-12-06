import Phaser from 'phaser';
import { createProceduralTextures, COLORS } from '@/utils/textures';

/**
 * 启动场景：生成程序化纹理并进入主菜单。
 * 正式素材接入后，这里改为 PreloadScene 加载 atlas + 音效。
 */
export default class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.bgDeep);
    createProceduralTextures(this);
    this.scene.start('MainMenuScene');
  }
}

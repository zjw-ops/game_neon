import Phaser from 'phaser';
import { VIEWPORT } from '@shared/balance';
import { configureRenderResolution } from '@/systems/RenderResolution';

/**
 * Phaser 游戏配置。
 * 1280×720 逻辑视口，以 2560×1440 渲染并等比适配屏幕。
 */
export const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-root',
  backgroundColor: '#10151e',
  width: VIEWPORT.width,
  height: VIEWPORT.height,
  // 像素素材单独使用最近邻采样，界面文字与矢量线条保留抗锯齿。
  pixelArt: false,
  roundPixels: false,
  callbacks: { postBoot: configureRenderResolution },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  dom: {
    createContainer: true,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  fps: {
    target: 60,
    min: 30,
  },
};

import Phaser from 'phaser';
import { ARENA } from '@shared/balance';

/**
 * Phaser 游戏配置。
 * 逻辑分辨率固定 1280x720，用 FIT 适配任意屏幕，
 * 保证两台设备看到完全一致的场地比例。
 */
export const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-root',
  backgroundColor: '#05060f',
  width: ARENA.width,
  height: ARENA.height,
  pixelArt: true,
  roundPixels: true,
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

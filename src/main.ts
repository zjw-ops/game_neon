import Phaser from 'phaser';
import { gameConfig } from '@/config/game.config';
import BootScene from '@/scenes/BootScene';
import MainMenuScene from '@/scenes/MainMenuScene';
import ConnectScene from '@/scenes/ConnectScene';
import LobbyScene from '@/scenes/LobbyScene';
import NeonClashScene from '@/scenes/NeonClashScene';

const game = new Phaser.Game({
  ...gameConfig,
  scene: [BootScene, MainMenuScene, ConnectScene, LobbyScene, NeonClashScene],
});

// 方便在浏览器控制台调试网络状态
(window as unknown as { __neon?: Phaser.Game }).__neon = game;

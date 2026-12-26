import Phaser from 'phaser';
import { gameConfig } from '@/config/game.config';
import BootScene from '@/scenes/BootScene';
import MainMenuScene from '@/scenes/MainMenuScene';
import ConnectScene from '@/scenes/ConnectScene';
import LobbyScene from '@/scenes/LobbyScene';
import FullMatchScene from '@/scenes/FullMatchScene';
import NeonClashScene from '@/scenes/NeonClashScene';
import ExploreProfileScene from '@/scenes/ExploreProfileScene';
import CrystalHuntScene from '@/scenes/CrystalHuntScene';
import TrainingScene from '@/scenes/TrainingScene';
import ArtSliceScene from '@/scenes/ArtSliceScene';

const game = new Phaser.Game({
  ...gameConfig,
  scene: [
    BootScene,
    MainMenuScene,
    ConnectScene,
    LobbyScene,
    FullMatchScene,
    NeonClashScene,
    TrainingScene,
    ExploreProfileScene,
    CrystalHuntScene,
    ArtSliceScene,
  ],
});

// 方便在浏览器控制台调试网络状态
(window as unknown as { __neon?: Phaser.Game }).__neon = game;

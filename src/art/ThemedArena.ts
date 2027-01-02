import Phaser from 'phaser';
import type { ArenaId } from '@shared/arenas';

type DecoratedArena = Exclude<ArenaId, 'core'>;
const BACKDROPS: ArenaId[] = ['core', 'abyss', 'orbit', 'sunset'];

export function preloadArenas(scene: Phaser.Scene): void {
  for (const id of BACKDROPS) {
    const key = 'arena-' + id;
    if (!scene.textures.exists(key)) scene.load.image(key, 'assets/arenas/' + id + '.png');
  }
}

const wave = (t: number, period: number, phase = 0) => Math.sin((t * Math.PI * 2) / period + phase);

/** 深渊观测站：水下光柱、上升气泡与远处鱼群剪影（叠加在 AI 背景之上） */
function abyss(scene: Phaser.Scene, layer: Phaser.GameObjects.Container) {
  const sea = scene.add.graphics();
  layer.add(sea);
  return (t: number) => {
    sea.clear();
    for (let i = 0; i < 12; i++) {
      const x = ((i * 149) % 1536) + wave(t, 11, i) * 16;
      sea.fillStyle(0x8cfff1, 0.018 + (i % 4) * 0.008);
      sea.fillTriangle(x, 0, x + 22 + ((i * 17) % 44), 0, x - 220 + 24 * wave(t, 15, i), 540);
    }
    for (let i = 0; i < 110; i++) {
      const x = (i * 173 + t * (5 + (i % 5)) + 1536) % 1536;
      const y = 560 - ((i * 97 + t * (10 + (i % 7))) % 560);
      const r = 1 + (i % 3) * 0.7;
      sea.fillStyle(0xa8fff5, 0.08 + (i % 6) * 0.03);
      sea.fillCircle(x, y, r);
    }
    sea.fillStyle(0x082a3c, 0.42);
    for (let i = 0; i < 26; i++) {
      const offset = (i * 89) % 230;
      const x = ((1080 + offset + t * 46) % 2100) - 280 + 7 * wave(t, 4.5, i);
      const y = 310 + ((i * 37) % 110) - offset * 0.15 + 13 * wave(t, 7, offset * 0.004) + 4 * wave(t, 2.2, i);
      const r = 2 + (i % 3);
      sea.fillTriangle(x - r, y - r / 2, x - r, y + r / 2, x + r * 2, y);
      sea.fillTriangle(x, y, x - r * 2, y - 1.5, x - r * 2, y + 1.5);
    }
  };
}

/** 星环船坞：闪烁星点与缓慢划过的航行灯（叠加在 AI 背景之上） */
function orbit(scene: Phaser.Scene, layer: Phaser.GameObjects.Container) {
  const g = scene.add.graphics();
  layer.add(g);
  const streaks = [
    { speed: 110, y: 132, phase: 0.1 },
    { speed: 150, y: 196, phase: 0.55 },
    { speed: 92, y: 250, phase: 0.8 },
  ];
  return (t: number) => {
    g.clear();
    for (let i = 0; i < 90; i++) {
      const x = (i * 607) % 1536;
      const y = (i * 271) % 520;
      const a = 0.2 + 0.45 * (0.5 + 0.5 * wave(t, 2 + (i % 5), i * 1.7));
      g.fillStyle(0xd5eeff, a).fillCircle(x, y, 0.8 + (i % 3) * 0.35);
    }
    for (const s of streaks) {
      const x = ((t * s.speed + s.phase * 1900) % 1900) - 180;
      const y = s.y + 9 * wave(t, 6, s.phase * 10);
      g.fillStyle(0x7fe6ff, 0.5).fillCircle(x, y, 2);
      g.fillStyle(0x7fe6ff, 0.16).fillTriangle(x, y, x - 42, y + 2, x, y + 3);
    }
  };
}

/** 暮色霓都：细雨与霓虹闪烁（叠加在 AI 背景之上） */
function sunset(scene: Phaser.Scene, layer: Phaser.GameObjects.Container) {
  const g = scene.add.graphics();
  layer.add(g);
  return (t: number) => {
    g.clear();
    for (let i = 0; i < 170; i++) {
      const y = (i * 313 + t * (260 + (i % 150))) % 605 - 24;
      const x = ((i * 839) % 1700) + 60 - y * 0.33;
      g.lineStyle(1, 0xffc0db, 0.045 + 0.025 * (i % 5)).lineBetween(x, y, x - 6, y + 18);
    }
  };
}

export function buildThemedArena(scene: Phaser.Scene, id: DecoratedArena) {
  const layer = scene.add.container(0, 0).setDepth(1);
  scene.textures.get('arena-' + id).setFilter(Phaser.Textures.FilterMode.NEAREST);
  layer.add(scene.add.image(0, 0, 'arena-' + id).setOrigin(0));
  const animate = { abyss, orbit, sunset }[id](scene, layer);
  const start = scene.time.now;
  animate(0);
  return {
    update(time: number) { animate((time - start) / 1000); },
    destroy() { layer.destroy(); },
  };
}

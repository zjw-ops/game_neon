import type Phaser from 'phaser';
import type { ArenaId } from '@shared/arenas';

type DecoratedArena = Exclude<ArenaId, 'core'>;
const layers = ['abyss', 'orbit', 'sunset', 'planet', 'rings', 'ship', 'lantern',
  'abyss-front', 'orbit-front', 'sunset-front', 'city-lights-0', 'city-lights-1', 'city-lights-2'];

export function preloadArenas(scene: Phaser.Scene): void {
  for (const name of layers) scene.load.image('arena-' + name, 'assets/arenas/' + name + '.png');
  scene.load.spritesheet('arena-manta', 'assets/arenas/manta.png', { frameWidth: 450, frameHeight: 280 });
}

const wave = (t: number, period: number, phase = 0) => Math.sin(t * Math.PI * 2 / period + phase);

function abyss(scene: Phaser.Scene, layer: Phaser.GameObjects.Container) {
  const sea = scene.add.graphics();
  layer.add(sea);
  const rays = [
    [862, 242, 1.14, -8, 28], [1066, 145, .36, 9, 43], [532, 361, .34, -10, 43],
    [-210, 222, .72, 3, 36], [-740, 320, .43, -5, 43],
  ].map(([x, y, scale, angle, speed]) => {
    const ray = scene.add.image(0, 0, 'arena-manta').setOrigin(318 / 450, .5).setScale(scale);
    layer.add(ray);
    return { x, y, angle, speed, ray };
  });
  const fish = scene.add.graphics();
  layer.add(fish);
  return (t: number) => {
    sea.clear();
    for (let i = 0; i < 27; i++) {
      const x = i * 739 % 1800 + wave(t, 9, i) * 24;
      sea.fillStyle(0x8cfff1, .015 + (i % 6) * .011)
        .fillTriangle(x, 0, x + 15 + i * 23 % 75, 0, x - 310 + 34 * wave(t, 13, i), 525);
    }
    for (let i = 0; i < 320; i++) {
      const x = (i * 659 + t * (5 + i % 7) + 10 * wave(t, 7, i) + 1536) % 1536;
      const y = 550 - (i * 137 + t * (5 + i % 11)) % 550;
      sea.fillStyle(0x99fff3, .08 + i % 8 * .055).fillRect(x, y, 1 + i % 3, 1 + i % 3);
    }
    for (const { x, y, angle, speed, ray } of rays) {
      ray.setPosition((x + 2600 + t * speed) % 2150 - 450, y + 19 * wave(t, 11, x) + 5 * wave(t, 3.4, x))
        .setAngle(angle + 3 * wave(t, 6, x)).setFrame(Math.floor((t / 3.4 + x * .01 + 10) * 24) % 24);
    }
    fish.clear().fillStyle(0x0a3044, .8);
    for (let i = 0; i < 78; i++) {
      const offset = i * 97 % 260;
      const x = (1350 + offset + t * 92) % 2000 - 450 + 9 * wave(t, 4, i);
      const y = 294 + i * 41 % 73 - offset * .23 + 25 * wave(t, 7, offset * .004) + 5 * wave(t, 2, i);
      const r = 2 + i % 4;
      fish.fillTriangle(x - r, y - r / 2, x - r, y + r / 2, x + r * 2, y);
      fish.fillTriangle(x, y, x - r * 2, y - 2, x - r * 2, y + 2);
    }
  };
}

function orbit(scene: Phaser.Scene, layer: Phaser.GameObjects.Container) {
  const stars = scene.add.graphics();
  const clouds = scene.add.graphics().setPosition(768, 306).setAngle(-16);
  const flames = scene.add.graphics();
  layer.add([stars, scene.add.image(0, 0, 'arena-planet').setOrigin(0), clouds,
    scene.add.image(0, 0, 'arena-rings').setOrigin(0), flames]);
  const ships = [.8, .36, .32].map(scale => {
    const ship = scene.add.image(0, 0, 'arena-ship').setOrigin(94 / 244, .5).setScale(scale);
    layer.add(ship);
    return ship;
  });
  return (t: number) => {
    stars.clear();
    for (let i = 0; i < 145; i++) {
      stars.fillStyle(0xd5eeff, .5 + .45 * wave(t, 2 + i % 4, i)).fillRect(i * 607 % 1536, i * 271 % 510, 2, 2);
    }
    clouds.clear();
    for (let i = 0; i < 80; i++) {
      const y = i * 73 % 336 - 168;
      const theta = t * .089 + i * 2.4;
      const visibility = Math.cos(theta);
      if (visibility <= 0) continue;
      const r = Math.sqrt(171 ** 2 - y ** 2);
      const x = r * Math.sin(theta);
      const w = Math.min(r - Math.abs(x), (40 + i % 55) * visibility);
      clouds.fillStyle(0x93cfff, .18 * visibility).fillTriangle(x - w, y, x + w, y + 2, x, y + 3 + i % 5);
    }
    flames.clear();
    const pass = (t + 3.8) % 8;
    ships.forEach((ship, i) => {
      const x = pass * 345 - 480 + [0, 109, 100][i];
      const y = [177, 149, 202][i] + 9 * wave(t, 4, i) - 13 * (pass - 4);
      ship.setPosition(x, y);
      const z = ship.scaleX;
      flames.fillStyle(0x76dcff, .55).fillTriangle(x, y - 3 * z, x - (120 + 18 * wave(t, .24, i)) * z, y + 2, x, y + 6 * z);
    });
  };
}

function sunset(scene: Phaser.Scene, layer: Phaser.GameObjects.Container) {
  const lights = [0, 1, 2].map(i => scene.add.image(0, 0, 'arena-city-lights-' + i).setOrigin(0));
  layer.add(lights);
  const rain = scene.add.graphics();
  layer.add(rain);
  const lanterns = [202, 252, 302, 1234, 1284, 1334].map(x =>
    scene.add.image(x, 309, 'arena-lantern').setOrigin(.5, 0).setDepth(3));
  return (t: number) => {
    lights.forEach((light, i) => light.setAlpha(.08 + .82 * Math.max(0, wave(t, 5, i * 2.1)) ** 3));
    lanterns.forEach((lamp, i) => lamp.setAngle(3 + 7 * wave(t, 3.5, i * .44) + 2 * wave(t, 1.8, i)));
    rain.clear();
    for (let i = 0; i < 385; i++) {
      const y = (i * 313 + t * (300 + i % 193)) % 605 - 24;
      const x = i * 839 % 1700 + 60 - y * .33;
      rain.lineStyle(1, 0xffc0db, .07 + .03 * (i % 6)).lineBetween(x, y, x - 6, y + 18);
    }
  };
}

export function buildThemedArena(scene: Phaser.Scene, id: DecoratedArena) {
  const layer = scene.add.container(0, 0).setDepth(1);
  layer.add(scene.add.image(0, 0, 'arena-' + id).setOrigin(0));
  const animate = { abyss, orbit, sunset }[id](scene, layer);
  scene.add.image(0, 0, 'arena-' + id + '-front').setOrigin(0).setDepth(2);
  scene.add.tileSprite(0, 0, 1536, 64, 'mod_ceiling').setOrigin(0).setDepth(3).setAlpha(.85);
  const start = scene.time.now;
  animate(0);
  return {
    update(time: number) { animate((time - start) / 1000); },
    destroy() { layer.destroy(); },
  };
}

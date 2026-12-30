import Phaser from 'phaser';
import { ARENA } from '@shared/balance';

interface CameraTarget {
  x: number;
  y: number;
}

const CLOSE_ZOOM = 1.18;
const CLOSE_DISTANCE = 190;
const WIDE_DISTANCE = 1100;
const SIDE_PADDING = 100;
const GROUND_SCREEN_RATIO = 0.86;

/** 跟随两名角色的中点，在拉开距离时退到能容纳整座场地的视角。 */
export class DuelCamera {
  private readonly world: Phaser.Cameras.Scene2D.Camera;
  private readonly overlay: Phaser.Cameras.Scene2D.Camera;
  private centerX = ARENA.width / 2;
  private lift = 0;
  private initialized = false;

  constructor(private readonly scene: Phaser.Scene) {
    this.world = scene.cameras.main;
    this.overlay = scene.cameras.add(0, 0, this.world.width, this.world.height, false, 'combat-hud');
  }

  buildOverlay(build: () => void): void {
    const worldObjects = this.scene.children.getChildren().slice();
    const existing = new Set(worldObjects);
    build();
    this.overlay.ignore(worldObjects);
    this.world.ignore(this.scene.children.getChildren().filter((object) => !existing.has(object)));
  }

  showInWorld(object: Phaser.GameObjects.GameObject): void {
    this.overlay.ignore(object);
  }

  update(a: CameraTarget, b: CameraTarget, delta: number): void {
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const distance = maxX - minX;
    const { width, height } = this.world;
    const wideZoom = width / ARENA.width;
    const separation = Phaser.Math.SmoothStep(distance, CLOSE_DISTANCE, WIDE_DISTANCE);
    const desiredZoom = Phaser.Math.Linear(CLOSE_ZOOM, wideZoom, separation);
    const fitZoom = width / (distance + SIDE_PADDING * 2);
    const dt = Phaser.Math.Clamp(delta, 0, 50) / 1000;
    const blend = (rate: number) => this.initialized ? 1 - Math.exp(-dt * rate) : 1;
    const zoom = Phaser.Math.Clamp(
      Phaser.Math.Linear(this.world.zoom, desiredZoom, blend(desiredZoom < this.world.zoom ? 10 : 5)),
      wideZoom, Math.min(CLOSE_ZOOM, fitZoom),
    );

    // 缓跟中点，画面边缘优先保留给角色，镜头不越过地图左右边界。
    const halfView = width / (2 * zoom);
    const minCenter = Math.max(halfView, maxX - halfView + SIDE_PADDING);
    const maxCenter = Math.min(ARENA.width - halfView, minX + halfView - SIDE_PADDING);
    this.centerX = Phaser.Math.Clamp(
      Phaser.Math.Linear(this.centerX, (minX + maxX) / 2, blend(8)), minCenter, maxCenter,
    );
    const desiredLift = Phaser.Math.Clamp((ARENA.groundY - Math.min(a.y, b.y)) * 0.32, 0, 42);
    this.lift = Phaser.Math.Linear(this.lift, desiredLift, blend(7));
    const centerY = ARENA.groundY - (GROUND_SCREEN_RATIO - 0.5) * height / zoom - this.lift;
    this.world.setZoom(zoom).centerOn(this.centerX, centerY);
    this.initialized = true;
  }
}

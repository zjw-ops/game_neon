import Phaser from 'phaser';
import { MAP_WIDTH_MULTIPLIER } from '@shared/balance';
import { preloadIndustrialAssets } from '@/art/IndustrialTiles';
import { ART, SLICE, ART_CSS, UI_FONT } from '@/config/art.config';
import SliceHud from '@/ui/SliceHud';
import VoltRig from '@/art/VoltRig';
import { spawnCrystalPickup } from '@/art/SliceFx';
import { createControlPanel, createEnergyCore, createEnergyTank, createLabBench } from '@/art/LabProps';

/** Tiled 对象坐标在类型上是可选的，这里统一取数值。 */
const num = (value: number | undefined): number => value ?? 0;

const TEXTURE_KEYS = ['lab_tiles', 'lab_far', 'lab_mid', 'lab_fore', 'crystal_blue'] as const;

/**
 * 美术垂直切片（art.md §13 第一阶段验收目标）：
 * 一个完整实验室场景 + 可拼接地板/墙体 + VOLT + 晶块 + 基础 UI + 晶块收集特效。
 * 角色、刀光、剑气与场景装饰全部由代码实时绘制，不使用角色精灵图。
 */
export default class ArtSliceScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private rig!: VoltRig;
  private facing: 1 | -1 = 1;
  private attackLockUntil = 0;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyW!: Phaser.Input.Keyboard.Key;
  private keyJ!: Phaser.Input.Keyboard.Key;
  private keyK!: Phaser.Input.Keyboard.Key;
  private keyR!: Phaser.Input.Keyboard.Key;
  private keyEsc!: Phaser.Input.Keyboard.Key;
  private hud!: SliceHud;
  private farBg!: Phaser.GameObjects.TileSprite;
  private midBg!: Phaser.GameObjects.TileSprite;
  private nearBg!: Phaser.GameObjects.TileSprite;
  private crystals!: Phaser.Physics.Arcade.Group;
  private totalCrystals = 0;
  private collected = 0;
  private lastGroundedAt = -9999;
  private jumpBufferedAt = -9999;

  constructor() {
    super('ArtSliceScene');
  }

  preload(): void {
    preloadIndustrialAssets(this);
    if (!this.cache.tilemap.exists('energy_lab')) this.load.tilemapTiledJSON('energy_lab', 'assets/maps/energy_lab.json');
    if (!this.textures.exists('lab_fore')) this.load.image('lab_fore', 'assets/backgrounds/foreground/lab_foreground.png');
    if (!this.textures.exists('crystal_blue')) this.load.image('crystal_blue', 'assets/objects/crystals/crystal_blue.png');
  }

  create(): void {
    this.collected = 0;
    this.totalCrystals = 0;
    this.facing = 1;
    this.attackLockUntil = 0;
    this.lastGroundedAt = -9999;
    this.jumpBufferedAt = -9999;

    // 环境贴图使用 32-bit Hi-Bit 像素风：最近邻采样保持像素颗粒；角色矢量骨架仍按全局设置平滑绘制
    for (const key of TEXTURE_KEYS) {
      this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    }

    const cam = this.cameras.main;
    cam.setBackgroundColor(ART.deepNavy);
    cam.roundPixels = false;

    this.buildParallax();

    const map = this.make.tilemap({ key: 'energy_lab' });
    const tileset = map.addTilesetImage('lab_tiles', 'lab_tiles');
    if (!tileset) throw new Error('tileset lab_tiles 加载失败');

    const back = map.createLayer('BackDecoration', tileset, 0, 0);
    const ground = map.createLayer('Ground', tileset, 0, 0);
    const collision = map.createLayer('Collision', tileset, 0, 0);
    const fore = map.createLayer('Foreground', tileset, 0, 0);
    if (!back || !ground || !collision || !fore) throw new Error('地图图层缺失');
    for (const layer of [back, ground, collision, fore]) layer.setScale(MAP_WIDTH_MULTIPLIER, 1);
    back.setDepth(2);
    ground.setDepth(4);
    collision.setVisible(false);
    collision.setCollisionBetween(1, 40);
    fore.setDepth(20);

    this.physics.world.gravity.y = SLICE.gravity;
    const worldWidth = map.widthInPixels * MAP_WIDTH_MULTIPLIER;
    this.physics.world.setBounds(0, 0, worldWidth, map.heightInPixels);
    cam.setBounds(0, 0, worldWidth, map.heightInPixels);

    const objects = map.getObjectLayer('Objects')?.objects ?? [];
    const spawn = objects.find((o) => o.type === 'spawn');
    if (!spawn) throw new Error('地图缺少 player_spawn');

    this.buildDecorations(objects);
    this.buildCrystals(objects);
    this.buildPlayer(num(spawn.x) * MAP_WIDTH_MULTIPLIER, num(spawn.y));
    this.buildAmbientVfx(map.getObjectLayer('VFX')?.objects ?? []);
    this.buildInput();
    this.buildAtmosphere();

    this.physics.add.collider(this.player, collision);
    this.physics.add.overlap(this.player, this.crystals, (_player, crystal) => {
      this.collect(crystal as Phaser.Physics.Arcade.Sprite);
    });

    this.hud = new SliceHud(this, this.totalCrystals, SLICE.hpMax);
    this.hud.setHp(SLICE.hpMax, SLICE.hpMax);

    cam.startFollow(this.player, true, 0.12, 0.12, 0, 24);
  }

  override update(time: number, delta: number): void {
    const cam = this.cameras.main;
    // 视差偏移取整，避免像素块在亚像素位置来回抖动
    this.farBg.tilePositionX = Math.round(cam.scrollX * 0.08);
    this.midBg.tilePositionX = Math.round(cam.scrollX * 0.3);
    this.nearBg.tilePositionX = Math.round(cam.scrollX * 1.2);

    if (Phaser.Input.Keyboard.JustDown(this.keyEsc)) {
      this.scene.start('MainMenuScene');
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyR)) {
      this.scene.restart();
      return;
    }

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const left = this.cursors.left.isDown || this.keyA.isDown;
    const right = this.cursors.right.isDown || this.keyD.isDown;
    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    body.setVelocityX(Phaser.Math.Linear(body.velocity.x, dir * SLICE.runSpeed, 0.35));
    if (dir !== 0) this.facing = dir < 0 ? -1 : 1;

    const onGround = body.blocked.down || body.touching.down;
    if (onGround) this.lastGroundedAt = time;

    const jumpPressed =
      Phaser.Input.Keyboard.JustDown(this.cursors.up) ||
      Phaser.Input.Keyboard.JustDown(this.cursors.space) ||
      Phaser.Input.Keyboard.JustDown(this.keyW);
    if (jumpPressed) this.jumpBufferedAt = time;

    if (
      time - this.jumpBufferedAt <= SLICE.jumpBufferMs &&
      time - this.lastGroundedAt <= SLICE.coyoteMs
    ) {
      body.setVelocityY(SLICE.jumpVelocity);
      this.jumpBufferedAt = -9999;
      this.lastGroundedAt = -9999;
    }

    if (time >= this.attackLockUntil) {
      if (Phaser.Input.Keyboard.JustDown(this.keyJ)) {
        this.rig.attack(false);
        this.attackLockUntil = time + 300;
      } else if (Phaser.Input.Keyboard.JustDown(this.keyK)) {
        this.rig.attack(true);
        this.attackLockUntil = time + 500;
      }
    }

    this.rig.root.setPosition(this.player.x, this.player.y);
    this.rig.update(time, delta, {
      vx: body.velocity.x,
      vy: body.velocity.y,
      onGround,
      facing: this.facing,
    });
  }

  private buildParallax(): void {
    const { width, height } = this.scale;
    this.farBg = this.add
      .tileSprite(0, 0, width, height, 'lab_far')
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(0);
    this.midBg = this.add
      .tileSprite(0, 0, width, height, 'lab_mid')
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(1)
      .setAlpha(0.95);
    // 近景剪影固定在屏幕底部，只覆盖地面主体，不遮挡角色
    this.nearBg = this.add
      .tileSprite(0, height - 120, width, 120, 'lab_fore')
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(30)
      .setAlpha(0.92);
  }

  private buildAtmosphere(): void {
    const { width, height } = this.scale;
    // 顶部与底部的渐变压暗，让视差背景更有纵深、HUD 更清晰
    const top = this.add.graphics().setScrollFactor(0).setDepth(25);
    top.fillGradientStyle(ART.spaceBlack, ART.spaceBlack, ART.spaceBlack, ART.spaceBlack, 0.62, 0.62, 0, 0);
    top.fillRect(0, 0, width, 190);
    const bottom = this.add.graphics().setScrollFactor(0).setDepth(26);
    bottom.fillGradientStyle(ART.spaceBlack, ART.spaceBlack, ART.spaceBlack, ART.spaceBlack, 0, 0, 0.55, 0.55);
    bottom.fillRect(0, height - 150, width, 150);
  }

  private buildDecorations(objects: Phaser.Types.Tilemaps.TiledObject[]): void {
    for (const obj of objects) {
      const x = num(obj.x) * MAP_WIDTH_MULTIPLIER;
      const y = num(obj.y);
      switch (obj.type) {
        case 'deco_tank':
          createEnergyTank(this, x, y);
          break;
        case 'deco_core':
          createEnergyCore(this, x, y);
          break;
        case 'deco_bench':
          createLabBench(this, x, y);
          break;
        case 'deco_panel':
          createControlPanel(this, x, y);
          break;
        default:
          break;
      }
    }
  }

  private buildCrystals(objects: Phaser.Types.Tilemaps.TiledObject[]): void {
    this.crystals = this.physics.add.group({ allowGravity: false, immovable: true });
    for (const obj of objects) {
      if (obj.type !== 'crystal') continue;
      const cx = num(obj.x) * MAP_WIDTH_MULTIPLIER;
      const cy = num(obj.y);
      const crystal = this.crystals.create(cx, cy, 'crystal_blue') as Phaser.Physics.Arcade.Sprite;
      crystal.setDepth(6).setScale(0.82);

      const glow = this.add.graphics().setPosition(cx, cy).setDepth(5).setBlendMode(Phaser.BlendModes.ADD);
      glow.fillStyle(ART.voltCyan, 0.16);
      glow.fillCircle(0, 0, 24);
      glow.fillStyle(ART.voltBlue, 0.14);
      glow.fillCircle(0, 0, 34);
      crystal.setData('glow', glow);
      this.tweens.add({
        targets: glow,
        alpha: { from: 0.45, to: 1 },
        duration: 1300,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });

      this.totalCrystals++;
      this.tweens.add({
        targets: crystal,
        y: cy - 5,
        duration: 1500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
  }

  private buildPlayer(x: number, y: number): void {
    if (!this.textures.exists('volt_body')) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1);
      g.fillRect(0, 0, SLICE.playerBodyWidth, SLICE.playerBodyHeight);
      g.generateTexture('volt_body', SLICE.playerBodyWidth, SLICE.playerBodyHeight);
      g.destroy();
    }
    this.player = this.physics.add.sprite(x, y, 'volt_body').setOrigin(0.5, 1);
    this.player.setVisible(false);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setSize(SLICE.playerBodyWidth, SLICE.playerBodyHeight);
    body.setOffset(0, 0);
    body.setCollideWorldBounds(true);

    this.rig = new VoltRig(this, x, y);
  }

  private buildAmbientVfx(objects: Phaser.Types.Tilemaps.TiledObject[]): void {
    for (const obj of objects) {
      const x = num(obj.x) * MAP_WIDTH_MULTIPLIER;
      const y = num(obj.y);
      const ring = this.add.graphics().setPosition(x, y).setDepth(2).setBlendMode(Phaser.BlendModes.ADD);
      ring.lineStyle(1.5, ART.voltCyan, 0.7);
      ring.strokeCircle(0, 0, 28);
      ring.setScale(0.4).setAlpha(0);
      this.tweens.add({
        targets: ring,
        scale: obj.type === 'core_pulse' ? 2.4 : 1.6,
        alpha: { from: 0.45, to: 0 },
        duration: 2600,
        repeat: -1,
        ease: 'Sine.Out',
      });
    }
  }

  private buildInput(): void {
    const kb = this.input.keyboard;
    if (!kb) throw new Error('需要键盘输入');
    this.cursors = kb.createCursorKeys();
    this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W);
    this.keyJ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.J);
    this.keyK = kb.addKey(Phaser.Input.Keyboard.KeyCodes.K);
    this.keyR = kb.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.keyEsc = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
  }

  private collect(crystal: Phaser.Physics.Arcade.Sprite): void {
    if (crystal.getData('taken')) return;
    crystal.setData('taken', true);
    (crystal.body as Phaser.Physics.Arcade.Body).enable = false;

    this.collected++;
    this.hud.setCrystals(this.collected);

    const { x, y } = crystal;
    this.tweens.killTweensOf(crystal);
    const glow = crystal.getData('glow') as Phaser.GameObjects.Graphics | undefined;
    if (glow) {
      this.tweens.killTweensOf(glow);
      this.tweens.add({
        targets: glow,
        alpha: 0,
        scale: 1.8,
        duration: 220,
        onComplete: () => glow.destroy(),
      });
    }

    // art.md §7.3：1 高亮 → 2/3 几何碎片向中心聚集 → 4 环形能量反馈 → 5 消失并触发 UI 反馈
    crystal.setTintFill(ART.energyWhite);
    this.tweens.add({
      targets: crystal,
      scale: 1.05,
      duration: 80,
      ease: 'Quad.Out',
      onComplete: () => {
        this.tweens.add({
          targets: crystal,
          scale: 0.25,
          alpha: 0,
          duration: 130,
          ease: 'Cubic.In',
          onComplete: () => crystal.destroy(),
        });
      },
    });

    spawnCrystalPickup(this, x, y);
    this.spawnPlusOne(x, y - 26);

    if (this.collected === this.totalCrystals) {
      this.hud.toast('已收集全部晶块 · 按 R 重置场景');
    }
  }

  private spawnPlusOne(x: number, y: number): void {
    const label = this.add
      .text(x, y, '+1', {
        fontFamily: UI_FONT,
        fontSize: '18px',
        fontStyle: '600',
        color: ART_CSS.rewardGold,
      })
      .setOrigin(0.5)
      .setDepth(14);
    this.tweens.add({
      targets: label,
      y: y - 26,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.Out',
      onComplete: () => label.destroy(),
    });
  }
}

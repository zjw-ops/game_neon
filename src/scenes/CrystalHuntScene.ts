import Phaser from 'phaser';
import { FIGHTER_STATS, type FighterKind } from '@shared/balance';
import type { ExplorationReport } from '@shared/protocol';
import {
  CRYSTAL_LABEL,
  UPGRADE_DESCRIPTIONS,
  UPGRADE_TRACKS,
  addUpgradeLevel,
  availableUpgrades,
  formatUpgradeSummary,
  resolveFighterStats,
  type UpgradeId,
} from '@shared/progression';
import {
  CRYSTAL_SCORE,
  EXPLORATION_CRYSTAL_BY_ID,
  EXPLORATION_LAYOUT,
  EXPLORATION_TUNING,
  PHASE_BRIDGE,
  explorationX,
  EXPLORE_SCORE,
  ZONES,
  type CrystalKind,
} from '@/config/exploration.config';
import { keyLabel, loadBindings, type ControlBinding } from '@/config/controls.config';
import { audio } from '@/systems/AudioManager';
import {
  createRun,
  loadProfile,
  saveProfile,
  type ExplorationProfile,
  type ExplorationRun,
} from '@/systems/ExplorationStore';
import { BODY_ORIGIN, BODY_TEXTURE, COLORS } from '@/utils/textures';
import { setFullMatchReport } from '@/systems/FullMatchStore';
import FighterRig from '@/art/FighterRig';
import { ART, MONO_FONT, UI_FONT } from '@/config/art.config';
import { buildModularTextures, drawDoorFrame, preloadIndustrialAssets } from '@/art/IndustrialTiles';
import {
  buildCrystalBackdrop,
  buildZoneEnvironment,
  drawFloorArt,
  drawPlatformArt,
  drawTerminalHousing,
  preloadZoneBackdrops,
} from '@/art/ZoneEnv';
import { createPanel, drawChamferPanel, textStyle } from '@/ui/UiTheme';
import { openPauseMenu } from '@/ui/PauseMenu';

interface CrystalView {
  id: string;
  kind: CrystalKind;
  x: number;
  y: number;
  hidden: boolean;
  sprite: Phaser.GameObjects.Image;
}

interface PuzzleNodeView {
  index: number;
  x: number;
  y: number;
  base: Phaser.GameObjects.Rectangle;
  lamp: Phaser.GameObjects.Arc;
  status: Phaser.GameObjects.Text;
}

interface Interaction {
  id: string;
  x: number;
  y: number;
  label: string;
  action: () => void;
}

interface GateView {
  id: string;
  x: number;
  sprite: Phaser.Physics.Arcade.Image;
  label: Phaser.GameObjects.Text;
  leftLeaf: Phaser.GameObjects.Image;
  rightLeaf: Phaser.GameObjects.Image;
}

interface UpgradeCardView {
  rect: Phaser.GameObjects.Rectangle;
  keyText: Phaser.GameObjects.Text;
  title: Phaser.GameObjects.Text;
  stat: Phaser.GameObjects.Text;
  level: Phaser.GameObjects.Text;
  pips: Phaser.GameObjects.Text;
  desc: Phaser.GameObjects.Text;
}

const HUD_DEPTH = 1000;
const WORLD_DEPTH = 20;
const PUZZLE_DEPTH = 30;
const PLAYER_DEPTH = 50;
/** 跳跃土狼时间与预输入缓冲（毫秒），改善起跳手感 */
const COYOTE_MS = 95;
const JUMP_BUFFER_MS = 115;

/**
 * PHASE 01 — CRYSTAL HUNT。
 * 五个连续区域、独立玩家存档、三类晶块、谜题、跳区与区域结算。
 */
export default class CrystalHuntScene extends Phaser.Scene {
  private profileName = 'PLAYER 01';
  private fighter: FighterKind = 'VOLT';
  private profile!: ExplorationProfile;
  private run!: ExplorationRun;
  private currentZoneIndex = 0;
  private completed = false;
  /** FULL MATCH 比赛模式：全新一轮、不读写本地档案 */
  private isMatch = false;

  private player!: Phaser.Physics.Arcade.Sprite;
  private rig!: FighterRig;
  private rigFacing: 1 | -1 = 1;
  private coyoteMs = 0;
  private jumpBufferMs = 0;
  private solids!: Phaser.Physics.Arcade.StaticGroup;
  private platformGroup!: Phaser.Physics.Arcade.StaticGroup;
  private bridge!: Phaser.Physics.Arcade.Image;
  private bridgeVisual!: Phaser.GameObjects.Rectangle;
  private bridgeArt: Phaser.GameObjects.Graphics | null = null;
  private secretWall!: Phaser.GameObjects.Rectangle;

  private crystals: CrystalView[] = [];
  private gates: GateView[] = [];
  private energyNodes: PuzzleNodeView[] = [];
  private mechNodes: PuzzleNodeView[] = [];
  private coreNodes: PuzzleNodeView[] = [];
  private coreHousing!: Phaser.GameObjects.Rectangle;
  private coreLamp!: Phaser.GameObjects.Arc;
  private interactions: Interaction[] = [];
  private activeInteraction: Interaction | null = null;
  private interactionGlow!: Phaser.GameObjects.Image;

  private energyProgress: number[] = [];
  private mechProgress: number[] = [];
  private coreProgress: number[] = [];

  private bindings!: ControlBinding;
  private keys!: {
    left: Phaser.Input.Keyboard.Key[];
    right: Phaser.Input.Keyboard.Key[];
    jump: Phaser.Input.Keyboard.Key[];
    interact: Phaser.Input.Keyboard.Key;
    skip: Phaser.Input.Keyboard.Key;
  };

  private farBg?: Phaser.GameObjects.TileSprite;
  private midBg?: Phaser.GameObjects.TileSprite;
  private zoneAccentGfx!: Phaser.GameObjects.Graphics;
  private zoneBannerCard!: Phaser.GameObjects.Container;
  private scoreText!: Phaser.GameObjects.Text;
  private pouchTexts = {} as Record<CrystalKind, Phaser.GameObjects.Text>;
  private zoneText!: Phaser.GameObjects.Text;
  private objectiveText!: Phaser.GameObjects.Text;
  private statText!: Phaser.GameObjects.Text;
  private timeText!: Phaser.GameObjects.Text;
  private skipText!: Phaser.GameObjects.Text;
  private promptText!: Phaser.GameObjects.Text;
  private toastText!: Phaser.GameObjects.Text;
  private zoneBanner!: Phaser.GameObjects.Text;
  private resultBox!: Phaser.GameObjects.Container;
  private resultTitle!: Phaser.GameObjects.Text;
  private resultDetail!: Phaser.GameObjects.Text;
  private resultHint!: Phaser.GameObjects.Text;

  private upgradeBox!: Phaser.GameObjects.Container;
  private upgradeDim!: Phaser.GameObjects.Rectangle;
  private upgradeBg!: Phaser.GameObjects.Graphics;
  private upgradeIcon!: Phaser.GameObjects.Image;
  private upgradeTitle!: Phaser.GameObjects.Text;
  private upgradeSubtitle!: Phaser.GameObjects.Text;
  private upgradeCards: UpgradeCardView[] = [];
  private pickerChoices: UpgradeId[] = [];
  private pickerChoice = 0;
  private pickerOpen = false;
  private pickerAccent: number = ART.voltCyan;

  private lastStepMs = 0;

  constructor() {
    super('CrystalHuntScene');
  }

  preload(): void {
    preloadIndustrialAssets(this);
    preloadZoneBackdrops(this);
  }

  init(data: { profileName?: string; fighter?: FighterKind; matchMode?: boolean }): void {
    this.isMatch = data.matchMode === true;
    this.profileName = data.profileName ?? 'PLAYER 01';
    this.profile = loadProfile(this.profileName, data.fighter);
    this.fighter = data.fighter ?? this.profile.fighter;
    this.run = createRun();
    this.run.zoneIndex = Phaser.Math.Clamp(this.run.zoneIndex, 0, ZONES.length - 1);
    this.currentZoneIndex = this.run.zoneIndex;
    this.completed = false;
    this.energyProgress = [];
    this.mechProgress = [];
    this.coreProgress = [];
    this.crystals = [];
    this.gates = [];
    this.energyNodes = [];
    this.mechNodes = [];
    this.coreNodes = [];
    this.interactions = [];
    this.activeInteraction = null;
    this.lastStepMs = 0;
    this.rigFacing = 1;
    this.coyoteMs = 0;
    this.jumpBufferMs = 0;
    this.pickerOpen = false;
    this.pickerChoice = 0;
    this.pickerChoices = [];
    this.upgradeCards = [];
  }

  create(): void {
    buildModularTextures(this);
    this.bridgeArt = null;
    this.physics.world.gravity.y = EXPLORATION_TUNING.gravity;
    this.cameras.main.setBackgroundColor(COLORS.bgDeep);
    this.physics.world.setBounds(0, -160, EXPLORATION_TUNING.worldWidth, EXPLORATION_TUNING.worldHeight + 160);
    this.cameras.main.setBounds(0, 0, EXPLORATION_TUNING.worldWidth, EXPLORATION_TUNING.worldHeight);

    this.solids = this.physics.add.staticGroup();
    this.platformGroup = this.physics.add.staticGroup();
    this.buildWorld();
    this.createPlayer();
    this.applySavedState();
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    this.rig = new FighterRig(this, this.fighter, this.player.x, body.bottom, PLAYER_DEPTH);
    this.bindControls();
    this.createHud();

    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
    this.cameras.main.setDeadzone(320, 160);
    this.cameras.main.fadeIn(420, 5, 6, 15);

    this.showZoneBanner(this.currentZoneIndex);
    this.syncHud();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.physics.world) this.physics.world.gravity.y = 0;
      this.rig?.destroy();
    });
  }

  override update(time: number, _delta: number): void {
    const dtMs = this.lastStepMs === 0 ? 16.7 : Math.min(50, time - this.lastStepMs);
    this.lastStepMs = time;
    const cam = this.cameras.main;
    if (this.farBg && this.midBg) {
      this.farBg.tilePositionX = Math.round(cam.scrollX * 0.12);
      this.midBg.tilePositionX = Math.round(cam.scrollX * 0.3);
    }
    this.updateRig(time, dtMs);
    if (this.completed || this.pickerOpen) return;

    this.run.elapsedMs += dtMs;
    this.run.zoneElapsedMs += dtMs;

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const left = this.keys.left.some((key) => key.isDown);
    const right = this.keys.right.some((key) => key.isDown);
    const direction = Number(right) - Number(left);
    // 探索基础速度保持独立；本局“速度强化”按等级额外增加移动速度
    const speedBonus = resolveFighterStats(this.fighter, this.run.upgrades).moveSpeed - FIGHTER_STATS[this.fighter].moveSpeed;
    body.setVelocityX(direction * (EXPLORATION_TUNING.moveSpeed + speedBonus));

    if (direction !== 0) {
      this.rigFacing = direction > 0 ? 1 : -1;
      this.player.setFlipX(direction < 0);
    }

    // 土狼时间 + 跳跃缓冲：离开平台边缘瞬间仍可起跳，提前按跳也不会丢
    this.coyoteMs = body.blocked.down ? COYOTE_MS : Math.max(0, this.coyoteMs - dtMs);
    this.jumpBufferMs = Math.max(0, this.jumpBufferMs - dtMs);
    if (this.keys.jump.some((key) => Phaser.Input.Keyboard.JustDown(key))) this.jumpBufferMs = JUMP_BUFFER_MS;
    if (this.jumpBufferMs > 0 && this.coyoteMs > 0) {
      body.setVelocityY(EXPLORATION_TUNING.jumpVelocity);
      this.coyoteMs = 0;
      this.jumpBufferMs = 0;
      audio.jump();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.interact)) this.interact();
    if (Phaser.Input.Keyboard.JustDown(this.keys.skip)) this.trySkipZone();

    if (this.player.y > 770 || this.player.y < -120) this.respawn();
    this.updateZone();
    this.collectNearbyCrystals();
    this.updateInteraction();
    this.syncHud();
  }

  private buildWorld(): void {
    this.buildBackdrop();
    this.addGroundSegment(0, explorationX(2880));
    this.addGroundSegment(explorationX(3340), EXPLORATION_TUNING.worldWidth);

    this.buildEntryZone();
    this.buildEnergyLab();
    this.buildPhaseChamber();
    this.buildMechanicalVault();
    this.buildCoreRoom();

    for (const [index, zone] of ZONES.entries()) {
      if (index === 0) continue;
      const layout = EXPLORATION_LAYOUT[zone.id];
      this.addGate(zone.id, layout.endX - 96, layout.accent);
    }

    // 入口区单独创建自己的门。
    const entryLayout = EXPLORATION_LAYOUT.entry;
    this.addGate('entry', entryLayout.endX - 96, entryLayout.accent);
  }

  private buildBackdrop(): void {
    const groundY = EXPLORATION_TUNING.groundY;
    const bg = buildCrystalBackdrop(this, groundY, this.scale.width);
    this.farBg = bg.farBg;
    this.midBg = bg.midBg;

    for (const zone of ZONES) {
      const layout = EXPLORATION_LAYOUT[zone.id];
      const env = buildZoneEnvironment(this, zone.id, zone.code, zone.name, layout.startX, layout.endX, groundY);
      if (env.bridgeArt) this.bridgeArt = env.bridgeArt;
    }
  }

  private addGroundSegment(startX: number, endX: number): void {
    const width = endX - startX;
    drawFloorArt(this, startX, endX, EXPLORATION_TUNING.groundY);
    this.addStaticBody(startX + width / 2, EXPLORATION_TUNING.groundY + 90, width, 180);
  }

  private addPlatform(x: number, topY: number, width: number, accent = 0x22e6ff): void {
    x = explorationX(x);
    drawPlatformArt(this, x, topY, width, accent);
    // 单向平台：碰撞由 canLandOnPlatform 过滤，只从上方站立，下方可跳穿
    // 碰撞体向下加厚但顶面不变，避免 30fps 高速下落时穿过 18px 的视觉薄板。
    const plat = this.platformGroup.create(x, topY + 26, 'px') as Phaser.Physics.Arcade.Image;
    plat.setDisplaySize(width, 52).setVisible(false).refreshBody();
  }

  private canLandOnPlatform = (playerObj: unknown, platObj: unknown): boolean => {
    const pb = (playerObj as Phaser.Physics.Arcade.Sprite).body as Phaser.Physics.Arcade.Body;
    const tb = (platObj as Phaser.Physics.Arcade.Image).body as Phaser.Physics.Arcade.StaticBody;
    return pb.velocity.y >= -1 && pb.bottom - pb.deltaY() <= tb.top + 6;
  };

  private addStaticBody(x: number, y: number, width: number, height: number): void {
    const collider = this.solids.create(x, y, 'px') as Phaser.Physics.Arcade.Image;
    collider.setDisplaySize(width, height).setVisible(false).refreshBody();
  }

  private buildEntryZone(): void {
    this.addPlatform(500, 520, 150, 0x22e6ff);
    this.addPlatform(730, 520, 130, 0x22e6ff);
    this.addPlatform(920, 478, 160, 0x22e6ff);
    this.addCrystal('entry-1', 'BLUE', 370, 570, false);
    this.addCrystal('entry-2', 'BLUE', 500, 530, false);
    this.addCrystal('entry-3', 'BLUE', 920, 520, false);
  }

  private buildEnergyLab(): void {
    this.addPlatform(1430, 500, 130, 0x36a7ff);
    this.addPlatform(2190, 478, 180, 0x36a7ff);
    this.addCrystal('energy-1', 'BLUE', 2180, 560, false);

    this.energyNodes = [
      this.createPuzzleNode(1510, 560, 0, 'I', 0x36a7ff),
      this.createPuzzleNode(1770, 560, 1, 'II', 0x36a7ff),
      this.createPuzzleNode(2030, 560, 2, 'III', 0x36a7ff),
    ];
    for (const node of this.energyNodes) {
      this.interactions.push({
        id: `energy-${node.index}`,
        x: node.x,
        y: node.y,
        label: `启动能源电路 ${roman(node.index)}`,
        action: () => this.toggleSequence('energy', node.index),
      });
    }

    this.secretWall = this.add
      .rectangle(explorationX(1352), 502, 42, 236, 0x101a3a, 1)
      .setStrokeStyle(2, 0x36a7ff, 0.7)
      .setDepth(WORLD_DEPTH);
    this.secretWall.setVisible(false);
    this.add
      .text(explorationX(1352), 384, 'SEALED\nARCHIVE', {
        fontFamily: UI_FONT,
        fontSize: '11px',
        align: 'center',
        color: '#8FA8C8',
        backgroundColor: '#10151ECC',
        padding: { x: 6, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(WORLD_DEPTH + 1);
    const hidden = this.addCrystal('energy-hidden', 'GOLD', 1404, 566, true);
    hidden.sprite.setVisible(false);
  }

  private buildPhaseChamber(): void {
    this.addCrystal('phase-1', 'PURPLE', 2780, 570, false);
    const { x, y, width } = PHASE_BRIDGE;
    this.bridgeVisual = this.add.rectangle(x, y, width, 24, 0x6a2d99, 0.15).setVisible(false);
    this.bridge = this.physics.add.staticImage(x, y, 'px');
    this.bridge.setDisplaySize(width, 32).setVisible(false).refreshBody();
    this.solids.add(this.bridge);
    // 初始相位未开启，桥不可站立，避免绕过相位机关
    this.setPhaseVisual(false);

    this.addCrystal('phase-core', 'PURPLE', 3140, 548, false);
    const phasePad = this.createPuzzleNode(2700, 560, 0, 'Φ', 0xb14dff);
    phasePad.status.setText('相位切换');
    this.interactions.push({
      id: 'phase-pad',
      x: phasePad.x,
      y: 560,
      label: '切换相位空间',
      action: () => this.togglePhase(),
    });
  }

  private buildMechanicalVault(): void {
    this.addPlatform(4140, 510, 160, 0xffb84d);
    this.addPlatform(4450, 438, 220, 0xffb84d);
    this.addCrystal('mech-1', 'GOLD', 4450, 500, false);
    this.addCrystal('mech-2', 'BLUE', 4820, 570, false);
    this.mechNodes = [
      this.createPuzzleNode(4020, 560, 0, 'I', 0xffb84d),
      this.createPuzzleNode(4260, 560, 1, 'II', 0xffb84d),
      this.createPuzzleNode(4500, 560, 2, 'III', 0xffb84d),
    ];
    for (const node of this.mechNodes) {
      this.interactions.push({
        id: `mech-${node.index}`,
        x: node.x,
        y: node.y,
        label: `拉动机械杠杆 ${roman(node.index)}`,
        action: () => this.toggleSequence('mech', node.index),
      });
    }

  }

  private buildCoreRoom(): void {
    this.addCrystal('core-1', 'BLUE', 5220, 570, false);
    this.addCrystal('core-2', 'GOLD', 5570, 570, false);
    this.coreNodes = [
      this.createPuzzleNode(5360, 560, 0, 'I', 0xff4bd8),
      this.createPuzzleNode(5560, 560, 1, 'II', 0xff4bd8),
      this.createPuzzleNode(5760, 560, 2, 'III', 0xff4bd8),
    ];
    for (const node of this.coreNodes) {
      this.interactions.push({
        id: `core-${node.index}`,
        x: node.x,
        y: node.y,
        label: `校准核心环 ${roman(node.index)}`,
        action: () => this.toggleSequence('core', node.index),
      });
    }

    // 核心启动终端：金属控制台外壳 + 能量环表盘
    const coreX = explorationX(6030);
    drawTerminalHousing(this, coreX, 490, 150, 260, ART.voltCyan, PUZZLE_DEPTH);
    const bezel = this.add.graphics().setDepth(PUZZLE_DEPTH + 1);
    bezel.lineStyle(4, 0x2b3a4e, 1);
    bezel.strokeCircle(coreX, 440, 52);
    bezel.lineStyle(2, 0x6d849c, 0.8);
    bezel.strokeCircle(6030, 440, 56);
    this.coreHousing = this.add
      .rectangle(coreX, 490, 150, 260, 0x10151e, 0)
      .setStrokeStyle(2, ART.voltCyan, 0.8)
      .setDepth(PUZZLE_DEPTH + 2);
    this.coreLamp = this.add.circle(coreX, 440, 38, 0x1d2b3b, 1).setDepth(PUZZLE_DEPTH + 1);
    this.add
      .text(coreX, 522, 'ENERGY CORE', {
        fontFamily: UI_FONT,
        fontSize: '15px',
        fontStyle: 'bold',
        letterSpacing: 3,
        color: '#C6D2DF',
      })
      .setOrigin(0.5)
      .setDepth(PUZZLE_DEPTH + 3);
    this.interactions.push({
      id: 'core-activate',
      x: coreX,
      y: 540,
      label: '启动能源核心',
      action: () => this.activateCore(),
    });
  }

  private addGate(id: string, x: number, accent: number): void {
    const groundY = EXPLORATION_TUNING.groundY;
    // 物理碰撞体与门体视觉严格对齐（底部贴地，顶部为门楣下沿）
    const gate = this.physics.add.staticImage(x, groundY - 103, 'px');
    gate.setDisplaySize(34, 206).setVisible(false).refreshBody();
    this.solids.add(gate);

    const frameGfx = this.add.graphics().setDepth(WORLD_DEPTH + 3);
    drawDoorFrame(frameGfx, x, groundY, 136, 206, accent);
    const leftLeaf = this.add.image(x - 32, groundY - 96, 'mod_door_left').setDepth(WORLD_DEPTH + 2);
    const rightLeaf = this.add.image(x + 32, groundY - 96, 'mod_door_right').setDepth(WORLD_DEPTH + 2);

    const label = this.add
      .text(x, groundY - 222, 'LOCKED', {
        fontFamily: UI_FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        letterSpacing: 2,
        color: '#C6D2DF',
        backgroundColor: '#10151EE6',
        padding: { x: 10, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(PUZZLE_DEPTH + 2);
    this.gates.push({ id, x, sprite: gate, label, leftLeaf, rightLeaf });
  }

  private addCrystal(id: string, kind: CrystalKind, x: number, y: number, hidden: boolean): CrystalView {
    x = explorationX(x);
    const tint =
      kind === 'BLUE' ? COLORS.crystalBlue : kind === 'PURPLE' ? COLORS.crystalPurple : COLORS.crystalGold;
    const glow = this.add.image(x, y, 'glow').setTint(tint).setScale(0.58).setAlpha(0.42).setDepth(PUZZLE_DEPTH - 1);
    const sprite = this.add
      .image(x, y, `crystal-${kind.toLowerCase()}`)
      .setDepth(PUZZLE_DEPTH)
      .setScale(hidden ? 0.86 : 1);
    this.tweens.add({
      targets: [sprite, glow],
      y: y - 7,
      duration: 1100 + (x % 180),
      ease: 'Sine.InOut',
      yoyo: true,
      repeat: -1,
    });
    this.tweens.add({
      targets: glow,
      alpha: { from: 0.25, to: 0.62 },
      duration: 760,
      yoyo: true,
      repeat: -1,
    });
    const view = { id, kind, x, y, hidden, sprite };
    this.crystals.push(view);
    return view;
  }

  private createPuzzleNode(
    x: number,
    y: number,
    index: number,
    code: string,
    accent: number,
  ): PuzzleNodeView {
    x = explorationX(x);
    drawTerminalHousing(this, x, y, 74, 92, accent, PUZZLE_DEPTH);
    const base = this.add
      .rectangle(x, y + 6, 64, 46, 0x0b1420, 1)
      .setStrokeStyle(2, accent, 0.55)
      .setDepth(PUZZLE_DEPTH);
    const lamp = this.add.circle(x, y - 15, 10.5, 0x1d2b3b, 1).setDepth(PUZZLE_DEPTH + 1);
    this.add
      .text(x, y + 6, code, {
        fontFamily: UI_FONT,
        fontSize: '17px',
        fontStyle: 'bold',
        color: '#F4F7FF',
      })
      .setOrigin(0.5)
      .setDepth(PUZZLE_DEPTH + 2);
    const status = this.add
      .text(x, y + 58, 'OFFLINE', {
        fontFamily: UI_FONT,
        fontSize: '10px',
        fontStyle: 'bold',
        letterSpacing: 1,
        color: '#8FA8C8',
        backgroundColor: '#10151EDD',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(PUZZLE_DEPTH + 2);
    return { index, x, y, base, lamp, status };
  }

  private createPlayer(): void {
    const spawnX = Phaser.Math.Clamp(
      this.run.resumeX,
      EXPLORATION_LAYOUT[ZONES[this.currentZoneIndex].id].startX + 100,
      EXPLORATION_LAYOUT[ZONES[this.currentZoneIndex].id].endX - 130,
    );
    // 物理体沿用原尺寸与偏移，视觉由 FighterRig 绘制（VOLT 精灵图集 / TITAN 代码骨架）
    this.player = this.physics.add.sprite(spawnX, EXPLORATION_TUNING.groundY - 70, BODY_TEXTURE[this.fighter]);
    this.player.setOrigin(BODY_ORIGIN[this.fighter].x, BODY_ORIGIN[this.fighter].y).setDepth(PLAYER_DEPTH).setVisible(false);
    this.player.setCollideWorldBounds(true);
    this.player.setDragX(3000);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setSize(EXPLORATION_TUNING.playerWidth, EXPLORATION_TUNING.playerHeight, false);
    body.setOffset((this.player.width - EXPLORATION_TUNING.playerWidth) / 2, this.player.height - EXPLORATION_TUNING.playerHeight);
    this.physics.add.collider(this.player, this.solids);
    this.physics.add.collider(this.player, this.platformGroup, undefined, this.canLandOnPlatform, this);
  }

  private applySavedState(): void {
    for (const crystal of this.crystals) {
      if (this.run.collectedIds.includes(crystal.id)) {
        crystal.sprite.setVisible(false).setActive(false);
      }
    }

    this.energyProgress = this.run.solvedPuzzles.includes('energy-circuit') ? [2, 0, 1] : [];
    this.mechProgress = this.run.solvedPuzzles.includes('mechanical-vault') ? [1, 0, 2] : [];
    this.coreProgress = this.run.solvedPuzzles.includes('core-calibration') ? [1, 2, 0] : [];
    this.refreshSequence('energy');
    this.refreshSequence('mech');
    this.refreshSequence('core');

    if (this.run.phaseInverted) this.setPhaseVisual(true);
    if (this.run.solvedPuzzles.includes('entry-power')) this.openGate('entry');
    if (this.run.solvedPuzzles.includes('energy-circuit')) {
      this.openGate('energy-lab');
      this.revealSecret();
    }
    if (this.run.solvedPuzzles.includes('phase-core')) this.openGate('phase-chamber');
    if (this.run.solvedPuzzles.includes('mechanical-vault')) this.openGate('mech-vault');
    for (const code of this.run.skippedZones) {
      const skipped = ZONES.find((z) => z.code === code);
      if (skipped) {
        this.openGate(skipped.id);
        if (skipped.id === 'phase-chamber') this.setPhaseVisual(true);
      }
    }
    if (this.run.solvedPuzzles.includes('core-calibration')) {
      this.coreHousing.setStrokeStyle(3, 0xff4bd8, 1);
      this.coreLamp.setFillStyle(0xff4bd8, 1);
    }
  }

  private bindControls(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('键盘输入不可用');
    const key = (name: string): Phaser.Input.Keyboard.Key => keyboard.addKey(name, true, true);
    this.bindings = loadBindings();
    this.keys = {
      left: this.bindings.left.map(key),
      right: this.bindings.right.map(key),
      jump: this.bindings.jump.map(key),
      interact: key(this.bindings.interact[0]),
      skip: key(this.bindings.skip[0]),
    };

    this.input.once('pointerdown', () => audio.unlock());
    this.input.keyboard?.once('keydown', () => audio.unlock());
    keyboard.on('keydown-ESC', (event: KeyboardEvent) => {
      event.preventDefault();
      if (event.repeat || this.pickerOpen) return;
      if (this.isMatch || this.completed) this.leaveToProfile();
      else openPauseMenu(this, '返回角色选择', this.leaveToProfile);
    });
    keyboard.on('keydown-ENTER', this.handleEnter);
    keyboard.on('keydown', this.handlePickerKey);
  }

  private createHud(): void {
    const { width, height } = this.scale;
    const hudRoot = this.add.container(0, 0).setScrollFactor(0).setDepth(HUD_DEPTH);

    // 左上：区域与目标面板（深色切角 + 区域强调条）
    const leftPanel = createPanel(this, { x: 20, y: 16, w: 382, h: 108, accent: ART.voltCyan, cut: 12, alpha: 0.88 }, hudRoot);
    this.zoneAccentGfx = this.add.graphics();
    leftPanel.add(this.zoneAccentGfx);
    this.zoneText = this.add.text(20, 23, '', textStyle(19, '#F4F7FF', true));
    this.objectiveText = this.add
      .text(20, 50, '', { ...textStyle(13, '#C6D2DF'), wordWrap: { width: 342 }, lineSpacing: 3 })
      .setOrigin(0, 0);
    this.skipText = this.add.text(20, 92, '', textStyle(11, '#8FA8C8')).setOrigin(0, 0.5);
    leftPanel.add([this.zoneText, this.objectiveText, this.skipText]);

    // 顶部中央：计时徽章
    const timePanel = createPanel(this, { x: width / 2 - 66, y: 16, w: 132, h: 62, cut: 12, alpha: 0.88 }, hudRoot);
    const timeRule = this.add.rectangle(66, 4, 48, 2, ART.voltCyan, 0.85).setOrigin(0.5);
    this.timeText = this.add
      .text(66, 30, '00:00', textStyle(27, '#F4F7FF', true))
      .setFontFamily(MONO_FONT)
      .setOrigin(0.5);
    timePanel.add([timeRule, this.timeText]);

    // 右上：得分与晶块库存面板
    const rightPanel = createPanel(
      this,
      { x: width - 20 - 312, y: 16, w: 312, h: 108, accent: ART.rewardGold, cut: 12, alpha: 0.88 },
      hudRoot,
    );
    this.scoreText = this.add.text(20, 24, 'SCORE 0000', textStyle(18, '#F4F7FF', true)).setFontFamily(MONO_FONT).setOrigin(0, 0.5);
    this.statText = this.add.text(292, 25, '', textStyle(12, '#AEBBCB')).setOrigin(1, 0.5);
    rightPanel.add([this.scoreText, this.statText]);
    const kinds: Array<{ kind: CrystalKind; tex: string; x: number }> = [
      { kind: 'BLUE', tex: 'crystal-blue', x: 28 },
      { kind: 'PURPLE', tex: 'crystal-purple', x: 118 },
      { kind: 'GOLD', tex: 'crystal-gold', x: 208 },
    ];
    for (const entry of kinds) {
      rightPanel.add(this.add.image(entry.x, 72, entry.tex).setScale(0.52));
      const t = this.add.text(entry.x + 22, 72, '0', textStyle(19, '#F4F7FF', true)).setFontFamily(MONO_FONT).setOrigin(0, 0.5);
      this.pouchTexts[entry.kind] = t;
      rightPanel.add(t);
    }

    // 底部：克制的操作提示条
    const footPanel = createPanel(this, { x: width / 2 - 250, y: height - 36, w: 500, h: 26, cut: 8, alpha: 0.78 }, hudRoot);
    const { left, right, jump, interact, skip } = this.bindings;
    const hint = `${keyLabel(left[0])} / ${keyLabel(right[0])} 移动    ${keyLabel(jump[0])} 跳跃    ${keyLabel(interact[0])} 交互    ${keyLabel(skip[0])} 跳区    ESC ${this.isMatch ? '返回' : '暂停'}`;
    const footText = this.add
      .text(250, 13, hint, textStyle(11.5, '#AEBBCB'))
      .setOrigin(0.5);
    footPanel.add(footText);

    this.promptText = this.add
      .text(width / 2, height - 78, '', {
        fontFamily: UI_FONT,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#F4F7FF',
        backgroundColor: '#10151EE6',
        padding: { x: 16, y: 8 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(HUD_DEPTH + 2)
      .setVisible(false);

    this.interactionGlow = this.add
      .image(0, 0, 'glow')
      .setTint(0xffffff)
      .setScale(0.42)
      .setAlpha(0.28)
      .setDepth(PUZZLE_DEPTH - 2)
      .setVisible(false);

    this.toastText = this.add
      .text(width / 2, 166, '', {
        fontFamily: UI_FONT,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#F5C451',
        align: 'center',
        backgroundColor: '#10151EE6',
        padding: { x: 18, y: 9 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(HUD_DEPTH + 3)
      .setAlpha(0);

    // 区域切换横幅卡片（容器淡入淡出，内部文字干净无发光）
    const bannerBg = this.add.graphics();
    drawChamferPanel(bannerBg, -270, -44, 540, 88, { cut: 14, alpha: 0.9 });
    bannerBg.fillStyle(ART.voltCyan, 0.8);
    bannerBg.fillRect(-246, -44, 64, 2);
    this.zoneBanner = this.add
      .text(0, -6, '', { ...textStyle(26, '#F4F7FF', true), letterSpacing: 5 })
      .setOrigin(0.5);
    this.zoneBannerCard = this.add
      .container(width / 2, 240, [bannerBg, this.zoneBanner])
      .setScrollFactor(0)
      .setDepth(HUD_DEPTH + 2)
      .setAlpha(0);

    this.buildResultPanel();
    this.buildUpgradePicker();
  }

  /** 拾取晶块后立即在关卡内弹出的二选一强化面板（无永久成长）。 */
  private buildUpgradePicker(): void {
    const { width, height } = this.scale;
    const dim = this.add.rectangle(0, 0, width, height, 0x03050b, 0.72).setInteractive();
    dim.disableInteractive();
    this.upgradeDim = dim;
    this.upgradeBg = this.add.graphics();
    this.upgradeIcon = this.add.image(-338, -164, 'crystal-blue').setScale(0.9);
    this.upgradeTitle = this.add.text(-296, -184, '', textStyle(26, '#F4F7FF', true)).setOrigin(0, 0.5);
    this.upgradeSubtitle = this.add
      .text(-296, -150, '选择一项本局强化 · 仅本局探索 / 本场比赛生效', textStyle(13, '#AEBBCB'))
      .setOrigin(0, 0.5);

    const children: Phaser.GameObjects.GameObject[] = [dim, this.upgradeBg, this.upgradeIcon, this.upgradeTitle, this.upgradeSubtitle];
    this.upgradeCards = [];
    for (let i = 0; i < 2; i += 1) {
      const x = i === 0 ? -194 : 194;
      const rect = this.add
        .rectangle(x, 24, 360, 246, 0x0c1626, 0.97)
        .setStrokeStyle(1, 0x4e6178, 0.75)
        .setInteractive({ useHandCursor: true });
      rect.on('pointerover', () => {
        if (!this.pickerOpen || this.pickerChoice === i) return;
        this.pickerChoice = i;
        audio.uiMove();
        this.renderUpgradePicker();
      });
      rect.on('pointerdown', () => {
        if (!this.pickerOpen) return;
        audio.unlock();
        this.pickerChoice = i;
        this.chooseUpgrade(i);
      });
      rect.disableInteractive();

      const left = x - 148;
      const keyText = this.add
        .text(left, -72, `[ ${i + 1} ]`, { ...textStyle(14, '#00D9FF', true), fontFamily: MONO_FONT })
        .setOrigin(0, 0.5);
      const title = this.add.text(left, -36, '', textStyle(24, '#F4F7FF', true)).setOrigin(0, 0.5);
      const stat = this.add
        .text(left, 2, '', { ...textStyle(15, '#00D9FF', true), fontFamily: MONO_FONT })
        .setOrigin(0, 0.5);
      const level = this.add
        .text(left, 34, '', { ...textStyle(13, '#C6D2DF'), fontFamily: MONO_FONT })
        .setOrigin(0, 0.5);
      const pips = this.add
        .text(left, 62, '', { ...textStyle(15, '#F5C451'), fontFamily: MONO_FONT })
        .setOrigin(0, 0.5);
      const desc = this.add
        .text(left, 102, '', { ...textStyle(13, '#AEBBCB'), wordWrap: { width: 294 } })
        .setOrigin(0, 0.5);

      this.upgradeCards.push({ rect, keyText, title, stat, level, pips, desc });
      children.push(rect, keyText, title, stat, level, pips, desc);
    }

    const footer = this.add
      .text(0, 188, '按 1 / 2 或点击卡片选择  ·  选择后立即继续探索', textStyle(13.5, '#AEBBCB'))
      .setOrigin(0.5);
    children.push(footer);
    this.upgradeBox = this.add
      .container(width / 2, height / 2 - 8, children)
      .setScrollFactor(0)
      .setDepth(HUD_DEPTH + 30)
      .setVisible(false);
  }

  private drawUpgradePickerFrame(accent: number): void {
    this.upgradeBg.clear();
    drawChamferPanel(this.upgradeBg, -410, -224, 820, 448, { cut: 18, alpha: 0.97, accent });
    this.upgradeBg.fillStyle(accent, 0.72);
    this.upgradeBg.fillRect(-380, -223, 120, 2);
  }

  private renderUpgradePicker(): void {
    const accentCss = `#${this.pickerAccent.toString(16).padStart(6, '0')}`;
    this.upgradeCards.forEach((card, i) => {
      const id = this.pickerChoices[i];
      const visible = Boolean(id);
      card.rect.setVisible(visible);
      card.keyText.setVisible(visible);
      card.title.setVisible(visible);
      card.stat.setVisible(visible);
      card.level.setVisible(visible);
      card.pips.setVisible(visible);
      card.desc.setVisible(visible);
      if (!id) return;

      const track = UPGRADE_TRACKS[id];
      const lv = this.run.upgrades[id];
      const selected = i === this.pickerChoice;
      card.rect.setFillStyle(selected ? 0x12263c : 0x0c1626, 0.97);
      card.rect.setStrokeStyle(selected ? 3 : 1, selected ? this.pickerAccent : 0x4e6178, selected ? 1 : 0.75);
      card.keyText.setText(`[ ${i + 1} ]`).setColor(selected ? '#F4F7FF' : accentCss);
      card.title.setText(track.name).setColor(selected ? '#FFFFFF' : '#C6D2DF');
      const sign = id === 'dodgeCd' ? '-' : '+';
      card.stat.setText(`${track.stat}   ${sign}${track.perLevel}${track.unit}`).setColor(selected ? accentCss : '#8FA8C8');
      card.level.setText(`Lv.${lv}  →  Lv.${lv + 1}    /    上限 ${track.maxLevel}`);
      card.pips.setText(`${'■'.repeat(lv)}${'□'.repeat(track.maxLevel - lv)}`);
      card.desc.setText(UPGRADE_DESCRIPTIONS[id]);
    });
  }

  private openUpgradePicker(kind: CrystalKind): boolean {
    const choices = availableUpgrades(kind, this.run.upgrades);
    if (choices.length === 0) {
      this.showToast('本类强化已满  //  晶块能量已吸收', '#F5C451');
      return false;
    }
    this.pickerChoices = choices;
    this.pickerChoice = 0;
    this.pickerOpen = true;
    this.pickerAccent = kind === 'BLUE' ? ART.voltCyan : kind === 'PURPLE' ? ART.titanPurple : ART.rewardGold;
    this.upgradeIcon.setTexture(`crystal-${kind.toLowerCase()}`);
    this.upgradeTitle.setText(`获得 ${CRYSTAL_LABEL[kind]}`);
    this.drawUpgradePickerFrame(this.pickerAccent);
    this.renderUpgradePicker();
    this.upgradeDim.setInteractive();
    this.upgradeCards.forEach((card) => card.rect.setInteractive({ useHandCursor: true }));
    this.upgradeBox.setVisible(true).setAlpha(0);
    this.tweens.killTweensOf(this.upgradeBox);
    this.tweens.add({ targets: this.upgradeBox, alpha: 1, duration: 130, ease: 'Cubic.Out' });

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocityX(0);
    this.physics.pause();
    return true;
  }

  private closeUpgradePicker(): void {
    this.tweens.killTweensOf(this.upgradeBox);
    this.upgradeBox.setVisible(false);
    this.upgradeDim.disableInteractive();
    this.upgradeCards.forEach((card) => card.rect.disableInteractive());
    this.pickerOpen = false;
    this.pickerChoices = [];
    if (this.physics.world.isPaused) this.physics.resume();
  }

  private chooseUpgrade(index: number): void {
    if (!this.pickerOpen) return;
    const id = this.pickerChoices[index];
    if (!id) return;
    const track = UPGRADE_TRACKS[id];
    this.run.upgrades = addUpgradeLevel(this.run.upgrades, id);
    const lv = this.run.upgrades[id];
    const sign = id === 'dodgeCd' ? '-' : '+';
    this.closeUpgradePicker();
    audio.success();
    this.showToast(`${track.name} Lv.${lv}  //  ${track.stat} ${sign}${track.perLevel}${track.unit}`, '#7dffb0');
    this.syncHud();
  }

  private handlePickerKey = (event: KeyboardEvent): void => {
    if (!this.pickerOpen) return;
    const key = event.key;
    if (key === '1' || key === '2') {
      event.preventDefault();
      const index = Number(key) - 1;
      if (index < this.pickerChoices.length) {
        this.pickerChoice = index;
        this.renderUpgradePicker();
        this.chooseUpgrade(index);
      }
      return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault();
      const length = this.pickerChoices.length;
      if (length < 2) return;
      this.pickerChoice = (this.pickerChoice + (key === 'ArrowRight' ? 1 : -1) + length) % length;
      audio.uiMove();
      this.renderUpgradePicker();
      return;
    }
    if (key === 'Enter') {
      event.preventDefault();
      this.chooseUpgrade(this.pickerChoice);
    }
  };

  private buildResultPanel(): void {
    const { width, height } = this.scale;
    const bg = this.add.graphics();
    drawChamferPanel(bg, -365, -224, 730, 448, { cut: 18, alpha: 0.94 });
    bg.fillStyle(0x65e6a5, 0.9);
    bg.fillRect(-335, -223, 120, 2);
    this.resultTitle = this.add
      .text(0, -148, '', { ...textStyle(44, '#65E6A5', true), letterSpacing: 4 })
      .setOrigin(0.5);
    this.resultDetail = this.add
      .text(0, 6, '', {
        fontFamily: MONO_FONT,
        fontSize: '18px',
        color: '#E4ECF5',
        align: 'center',
        lineSpacing: 11,
      })
      .setOrigin(0.5);
    const hintBg = this.add.graphics();
    drawChamferPanel(hintBg, -270, 146, 540, 44, { cut: 8, alpha: 0.75 });
    this.resultHint = this.add
      .text(0, 168, '', { ...textStyle(14, '#C6D2DF') })
      .setOrigin(0.5);
    this.resultBox = this.add
      .container(width / 2, height / 2, [bg, this.resultTitle, this.resultDetail, hintBg, this.resultHint])
      .setScrollFactor(0)
      .setDepth(HUD_DEPTH + 20)
      .setVisible(false);
  }

  private updateZone(): void {
    let zoneIndex = 0;
    for (let i = 0; i < ZONES.length; i += 1) {
      if (this.player.x >= EXPLORATION_LAYOUT[ZONES[i].id].startX) zoneIndex = i;
    }
    if (zoneIndex === this.currentZoneIndex) return;
    this.currentZoneIndex = zoneIndex;
    this.run.zoneIndex = zoneIndex;
    this.run.zoneElapsedMs = 0;
    this.showZoneBanner(zoneIndex);
  }

  private showZoneBanner(index: number): void {
    const zone = ZONES[index];
    this.zoneBanner.setText(`${zone.code}   ${zone.name}`);
    this.zoneBannerCard.setAlpha(0);
    this.tweens.killTweensOf(this.zoneBannerCard);
    this.tweens.add({
      targets: this.zoneBannerCard,
      alpha: { from: 0, to: 1 },
      duration: 360,
      yoyo: true,
      hold: 1050,
      ease: 'Cubic.Out',
    });
  }

  private collectNearbyCrystals(): void {
    for (const crystal of this.crystals) {
      if (!crystal.sprite.active || this.run.collectedIds.includes(crystal.id)) continue;
      if (crystal.hidden && !this.run.solvedPuzzles.includes('energy-circuit')) continue;
      const dx = this.player.x - crystal.x;
      const dy = this.player.y - crystal.y;
      if (Math.hypot(dx, dy) > EXPLORATION_TUNING.collectRange + 22) continue;

      this.run.collectedIds.push(crystal.id);
      this.run.crystals[crystal.kind] += 1;
      audio.crystal(crystal.kind);
      this.spawnPickupFx(crystal);
      if (crystal.hidden) {
        this.run.hiddenAreaFound = true;
        this.showToast('HIDDEN AREA FOUND  //  +200', '#ffd166');
      } else {
        this.showToast(`${crystal.kind} CRYSTAL  //  +${CRYSTAL_SCORE[crystal.kind]}`, '#8ff6ff');
      }

      const entryCrystals = this.run.collectedIds.filter((id) => id.startsWith('entry-')).length;
      if (entryCrystals >= 3) this.solvePuzzle('entry-power', 'entry');
      if (crystal.id === 'phase-core') this.solvePuzzle('phase-core', 'phase-chamber');
      // 拾取后立即在当前关卡内询问强化二选一，不切入独立升级界面
      this.openUpgradePicker(crystal.kind);
      break;
    }
  }

  private spawnPickupFx(crystal: CrystalView): void {
    crystal.sprite.setActive(false);
    this.tweens.killTweensOf(crystal.sprite);
    this.tweens.add({
      targets: crystal.sprite,
      y: crystal.y - 34,
      scale: 1.55,
      alpha: 0,
      duration: 260,
      onComplete: () => crystal.sprite.setVisible(false),
    });

    // 程序化几何碎片 + 能量环（不使用粒子贴图）
    const color = crystal.kind === 'BLUE' ? COLORS.crystalBlue : crystal.kind === 'PURPLE' ? COLORS.crystalPurple : COLORS.crystalGold;
    const ring = this.add.graphics().setPosition(crystal.x, crystal.y).setDepth(PUZZLE_DEPTH + 4).setBlendMode(Phaser.BlendModes.ADD).setScale(0.25);
    ring.lineStyle(2.5, color, 0.95);
    ring.strokeCircle(0, 0, 40);
    ring.lineStyle(1.2, 0xf4f7ff, 0.8);
    ring.strokeCircle(0, 0, 32);
    this.tweens.add({ targets: ring, scale: 1.45, alpha: 0, duration: 380, ease: 'Cubic.Out', onComplete: () => ring.destroy() });

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const shard = this.add.graphics().setPosition(crystal.x + Math.cos(a) * 46, crystal.y + Math.sin(a) * 46).setDepth(PUZZLE_DEPTH + 4).setBlendMode(Phaser.BlendModes.ADD);
      shard.fillStyle(color, 0.95);
      shard.fillPoints(
        [new Phaser.Math.Vector2(7, 0), new Phaser.Math.Vector2(0, -2.5), new Phaser.Math.Vector2(-7, 0), new Phaser.Math.Vector2(0, 2.5)],
        true,
      );
      shard.setRotation(a + Math.PI);
      this.tweens.add({
        targets: shard,
        x: crystal.x,
        y: crystal.y,
        alpha: 0,
        scale: 0.3,
        duration: 240,
        ease: 'Cubic.In',
        onComplete: () => shard.destroy(),
      });
    }
  }

  private updateInteraction(): void {
    let nearest: Interaction | null = null;
    let nearestDistance = EXPLORATION_TUNING.interactRange;
    for (const interaction of this.interactions) {
      if (interaction.id.startsWith('core-') && interaction.id !== 'core-activate' &&
        this.run.solvedPuzzles.includes('core-calibration')) {
        continue;
      }
      const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, interaction.x, interaction.y);
      if (distance < nearestDistance) {
        nearest = interaction;
        nearestDistance = distance;
      }
    }

    this.activeInteraction = nearest;
    if (!nearest) {
      this.promptText.setVisible(false);
      this.interactionGlow.setVisible(false);
      return;
    }

    this.promptText.setText(`[ ${keyLabel(this.bindings.interact[0])} ]  ${nearest.label}`).setVisible(true);
    this.interactionGlow
      .setVisible(true)
      .setPosition(nearest.x, nearest.y - 18)
      .setTint(EXPLORATION_LAYOUT[ZONES[this.currentZoneIndex].id].accent);
  }

  private interact(): void {
    this.activeInteraction?.action();
  }

  private toggleSequence(kind: 'energy' | 'mech' | 'core', index: number): void {
    const progress =
      kind === 'energy' ? this.energyProgress : kind === 'mech' ? this.mechProgress : this.coreProgress;
    const solution = kind === 'energy' ? [2, 0, 1] : kind === 'mech' ? [1, 0, 2] : [1, 2, 0];
    const puzzleId = kind === 'energy' ? 'energy-circuit' : kind === 'mech' ? 'mechanical-vault' : 'core-calibration';
    if (this.run.solvedPuzzles.includes(puzzleId)) return;

    progress.push(index);
    const position = progress.length - 1;
    if (progress[position] !== solution[position]) {
      progress.splice(0, progress.length);
      audio.error();
      this.showToast(kind === 'energy' ? 'CIRCUIT RESET  //  III · I · II' : kind === 'mech' ? 'ORDER RESET  //  II · I · III' : 'CORE RESET  //  II · III · I', '#ff4bd8');
    } else {
      audio.success();
    }
    this.refreshSequence(kind);

    if (progress.length === 3) {
      const gateId = kind === 'energy' ? 'energy-lab' : kind === 'mech' ? 'mech-vault' : undefined;
      this.solvePuzzle(puzzleId, gateId);
      if (kind === 'energy') this.revealSecret();
    }
  }

  private refreshSequence(kind: 'energy' | 'mech' | 'core'): void {
    const progress =
      kind === 'energy' ? this.energyProgress : kind === 'mech' ? this.mechProgress : this.coreProgress;
    const nodes = kind === 'energy' ? this.energyNodes : kind === 'mech' ? this.mechNodes : this.coreNodes;
    const accent = kind === 'energy' ? 0x36a7ff : kind === 'mech' ? 0xffb84d : 0xff4bd8;
    const solved =
      kind === 'energy'
        ? this.run.solvedPuzzles.includes('energy-circuit')
        : kind === 'mech'
          ? this.run.solvedPuzzles.includes('mechanical-vault')
          : this.run.solvedPuzzles.includes('core-calibration');
    for (const node of nodes) {
      const lit = solved || progress.includes(node.index);
      node.lamp.setFillStyle(lit ? accent : 0x223246, 1);
      node.base.setStrokeStyle(lit ? 2 : 1, accent, lit ? 0.9 : 0.45);
      node.status.setText(solved ? 'ONLINE' : lit ? 'ACTIVE' : 'OFFLINE').setColor(lit ? '#F4F7FF' : '#8FA8C8');
    }
  }

  private togglePhase(): void {
    this.run.phaseInverted = !this.run.phaseInverted;
    this.setPhaseVisual(this.run.phaseInverted);
    audio.phase();
    this.showToast(this.run.phaseInverted ? 'PHASE INVERTED  //  bridge unstable' : 'PHASE RESTORED', '#d9a5ff');
  }

  private setPhaseVisual(active: boolean): void {
    this.bridgeVisual.setVisible(false);
    if (this.bridgeArt) this.bridgeArt.setAlpha(active ? 1 : 0.14);
    const body = this.bridge.body as Phaser.Physics.Arcade.StaticBody;
    body.enable = active;
  }

  private revealSecret(): void {
    this.secretWall.setAlpha(0);
    // 暗库墙壁溶解：隐藏提示文字
    this.children.each((child) => {
      if (child instanceof Phaser.GameObjects.Text && child.text.includes('SEALED')) child.setVisible(false);
      return true;
    });
    const hidden = this.crystals.find((crystal) => crystal.id === 'energy-hidden');
    hidden?.sprite.setVisible(true).setActive(true).setAlpha(0);
    if (hidden) this.tweens.add({ targets: hidden.sprite, alpha: 1, duration: 420 });
  }

  private solvePuzzle(puzzleId: string, gateId?: string): void {
    if (this.run.solvedPuzzles.includes(puzzleId)) return;
    this.run.solvedPuzzles.push(puzzleId);
    if (gateId) this.openGate(gateId);
    audio.success();
    this.showToast('PUZZLE SOLVED  //  +150', '#7dffb0');
  }

  private openGate(id: string): void {
    const gate = this.gates.find((entry) => entry.id === id);
    if (!gate || !gate.sprite.active) return;
    gate.sprite.disableBody(true, true);
    gate.label.setText('OPEN').setColor('#65E6A5');
    // 双扇金属门页滑开并收回墙体
    this.tweens.add({
      targets: gate.leftLeaf,
      x: gate.x - 96,
      alpha: 0.25,
      duration: 480,
      ease: 'Cubic.InOut',
    });
    this.tweens.add({
      targets: gate.rightLeaf,
      x: gate.x + 96,
      alpha: 0.25,
      duration: 480,
      ease: 'Cubic.InOut',
    });
  }

  private activateCore(): void {
    if (!this.run.solvedPuzzles.includes('core-calibration')) {
      audio.error();
      this.showToast('CORE OFFLINE  //  先按 II · III · I 校准', '#ff4bd8');
      return;
    }
    if (this.completed) return;
    this.completed = true;
    this.player.setVelocity(0, 0);
    this.physics.pause();
    this.promptText.setVisible(false);
    this.interactionGlow.setVisible(false);
    audio.ko();
    this.coreLamp.setFillStyle(0x7dffb0, 1);
    this.cameras.main.flash(500, 125, 255, 176);
    this.finishRun();
  }

  private trySkipZone(): void {
    const zone = ZONES[this.currentZoneIndex];
    if (this.run.zoneElapsedMs < zone.skipUnlockMs) {
      const remain = Math.ceil((zone.skipUnlockMs - this.run.zoneElapsedMs) / 1000);
      this.showToast(`跳区尚未解锁  //  ${remain}s`, '#ff4bd8');
      return;
    }

    if (this.currentZoneIndex === ZONES.length - 1) {
      this.run.skippedZones.push(zone.code);
      this.completed = true;
      this.physics.pause();
      this.finishRun();
      return;
    }

    if (!this.run.skippedZones.includes(zone.code)) this.run.skippedZones.push(zone.code);
    this.openGate(zone.id);
    if (zone.id === 'phase-chamber') this.setPhaseVisual(true);
    audio.error();
    this.showToast(`ZONE ${zone.code} SKIPPED  //  -${zone.skipPenalty}`, '#ff4bd8');
  }

  private liveScore(): number {
    let score = 0;
    for (const id of this.run.collectedIds) {
      const entry = EXPLORATION_CRYSTAL_BY_ID.get(id);
      if (!entry) continue;
      score += entry.hidden ? EXPLORE_SCORE.hiddenCrystal : CRYSTAL_SCORE[entry.kind];
    }
    score += this.run.solvedPuzzles.length * EXPLORE_SCORE.puzzleSolved;
    if (this.run.hiddenAreaFound) score += EXPLORE_SCORE.hiddenAreaFound;
    for (const code of this.run.skippedZones) score -= ZONES.find((zone) => zone.code === code)?.skipPenalty ?? 0;
    return Math.max(0, score);
  }

  private finishRun(): void {
    const noSkipBonus = this.run.skippedZones.length === 0 ? EXPLORE_SCORE.noSkipBonus : 0;
    const parMs = ZONES.reduce((sum, zone) => sum + zone.parTimeSec * 1000, 0);
    // 按探索配置规则：使用过跳区即失去快速通关奖励。
    const speedBonus =
      this.run.skippedZones.length === 0
        ? Math.max(0, Math.round((parMs - this.run.elapsedMs) / 1000) * EXPLORE_SCORE.speedBonusPerSec)
        : 0;
    const finalScore = this.liveScore() + noSkipBonus + speedBonus;
    const totalCrystals = Object.values(this.run.crystals).reduce((sum, value) => sum + value, 0);
    const completedZones = ZONES.map((zone) => zone.code);

    if (this.isMatch) {
      // FULL MATCH：探索结果只属于本场比赛，不写入永久档案
      const report: ExplorationReport = {
        score: finalScore,
        elapsedMs: this.run.elapsedMs,
        crystals: { ...this.run.crystals },
        collected: totalCrystals,
        puzzles: this.run.solvedPuzzles.length,
        hiddenAreaFound: this.run.hiddenAreaFound,
        skipped: this.run.skippedZones.length,
      };
      setFullMatchReport(report, this.run.upgrades);
      this.resultTitle.setText('EXPLORATION COMPLETE');
      this.resultDetail.setText(
        [
          `SCORE       ${finalScore.toString().padStart(5, '0')}`,
          `TIME        ${formatTime(this.run.elapsedMs)}`,
          `CRYSTALS    BLUE ${report.crystals.BLUE}  PURPLE ${report.crystals.PURPLE}  GOLD ${report.crystals.GOLD}`,
          `PUZZLES     ${report.puzzles} / 5      HIDDEN  ${report.hiddenAreaFound ? 'YES' : 'NO'}`,
          `本局强化    ${formatUpgradeSummary(this.run.upgrades)}`,
          `强化仅在本场对战生效，不保存为永久成长`,
        ].join('\n'),
      );
      this.resultHint.setText('ENTER 进入整备        ESC 返回整备');
      this.resultBox.setVisible(true);
      return;
    }

    this.profile = loadProfile(this.profileName, this.fighter);
    this.profile = {
      ...this.profile,
      fighter: this.fighter,
      bestScore: Math.max(this.profile.bestScore, finalScore),
      bestTimeMs:
        this.run.skippedZones.length === 0
          ? this.profile.bestTimeMs === null
            ? this.run.elapsedMs
            : Math.min(this.profile.bestTimeMs, this.run.elapsedMs)
          : this.profile.bestTimeMs,
      totalCrystals: this.profile.totalCrystals + totalCrystals,
      completedZones: [...new Set([...this.profile.completedZones, ...completedZones])],
    };
    saveProfile(this.profile);

    const rank = finalScore >= 2800 ? 'S' : finalScore >= 2100 ? 'A' : finalScore >= 1450 ? 'B' : 'C';
    this.resultTitle.setText(`CHAPTER 01  //  ${rank}`);
    this.resultDetail.setText(
      [
        `SCORE       ${finalScore.toString().padStart(5, '0')}`,
        `TIME        ${formatTime(this.run.elapsedMs)}`,
        `CRYSTALS    ${totalCrystals}      HIDDEN  ${this.run.hiddenAreaFound ? 'YES' : 'NO'}`,
        `PUZZLES     ${this.run.solvedPuzzles.length} / 5      SKIPPED  ${this.run.skippedZones.length}`,
        `BONUS       +${noSkipBonus + speedBonus}`,
        `本局强化    ${formatUpgradeSummary(this.run.upgrades)}`,
      ].join('\n'),
    );
    this.resultHint.setText('ENTER 再次挑战        ESC 返回角色选择');
    this.resultBox.setVisible(true);
  }

  private respawn(): void {
    const layout = EXPLORATION_LAYOUT[ZONES[this.currentZoneIndex].id];
    this.player.setPosition(layout.startX + 120, EXPLORATION_TUNING.groundY - 90);
    this.player.setVelocity(0, 0);
    this.coyoteMs = 0;
    this.jumpBufferMs = 0;
    this.showToast('ENERGY SIGNAL RESTORED', '#8ff6ff');
  }

  private updateRig(time: number, dtMs: number): void {
    if (!this.rig || !this.player?.body) return;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const grounded = body.blocked.down || body.touching.down;
    this.rig.update(time, dtMs, {
      fighter: this.fighter,
      x: this.player.x,
      y: body.bottom,
      vx: this.completed ? 0 : body.velocity.x,
      vy: this.completed ? 0 : body.velocity.y,
      facing: this.rigFacing,
      grounded,
      state: grounded ? (Math.abs(body.velocity.x) > 15 ? 'MOVE' : 'IDLE') : 'JUMP',
      stateTime: 0,
      attack: null,
      attackSpeed: 1,
      invulnerable: false,
    });
  }

  private syncHud(): void {
    const zone = ZONES[this.currentZoneIndex];
    const layout = EXPLORATION_LAYOUT[zone.id];
    const accent = `#${layout.accent.toString(16).padStart(6, '0')}`;
    const hudAccent = zone.id === 'mech-vault' || zone.id === 'core-room' ? ART.voltCyan : layout.accent;
    this.zoneText.setText(`${this.isMatch ? 'FULL MATCH · ' : ''}${zone.code} // ${zone.name}`);
    this.zoneAccentGfx.clear();
    this.zoneAccentGfx.fillStyle(hudAccent, 1);
    this.zoneAccentGfx.fillRect(0, 5, 3, 96);
    this.objectiveText.setText(layout.objective);
    this.timeText.setText(formatTime(this.run.elapsedMs));
    this.scoreText.setText(`SCORE ${this.liveScore().toString().padStart(4, '0')}`);
    this.statText.setText(`PUZZLES ${this.run.solvedPuzzles.length}/5`);
    this.pouchTexts.BLUE.setText(String(this.run.crystals.BLUE));
    this.pouchTexts.PURPLE.setText(String(this.run.crystals.PURPLE));
    this.pouchTexts.GOLD.setText(String(this.run.crystals.GOLD));
    void accent;
    const remaining = Math.max(0, zone.skipUnlockMs - this.run.zoneElapsedMs);
    this.skipText.setText(
      remaining <= 0 ? `${keyLabel(this.bindings.skip[0])} 可跳过本区（扣减探索分数）` : `跳区解锁倒计时  ${Math.ceil(remaining / 1000)}s`,
    );
    this.skipText.setColor(remaining <= 0 ? '#F5C451' : '#8FA8C8');
  }

  private showToast(text: string, color: string): void {
    this.toastText.setText(text).setColor(color).setAlpha(1).setScale(1).setY(166);
    this.tweens.killTweensOf(this.toastText);
    this.tweens.add({
      targets: this.toastText,
      alpha: 0,
      duration: 320,
      delay: 1250,
    });
  }

  private handleEnter = (): void => {
    if (this.pickerOpen || !this.completed) return;
    if (this.isMatch) {
      this.scene.start('FullMatchScene');
      return;
    }
    this.run = createRun();
    this.scene.restart({ profileName: this.profileName, fighter: this.fighter });
  };

  private leaveToProfile = (): void => {
    if (this.pickerOpen) return;
    if (this.isMatch) {
      this.scene.start('FullMatchScene');
      return;
    }
    this.scene.start('ExploreProfileScene');
  };
}

function roman(index: number): string {
  return ['I', 'II', 'III'][index] ?? String(index + 1);
}

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`;
}

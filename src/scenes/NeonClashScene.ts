import Phaser from 'phaser';
import { ARENA, FIGHTER_STATS, ROUND_TIME, type FighterKind } from '@shared/balance';
import type { GamePhase, PlayerSnapshot, Snapshot } from '@shared/protocol';
import { createSim, stepSim, type SimState } from '@shared/simulation';
import { BLADE_TEXTURE, BODY_ORIGIN, BODY_TEXTURE, COLORS } from '@/utils/textures';
import { CombatHUD } from '@/ui/CombatHUD';
import { InputManager } from '@/systems/InputManager';
import { network } from '@/systems/NetworkManager';

interface PlayerView {
  root: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  glow: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Image;
  blade: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

const DEPTH = { bg: 0, deco: 5, ground: 6, player: 10, fx: 20, hud: 100 } as const;

/**
 * NEON CLASH 竞技场（MILESTONE 01：网络同步 + 移动 + 比赛流程）。
 * 战斗判定 / 打击感在 MILESTONE 02 / 03 接入 CombatController。
 */
export default class NeonClashScene extends Phaser.Scene {
  private inputManager!: InputManager;
  private hud!: CombatHUD;
  private views!: Record<0 | 1, PlayerView>;
  private localSim: SimState | null = null;
  private lastPhase: GamePhase = 'LOBBY';
  private elapsed = 0;

  constructor() {
    super('NeonClashScene');
  }

  create(): void {
    this.localSim = null;
    this.lastPhase = 'LOBBY';
    this.elapsed = 0;

    this.cameras.main.setBackgroundColor(COLORS.bgDeep);
    this.buildArena();

    this.views = {
      0: this.createPlayerView(0),
      1: this.createPlayerView(1),
    };

    this.hud = new CombatHUD(this);
    this.hud.setDepth(DEPTH.hud);

    this.inputManager = new InputManager(this);

    network.on('snapshot', this.handleSnapshot, this);
    network.on('status', this.handleStatus, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      network.off('snapshot', this.handleSnapshot, this);
      network.off('status', this.handleStatus, this);
    });

    this.input.keyboard?.on('keydown-ENTER', (e: KeyboardEvent) => {
      e.preventDefault();
      if (network.phase === 'RESULT') network.sendReady(true);
    });
    this.input.keyboard?.on('keydown-ESC', () => {
      network.disconnect();
      this.scene.start('MainMenuScene');
    });
  }

  private buildArena(): void {
    const { width, height } = this.scale;

    // 远景渐变
    const layers = [
      { y: 0, h: 260, color: COLORS.bgDeep, alpha: 1 },
      { y: 200, h: 200, color: COLORS.bgMid, alpha: 0.85 },
      { y: 380, h: 240, color: 0x081027, alpha: 0.95 },
    ];
    for (const layer of layers) {
      this.add
        .rectangle(width / 2, layer.y + layer.h / 2, width, layer.h, layer.color, layer.alpha)
        .setDepth(DEPTH.bg);
    }

    // 远景能量塔
    for (let i = 0; i < 9; i++) {
      const towerHeight = 120 + ((i * 73) % 200);
      const x = 80 + i * 140;
      const tower = this.add
        .rectangle(x, ARENA.groundY - towerHeight / 2, 54, towerHeight, 0x0e1a3e, 0.9)
        .setDepth(DEPTH.bg);
      tower.setStrokeStyle(1, 0x1d2f6b, 0.6);
      const light = this.add
        .rectangle(x, ARENA.groundY - towerHeight + 6, 54, 3, i % 2 === 0 ? 0x22e6ff : 0xff4bd8, 0.8)
        .setDepth(DEPTH.bg);
      this.tweens.add({
        targets: light,
        alpha: { from: 0.25, to: 0.9 },
        duration: 900 + (i % 5) * 260,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }

    // 地面
    for (let x = 0; x < width; x += 128) {
      this.add
        .image(x, ARENA.groundY, 'ground-tile')
        .setOrigin(0, 0)
        .setDepth(DEPTH.ground)
        .setDisplaySize(128, height - ARENA.groundY);
    }
    this.add
      .rectangle(width / 2, ARENA.groundY, width, 4, 0x22e6ff, 0.9)
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.ground);

    // 场地边界
    for (const [x, color] of [
      [ARENA.leftBound, 0x22e6ff],
      [ARENA.rightBound, 0xff4bd8],
    ] as const) {
      const beam = this.add.rectangle(x, ARENA.groundY - 130, 3, 260, color, 0.35).setDepth(DEPTH.deco);
      this.tweens.add({ targets: beam, alpha: { from: 0.15, to: 0.5 }, duration: 1400, yoyo: true, repeat: -1 });
    }

    // 中央能量核心装饰
    const core = this.add.image(width / 2, ARENA.groundY - 30, 'glow').setDepth(DEPTH.deco).setScale(2.4);
    core.setTint(0x2b6bff).setAlpha(0.5);
    this.tweens.add({ targets: core, alpha: { from: 0.25, to: 0.6 }, duration: 1800, yoyo: true, repeat: -1 });
  }

  private createPlayerView(slot: 0 | 1): PlayerView {
    const root = this.add.container(ARENA.spawn[slot], ARENA.groundY).setDepth(DEPTH.player);
    const shadow = this.add.ellipse(0, 0, 96, 16, 0x000000, 0.45);
    const glow = this.add.image(0, -60, 'glow').setScale(1.1).setAlpha(0.5);
    glow.setTint(slot === 0 ? COLORS.volt : COLORS.titan);
    const body = this.add.image(0, 0, BODY_TEXTURE.VOLT).setOrigin(BODY_ORIGIN.VOLT.x, BODY_ORIGIN.VOLT.y);
    const blade = this.add.image(0, 0, BLADE_TEXTURE.VOLT).setOrigin(0, 0.5);
    const label = this.add
      .text(0, -150, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '12px',
        color: slot === 0 ? '#22e6ff' : '#ff4bd8',
      })
      .setOrigin(0.5);

    root.add([shadow, glow, body, blade, label]);
    return { root, shadow, glow, body, blade, label };
  }

  private applyFighter(view: PlayerView, fighter: FighterKind): void {
    view.body.setTexture(BODY_TEXTURE[fighter]);
    view.body.setOrigin(BODY_ORIGIN[fighter].x, BODY_ORIGIN[fighter].y);
    view.blade.setTexture(BLADE_TEXTURE[fighter]);
  }

  private handleStatus = (status: string, detail?: string): void => {
    if (status === 'error' || status === 'closed') {
      console.warn('[clash] connection lost', detail);
      this.scene.start('ConnectScene');
    }
  };

  private handleSnapshot = (snapshot: Snapshot): void => {
    if (snapshot.phase === 'LOBBY') {
      this.scene.start('LobbyScene');
      return;
    }
    if (snapshot.phase !== this.lastPhase) {
      if (snapshot.phase === 'COMBAT') this.hud.showBanner('FIGHT', '#ffd166');
      this.lastPhase = snapshot.phase;
    }
  };

  override update(_time: number, delta: number): void {
    const snapshot = network.latest;
    if (!snapshot) return;

    const dt = Math.min(delta / 1000, 0.05);
    this.elapsed += dt;

    const me = snapshot.players.find((p) => p.id === network.playerId);
    const fighting = snapshot.phase === 'COMBAT' || snapshot.phase === 'COUNTDOWN';

    if (me) {
      const locked = me.state === 'HIT' || me.state === 'DEAD';
      if (fighting && !locked) {
        if (!this.localSim) this.localSim = createSim(me.x, me.y, me.fighter);
        const input = this.inputManager.sample();
        stepSim(this.localSim, input, me.fighter, dt);
        network.sendInput(input);

        // 服务器校正：偏差过大时直接对齐，避免漂移
        const dx = this.localSim.x - me.x;
        const dy = this.localSim.y - me.y;
        if (Math.abs(dx) > 70 || Math.abs(dy) > 110) {
          this.localSim.x = me.x;
          this.localSim.y = me.y;
          this.localSim.vx = me.vx;
          this.localSim.vy = me.vy;
          this.localSim.grounded = me.grounded;
        }
        this.renderPlayer(me.slot, me, this.localSim.x, this.localSim.y, this.localSim.facing, true);
      } else if (fighting && locked) {
        // 受击 / 死亡由服务器权威决定，本地不做预测
        if (!this.localSim) this.localSim = createSim(me.x, me.y, me.fighter);
        this.localSim.x = me.x;
        this.localSim.y = me.y;
        this.localSim.vx = me.vx;
        this.localSim.vy = me.vy;
        this.localSim.grounded = me.grounded;
        this.localSim.facing = me.facing;
        this.localSim.state = me.state;
        this.localSim.hp = me.hp;
        this.renderPlayer(me.slot, me, me.x, me.y, me.facing, true);
      } else {
        this.localSim = null;
        this.renderPlayer(me.slot, me, me.x, me.y, me.facing, false);
      }
    }

    for (const player of snapshot.players) {
      if (player.id === network.playerId) continue;
      this.renderRemote(player, dt, fighting);
    }

    // 隐藏多余的视图（单人房间时）
    for (const slot of [0, 1] as const) {
      const exists = snapshot.players.some((p) => p.slot === slot);
      this.views[slot].root.setVisible(exists);
    }

    this.hud.update(snapshot, network.slot, ROUND_TIME);
  }

  private renderRemote(player: PlayerSnapshot, dt: number, fighting: boolean): void {
    const view = this.views[player.slot];
    if (!fighting) {
      view.root.setPosition(player.x, player.y);
      this.renderPlayer(player.slot, player, player.x, player.y, player.facing, false);
      return;
    }
    // 平滑插值，抵消 30Hz 快照带来的抖动
    const lerp = 1 - Math.pow(0.001, dt);
    const x = Phaser.Math.Linear(view.root.x, player.x, lerp);
    const y = Phaser.Math.Linear(view.root.y, player.y, lerp);
    this.renderPlayer(player.slot, player, x, y, player.facing, true);
  }

  private renderPlayer(slot: 0 | 1, player: PlayerSnapshot, x: number, y: number, facing: 1 | -1, animate: boolean): void {
    const view = this.views[slot];
    view.root.setPosition(x, y);
    view.root.setVisible(true);

    if (view.body.texture.key !== BODY_TEXTURE[player.fighter]) this.applyFighter(view, player.fighter);

    view.body.setFlipX(false);

    const bob = animate && player.grounded ? Math.sin(this.elapsed * 8 + slot) * 1.5 : 0;
    view.body.y = bob;
    const bodyAlpha =
      player.state === 'DEAD' ? 0.4 : player.invulnerable ? 0.6 : player.grounded ? 1 : 0.96;
    view.body.setAlpha(bodyAlpha);

    const holdY = -62;
    const attacking = player.attack;
    let bladeAngle = 0;
    if (attacking) {
      const stats = FIGHTER_STATS[player.fighter];
      const cfg = attacking.kind === 'LIGHT' ? stats.light : stats.heavy;
      const phaseDur =
        attacking.phase === 'WINDUP' ? cfg.windup : attacking.phase === 'ACTIVE' ? cfg.active : cfg.recovery;
      const t = Phaser.Math.Clamp(player.stateTime / Math.max(phaseDur, 0.001), 0, 1);
      if (attacking.phase === 'WINDUP') bladeAngle = Phaser.Math.Linear(0, -0.9, t);
      else if (attacking.phase === 'ACTIVE') bladeAngle = Phaser.Math.Linear(-0.9, 1.05, t);
      else bladeAngle = Phaser.Math.Linear(1.05, 0, t);
    }

    view.blade
      .setVisible(player.state !== 'DEAD')
      .setPosition(facing * 14, holdY + bob)
      .setScale(facing, 1)
      .setRotation(bladeAngle)
      .setAlpha(0.95);

    // 空中阴影缩小
    const airHeight = Phaser.Math.Clamp((ARENA.groundY - y) / 220, 0, 1);
    view.shadow.setScale(1 - airHeight * 0.5, 1 - airHeight * 0.4);
    view.shadow.setAlpha(0.45 - airHeight * 0.3);
    view.shadow.y = 0;

    view.glow.setAlpha(0.35 + Math.sin(this.elapsed * 3 + slot) * 0.08);
    view.glow.y = -Math.round(60) + bob;

    view.label.setText(player.name).setY(-Math.round(150));
    view.label.setAlpha(animate ? 0.8 : 1);
  }
}

import Phaser from 'phaser';
import { ARENA, FIGHTER_STATS, ROUND_TIME, type FighterKind } from '@shared/balance';
import { ART } from '@/config/art.config';
import { statsForRuleset } from '@shared/progression';
import type { GamePhase, HitInfo, PlayerSnapshot, Snapshot } from '@shared/protocol';
import { createSim, stepSim, type SimState } from '@shared/simulation';
import FighterRig, { type RigFrame } from '@/art/FighterRig';
import { BattleEffects } from '@/art/BattleEffects';
import { buildNeonCoreArena, type ArenaBackdropHandle } from '@/art/ArenaBackdrop';
import { buildModularTextures, preloadIndustrialAssets } from '@/art/IndustrialTiles';
import { CombatHUD } from '@/ui/CombatHUD';
import { audio } from '@/systems/AudioManager';
import { DuelCamera } from '@/systems/DuelCamera';
import { InputManager } from '@/systems/InputManager';
import { resetFullMatchPrep } from '@/systems/FullMatchStore';
import { network } from '@/systems/NetworkManager';

const DEPTH = { bg: 0, deco: 5, ground: 6, player: 10, fx: 22, hud: 100 } as const;

const FIGHTER_COLOR: Record<FighterKind, number> = {
  VOLT: ART.voltCyan,
  TITAN: ART.titanPurple,
};

interface SlotTrack {
  phase: string | null;
  state: string;
  grounded: boolean;
  vy: number;
  afterimageAt: number;
}

/**
 * NEON CLASH 竞技场（MILESTONE 07 POLISH）。
 * 角色使用纯代码矢量骨架 FighterRig（按状态机姿态驱动，非精灵图）；
 * 刀光 / 剑气 / 火花 / 护盾特效由 BattleEffects 统一在 Graphics 上批量绘制。
 */
export default class NeonClashScene extends Phaser.Scene {
  private inputManager!: InputManager;
  private hud!: CombatHUD;
  private duelCamera!: DuelCamera;
  private rigs!: Record<0 | 1, FighterRig>;
  private fx!: BattleEffects;
  private localSim: SimState | null = null;
  private lastPhase: GamePhase = 'LOBBY';
  private lastCountdownInt = 0;
  private elapsed = 0;
  /** 命中停顿剩余时间（秒），仅冻结画面表现 */
  private hitStop = 0;

  private arenaBackdrop: ArenaBackdropHandle | null = null;
  private prev: Record<0 | 1, SlotTrack> = {
    0: { phase: null, state: 'IDLE', grounded: true, vy: 0, afterimageAt: 0 },
    1: { phase: null, state: 'IDLE', grounded: true, vy: 0, afterimageAt: 0 },
  };

  constructor() {
    super('NeonClashScene');
  }

  preload(): void {
    preloadIndustrialAssets(this);
  }

  create(): void {
    buildModularTextures(this);
    this.arenaBackdrop = null;
    this.localSim = null;
    this.lastPhase = 'LOBBY';
    this.lastCountdownInt = 0;
    this.elapsed = 0;
    this.hitStop = 0;
    this.prev = {
      0: { phase: null, state: 'IDLE', grounded: true, vy: 0, afterimageAt: 0 },
      1: { phase: null, state: 'IDLE', grounded: true, vy: 0, afterimageAt: 0 },
    };

    this.cameras.main.setBackgroundColor(ART.spaceBlack);
    this.buildArena();
    this.fx = new BattleEffects(this, DEPTH.fx);

    this.rigs = {
      0: new FighterRig(this, 'VOLT', ARENA.spawn[0], ARENA.groundY, DEPTH.player),
      1: new FighterRig(this, 'TITAN', ARENA.spawn[1], ARENA.groundY, DEPTH.player),
    };

    this.duelCamera = new DuelCamera(this);
    this.duelCamera.update(this.rigs[0].root, this.rigs[1].root, 0);
    this.duelCamera.buildOverlay(() => {
      this.hud = new CombatHUD(this);
      this.hud.setDepth(DEPTH.hud);
    });

    this.inputManager = new InputManager(this);

    network.on('snapshot', this.handleSnapshot, this);
    network.on('status', this.handleStatus, this);
    network.on('hit', this.handleHit, this);

    this.input.once('pointerdown', () => audio.unlock());
    this.input.keyboard?.once('keydown', () => audio.unlock());

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      network.off('snapshot', this.handleSnapshot, this);
      network.off('status', this.handleStatus, this);
      network.off('hit', this.handleHit, this);
      this.rigs?.[0].destroy();
      this.rigs?.[1].destroy();
      this.fx?.destroy();
      this.arenaBackdrop?.destroy();
    });

    this.input.keyboard?.on('keydown-ENTER', (e: KeyboardEvent) => {
      e.preventDefault();
      if (network.phase === 'RESULT') network.sendReady(true);
    });
    this.input.keyboard?.on('keydown-R', (e: KeyboardEvent) => {
      e.preventDefault();
      if (network.phase === 'RESULT') network.sendReset();
    });
    this.input.keyboard?.on('keydown-M', () => {
      audio.toggleMute();
      this.hud.showMuteHint();
    });
    this.input.keyboard?.on('keydown-ESC', () => {
      network.disconnect();
      this.scene.start('MainMenuScene');
    });

    if (network.latest) this.handleSnapshot(network.latest);
  }

  private buildArena(): void {
    this.arenaBackdrop = buildNeonCoreArena(this, ARENA.width, ARENA.height, ARENA.groundY, ARENA.leftBound, ARENA.rightBound);
  }

  private updateArenaCore(time: number): void {
    this.arenaBackdrop?.update(time);
  }

  private handleStatus = (status: string, detail?: string): void => {
    if (status === 'error' || status === 'closed') {
      console.warn('[clash] connection lost', detail);
      this.scene.start('ConnectScene', { mode: network.mode });
    }
  };

  private handleSnapshot = (snapshot: Snapshot): void => {
    if (snapshot.phase === 'LOBBY') {
      if (snapshot.mode === 'FULL') {
        resetFullMatchPrep();
        this.scene.start('FullMatchScene');
      } else {
        this.scene.start('LobbyScene');
      }
      return;
    }
    if (snapshot.phase !== this.lastPhase) {
      if (snapshot.phase === 'COMBAT') {
        audio.countdown(true);
        this.hud.showBanner('FIGHT', '#f5c451');
      } else if (snapshot.phase === 'RESULT' && snapshot.result) {
        if (snapshot.result.reason === 'KO') {
          audio.ko();
          const loser = snapshot.result.players.find((p) => p.hp <= 0);
          const loserSnap = loser ? snapshot.players.find((p) => p.slot === loser.slot) : undefined;
          this.fx.burst(loserSnap ? loserSnap.x : ARENA.width / 2, ARENA.groundY - 56, loser ? FIGHTER_COLOR[loser.fighter] : ART.voltCyan, 190);
          this.cameras.main.shake(240, 0.007);
        }
        const result = snapshot.result;
        this.time.delayedCall(480, () => {
          if (!this.scene.isActive()) return;
          if (result.winnerSlot === null) return;
          if (result.winnerSlot === network.slot) audio.victory();
          else audio.defeat();
        });
      }
      this.lastPhase = snapshot.phase;
      this.inputManager?.clearBuffer();
    }

    if (snapshot.phase === 'COUNTDOWN') {
      const value = Math.ceil(snapshot.countdown);
      if (value !== this.lastCountdownInt && value >= 1 && value <= 3) {
        this.lastCountdownInt = value;
        audio.countdown(false);
      }
    }
  };

  override update(time: number, delta: number): void {
    const snapshot = network.latest;
    if (!snapshot) return;

    const dt = Math.min(delta / 1000, 0.05);
    this.updateArenaCore(time);

    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      this.hud.update(snapshot, network.slot, ROUND_TIME);
      this.fx.update(dt * 0.35);
      return;
    }

    this.elapsed += dt;

    const me = snapshot.players.find((p) => p.id === network.playerId);
    const opponent = snapshot.players.find((p) => p.id !== network.playerId);
    const fighting = snapshot.phase === 'COMBAT' || snapshot.phase === 'COUNTDOWN';

    if (me) {
      const locked = me.state === 'HIT' || me.state === 'DEAD';
      const myStats = statsForRuleset(me.fighter, me.levels, snapshot.ruleset);
      if (fighting && !locked) {
        if (!this.localSim || Math.hypot(this.localSim.x - me.x, this.localSim.y - me.y) > 160) {
          this.localSim = createSim(me.x, me.y, myStats);
        }
        const dx = this.localSim.x - me.x;
        const dy = this.localSim.y - me.y;
        if (Math.abs(dx) > 70 || Math.abs(dy) > 110) {
          this.localSim.x = me.x;
          this.localSim.y = me.y;
          this.localSim.vx = me.vx;
          this.localSim.vy = me.vy;
          this.localSim.grounded = me.grounded;
        }
        const input = this.inputManager.sample();
        stepSim(this.localSim, input, myStats, dt, opponent && {
          x: opponent.x, y: opponent.y, bodyWidth: FIGHTER_STATS[opponent.fighter].bodyWidth,
        });
        network.sendInput(input);
        this.renderPlayer(me, this.localSim.x, this.localSim.y, me.state === 'DODGE' ? me.vx : this.localSim.vx, this.localSim.vy, this.localSim.facing, dt, time);
      } else {
        this.localSim = null;
        this.renderPlayer(me, me.x, me.y, me.vx, me.vy, me.facing, dt, time);
      }
    }

    for (const player of snapshot.players) {
      if (player.id === network.playerId) continue;
      this.renderPlayer(player, player.x, player.y, player.vx, player.vy, player.facing, dt, time);
    }

    for (const slot of [0, 1] as const) {
      const exists = snapshot.players.some((p) => p.slot === slot);
      this.rigs[slot].root.setVisible(exists);
    }

    if (snapshot.players.length === 2) this.duelCamera.update(this.rigs[0].root, this.rigs[1].root, delta);
    this.fx.update(dt);
    this.hud.update(snapshot, network.slot, ROUND_TIME);
  }

  private renderPlayer(
    player: PlayerSnapshot,
    x: number,
    y: number,
    vx: number,
    vy: number,
    facing: 1 | -1,
    dt: number,
    time: number,
  ): void {
    const slot = player.slot;
    const rig = this.rigs[slot];
    rig.root.setVisible(true).setAlpha(1);
    rig.setFighter(player.fighter);

    const frame: RigFrame = {
      fighter: player.fighter,
      x,
      y,
      vx,
      vy,
      facing,
      grounded: player.grounded,
      state: player.state,
      stateTime: player.stateTime,
      attack: player.attack,
      attackSpeed: player.attackSpeed,
      invulnerable: player.invulnerable,
    };
    rig.update(time, dt * 1000, frame);

    const track = this.prev[slot];
    const color = FIGHTER_COLOR[player.fighter];

    // 进入判定帧：刀光 + 挥剑音 + 剑气波（纯视觉）
    const phaseKey = player.attack ? `${player.attack.kind}:${player.attack.stage}:${player.attack.phase}` : null;
    const wasActive = track.phase?.endsWith(':ACTIVE') ?? false;
    const isActive = phaseKey?.endsWith(':ACTIVE') ?? false;
    if (isActive && !wasActive && player.attack) {
      const heavy = player.attack.kind === 'HEAVY';
      const anchorY = y - (player.fighter === 'TITAN' ? 70 : 62);
      this.fx.slash(x, anchorY, facing, color, ART.energyWhite, heavy, player.attack.stage);
      if (heavy) {
        this.fx.wave(x + facing * 38, anchorY - 6, facing, color, ART.energyWhite, true);
        this.fx.burst(x + facing * 20, y, color, 90);
      } else if (player.attack.stage === 3) {
        this.fx.wave(x + facing * 30, anchorY, facing, color, ART.energyWhite, false);
      }
      audio.swing(heavy, player.attack.stage);
    }
    track.phase = phaseKey;

    // 闪避残影与音效
    if (player.state === 'DODGE') {
      if (track.state !== 'DODGE') audio.dodge();
      if (time - track.afterimageAt > 55) {
        this.fx.afterimage(x, y - 56, facing, color);
        track.afterimageAt = time;
      }
    }

    // 跳跃 / 落地反馈
    if (track.grounded && !player.grounded && vy < -120) audio.jump();
    if (!track.grounded && player.grounded && track.vy > 200) {
      audio.land();
      this.fx.burst(x, y, color, 52);
    }

    track.state = player.state;
    track.grounded = player.grounded;
    track.vy = vy;
  }

  private handleHit = (hit: HitInfo): void => {
    this.hitStop = Math.max(this.hitStop, hit.blocked ? 0.03 : hit.heavy ? 0.075 : 0.045);
    this.hud.onHit(hit);

    if (hit.blocked) {
      audio.block();
      const rig = this.rigs[hit.defenderSlot];
      const facing = network.latest?.players.find((player) => player.slot === hit.defenderSlot)?.facing ?? rig.bladeAnchor().facing;
      this.fx.shieldImpact({ x: hit.x, y: hit.y, facing, color: rig.guardColor });
    } else {
      audio.hit(hit.heavy, this.hud.comboCount(hit.attackerSlot));
      if (hit.defenderId === network.playerId) audio.hurt();
      this.fx.impact(hit.x, hit.y, hit.heavy);
    }
    this.cameras.main.shake(
      hit.blocked ? 50 : hit.heavy ? 150 : 80,
      hit.blocked ? 0.0015 : hit.heavy ? 0.006 : 0.003,
    );
    this.spawnDamageText(hit);
  };

  private spawnDamageText(hit: HitInfo): void {
    const label = hit.blocked ? 'BLOCK' : String(hit.damage);
    const color = hit.blocked ? '#8ff6ff' : hit.heavy ? '#f5c451' : '#f4f7ff';
    const text = this.add
      .text(hit.x + Phaser.Math.Between(-28, 28), hit.y - Phaser.Math.Between(24, 72), label, {
        fontFamily: 'Courier New, monospace',
        fontSize: hit.heavy ? '30px' : '21px',
        fontStyle: 'bold',
        color,
        stroke: '#05060f',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.fx + 2);
    this.duelCamera.showInWorld(text);

    this.tweens.add({
      targets: text,
      y: text.y - 52,
      alpha: 0,
      duration: 640,
      ease: 'Cubic.Out',
      onComplete: () => text.destroy(),
    });
  }
}

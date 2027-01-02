import { ARENAS, nextArena, type ArenaId } from '@shared/arenas';
import Phaser from 'phaser';
import { ARENA, COMBAT, FIGHTER_STATS, TICK_MS, type FighterKind } from '@shared/balance';
import { EMPTY_INPUT } from '@shared/protocol';
import { createSim, stepMatch, type HitEvent, type SimState } from '@shared/simulation';
import { buildArena } from '@/art/ArenaBackdrop';
import { BattleEffects } from '@/art/BattleEffects';
import FighterRig from '@/art/FighterRig';
import { ART } from '@/config/art.config';
import { ACTION_LABEL, keyLabel, loadBindings, type Action } from '@/config/controls.config';
import { audio } from '@/systems/AudioManager';
import { DuelCamera } from '@/systems/DuelCamera';
import { InputManager } from '@/systems/InputManager';
import { createPanel, MONO_FONT, textStyle } from '@/ui/UiTheme';
import { openPauseMenu } from '@/ui/PauseMenu';

const DUMMY_X = ARENA.width / 2 + 65;
const PLAYER_X = ARENA.width / 2 - 25;
const DUMMY_FIGHTER = 'TITAN';
const ACTIONS: Action[] = ['left', 'right', 'jump', 'light', 'heavy', 'dodge', 'block'];
const METRIC_LABELS = {
  combo: '当前连击',
  maxCombo: '最大连击',
  damage: '最近一击',
  comboDamage: '当前连击伤害',
  maxComboDamage: '最高连击伤害',
  totalDamage: '累计伤害',
};

type Metrics = Record<keyof typeof METRIC_LABELS, number>;
type TrainingData = { arenaId?: ArenaId; fighter?: FighterKind; dummyGuard?: boolean };

export default class TrainingScene extends Phaser.Scene {
  private arenaId: ArenaId = 'core';
  private fighter: FighterKind = 'VOLT';
  private dummyGuard = false;
  private sims!: [SimState, SimState];
  private controls!: InputManager;
  private fx!: BattleEffects;
  private duelCamera!: DuelCamera;
  private metrics!: Metrics;
  private accumulator = 0;
  private elapsed = 0;
  private comboUntil = 0;
  private metricTexts = new Map<keyof Metrics, Phaser.GameObjects.Text>();
  private inputTexts = new Map<Action, Phaser.GameObjects.Text>();
  private stateText!: Phaser.GameObjects.Text;
  private rigs!: [FighterRig, FighterRig];
  private dummyMarker!: Phaser.GameObjects.Ellipse;
  private dummyLabel!: Phaser.GameObjects.Text;
  private arena!: ReturnType<typeof buildArena>;

  constructor() {
    super('TrainingScene');
  }

  create({ arenaId = 'core', fighter = 'VOLT', dummyGuard = false }: TrainingData = {}): void {
    this.arenaId = arenaId;
    this.fighter = fighter;
    this.dummyGuard = dummyGuard;
    this.accumulator = 0;
    this.elapsed = 0;
    this.comboUntil = 0;
    this.metrics = { combo: 0, maxCombo: 0, damage: 0, comboDamage: 0, maxComboDamage: 0, totalDamage: 0 };
    this.metricTexts.clear();
    this.inputTexts.clear();
    this.sims = [
      createSim(PLAYER_X, ARENA.groundY, FIGHTER_STATS[fighter]),
      createSim(DUMMY_X, ARENA.groundY, FIGHTER_STATS[DUMMY_FIGHTER]),
    ];
    this.sims[1].facing = -1;

    this.cameras.main.setBackgroundColor(ART.spaceBlack);
    this.arena = buildArena(this, this.arenaId);
    this.fx = new BattleEffects(this, 22);
    this.rigs = [
      new FighterRig(this, fighter, PLAYER_X, ARENA.groundY, 10),
      new FighterRig(this, DUMMY_FIGHTER, DUMMY_X, ARENA.groundY, 10),
    ];
    this.dummyMarker = this.add.ellipse(DUMMY_X, ARENA.groundY + 2, 82, 14, ART.rewardGold, 0.15)
      .setStrokeStyle(1, ART.rewardGold, 0.65).setDepth(9);
    this.dummyLabel = this.add.text(DUMMY_X, ARENA.groundY - 151, '训练假人  ∞', {
      ...textStyle(15, '#f5c451', true),
      backgroundColor: '#111a26',
      padding: { x: 10, y: 5 },
    }).setOrigin(0.5).setDepth(12);

    const binding = loadBindings();
    this.controls = new InputManager(this, binding);
    this.duelCamera = new DuelCamera(this);
    this.duelCamera.update(this.sims[0], this.sims[1], 0);
    this.duelCamera.buildOverlay(() => this.buildHud(binding));

    const keyboard = this.input.keyboard;
    keyboard?.once('keydown', () => audio.unlock());
    keyboard?.on('keydown-ENTER', (event: KeyboardEvent) => {
      if (!event.repeat) this.reset();
    });
    keyboard?.on('keydown-ESC', (event: KeyboardEvent) => {
      event.preventDefault();
      if (!event.repeat) this.openPause();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.rigs.forEach((rig) => rig.destroy());
      this.fx.destroy();
      this.arena.destroy();
    });
  }

  override update(time: number, delta: number): void {
    this.accumulator += Math.min(delta, 100);
    while (this.accumulator >= TICK_MS) {
      this.accumulator -= TICK_MS;
      this.advance();
    }

    const fighters = [this.fighter, DUMMY_FIGHTER] as const;
    this.rigs.forEach((rig, index) => {
      const sim = this.sims[index];
      const fighter = fighters[index];
      rig.update(time, delta, {
        ...sim,
        fighter,
        attack: sim.attackKind && sim.attackPhase
          ? { kind: sim.attackKind, phase: sim.attackPhase, stage: sim.attackStage }
          : null,
        attackSpeed: FIGHTER_STATS[fighter].attackSpeed,
        invulnerable: sim.invuln > 0,
        unlimitedGuard: index === 1 && this.dummyGuard,
      });
    });
    this.dummyMarker.setX(this.sims[1].x);
    this.dummyLabel.setX(this.sims[1].x);
    this.duelCamera.update(this.sims[0], this.sims[1], delta);
    this.arena.update(time);
    this.fx.update(Math.min(delta / 1000, 0.05));
    for (const [action, text] of this.inputTexts) {
      const down = this.controls.isDown(action);
      const color = down ? '#79ebff' : '#95a9c0';
      if (text.style.color === color) continue;
      text.setColor(color).setBackgroundColor(down ? '#153c51' : '#111e2c');
    }
    const player = this.sims[0];
    const phase = player.attackPhase ? ` / ${player.attackPhase}` : '';
    this.stateText.setText(`${player.state}${phase}`);
  }

  private advance(): void {
    this.elapsed += TICK_MS;
    if (this.metrics.combo && this.elapsed > this.comboUntil) {
      this.metrics.combo = 0;
      this.metrics.comboDamage = 0;
      this.updateMetrics();
    }

    const player = this.sims[0];
    const wasActive = player.attackPhase === 'ACTIVE';
    const previousState = player.state;
    const wasGrounded = player.grounded;
    const hits = stepMatch(
      this.sims,
      [this.controls.sample(), EMPTY_INPUT],
      [FIGHTER_STATS[this.fighter], FIGHTER_STATS[DUMMY_FIGHTER]],
      TICK_MS / 1000,
      { trainingDummy: true, dummyGuard: this.dummyGuard },
    );
    if (!wasActive && player.attackPhase === 'ACTIVE') {
      const heavy = player.attackKind === 'HEAVY';
      const color = this.fighter === 'VOLT' ? ART.voltCyan : ART.titanPurple;
      const y = player.y - (this.fighter === 'TITAN' ? 70 : 62);
      this.fx.slash(player.x, y, player.facing, color, ART.energyWhite, heavy, player.attackStage);
      if (heavy || player.attackStage === 3) {
        this.fx.wave(player.x + player.facing * 38, y - 6, player.facing, color, ART.energyWhite, heavy);
      }
      audio.swing(heavy, player.attackStage);
    }
    if (player.state === 'DODGE' && previousState !== 'DODGE') {
      audio.dodge();
      this.fx.afterimage(player.x, player.y - 56, player.facing, ART.voltCyan);
    }
    if (wasGrounded && !player.grounded) audio.jump();
    if (!wasGrounded && player.grounded) audio.land();

    for (const hit of hits) this.recordHit(hit);
  }

  private recordHit(hit: HitEvent): void {
    const metrics = this.metrics;
    metrics.damage = hit.damage;
    metrics.totalDamage += hit.damage;
    if (hit.blocked) {
      metrics.combo = 0;
      metrics.comboDamage = 0;
      audio.block();
      this.fx.shieldImpact({ x: hit.x, y: hit.y, facing: this.sims[1].facing, color: this.rigs[1].guardColor });
    } else {
      metrics.combo += 1;
      metrics.comboDamage += hit.damage;
      metrics.maxCombo = Math.max(metrics.maxCombo, metrics.combo);
      metrics.maxComboDamage = Math.max(metrics.maxComboDamage, metrics.comboDamage);
      this.comboUntil = this.elapsed + COMBAT.comboWindowMs;
      audio.hit(hit.heavy, metrics.combo);
      this.fx.impact(hit.x, hit.y, hit.heavy);
    }
    this.updateMetrics();

    const damageText = hit.blocked ? '格挡' : String(hit.damage);
    const color = hit.blocked ? '#79ebff' : hit.heavy ? '#f5c451' : '#f4f7ff';
    const label = this.add.text(hit.x, hit.y - 42, damageText, {
      ...textStyle(hit.heavy && !hit.blocked ? 34 : 26, color, true),
      stroke: '#05060f',
      strokeThickness: 5,
    }).setOrigin(0.5).setDepth(24);
    this.duelCamera.showInWorld(label);
    this.tweens.add({
      targets: label, y: label.y - 44, alpha: 0, duration: 560, ease: 'Cubic.Out',
      onComplete: () => label.destroy(),
    });
  }

  private updateMetrics(): void {
    for (const [metric, text] of this.metricTexts) text.setText(String(this.metrics[metric]));
  }

  private buildHud(binding: ReturnType<typeof loadBindings>): void {
    const header = createPanel(this, { x: 24, y: 20, w: 1232, h: 80, accent: ART.voltCyan, alpha: 0.96 }).setDepth(100);
    header.add([
      this.add.text(20, 12, '训练房', textStyle(30, '#f4f7ff', true)),
      this.add.text(22, 52, '离线单人  /  攻击与键位测试', textStyle(14, '#a9bfce')),
    ]);
    this.addButton(header, 232, 22, 38, '◀', () => this.reset(this.fighter, nextArena(this.arenaId, -1)));
    header.add(this.add.text(353, 40, ARENAS[this.arenaId], textStyle(15, '#79ebff', true)).setOrigin(0.5));
    this.addButton(header, 436, 22, 38, '▶', () => this.reset(this.fighter, nextArena(this.arenaId)));
    const guardLabel = () => `假人防御：${this.dummyGuard ? '开启' : '关闭'}`;
    const guardButton = this.addButton(header, 486, 22, 175, guardLabel(), () => {
      this.dummyGuard = !this.dummyGuard;
      guardButton.setText(guardLabel()).setColor(this.dummyGuard ? '#79ebff' : '#f4f7ff');
      audio.unlock();
      audio.uiSelect();
    });
    if (this.dummyGuard) guardButton.setColor('#79ebff');
    this.addButton(header, 674, 22, 164, `角色：${this.fighter}`, () => {
      this.reset(this.fighter === 'VOLT' ? 'TITAN' : 'VOLT');
    });
    this.addButton(header, 851, 22, 190, '重启房间 · Enter', () => this.reset());
    this.addButton(header, 1054, 22, 156, '暂停 · Esc', () => this.openPause());

    const stats = createPanel(this, { x: 24, y: 116, w: 370, h: 220, accent: ART.rewardGold, alpha: 0.94 }).setDepth(100);
    stats.add(this.add.text(18, 13, '伤害与连击', textStyle(19, '#f4f7ff', true)));
    const entries = Object.entries(METRIC_LABELS) as [keyof Metrics, string][];
    entries.forEach(([metric, label], index) => {
      const x = 18 + (index % 3) * 116;
      const y = 55 + Math.floor(index / 3) * 70;
      const value = this.add.text(x, y + 22, '0', textStyle(24, '#f5c451', true)).setFontFamily(MONO_FONT);
      stats.add([this.add.text(x, y, label, textStyle(13, '#a9bfce')), value]);
      this.metricTexts.set(metric, value);
    });
    stats.add(this.add.text(18, 191, `连击窗口 ${COMBAT.comboWindowMs / 1000} 秒`, textStyle(12, '#95a9c0')));

    const inputs = createPanel(this, { x: 990, y: 116, w: 266, h: 287, accent: ART.voltCyan, alpha: 0.94 }).setDepth(100);
    inputs.add(this.add.text(16, 13, '实时输入', textStyle(19, '#f4f7ff', true)));
    ACTIONS.forEach((action, index) => {
      const y = 47 + index * 27;
      const labels = binding[action].map(keyLabel).join(' / ');
      const keys = this.add.text(111, y, labels, {
        ...textStyle(13, '#95a9c0', true),
        backgroundColor: '#111e2c',
        padding: { x: 7, y: 3 },
      });
      inputs.add([this.add.text(16, y + 3, ACTION_LABEL[action], textStyle(14, '#c6d2df')), keys]);
      this.inputTexts.set(action, keys);
    });
    this.stateText = this.add.text(16, 252, '', textStyle(14, '#79ebff', true)).setFontFamily(MONO_FONT);
    inputs.add(this.stateText);
  }

  private addButton(parent: Phaser.GameObjects.Container, x: number, y: number, width: number, label: string, action: () => void): Phaser.GameObjects.Text {
    const button = this.add.rectangle(x, y, width, 36, 0x153049).setOrigin(0).setStrokeStyle(1, 0x436178)
      .setInteractive({ useHandCursor: true });
    button.on('pointerover', () => button.setStrokeStyle(1, ART.voltCyan));
    button.on('pointerout', () => button.setStrokeStyle(1, 0x436178));
    button.on('pointerdown', action);
    const text = this.add.text(x + width / 2, y + 18, label, textStyle(14, '#f4f7ff', true)).setOrigin(0.5);
    parent.add([button, text]);
    return text;
  }

  private openPause(): void {
    openPauseMenu(this, '返回主菜单', () => this.leave());
  }

  private reset(fighter = this.fighter, arenaId = this.arenaId): void {
    audio.unlock();
    audio.uiSelect();
    this.scene.restart({ arenaId, fighter, dummyGuard: this.dummyGuard });
  }

  private leave(): void {
    audio.uiSelect();
    this.scene.start('MainMenuScene');
  }
}

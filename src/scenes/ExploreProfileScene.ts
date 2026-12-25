import Phaser from 'phaser';
import { FIGHTER_LABEL, type FighterKind } from '@shared/balance';
import { ART } from '@/config/art.config';
import { audio } from '@/systems/AudioManager';
import FighterRig from '@/art/FighterRig';
import {
  loadLastProfileName,
  loadProfile,
  saveProfile,
  type ExplorationProfile,
} from '@/systems/ExplorationStore';
import { drawChamferPanel, textStyle } from '@/ui/UiTheme';

/**
 * CRYSTAL HUNT 入口：选择角色后直接开始一局全新探索。
 * 没有永久养成；每局拾取晶块时在关卡内立即选择本局强化。
 */
export default class ExploreProfileScene extends Phaser.Scene {
  private fighter: FighterKind = 'VOLT';
  private profileName = '';
  private profile!: ExplorationProfile;

  private cards: Record<FighterKind, Phaser.GameObjects.Container> = {} as Record<FighterKind, Phaser.GameObjects.Container>;
  private cardBg: Record<FighterKind, Phaser.GameObjects.Graphics> = {} as Record<FighterKind, Phaser.GameObjects.Graphics>;
  private rigs: Record<FighterKind, FighterRig> = {} as Record<FighterKind, FighterRig>;
  private recordText!: Phaser.GameObjects.Text;

  constructor() {
    super('ExploreProfileScene');
  }

  create(): void {
    this.profileName = loadLastProfileName();
    this.profile = loadProfile(this.profileName);
    this.fighter = this.profile.fighter;

    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(ART.spaceBlack);
    this.buildBackground(width, height);

    this.add
      .text(width / 2, 70, 'CRYSTAL HUNT', { ...textStyle(54, '#F4F7FF', true), letterSpacing: 5 })
      .setOrigin(0.5);
    this.add
      .text(width / 2, 112, 'CHAPTER 01  //  LOST ENERGY', { ...textStyle(14, '#65C9E8'), letterSpacing: 4 })
      .setOrigin(0.5);

    this.recordText = this.add
      .text(width / 2, 170, '', { ...textStyle(14, '#AEBBCB'), align: 'center', lineSpacing: 6 })
      .setOrigin(0.5, 0);

    this.cards = {
      VOLT: this.createCard('VOLT', 372, 444, 0x22e6ff),
      TITAN: this.createCard('TITAN', 908, 444, 0xb14dff),
    };

    this.add
      .text(width / 2, height - 62, '← → 选择角色      ENTER 开始全新探索      ESC 返回主菜单', textStyle(14, '#AEBBCB'))
      .setOrigin(0.5);
    this.add
      .text(width / 2, height - 32, '每局强化仅在拾取晶块后的本局生效 · 不会累积到下一局', textStyle(12, '#6E839A'))
      .setOrigin(0.5);

    const keyboard = this.input.keyboard;
    keyboard?.on('keydown-LEFT', (e: KeyboardEvent) => {
      e.preventDefault();
      this.setFighter('VOLT');
    });
    keyboard?.on('keydown-RIGHT', (e: KeyboardEvent) => {
      e.preventDefault();
      this.setFighter('TITAN');
    });
    keyboard?.on('keydown-A', () => this.setFighter('VOLT'));
    keyboard?.on('keydown-D', () => this.setFighter('TITAN'));
    keyboard?.on('keydown-ENTER', (e: KeyboardEvent) => {
      e.preventDefault();
      audio.unlock();
      this.startRun();
    });
    keyboard?.on('keydown-ESC', () => {
      this.scene.start('MainMenuScene');
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.rigs?.VOLT?.destroy();
      this.rigs?.TITAN?.destroy();
    });

    this.render();
  }

  override update(time: number, delta: number): void {
    for (const fighter of ['VOLT', 'TITAN'] as const) {
      const card = this.cards[fighter];
      const rig = this.rigs[fighter];
      if (!card || !rig) continue;
      rig.update(time, delta, {
        fighter,
        x: card.x,
        y: 566,
        vx: 0,
        vy: 0,
        facing: fighter === 'TITAN' ? -1 : 1,
        grounded: true,
        state: 'IDLE',
        stateTime: 0,
        attack: null,
        attackSpeed: 1,
        invulnerable: false,
        scale: 1.25,
        alpha: fighter === this.fighter ? 1 : 0.55,
      });
    }
  }

  private buildBackground(width: number, height: number): void {
    const g = this.add.graphics();
    g.fillGradientStyle(0x0e1723, 0x0b121c, 0x101d2e, 0x0b121c, 1);
    g.fillRect(0, 0, width, height);
    g.lineStyle(1, ART.deepNavy, 0.65);
    for (let x = 0; x < width; x += 64) g.lineBetween(x, 0, x, height);
    for (let y = 0; y < height; y += 64) g.lineBetween(0, y, width, y);
    g.fillStyle(0x162230, 1);
    g.fillRect(0, height - 16, width, 16);
    g.fillStyle(ART.voltCyan, 0.55);
    g.fillRect(width / 2 - 90, 138, 180, 2);
  }

  private createCard(fighter: FighterKind, x: number, y: number, accent: number): Phaser.GameObjects.Container {
    const root = this.add.container(x, y).setDepth(1);
    const bg = this.add.graphics();
    root.add(bg);

    const title = this.add
      .text(0, -126, FIGHTER_LABEL[fighter], { ...textStyle(20, `#${accent.toString(16).padStart(6, '0')}`, true), letterSpacing: 2 })
      .setOrigin(0.5);
    const role = this.add
      .text(0, -96, fighter === 'VOLT' ? '高速 · 能量刃 · 轻击连段' : '重击 · 重型巨刃 · 蓄力压制', textStyle(13, '#AEBBCB'))
      .setOrigin(0.5);
    root.add([title, role]);

    const rig = new FighterRig(this, fighter, x, 566, 5);
    this.rigs[fighter] = rig;
    this.cardBg[fighter] = bg;

    const hit = this.add.rectangle(0, 0, 420, 300, 0xffffff, 0).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => {
      if (this.fighter !== fighter) this.setFighter(fighter);
    });
    hit.on('pointerdown', () => {
      audio.unlock();
      this.setFighter(fighter);
    });
    root.add(hit);

    return root;
  }

  private render(): void {
    this.profile = loadProfile(this.profileName, this.fighter);
    const bestTime = this.profile.bestTimeMs === null ? '—' : formatTime(this.profile.bestTimeMs);
    this.recordText.setText(
      `最佳分数  ${this.profile.bestScore.toString().padStart(5, '0')}      最佳时间  ${bestTime}      累计拾取晶块  ${this.profile.totalCrystals}`,
    );

    for (const fighter of ['VOLT', 'TITAN'] as const) {
      const active = fighter === this.fighter;
      const accent = fighter === 'VOLT' ? 0x22e6ff : 0xb14dff;
      const bg = this.cardBg[fighter];
      bg.clear();
      drawChamferPanel(bg, -216, -152, 432, 304, {
        cut: 16,
        fill: active ? ART.deepNavy : ART.spaceBlack,
        alpha: active ? 0.96 : 0.72,
        accent: active ? accent : undefined,
        borderAlpha: active ? 0.95 : 0.45,
      });
      if (active) {
        bg.fillStyle(accent, 0.65);
        bg.fillRect(-188, -151, 84, 2);
      }
    }
  }

  private setFighter(fighter: FighterKind): void {
    if (this.fighter === fighter) return;
    this.fighter = fighter;
    audio.uiMove();
    this.render();
  }

  private startRun(): void {
    const name = this.profileName;
    const profile = loadProfile(name, this.fighter);
    profile.fighter = this.fighter;
    saveProfile(profile);
    // 每次进入 CRYSTAL HUNT 都从全新一局开始，不继承上一局强化
    this.scene.start('CrystalHuntScene', { profileName: name, fighter: this.fighter });
  }
}

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`;
}

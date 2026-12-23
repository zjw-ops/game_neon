import Phaser from 'phaser';
import type { FighterKind } from '@shared/balance';
import { emptyLevels } from '@shared/progression';
import { COLORS } from '@/utils/textures';
import {
  clearRun,
  loadLastProfileName,
  loadProfile,
  loadRun,
  normalizeProfileName,
  saveProfile,
  type ExplorationProfile,
} from '@/systems/ExplorationStore';

type EditMode = 'name' | 'fighter';

/**
 * CRYSTAL HUNT 玩家档案入口。
 * 不同玩家名使用独立 localStorage 存档，因此同一设备或两台设备均可各自推进。
 */
export default class ExploreProfileScene extends Phaser.Scene {
  private mode: EditMode = 'name';
  private name = '';
  private fighter: FighterKind = 'VOLT';
  private profile!: ExplorationProfile;
  private nameText!: Phaser.GameObjects.Text;
  private summaryText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private fighterCards!: Record<FighterKind, Phaser.GameObjects.Rectangle>;
  private deleteArmed = false;

  constructor() {
    super('ExploreProfileScene');
  }

  create(): void {
    this.mode = 'name';
    this.name = loadLastProfileName();
    this.profile = loadProfile(this.name);
    this.fighter = this.profile.fighter;
    this.deleteArmed = false;

    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(COLORS.bgDeep);
    this.buildBackground();

    this.add
      .text(width / 2, 74, 'CRYSTAL HUNT', {
        fontFamily: 'Courier New, monospace',
        fontSize: '58px',
        fontStyle: 'bold',
        color: '#22e6ff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#22e6ff', 22, true, true);

    this.add
      .text(width / 2, 120, 'CHAPTER 01  //  LOST ENERGY', {
        fontFamily: 'Courier New, monospace',
        fontSize: '18px',
        color: '#8ff6ff',
        letterSpacing: 4,
      })
      .setOrigin(0.5)
      .setAlpha(0.8);

    this.add
      .text(210, 192, 'PLAYER PROFILE', {
        fontFamily: 'Courier New, monospace',
        fontSize: '15px',
        color: '#ff4bd8',
      })
      .setOrigin(0, 0.5);

    this.nameText = this.add
      .text(210, 238, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '38px',
        color: '#ffffff',
        backgroundColor: '#101a3a',
        padding: { x: 18, y: 11 },
      })
      .setOrigin(0, 0.5);

    this.summaryText = this.add
      .text(210, 322, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '17px',
        color: '#8ff6ff',
        lineSpacing: 8,
      })
      .setOrigin(0, 0);

    this.add
      .text(210, 454, '选择角色', {
        fontFamily: 'Courier New, monospace',
        fontSize: '15px',
        color: '#ff4bd8',
      })
      .setOrigin(0, 0.5);

    this.fighterCards = {
      VOLT: this.createFighterCard(220, 552, 'VOLT', '高速 · 能量刃', 'VOLT', 0x22e6ff),
      TITAN: this.createFighterCard(640, 552, 'TITAN', '重击 · 重型巨刃', 'TITAN', 0xb14dff),
    };

    this.statusText = this.add
      .text(width / 2, height - 64, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '16px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height - 30, '直接输入名字  ·  TAB 切换编辑  ·  ENTER 开始  ·  DELETE 重开进度  ·  ESC 返回', {
        fontFamily: 'Courier New, monospace',
        fontSize: '14px',
        color: '#5b6ea8',
      })
      .setOrigin(0.5);

    this.input.keyboard?.on('keydown', this.handleKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown', this.handleKey);
    });

    this.syncProfile();
  }

  private handleKey = (event: KeyboardEvent): void => {
    const key = event.key;
    event.preventDefault();

    if (key === 'Escape') {
      this.scene.start('MainMenuScene');
      return;
    }
    if (key === 'Tab') {
      this.mode = this.mode === 'name' ? 'fighter' : 'name';
      this.renderSelection();
      return;
    }
    if (key === 'Enter') {
      this.startRun();
      return;
    }
    if (key === 'Delete' || key === 'Backspace' && this.mode === 'fighter') {
      this.resetProgress();
      return;
    }
    // 任何其他按键都会取消上一次待确认的重置操作。
    this.deleteArmed = false;

    if (this.mode === 'name') {
      if (key === 'Backspace') {
        this.name = this.name.slice(0, -1);
        this.syncProfile();
      } else if (key.length === 1 && /[\w \-]/u.test(key) && this.name.length < 14) {
        this.name += key.toUpperCase();
        this.syncProfile();
      }
      return;
    }

    if (key === 'ArrowLeft' || key === 'a' || key === 'A') this.setFighter('VOLT');
    if (key === 'ArrowRight' || key === 'd' || key === 'D') this.setFighter('TITAN');
    if (key === ' ' || key === 'ArrowUp' || key === 'ArrowDown' || key === 'w' || key === 'W' || key === 's' || key === 'S') {
      this.setFighter(this.fighter === 'VOLT' ? 'TITAN' : 'VOLT');
    }
  };

  private createFighterCard(
    x: number,
    y: number,
    name: string,
    subtitle: string,
    fighter: FighterKind,
    accent: number,
  ): Phaser.GameObjects.Rectangle {
    const card = this.add
      .rectangle(x, y, 390, 132, COLORS.bgMid, 0.9)
      .setStrokeStyle(2, accent, 0.55)
      .setOrigin(0, 0.5)
      .setInteractive({ useHandCursor: true });
    card.on('pointerdown', () => this.setFighter(fighter));

    this.add
      .text(x + 28, y - 26, name, {
        fontFamily: 'Courier New, monospace',
        fontSize: '28px',
        fontStyle: 'bold',
        color: `#${accent.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0, 0.5);
    this.add
      .text(x + 28, y + 22, subtitle, {
        fontFamily: 'Courier New, monospace',
        fontSize: '15px',
        color: '#dff6ff',
      })
      .setOrigin(0, 0.5);
    this.add
      .text(x + 356, y, '◈', {
        fontFamily: 'Courier New, monospace',
        fontSize: '42px',
        color: `#${accent.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5);
    return card;
  }

  private syncProfile(): void {
    const normalized = normalizeProfileName(this.name);
    // 编辑名字时读取该玩家原本选择的角色，不能用当前预览角色覆盖存档。
    this.profile = this.mode === 'name' ? loadProfile(normalized) : loadProfile(normalized, this.fighter);
    if (this.mode === 'name') {
      this.fighter = this.profile.fighter;
    }
    const run = loadRun(normalized);
    this.nameText.setText(`${normalized}${this.mode === 'name' ? '▌' : ''}`);

    const completed = this.profile.completedZones.length;
    const bestTime = this.profile.bestTimeMs === null ? '—' : formatTime(this.profile.bestTimeMs);
    this.summaryText.setText(
      [
        `最佳分数    ${this.profile.bestScore.toString().padStart(5, '0')}`,
        `最佳时间    ${bestTime}`,
        `累计晶块    ${this.profile.totalCrystals}`,
        `完成区域    ${completed} / 5`,
        run ? `进行中的探索：区域 ${run.zoneIndex + 1} / 5  ·  ${formatTime(run.elapsedMs)}` : '暂无进行中的探索',
      ].join('\n'),
    );
    this.statusText.setText(run ? 'ENTER 继续探索    ·    当前进度会自动保存' : 'ENTER 开始新的探索');
    this.renderSelection();
  }

  private setFighter(fighter: FighterKind): void {
    this.fighter = fighter;
    this.profile = loadProfile(this.name, fighter);
    this.renderSelection();
    this.profile = { ...this.profile, fighter };
  }

  private renderSelection(): void {
    this.nameText.setColor(this.mode === 'name' ? '#ffffff' : '#8ff6ff');
    for (const fighter of ['VOLT', 'TITAN'] as const) {
      const active = fighter === this.fighter;
      const accent = fighter === 'VOLT' ? 0x22e6ff : 0xb14dff;
      this.fighterCards[fighter].setStrokeStyle(active ? 4 : 2, accent, active ? 1 : 0.4);
      this.fighterCards[fighter].setAlpha(active ? 1 : 0.62);
    }
  }

  private resetProgress(): void {
    if (!this.deleteArmed) {
      this.deleteArmed = true;
      this.statusText.setText('再次按 DELETE 确认清除该玩家的全部进度（含晶块库存与升级）').setColor('#ff4bd8');
      this.time.delayedCall(1800, () => {
        if (!this.scene.isActive()) return;
        this.deleteArmed = false;
        this.statusText.setColor('#8ff6ff');
        this.syncProfile();
      });
      return;
    }

    clearRun(this.name);
    this.profile = {
      ...this.profile,
      bestScore: 0,
      bestTimeMs: null,
      totalCrystals: 0,
      completedZones: [],
      crystals: { BLUE: 0, PURPLE: 0, GOLD: 0 },
      upgrades: emptyLevels(),
    };
    saveProfile(this.profile);
    this.deleteArmed = false;
    this.syncProfile();
  }

  private startRun(): void {
    const name = normalizeProfileName(this.name);
    this.profile = loadProfile(name, this.fighter);
    this.profile = { ...this.profile, fighter: this.fighter };
    saveProfile(this.profile);
    this.scene.start('CrystalHuntScene', { profileName: name, fighter: this.fighter });
  }

  private buildBackground(): void {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x05060f);
    for (let i = 0; i < 9; i += 1) {
      const x = 70 + i * 154;
      const h = 110 + ((i * 73) % 220);
      this.add.rectangle(x, height - 104, 92, h, COLORS.bgMid, 0.24).setOrigin(0.5, 1);
      this.add.rectangle(x, height - 104 - h, 92, 2, i % 2 ? 0xb14dff : 0x22e6ff, 0.34);
    }
    this.add.rectangle(width / 2, height, width, 104, COLORS.ground, 0.9).setOrigin(0.5, 1);
    this.add.rectangle(width / 2, height - 104, width, 2, 0x22e6ff, 0.55).setOrigin(0.5, 0);
  }
}

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`;
}

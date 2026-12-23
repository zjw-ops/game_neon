import Phaser from 'phaser';
import { FIGHTER_LABEL, type FighterKind, type FighterStats } from '@shared/balance';
import {
  CRYSTAL_KINDS,
  CRYSTAL_LABEL,
  UPGRADE_ORDER,
  UPGRADE_TRACKS,
  resolveFighterStats,
  upgradeCost,
  type CrystalKind,
  type UpgradeLevels,
} from '@shared/progression';
import { audio } from '@/systems/AudioManager';
import {
  loadLastProfileName,
  loadProfile,
  normalizeProfileName,
  purchaseUpgrade,
  type ExplorationProfile,
} from '@/systems/ExplorationStore';
import { COLORS } from '@/utils/textures';
import FighterRig from '@/art/FighterRig';

type EditMode = 'list' | 'name';

interface StatRow {
  label: string;
  value: (stats: FighterStats) => string;
}

const FONT = 'Courier New, monospace';

const CRYSTAL_TEXTURE: Record<CrystalKind, string> = {
  BLUE: 'crystal-blue',
  PURPLE: 'crystal-purple',
  GOLD: 'crystal-gold',
};

const CRYSTAL_COLOR: Record<CrystalKind, string> = {
  BLUE: '#2c7dff',
  PURPLE: '#b14dff',
  GOLD: '#ffc44d',
};

/** README 4.2 的六项基础属性 */
const STAT_ROWS: StatRow[] = [
  { label: 'HP', value: (s) => `${s.maxHp}` },
  { label: 'ATK', value: (s) => `轻 ${s.light.damage} / 重 ${s.heavy.damage}` },
  { label: 'ATK SPD', value: (s) => `${Math.round(s.attackSpeed * 100)}%` },
  { label: 'MOVE SPD', value: (s) => `${s.moveSpeed}` },
  { label: 'DEF', value: (s) => `${Math.round(s.damageReduction * 100)}%` },
  { label: 'DODGE CD', value: (s) => `${s.dodgeCooldown.toFixed(2)}s` },
];

/**
 * 角色成长界面（README 4 / 10.2）。
 * 升级等级与晶块库存保存在玩家档案内，对该玩家使用的任意角色生效。
 */
export default class UpgradeScene extends Phaser.Scene {
  private mode: EditMode = 'list';
  private name = '';
  private fighter: FighterKind = 'VOLT';
  private profile!: ExplorationProfile;
  private cursor = 0;

  private nameText!: Phaser.GameObjects.Text;
  private rig!: FighterRig;
  private fighterLabel!: Phaser.GameObjects.Text;
  private statValues: Phaser.GameObjects.Text[] = [];
  private statNext: Phaser.GameObjects.Text[] = [];
  private crystalTexts = {} as Record<CrystalKind, Phaser.GameObjects.Text>;
  private rowRects: Phaser.GameObjects.Rectangle[] = [];
  private rowTitles: Phaser.GameObjects.Text[] = [];
  private rowDetails: Phaser.GameObjects.Text[] = [];
  private statusText!: Phaser.GameObjects.Text;

  constructor() {
    super('UpgradeScene');
  }

  create(): void {
    this.mode = 'list';
    this.cursor = 0;
    this.name = loadLastProfileName();
    this.profile = loadProfile(this.name);
    this.fighter = this.profile.fighter;
    this.statValues = [];
    this.statNext = [];
    this.rowRects = [];
    this.rowTitles = [];
    this.rowDetails = [];

    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(COLORS.bgDeep);
    this.buildBackground();

    this.add
      .text(width / 2, 58, 'UPGRADE', {
        fontFamily: FONT,
        fontSize: '52px',
        fontStyle: 'bold',
        color: '#22e6ff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#22e6ff', 20, true, true);

    this.add
      .text(width / 2, 104, '晶块只强化角色属性 · 不提供主动技能 · 永久保存', {
        fontFamily: FONT,
        fontSize: '16px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5)
      .setAlpha(0.8);

    this.buildPlayerPanel();
    this.buildStatPanel();
    this.buildUpgradePanel();

    this.statusText = this.add
      .text(width / 2, height - 78, '', {
        fontFamily: FONT,
        fontSize: '16px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height - 34, '↑ ↓ 选择项目    ENTER 升级    ← → 切换角色    TAB 修改玩家名    ESC 返回', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#5b6ea8',
      })
      .setOrigin(0.5);

    this.input.keyboard?.on('keydown', this.handleKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown', this.handleKey);
    });

    this.refresh();
  }

  private buildPlayerPanel(): void {
    this.add
      .text(88, 172, 'PLAYER', { fontFamily: FONT, fontSize: '15px', color: '#ff4bd8' })
      .setOrigin(0, 0.5);

    this.nameText = this.add
      .text(88, 214, '', {
        fontFamily: FONT,
        fontSize: '30px',
        color: '#ffffff',
        backgroundColor: '#101a3a',
        padding: { x: 16, y: 9 },
      })
      .setOrigin(0, 0.5);

    this.rig = new FighterRig(this, 'VOLT', 220, 522, 5);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.rig?.destroy());

    this.fighterLabel = this.add
      .text(235, 556, '', { fontFamily: FONT, fontSize: '16px', color: '#dff6ff' })
      .setOrigin(0.5);

    this.add
      .text(235, 586, '← → 切换角色（仅预览）', { fontFamily: FONT, fontSize: '13px', color: '#5b6ea8' })
      .setOrigin(0.5);
  }

  private buildStatPanel(): void {
    this.add
      .text(440, 172, '当前属性', { fontFamily: FONT, fontSize: '15px', color: '#ff4bd8' })
      .setOrigin(0, 0.5);
    this.add
      .text(700, 172, '升级后', { fontFamily: FONT, fontSize: '13px', color: '#5b6ea8' })
      .setOrigin(0, 0.5);

    STAT_ROWS.forEach((row, i) => {
      const y = 212 + i * 40;
      this.add
        .text(440, y, row.label, { fontFamily: FONT, fontSize: '17px', color: '#8ff6ff' })
        .setOrigin(0, 0.5);
      this.statValues.push(
        this.add
          .text(560, y, '', { fontFamily: FONT, fontSize: '17px', color: '#ffffff' })
          .setOrigin(0, 0.5),
      );
      this.statNext.push(
        this.add
          .text(700, y, '', { fontFamily: FONT, fontSize: '17px', color: '#7dffb0' })
          .setOrigin(0, 0.5),
      );
    });

    this.add
      .text(440, 472, '晶块库存', { fontFamily: FONT, fontSize: '15px', color: '#ff4bd8' })
      .setOrigin(0, 0.5);

    CRYSTAL_KINDS.forEach((kind, i) => {
      const x = 440 + i * 128;
      this.add.image(x + 16, 524, CRYSTAL_TEXTURE[kind]).setScale(0.7);
      this.add
        .text(x + 42, 508, CRYSTAL_LABEL[kind], {
          fontFamily: FONT,
          fontSize: '13px',
          color: CRYSTAL_COLOR[kind],
        })
        .setOrigin(0, 0.5);
      this.crystalTexts[kind] = this.add
        .text(x + 42, 534, '0', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#ffffff' })
        .setOrigin(0, 0.5);
    });
  }

  private buildUpgradePanel(): void {
    this.add
      .text(850, 172, '升级项目', { fontFamily: FONT, fontSize: '15px', color: '#ff4bd8' })
      .setOrigin(0, 0.5);

    UPGRADE_ORDER.forEach((_trackId, i) => {
      const y = 212 + i * 62;
      const rect = this.add
        .rectangle(850, y, 390, 54, COLORS.bgMid, 0.9)
        .setOrigin(0, 0.5)
        .setStrokeStyle(1, COLORS.grid, 0.6)
        .setInteractive({ useHandCursor: true });
      rect.on('pointerdown', () => {
        this.mode = 'list';
        this.cursor = i;
        this.refresh();
      });

      this.rowRects.push(rect);
      this.rowTitles.push(
        this.add
          .text(866, y - 12, '', { fontFamily: FONT, fontSize: '17px', color: '#ffffff' })
          .setOrigin(0, 0.5),
      );
      this.rowDetails.push(
        this.add
          .text(866, y + 13, '', { fontFamily: FONT, fontSize: '13px', color: '#8ff6ff' })
          .setOrigin(0, 0.5),
      );
    });
  }

  private buildBackground(): void {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x05060f);

    for (const [x, w] of [
      [70, 330],
      [425, 390],
      [835, 415],
    ] as const) {
      this.add
        .rectangle(x, 150, w, 460, COLORS.bgMid, 0.5)
        .setOrigin(0, 0)
        .setStrokeStyle(1, COLORS.grid, 0.8);
    }

    this.add.rectangle(width / 2, height, width, 96, COLORS.ground, 0.9).setOrigin(0.5, 1);
    this.add.rectangle(width / 2, height - 96, width, 2, 0x22e6ff, 0.55).setOrigin(0.5, 0);
  }

  private handleKey = (event: KeyboardEvent): void => {
    const key = event.key;
    event.preventDefault();
    audio.unlock();

    if (key === 'Escape') {
      this.scene.start('MainMenuScene');
      return;
    }
    if (key === 'Tab') {
      this.mode = this.mode === 'list' ? 'name' : 'list';
      this.refresh();
      return;
    }

    if (this.mode === 'name') {
      if (key === 'Enter') {
        this.mode = 'list';
        this.refresh();
      } else if (key === 'Backspace') {
        this.name = this.name.slice(0, -1);
        this.reloadProfile();
      } else if (key.length === 1 && /[\w \-]/u.test(key) && this.name.length < 14) {
        this.name += key.toUpperCase();
        this.reloadProfile();
      }
      return;
    }

    if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      this.moveCursor(-1);
    } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
      this.moveCursor(1);
    } else if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
      this.setFighter('VOLT');
    } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
      this.setFighter('TITAN');
    } else if (key === 'Enter' || key === ' ') {
      this.buy();
    }
  };

  /** 玩家名变化后切换到对应档案，不同玩家名拥有互相独立的库存与等级。 */
  private reloadProfile(): void {
    this.profile = loadProfile(normalizeProfileName(this.name));
    this.fighter = this.profile.fighter;
    this.refresh();
  }

  private moveCursor(delta: number): void {
    this.cursor = Phaser.Math.Wrap(this.cursor + delta, 0, UPGRADE_ORDER.length);
    this.refresh();
  }

  private setFighter(fighter: FighterKind): void {
    this.fighter = fighter;
    this.rig?.setFighter(fighter);
    this.refresh();
  }

  override update(time: number, delta: number): void {
    if (!this.rig) return;
    this.rig.update(time, delta, {
      fighter: this.fighter,
      x: 220,
      y: 522,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: true,
      state: 'IDLE',
      stateTime: 0,
      attack: null,
      attackSpeed: 1,
      invulnerable: false,
      scale: 1.45,
    });
  }

  private buy(): void {
    const id = UPGRADE_ORDER[this.cursor];
    const track = UPGRADE_TRACKS[id];
    const result = purchaseUpgrade(this.profile, id);

    if (result.ok) {
      audio.success();
      this.statusText.setText(`${track.name} 升到 ${result.profile.upgrades[id]} 级`).setColor('#7dffb0');
    } else if (result.reason === 'MAX') {
      audio.error();
      this.statusText.setText(`${track.name} 已达等级上限`).setColor('#ff4bd8');
    } else {
      audio.error();
      this.statusText
        .setText(`${CRYSTAL_LABEL[track.crystal]}不足（需要 ${upgradeCost(id, this.profile.upgrades[id])}）`)
        .setColor('#ff4bd8');
    }
    this.refresh();
  }

  private refresh(): void {
    const normalized = normalizeProfileName(this.name);
    this.profile = loadProfile(normalized);

    const id = UPGRADE_ORDER[this.cursor];
    const track = UPGRADE_TRACKS[id];
    const level = this.profile.upgrades[id];
    const nextLevels: UpgradeLevels = {
      ...this.profile.upgrades,
      [id]: Math.min(track.maxLevel, level + 1),
    };
    const current = resolveFighterStats(this.fighter, this.profile.upgrades);
    const next = resolveFighterStats(this.fighter, nextLevels);

    this.nameText.setText(`${normalized}${this.mode === 'name' ? '▌' : ''}`);
    this.nameText.setColor(this.mode === 'name' ? '#ffffff' : '#8ff6ff');

    this.rig?.setFighter(this.fighter);
    this.fighterLabel.setText(FIGHTER_LABEL[this.fighter]);

    STAT_ROWS.forEach((row, i) => {
      const now = row.value(current);
      const after = row.value(next);
      this.statValues[i].setText(now);
      this.statNext[i].setText(after === now ? '' : `→ ${after}`);
    });

    for (const kind of CRYSTAL_KINDS) {
      this.crystalTexts[kind].setText(String(this.profile.crystals[kind]));
    }

    UPGRADE_ORDER.forEach((trackId, i) => {
      const item = UPGRADE_TRACKS[trackId];
      const lv = this.profile.upgrades[trackId];
      const cost = upgradeCost(trackId, lv);
      const selected = i === this.cursor;

      this.rowRects[i].setStrokeStyle(selected ? 3 : 1, selected ? 0x22e6ff : COLORS.grid, selected ? 1 : 0.6);
      this.rowRects[i].setAlpha(selected ? 1 : 0.75);
      this.rowTitles[i].setText(`${item.name}  ${'■'.repeat(lv)}${'□'.repeat(item.maxLevel - lv)}`);

      if (cost === null) {
        this.rowDetails[i].setText(`${item.stat} 已达上限`).setColor('#5b6ea8');
      } else {
        const enough = this.profile.crystals[item.crystal] >= cost;
        this.rowDetails[i]
          .setText(`每级 ${item.stat} +${item.perLevel}${item.unit}   ·   消耗 ${cost} ${CRYSTAL_LABEL[item.crystal]}`)
          .setColor(enough ? '#8ff6ff' : '#ff4bd8');
      }
    });
  }
}

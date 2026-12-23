import Phaser from 'phaser';
import { FIGHTER_LABEL, type FighterKind, type FighterStats } from '@shared/balance';
import type { CrystalPouch, ExplorationReport, PlayerSnapshot, Snapshot } from '@shared/protocol';
import {
  CRYSTAL_KINDS,
  CRYSTAL_LABEL,
  UPGRADE_ORDER,
  UPGRADE_TRACKS,
  combineLevels,
  resolveFighterStats,
  upgradeCost,
  type CrystalKind,
  type UpgradeLevels,
} from '@shared/progression';
import { audio } from '@/systems/AudioManager';
import { loadProfile } from '@/systems/ExplorationStore';
import {
  getFullMatchSession,
  markReportSubmitted,
  purchaseTempUpgrade,
  resetFullMatchPrep,
  syncFullMatchReport,
} from '@/systems/FullMatchStore';
import { network } from '@/systems/NetworkManager';
import { COLORS } from '@/utils/textures';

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

const STAT_ROWS: Array<{ label: string; value: (stats: FighterStats) => string }> = [
  { label: 'HP', value: (s) => `${s.maxHp}` },
  { label: 'ATK', value: (s) => `轻 ${s.light.damage} / 重 ${s.heavy.damage}` },
  { label: 'ATK SPD', value: (s) => `${Math.round(s.attackSpeed * 100)}%` },
  { label: 'MOVE SPD', value: (s) => `${s.moveSpeed}` },
  { label: 'DEF', value: (s) => `${Math.round(s.damageReduction * 100)}%` },
  { label: 'DODGE CD', value: (s) => `${s.dodgeCooldown.toFixed(2)}s` },
];

interface CardView {
  slot: 0 | 1;
  frame: Phaser.GameObjects.Rectangle;
  header: Phaser.GameObjects.Text;
  fighter: Phaser.GameObjects.Text;
  report: Phaser.GameObjects.Text;
  state: Phaser.GameObjects.Text;
}

/**
 * FULL MATCH 赛前阶段（README 2.1C / MILESTONE 06）。
 * 流程：各自完成探索关卡 → 上报本场探索结果 → 用比赛晶块购买临时强化（与永久成长分开）
 *       → 双方准备 → 服务器倒计时进入 NEON CLASH。
 */
export default class FullMatchScene extends Phaser.Scene {
  private cards: CardView[] = [];
  private crystalTexts = {} as Record<CrystalKind, Phaser.GameObjects.Text>;
  private statValues: Phaser.GameObjects.Text[] = [];
  private rowRects: Phaser.GameObjects.Rectangle[] = [];
  private rowTitles: Phaser.GameObjects.Text[] = [];
  private rowCosts: Phaser.GameObjects.Text[] = [];
  private hintText!: Phaser.GameObjects.Text;
  private toastText!: Phaser.GameObjects.Text;
  private roomText!: Phaser.GameObjects.Text;
  private cursor = 0;
  private leaving = false;

  constructor() {
    super('FullMatchScene');
  }

  create(): void {
    this.leaving = false;
    this.cards = [];
    this.statValues = [];
    this.rowRects = [];
    this.rowTitles = [];
    this.rowCosts = [];
    this.cursor = Phaser.Math.Clamp(this.cursor, 0, UPGRADE_ORDER.length - 1);

    const { width } = this.scale;
    this.cameras.main.setBackgroundColor(COLORS.bgDeep);
    this.buildBackground();

    this.add
      .text(width / 2, 40, 'FULL MATCH', {
        fontFamily: FONT,
        fontSize: '46px',
        fontStyle: 'bold',
        color: '#22e6ff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#22e6ff', 20, true, true);

    this.add
      .text(width / 2, 76, 'STAGE 1 探索 CRYSTAL HUNT   →   STAGE 2 成长准备   →   STAGE 3 NEON CLASH', {
        fontFamily: FONT,
        fontSize: '15px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5)
      .setAlpha(0.82);

    this.roomText = this.add
      .text(width - 32, 40, '', { fontFamily: FONT, fontSize: '14px', color: '#5b6ea8' })
      .setOrigin(1, 0.5);

    this.cards = [this.createCard(0, 350, 224), this.createCard(1, 930, 224)];

    this.buildCrystalRow();
    this.buildStatPanel();
    this.buildUpgradePanel();

    this.toastText = this.add
      .text(width / 2, 100, '', {
        fontFamily: FONT,
        fontSize: '15px',
        color: '#ffd166',
        backgroundColor: '#05060fcc',
        padding: { x: 12, y: 5 },
      })
      .setOrigin(0.5)
      .setAlpha(0);

    this.hintText = this.add
      .text(width / 2, 650, '', { fontFamily: FONT, fontSize: '17px', color: '#8ff6ff' })
      .setOrigin(0.5);

    this.add
      .text(width / 2, 690, '↑ ↓ 选择强化    ENTER 开始探索 / 购买临时强化    ← → 切换角色    SPACE 准备/取消    ESC 离开房间', {
        fontFamily: FONT,
        fontSize: '13px',
        color: '#5b6ea8',
      })
      .setOrigin(0.5);

    network.on('snapshot', this.handleSnapshot, this);
    network.on('notice', this.handleNotice, this);
    network.on('status', this.handleStatus, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      network.off('snapshot', this.handleSnapshot, this);
      network.off('notice', this.handleNotice, this);
      network.off('status', this.handleStatus, this);
      this.input.keyboard?.off('keydown-UP', this.moveUp);
      this.input.keyboard?.off('keydown-DOWN', this.moveDown);
      this.input.keyboard?.off('keydown-LEFT', this.prevFighter);
      this.input.keyboard?.off('keydown-RIGHT', this.nextFighter);
      this.input.keyboard?.off('keydown-A', this.prevFighter);
      this.input.keyboard?.off('keydown-D', this.nextFighter);
      this.input.keyboard?.off('keydown-W', this.moveUp);
      this.input.keyboard?.off('keydown-S', this.moveDown);
      this.input.keyboard?.off('keydown-ENTER', this.confirm);
      this.input.keyboard?.off('keydown-SPACE', this.readyKey);
      this.input.keyboard?.off('keydown-ESC', this.leave);
    });

    const keyboard = this.input.keyboard;
    keyboard?.on('keydown-UP', this.moveUp);
    keyboard?.on('keydown-DOWN', this.moveDown);
    keyboard?.on('keydown-W', this.moveUp);
    keyboard?.on('keydown-S', this.moveDown);
    keyboard?.on('keydown-LEFT', this.prevFighter);
    keyboard?.on('keydown-RIGHT', this.nextFighter);
    keyboard?.on('keydown-A', this.prevFighter);
    keyboard?.on('keydown-D', this.nextFighter);
    keyboard?.on('keydown-ENTER', this.confirm);
    keyboard?.on('keydown-SPACE', this.readyKey);
    keyboard?.on('keydown-ESC', this.leave);
    this.input.once('pointerdown', () => audio.unlock());
    this.input.keyboard?.once('keydown', () => audio.unlock());

    if (network.latest) this.handleSnapshot(network.latest);
    else this.render();
  }

  private buildBackground(): void {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x05060f);
    for (let i = 0; i < 9; i += 1) {
      const x = 70 + i * 150;
      const h = 100 + ((i * 73) % 200);
      this.add.rectangle(x, height - 104, 88, h, COLORS.bgMid, 0.2).setOrigin(0.5, 1);
      this.add.rectangle(x, height - 104 - h, 88, 2, i % 2 ? 0xb14dff : 0x22e6ff, 0.3);
    }
    this.add.rectangle(width / 2, height, width, 104, COLORS.ground, 0.9).setOrigin(0.5, 1);
    this.add.rectangle(width / 2, height - 104, width, 2, 0x22e6ff, 0.55).setOrigin(0.5, 0);
  }

  private createCard(slot: 0 | 1, x: number, y: number): CardView {
    const accent = slot === 0 ? 0x22e6ff : 0xff4bd8;
    const root = this.add.container(x, y);
    const frame = this.add
      .rectangle(0, 0, 520, 200, 0x0b1230, 0.86)
      .setStrokeStyle(2, accent, 0.65);
    const header = this.add
      .text(-236, -68, '', { fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: slot === 0 ? '#22e6ff' : '#ff4bd8' })
      .setOrigin(0, 0.5);
    const fighter = this.add
      .text(-236, -40, '', { fontFamily: FONT, fontSize: '14px', color: '#dff6ff' })
      .setOrigin(0, 0.5);
    const report = this.add
      .text(-236, 24, '', {
        fontFamily: FONT,
        fontSize: '15px',
        color: '#dff6ff',
        lineSpacing: 7,
      })
      .setOrigin(0, 0.5);
    const state = this.add
      .text(0, 80, '', { fontFamily: FONT, fontSize: '15px', color: '#5b6ea8' })
      .setOrigin(0.5);
    root.add([frame, header, fighter, report, state]);
    return { slot, frame, header, fighter, report, state };
  }

  private buildCrystalRow(): void {
    this.add
      .text(90, 348, '比赛晶块（仅本场有效，不写入永久档案）', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#ff4bd8',
      })
      .setOrigin(0, 0.5);

    CRYSTAL_KINDS.forEach((kind, i) => {
      const x = 480 + i * 170;
      this.add.image(x, 348, CRYSTAL_TEXTURE[kind]).setScale(0.6);
      this.add
        .text(x + 22, 334, CRYSTAL_LABEL[kind], {
          fontFamily: FONT,
          fontSize: '11px',
          color: CRYSTAL_COLOR[kind],
        })
        .setOrigin(0, 0.5);
      this.crystalTexts[kind] = this.add
        .text(x + 22, 354, '0', { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: '#ffffff' })
        .setOrigin(0, 0.5);
    });
  }

  private buildStatPanel(): void {
    this.add
      .rectangle(90, 374, 380, 248, COLORS.bgMid, 0.5)
      .setOrigin(0, 0)
      .setStrokeStyle(1, COLORS.grid, 0.8);
    this.add
      .text(108, 394, '本场属性预览（永久成长 + 临时强化）', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#ff4bd8',
      })
      .setOrigin(0, 0.5);

    STAT_ROWS.forEach((row, i) => {
      const y = 426 + i * 32;
      this.add
        .text(110, y, row.label, { fontFamily: FONT, fontSize: '16px', color: '#8ff6ff' })
        .setOrigin(0, 0.5);
      this.statValues.push(
        this.add
          .text(300, y, '', { fontFamily: FONT, fontSize: '16px', color: '#ffffff' })
          .setOrigin(0, 0.5),
      );
    });
  }

  private buildUpgradePanel(): void {
    this.add
      .rectangle(500, 374, 690, 248, COLORS.bgMid, 0.5)
      .setOrigin(0, 0)
      .setStrokeStyle(1, COLORS.grid, 0.8);
    this.add
      .text(516, 394, '赛前准备 · 临时强化（消耗比赛晶块，仅本场生效）', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#ff4bd8',
      })
      .setOrigin(0, 0.5);

    UPGRADE_ORDER.forEach((_trackId, i) => {
      const y = 426 + i * 32;
      const rect = this.add
        .rectangle(512, y, 666, 27, 0x101a3a, 0.9)
        .setOrigin(0, 0.5)
        .setStrokeStyle(1, COLORS.grid, 0.6)
        .setInteractive({ useHandCursor: true });
      rect.on('pointerdown', () => {
        this.cursor = i;
        this.buy();
      });
      this.rowRects.push(rect);
      this.rowTitles.push(
        this.add
          .text(526, y, '', { fontFamily: FONT, fontSize: '13px', color: '#ffffff' })
          .setOrigin(0, 0.5),
      );
      this.rowCosts.push(
        this.add
          .text(1166, y, '', { fontFamily: FONT, fontSize: '13px', color: '#8ff6ff' })
          .setOrigin(1, 0.5),
      );
    });
  }

  private mySnapshot(): PlayerSnapshot | undefined {
    return network.me();
  }

  private opponentSnapshot(): PlayerSnapshot | undefined {
    return network.opponent();
  }

  private permanentLevels() {
    return loadProfile(network.playerName).upgrades;
  }

  private handleSnapshot = (snapshot: Snapshot): void => {
    if (this.leaving) return;
    if (snapshot.phase === 'COUNTDOWN' || snapshot.phase === 'COMBAT') {
      this.scene.start('NeonClashScene');
      return;
    }
    if (snapshot.phase !== 'LOBBY') {
      this.render(snapshot);
      return;
    }

    const session = getFullMatchSession();
    const me = snapshot.players.find((p) => p.id === network.playerId);
    // 服务器已有探索结果但本地会话为空（例如重新准备后同步）
    if (me?.explore && !session.report) syncFullMatchReport(me.explore);
    if (session.report) {
      // 首次上报，或对手离开后服务器清空了状态时自动重新同步
      if (!session.submitted || !me?.explore) {
        network.sendExplore(session.report);
        markReportSubmitted();
      }
      if (me && !sameLevels(me.tempLevels, session.tempLevels)) {
        network.sendTemp(session.tempLevels);
      }
    }
    this.render(snapshot);
  };

  private render(snapshot?: Snapshot): void {
    const snap = snapshot ?? network.latest;
    const session = getFullMatchSession();
    const me = this.mySnapshot();
    const opponent = this.opponentSnapshot();
    const permanent = this.permanentLevels();
    const temp = session.tempLevels;
    const effective = combineLevels(permanent, temp);
    const fighter: FighterKind = me?.fighter ?? 'VOLT';

    this.roomText.setText(`ROOM ${network.room}   ·   PING ${Math.round(network.ping)}ms   ·   FULL MATCH`);

    for (const card of this.cards) {
      const player = snap?.players.find((p) => p.slot === card.slot);
      if (!player) {
        card.header.setText(card.slot === 0 ? 'PLAYER 01' : 'PLAYER 02');
        card.fighter.setText('等待玩家加入…');
        card.report.setText('—');
        card.state.setText('WAITING FOR PLAYER').setColor('#5b6ea8');
        card.frame.setStrokeStyle(2, card.slot === 0 ? 0x22e6ff : 0xff4bd8, 0.3);
        continue;
      }

      const report: ExplorationReport | null = player.explore ?? (player.id === network.playerId ? session.report : null);
      const you = player.id === network.playerId ? ' (YOU)' : '';
      card.header.setText(`PLAYER 0${card.slot + 1}  ${player.name}${you}`);
      card.fighter.setText(`${FIGHTER_LABEL[player.fighter]}`);

      if (report) {
        card.report
          .setText(
            [
              `探索得分    ${report.score.toString().padStart(5, '0')}      探索用时  ${formatTime(report.elapsedMs)}`,
              `晶块奖励    BLUE ${report.crystals.BLUE}   PURPLE ${report.crystals.PURPLE}   GOLD ${report.crystals.GOLD}`,
              `谜题 ${report.puzzles}/5      隐藏区域 ${report.hiddenAreaFound ? '已发现' : '未发现'}      跳区 ${report.skipped}`,
            ].join('\n'),
          )
          .setColor('#dff6ff');
      } else {
        card.report.setText('尚未提交探索结果\n\nSTAGE 1 · 完成 CHAPTER 01 探索关卡').setColor('#6b7ba8');
      }

      if (player.ready) {
        card.state.setText('READY · 已准备').setColor('#7dffb0');
        card.frame.setStrokeStyle(2, 0x7dffb0, 0.95);
      } else {
        card.state
          .setText(report ? 'PREPARING · 赛前准备中' : 'WAITING · 等待探索结果')
          .setColor(report ? '#ffd166' : '#5b6ea8');
        card.frame.setStrokeStyle(2, card.slot === 0 ? 0x22e6ff : 0xff4bd8, 0.65);
      }
    }

    const remaining: CrystalPouch = session.remaining;
    for (const kind of CRYSTAL_KINDS) {
      this.crystalTexts[kind].setText(String(remaining[kind]));
    }

    const stats = resolveFighterStats(fighter, effective);
    STAT_ROWS.forEach((row, i) => {
      this.statValues[i].setText(row.value(stats));
    });

    UPGRADE_ORDER.forEach((trackId, i) => {
      const item = UPGRADE_TRACKS[trackId];
      const permLevel = permanent[trackId];
      const tempLevel = temp[trackId];
      const total = Math.min(item.maxLevel, permLevel + tempLevel);
      const cost = upgradeCost(trackId, total);
      const selected = i === this.cursor && !!session.report;

      this.rowRects[i].setStrokeStyle(selected ? 2 : 1, selected ? 0x22e6ff : COLORS.grid, selected ? 1 : 0.6);
      this.rowRects[i].setAlpha(session.report ? 0.95 : 0.5);
      this.rowTitles[i].setText(
        `${item.name}   永久 ${permLevel}  +  本场 ${tempLevel}  →  ${'■'.repeat(total)}${'□'.repeat(item.maxLevel - total)}`,
      );

      if (cost === null) {
        this.rowCosts[i].setText('已达等级上限').setColor('#5b6ea8');
      } else {
        const enough = remaining[item.crystal] >= cost;
        this.rowCosts[i]
          .setText(`消耗 ${cost} ${CRYSTAL_LABEL[item.crystal]}  ·  ${item.stat} +${item.perLevel}${item.unit}`)
          .setColor(enough ? '#8ff6ff' : '#ff4bd8');
      }
    });

    if (!me) {
      this.hintText.setText('正在等待房间状态…').setColor('#8ff6ff');
    } else if (!me.explore && !session.report) {
      this.hintText.setText('STAGE 1 · 按 ENTER 开始探索关卡（本场成绩只用于本场比赛）').setColor('#ffd166');
    } else if (me.ready) {
      this.hintText
        .setText(opponent?.ready ? '双方就绪，准备进入竞技场！' : '已准备，等待对手完成探索与准备…')
        .setColor(opponent?.ready ? '#ffd166' : '#7dffb0');
    } else if (!opponent) {
      this.hintText.setText('等待第二名玩家加入房间…（按 ENTER 可先开始探索）').setColor('#8ff6ff');
    } else if (!opponent.explore) {
      this.hintText.setText('↑ ↓ 选择强化 · ENTER 购买临时强化 · ← → 切换角色 · SPACE 准备（对手仍在探索）').setColor('#8ff6ff');
    } else {
      this.hintText.setText('↑ ↓ 选择强化 · ENTER 购买临时强化 · ← → 切换角色 · SPACE 准备就绪').setColor('#8ff6ff');
    }
  }

  private moveUp = (): void => {
    this.cursor = Phaser.Math.Wrap(this.cursor - 1, 0, UPGRADE_ORDER.length);
    this.render();
  };

  private moveDown = (): void => {
    this.cursor = Phaser.Math.Wrap(this.cursor + 1, 0, UPGRADE_ORDER.length);
    this.render();
  };

  private prevFighter = (): void => this.cycleFighter(-1);

  private nextFighter = (): void => this.cycleFighter(1);

  private cycleFighter(delta: number): void {
    const me = this.mySnapshot();
    if (!me) return;
    const order: FighterKind[] = ['VOLT', 'TITAN'];
    const index = order.indexOf(me.fighter);
    const next = order[Phaser.Math.Wrap(index + delta, 0, order.length)];
    if (next !== me.fighter) network.sendSelect(next);
  }

  private confirm = (): void => {
    const me = this.mySnapshot();
    const session = getFullMatchSession();
    if (!me) return;
    if (!me.explore && !session.report) {
      this.startExploration(me);
      return;
    }
    this.buy();
  };

  private readyKey = (): void => this.toggleReady();

  private startExploration(me: PlayerSnapshot): void {
    audio.unlock();
    this.scene.start('CrystalHuntScene', {
      profileName: network.playerName,
      fighter: me.fighter,
      matchMode: true,
    });
  }

  private buy(): void {
    const session = getFullMatchSession();
    if (!session.report) return;
    const id = UPGRADE_ORDER[this.cursor];
    const track = UPGRADE_TRACKS[id];
    const result = purchaseTempUpgrade(id, this.permanentLevels());
    if (result.ok) {
      audio.success();
      network.sendTemp(session.tempLevels);
      this.showToast(`${track.name} 临时强化 +1（本场有效）`, '#7dffb0');
    } else if (result.reason === 'MAX') {
      audio.error();
      this.showToast(`${track.name} 已达等级上限`, '#ff4bd8');
    } else {
      audio.error();
      this.showToast(`${CRYSTAL_LABEL[track.crystal]}不足（需要 ${result.cost ?? 0}）`, '#ff4bd8');
    }
    this.render();
  }

  private toggleReady(): void {
    const me = this.mySnapshot();
    if (!me) return;
    const session = getFullMatchSession();
    if (!me.explore && !session.report) {
      this.showToast('先完成探索关卡才能准备', '#ff4bd8');
      audio.error();
      return;
    }
    network.sendReady(!me.ready);
  }

  private showToast(message: string, color: string): void {
    this.toastText.setText(message).setColor(color).setAlpha(1);
    this.tweens.killTweensOf(this.toastText);
    this.tweens.add({ targets: this.toastText, alpha: 0, duration: 500, delay: 1200 });
  }

  private handleNotice = (_kind: string, message: string): void => {
    this.showToast(message, '#ffd166');
  };

  private handleStatus = (status: string, detail?: string): void => {
    if (status === 'error' || status === 'closed') {
      this.leaving = true;
      this.scene.start('ConnectScene', { mode: 'FULL' });
      console.warn('[full-match] connection lost', detail);
    }
  };

  private leave = (): void => {
    if (this.leaving) return;
    this.leaving = true;
    network.disconnect();
    // 离开房间后下次进入重新开始完整比赛
    resetFullMatchPrep();
    this.scene.start('MainMenuScene');
  };
}

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`;
}

function sameLevels(a: UpgradeLevels | undefined, b: UpgradeLevels): boolean {
  if (!a) return false;
  return UPGRADE_ORDER.every((id) => a[id] === b[id]);
}

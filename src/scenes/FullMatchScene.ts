import { createRoomArenaPicker } from '@/ui/RoomArenaPicker';
import Phaser from 'phaser';
import { FIGHTER_LABEL, type FighterKind, type FighterStats } from '@shared/balance';
import type { ExplorationReport, PlayerSnapshot, Snapshot } from '@shared/protocol';
import {
  UPGRADE_ORDER,
  UPGRADE_TRACKS,
  resolveFighterStats,
  sanitizeLevels,
  type UpgradeId,
  type UpgradeLevels,
} from '@shared/progression';
import { ART } from '@/config/art.config';
import { MONO_FONT, drawChamferPanel, textStyle } from '@/ui/UiTheme';
import { audio } from '@/systems/AudioManager';
import {
  getFullMatchSession,
  markReportSubmitted,
  resetFullMatchSession,
  syncFullMatchReport,
} from '@/systems/FullMatchStore';
import { network } from '@/systems/NetworkManager';

interface CardView {
  slot: 0 | 1;
  bg: Phaser.GameObjects.Graphics;
  header: Phaser.GameObjects.Text;
  fighter: Phaser.GameObjects.Text;
  report: Phaser.GameObjects.Text;
  state: Phaser.GameObjects.Text;
}

const STAT_ROWS: Array<{ label: string; value: (stats: FighterStats) => string }> = [
  { label: 'HP', value: (s) => `${s.maxHp}` },
  { label: 'ATK', value: (s) => `轻 ${s.light.damage} / 重 ${s.heavy.damage}` },
  { label: 'ATK SPD', value: (s) => `${Math.round(s.attackSpeed * 100)}%` },
  { label: 'MOVE SPD', value: (s) => `${s.moveSpeed}` },
  { label: 'DEF', value: (s) => `${Math.round(s.damageReduction * 100)}%` },
  { label: 'DODGE CD', value: (s) => `${s.dodgeCooldown.toFixed(2)}s` },
];

/**
 * FULL MATCH 整备 / 等待阶段。
 * 强化已经在本场探索拾取晶块时立即选完（不设购买界面、不做永久成长）。
 * 这里只展示双方探索结果与本场强化，确认后准备进入 1V1 对战。
 */
export default class FullMatchScene extends Phaser.Scene {
  private cards: CardView[] = [];
  private statValues: Phaser.GameObjects.Text[] = [];
  private levelTitles: Phaser.GameObjects.Text[] = [];
  private levelDetails: Phaser.GameObjects.Text[] = [];
  private hintText!: Phaser.GameObjects.Text;
  private toastText!: Phaser.GameObjects.Text;
  private roomText!: Phaser.GameObjects.Text;
  private leaving = false;

  constructor() {
    super('FullMatchScene');
  }

  create(): void {
    this.leaving = false;
    this.cards = [];
    this.statValues = [];
    this.levelTitles = [];
    this.levelDetails = [];

    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(ART.spaceBlack);
    this.buildBackground(width, height);

    this.add
      .text(width / 2, 40, 'FULL MATCH', { ...textStyle(40, '#F4F7FF', true), letterSpacing: 5 })
      .setOrigin(0.5);
    this.add
      .text(width / 2, 78, 'STAGE 1 探索（拾取晶块即时选强化）  →  STAGE 2 整备准备  →  STAGE 3 1V1 对战', {
        ...textStyle(13.5, '#AEBBCB'),
        letterSpacing: 1,
      })
      .setOrigin(0.5);

    this.roomText = this.add
      .text(width - 32, 40, '', { ...textStyle(13, '#8FA8C8'), fontFamily: MONO_FONT })
      .setOrigin(1, 0.5);

    this.cards = [this.createCard(0, 42, 108), this.createCard(1, 652, 108)];
    this.buildStatsPanel();
    this.buildUpgradePanel();

    this.toastText = this.add
      .text(width / 2, 322, '', {
        ...textStyle(14, '#F5C451', true),
        backgroundColor: '#05060fdd',
        padding: { x: 14, y: 6 },
      })
      .setOrigin(0.5)
      .setAlpha(0);

    this.hintText = this.add.text(width / 2, 648, '', textStyle(16, '#C6D2DF')).setOrigin(0.5);
    this.add
      .text(width / 2, 688, 'ENTER 开始探索    SPACE 准备 / 取消    ← → 切换角色    ESC 离开房间', textStyle(12.5, '#6E839A'))
      .setOrigin(0.5);

    createRoomArenaPicker(this);
    network.on('snapshot', this.handleSnapshot, this);
    network.on('notice', this.handleNotice, this);
    network.on('status', this.handleStatus, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      network.off('snapshot', this.handleSnapshot, this);
      network.off('notice', this.handleNotice, this);
      network.off('status', this.handleStatus, this);
      this.input.keyboard?.off('keydown', this.handleKey);
    });

    this.input.keyboard?.on('keydown', this.handleKey);
    this.input.once('pointerdown', () => audio.unlock());
    this.input.keyboard?.once('keydown', () => audio.unlock());

    if (network.latest) this.handleSnapshot(network.latest);
    else this.render();
  }

  private buildBackground(width: number, height: number): void {
    const g = this.add.graphics();
    g.fillGradientStyle(0x0e1723, 0x0b121c, 0x101d2e, 0x0b121c, 1);
    g.fillRect(0, 0, width, height);
    g.lineStyle(1, ART.deepNavy, 0.55);
    for (let x = 0; x < width; x += 64) g.lineBetween(x, 0, x, height);
    for (let y = 0; y < height; y += 64) g.lineBetween(0, y, width, y);
    g.fillStyle(0x162230, 1);
    g.fillRect(0, 0, width, 18);
    g.fillRect(0, height - 14, width, 14);
    g.fillStyle(ART.voltCyan, 0.55);
    g.fillRect(42, 56, 120, 2);
  }

  private createCard(slot: 0 | 1, x: number, y: number): CardView {
    const root = this.add.container(x, y);
    const bg = this.add.graphics();
    const accentColor = slot === 0 ? '#65C9E8' : '#E2A2FF';
    const header = this.add.text(24, 26, '', { ...textStyle(18, accentColor, true), letterSpacing: 1 }).setOrigin(0, 0.5);
    const fighter = this.add.text(24, 52, '', textStyle(13, '#C6D2DF')).setOrigin(0, 0.5);
    const report = this.add
      .text(24, 80, '', { ...textStyle(13, '#E4ECF5'), fontFamily: MONO_FONT, lineSpacing: 8 })
      .setOrigin(0, 0);
    const state = this.add.text(562, 26, '', textStyle(13, '#8FA8C8', true)).setOrigin(1, 0.5);
    root.add([bg, header, fighter, report, state]);
    return { slot, bg, header, fighter, report, state };
  }

  private buildStatsPanel(): void {
    const panel = this.add.graphics();
    drawChamferPanel(panel, 42, 342, 380, 282, { cut: 14, alpha: 0.86, accent: ART.voltCyan });
    this.add
      .text(62, 358, '本场属性预览', textStyle(14, '#65C9E8', true))
      .setOrigin(0, 0.5);
    this.add
      .text(62, 382, '由本场探索拾取的晶块强化计算', textStyle(11.5, '#6E839A'))
      .setOrigin(0, 0.5);
    STAT_ROWS.forEach((row, i) => {
      const y = 416 + i * 31;
      this.add.text(64, y, row.label, { ...textStyle(13.5, '#8FA8C8'), fontFamily: MONO_FONT }).setOrigin(0, 0.5);
      this.statValues.push(
        this.add.text(398, y, '', { ...textStyle(14, '#F4F7FF', true), fontFamily: MONO_FONT }).setOrigin(1, 0.5),
      );
    });
  }

  private buildUpgradePanel(): void {
    const panel = this.add.graphics();
    drawChamferPanel(panel, 442, 342, 796, 282, { cut: 14, alpha: 0.86, accent: ART.titanPurple });
    this.add
      .text(462, 358, '本场强化（探索中拾取晶块时已选定）', textStyle(14, '#E2A2FF', true))
      .setOrigin(0, 0.5);
    this.add
      .text(462, 382, '不购买、不保存；本场结束即清空，不会成为长期角色培养', textStyle(11.5, '#6E839A'))
      .setOrigin(0, 0.5);

    UPGRADE_ORDER.forEach((_id, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = col === 0 ? 462 : 858;
      const y = 418 + row * 64;
      const title = this.add.text(x, y, '', textStyle(14.5, '#F4F7FF', true)).setOrigin(0, 0.5);
      const detail = this.add
        .text(x, y + 24, '', { ...textStyle(11.5, '#8FA8C8'), fontFamily: MONO_FONT })
        .setOrigin(0, 0.5);
      this.levelTitles.push(title);
      this.levelDetails.push(detail);
    });
  }

  private mySnapshot(): PlayerSnapshot | undefined {
    return network.me();
  }

  private opponentSnapshot(): PlayerSnapshot | undefined {
    return network.opponent();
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
    // 服务器已有探索结果但本地会话为空（例如重新进入）时恢复
    if (me?.explore && !session.report) syncFullMatchReport(me.explore, me.tempLevels);
    if (session.report) {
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
    const levels = sanitizeLevels(session.tempLevels);
    const fighter: FighterKind = me?.fighter ?? 'VOLT';

    this.roomText.setText(`ROOM ${network.room}  ·  PING ${Math.round(network.ping)}ms  ·  FULL MATCH`);

    for (const card of this.cards) {
      const player = snap?.players.find((p) => p.slot === card.slot);
      card.bg.clear();
      if (!player) {
        drawChamferPanel(card.bg, 0, 0, 586, 194, { cut: 14, alpha: 0.7, borderAlpha: 0.35 });
        card.header.setText(`PLAYER 0${card.slot + 1}`);
        card.fighter.setText('等待玩家加入…').setColor('#6E839A');
        card.report.setText('—');
        card.state.setText('WAITING').setColor('#6E839A');
        continue;
      }

      const you = player.id === network.playerId;
      const report: ExplorationReport | null = player.explore ?? (you ? session.report : null);
      const accent = player.ready ? 0x65e6a5 : card.slot === 0 ? 0x22e6ff : 0xb14dff;
      drawChamferPanel(card.bg, 0, 0, 586, 194, {
        cut: 14,
        alpha: 0.9,
        accent,
        borderAlpha: player.ready ? 0.95 : 0.55,
      });
      card.header.setText(`PLAYER 0${card.slot + 1}  ${player.name}${you ? '  (YOU)' : ''}`);
      card.fighter.setText(FIGHTER_LABEL[player.fighter]).setColor('#C6D2DF');

      if (report) {
        card.report
          .setText(
            [
              `探索得分  ${report.score.toString().padStart(5, '0')}     探索用时  ${formatTime(report.elapsedMs)}`,
              `本场拾取  B ${report.crystals.BLUE}   P ${report.crystals.PURPLE}   G ${report.crystals.GOLD}     谜题 ${report.puzzles}/5 · 隐藏 ${report.hiddenAreaFound ? 'YES' : 'NO'} · 跳区 ${report.skipped}`,
            ].join('\n'),
          )
          .setColor('#E4ECF5');
      } else {
        card.report.setText('尚未完成本场探索\nSTAGE 1 · 按 ENTER 进入 CRYSTAL HUNT').setColor('#6E839A');
      }

      if (player.ready) {
        card.state.setText('READY').setColor('#65E6A5');
      } else if (report) {
        card.state.setText('整备中').setColor('#F5C451');
      } else {
        card.state.setText('待探索').setColor('#6E839A');
      }
    }

    const stats = resolveFighterStats(fighter, levels);
    STAT_ROWS.forEach((row, i) => {
      this.statValues[i].setText(row.value(stats));
    });

    UPGRADE_ORDER.forEach((id: UpgradeId, i) => {
      const item = UPGRADE_TRACKS[id];
      const lv = levels[id];
      const active = lv > 0;
      this.levelTitles[i]
        .setText(`${item.name}   ${'■'.repeat(lv)}${'□'.repeat(item.maxLevel - lv)}   Lv.${lv}/${item.maxLevel}`)
        .setColor(active ? '#F4F7FF' : '#7E93AB');
      const sign = id === 'dodgeCd' ? '-' : '+';
      this.levelDetails[i]
        .setText(active ? `${item.stat} ${sign}${item.perLevel * lv}${item.unit}` : '本场未选择')
        .setColor(active ? '#65E9C5' : '#6E839A');
    });

    if (!me) {
      this.hintText.setText('正在等待房间状态…').setColor('#8FA8C8');
    } else if (!me.explore && !session.report) {
      this.hintText.setText('STAGE 1 · 按 ENTER 开始探索，拾取晶块时立即选择本局强化').setColor('#F5C451');
    } else if (me.ready) {
      this.hintText
        .setText(opponent?.ready ? '双方就绪，准备进入竞技场！' : '已准备，等待对手完成探索与整备…')
        .setColor(opponent?.ready ? '#F5C451' : '#65E6A5');
    } else if (!opponent) {
      this.hintText
        .setText(
          me.explore || session.report
            ? '等待第二名玩家加入房间…（已保留本场探索与强化）'
            : '等待第二名玩家加入房间…（按 ENTER 可先开始探索）',
        )
        .setColor('#C6D2DF');
    } else if (!opponent.explore) {
      this.hintText.setText('按 SPACE 准备就绪（对手仍在探索中）').setColor('#C6D2DF');
    } else {
      this.hintText.setText('按 SPACE 准备就绪 · ← → 切换角色').setColor('#C6D2DF');
    }
  }

  private handleKey = (event: KeyboardEvent): void => {
    if (this.leaving || event.repeat) return;
    const key = event.key;
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
      event.preventDefault();
      this.cycleFighter(-1);
    } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
      event.preventDefault();
      this.cycleFighter(1);
    } else if (key === 'Enter') {
      event.preventDefault();
      this.confirm();
    } else if (key === ' ') {
      event.preventDefault();
      this.toggleReady();
    } else if (key === 'Escape') {
      event.preventDefault();
      this.leave();
    }
  };

  private cycleFighter(delta: number): void {
    const me = this.mySnapshot();
    if (!me) return;
    const order: FighterKind[] = ['VOLT', 'TITAN'];
    const index = order.indexOf(me.fighter);
    const next = order[Phaser.Math.Wrap(index + delta, 0, order.length)];
    if (next !== me.fighter) {
      audio.uiMove();
      network.sendSelect(next);
    }
  }

  private confirm = (): void => {
    const me = this.mySnapshot();
    const session = getFullMatchSession();
    if (!me) return;
    if (!me.explore && !session.report) {
      this.startExploration(me);
      return;
    }
    this.showToast('强化已在本场探索中选定 · 按 SPACE 准备', '#F5C451');
  };

  private startExploration(me: PlayerSnapshot): void {
    audio.unlock();
    this.scene.start('CrystalHuntScene', {
      profileName: network.playerName,
      fighter: me.fighter,
      matchMode: true,
    });
  }

  private toggleReady = (): void => {
    const me = this.mySnapshot();
    if (!me) return;
    const session = getFullMatchSession();
    if (!me.explore && !session.report) {
      this.showToast('先完成本场探索才能准备', '#ff6b81');
      audio.error();
      return;
    }
    audio.uiSelect();
    network.sendReady(!me.ready);
  };

  private showToast(message: string, color: string): void {
    this.toastText.setText(message).setColor(color).setAlpha(1);
    this.tweens.killTweensOf(this.toastText);
    this.tweens.add({ targets: this.toastText, alpha: 0, duration: 500, delay: 1400 });
  }

  private handleNotice = (_kind: string, message: string): void => {
    this.showToast(message, '#F5C451');
  };

  private handleStatus = (status: string, detail?: string): void => {
    if (status === 'error' || status === 'closed') {
      if (this.leaving) return;
      this.leaving = true;
      this.scene.start('ConnectScene', { mode: 'FULL' });
      console.warn('[full-match] connection lost', detail);
    }
  };

  private leave = (): void => {
    if (this.leaving) return;
    this.leaving = true;
    network.disconnect();
    resetFullMatchSession();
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

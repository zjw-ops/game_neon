import Phaser from 'phaser';
import { keyLabel, loadBindings } from '@/config/controls.config';
import { COMBAT } from '@shared/balance';
import { statsForRuleset } from '@shared/progression';
import type { HitInfo, MatchResult, MatchResultPlayer, Snapshot } from '@shared/protocol';
import { ART } from '@/config/art.config';
import { MONO_FONT, createPanel, drawChamferPanel, textStyle } from './UiTheme';
import { audio } from '@/systems/AudioManager';

const RESULT_ROWS = ['TOTAL DAMAGE', 'MAX COMBO', 'ACCURACY', 'DODGE / BLOCK', 'HP LEFT', 'EXPLORE'] as const;

interface Panel {
  slot: 0 | 1;
  root: Phaser.GameObjects.Container;
  name: Phaser.GameObjects.Text;
  fighter: Phaser.GameObjects.Text;
  ping: Phaser.GameObjects.Text;
  barBg: Phaser.GameObjects.Rectangle;
  trailBar: Phaser.GameObjects.Rectangle;
  barFill: Phaser.GameObjects.Rectangle;
  hpText: Phaser.GameObjects.Text;
  dodgeBg: Phaser.GameObjects.Rectangle;
  dodgeFill: Phaser.GameObjects.Rectangle;
  dodgeText: Phaser.GameObjects.Text;
  comboText: Phaser.GameObjects.Text;
  displayRatio: number;
  trailRatio: number;
  combo: number;
  comboUntil: number;
}

/**
 * Minimal Futuristic 战斗 HUD（art.md §8）：深色切角面板、细线框、少量强调色，
 * 平滑血条与残血拖尾、闪避冷却、实时连击、计时徽章与完整结算统计。
 */
export class CombatHUD {
  private readonly scene: Phaser.Scene;
  private readonly panels: Panel[] = [];
  private readonly timerRoot: Phaser.GameObjects.Container;
  private readonly timer: Phaser.GameObjects.Text;
  private readonly timerBar: Phaser.GameObjects.Rectangle;
  private readonly countdown: Phaser.GameObjects.Text;
  private readonly banner: Phaser.GameObjects.Text;
  private readonly controlsRoot: Phaser.GameObjects.Container;
  private readonly controlsText: Phaser.GameObjects.Text;
  private readonly muteRoot: Phaser.GameObjects.Container;
  private readonly muteText: Phaser.GameObjects.Text;
  private resultBox!: Phaser.GameObjects.Container;
  private resultTitle!: Phaser.GameObjects.Text;
  private resultPlayers: Phaser.GameObjects.Text[] = [];
  private resultTime!: Phaser.GameObjects.Text;
  private readonly resultCols: [Phaser.GameObjects.Text[], Phaser.GameObjects.Text[]] = [[], []];
  private lastResultKey = '';

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const { width, height } = scene.scale;

    for (const slot of [0, 1] as const) {
      const isLeft = slot === 0;
      const w = 360;
      const h = 116;
      const accentHex = slot === 0 ? '#00D9FF' : '#B58CFF';
      const accent = slot === 0 ? ART.voltCyan : ART.titanPurple;
      const px = isLeft ? 24 : width - 24 - w;
      const root = createPanel(scene, { x: px, y: 18, w, h, accent, cut: 12, alpha: 0.88 });

      const sx = (d: number): number => (isLeft ? d : w - d);
      const startOrigin = isLeft ? 0 : 1;
      const endOrigin = isLeft ? 1 : 0;

      const name = scene.add
        .text(sx(20), 22, '', { ...textStyle(18, '#F4F7FF', true), letterSpacing: 1 })
        .setOrigin(startOrigin, 0.5);
      const fighter = scene.add
        .text(sx(20), 46, '', { ...textStyle(11, '#AEBBCB'), letterSpacing: 2 })
        .setOrigin(startOrigin, 0.5);
      const hpText = scene.add
        .text(sx(w - 20), 23, '', textStyle(18, accentHex, true))
        .setFontFamily(MONO_FONT)
        .setOrigin(endOrigin, 0.5);

      const barBg = scene.add.rectangle(sx(20), 70, 320, 14, 0x0a111a, 1).setOrigin(startOrigin, 0.5).setStrokeStyle(1, ART.steelBlueGray, 0.9);
      const trailBar = scene.add.rectangle(sx(20), 70, 320, 14, 0xf5c451, 0.85).setOrigin(startOrigin, 0.5);
      const barFill = scene.add.rectangle(sx(20), 70, 320, 14, accent).setOrigin(startOrigin, 0.5);
      const barDividers = scene.add.graphics().fillStyle(0x10151e);
      for (let x = 60; x < 340; x += 40) barDividers.fillRect(x - 1, 63, 2, 14);

      const ping = scene.add.text(sx(20), 90, '', { ...textStyle(11, '#8FA8C8') }).setOrigin(startOrigin, 0.5);

      const dodgeBg = scene.add.rectangle(sx(20), 105, 160, 4, 0x0a111a, 1).setOrigin(startOrigin, 0.5);
      const dodgeFill = scene.add.rectangle(sx(20), 105, 160, 4, accent, 0.95).setOrigin(startOrigin, 0.5);
      const dodgeText = scene.add
        .text(sx(190), 105, '', textStyle(11, '#65E6A5'))
        .setOrigin(startOrigin, 0.5);

      root.add([name, fighter, hpText, barBg, trailBar, barFill, barDividers, ping, dodgeBg, dodgeFill, dodgeText]);

      const comboText = scene.add
        .text(isLeft ? 40 : width - 40, 166, '', {
          ...textStyle(30, accentHex, true),
          stroke: '#05060F',
          strokeThickness: 5,
        })
        .setOrigin(isLeft ? 0 : 1, 0.5)
        .setAlpha(0);

      this.panels.push({
        slot,
        root,
        name,
        fighter,
        ping,
        barBg,
        trailBar,
        barFill,
        hpText,
        dodgeBg,
        dodgeFill,
        dodgeText,
        comboText,
        displayRatio: 1,
        trailRatio: 1,
        combo: 0,
        comboUntil: 0,
      });
    }

    // 顶部中央计时徽章
    this.timerRoot = createPanel(scene, { x: width / 2 - 66, y: 18, w: 132, h: 60, cut: 12, alpha: 0.88 });
    const topBar = scene.add.rectangle(66, 4, 56, 2, ART.voltCyan, 0.85).setOrigin(0.5);
    this.timer = scene.add.text(66, 28, '2:00', { ...textStyle(30, '#F4F7FF', true) }).setFontFamily(MONO_FONT).setOrigin(0.5);
    this.timerBar = scene.add.rectangle(66, 52, 96, 2, ART.voltCyan, 0.8).setOrigin(0.5);
    this.timerRoot.add([topBar, this.timer, this.timerBar]);
    // 实时连击文字作为顶层对象存回 panels（comboText 不在 root 内）
    this.countdown = scene.add
      .text(width / 2, height * 0.4, '', {
        ...textStyle(136, '#F4F7FF', true),
        fontFamily: MONO_FONT,
        stroke: '#05060F',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setAlpha(0);

    this.banner = scene.add
      .text(width / 2, height * 0.34, '', {
        ...textStyle(64, '#F5C451', true),
        letterSpacing: 6,
        stroke: '#05060F',
        strokeThickness: 7,
      })
      .setOrigin(0.5)
      .setAlpha(0);

    const { left, right, jump, light, heavy, dodge, block } = loadBindings();
    const controlsHint = `${keyLabel(left[0])} / ${keyLabel(right[0])} 移动    ${keyLabel(jump[0])} 跳跃    ${keyLabel(light[0])} 轻攻击    ${keyLabel(heavy[0])} 重攻击    ${keyLabel(dodge[0])} 闪避    ${keyLabel(block[0])} 格挡`;
    this.controlsRoot = createPanel(scene, { x: width / 2 - 280, y: height - 44, w: 560, h: 30, cut: 8, alpha: 0.82 });
    this.controlsText = scene.add
      .text(280, 15, controlsHint, textStyle(12, '#AEBBCB'))
      .setOrigin(0.5);
    this.controlsRoot.add(this.controlsText);

    this.muteRoot = createPanel(scene, { x: width / 2 - 90, y: height - 82, w: 180, h: 30, cut: 8, alpha: 0.9 });
    this.muteText = scene.add.text(90, 15, '', textStyle(11, '#65E6A5')).setOrigin(0.5);
    this.muteRoot.add(this.muteText).setVisible(false);

    this.buildResultBox();
  }

  private buildResultBox(): void {
    const scene = this.scene;
    const w = 900;
    const h = 572;
    const scrim = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x080d16, 0.66);
    const bg = scene.add.graphics();
    drawChamferPanel(bg, -w / 2, -h / 2, w, h, { cut: 18, alpha: 0.94 });
    // 顶部青色分隔细线
    bg.fillStyle(ART.voltCyan, 0.8);
    bg.fillRect(-w / 2 + 24, -h / 2 + 1, 180, 2);

    this.resultTitle = scene.add
      .text(0, -232, '', { ...textStyle(46, '#F4F7FF', true), letterSpacing: 3 })
      .setOrigin(0.5);

    const items: Phaser.GameObjects.GameObject[] = [scrim, bg, this.resultTitle];
    this.resultPlayers = [20, 400].map((x, slot) => {
      const label = scene.add.text(x, -172, '', textStyle(15, slot === 0 ? '#9AEFFF' : '#D3BDFF', true))
        .setOrigin(1, 0.5);
      items.push(label);
      return label;
    });
    items.push(scene.add.rectangle(0, -148, w - 80, 1, ART.steelBlueGray));

    RESULT_ROWS.forEach((row, i) => {
      const y = -114 + i * 44;
      if (i % 2 === 0) items.push(scene.add.rectangle(0, y, w - 56, 38, ART.industrialDark, 0.47));
      const label = scene.add.text(-408, y, row, { ...textStyle(15, '#AEBBCB'), letterSpacing: 2 }).setOrigin(0, 0.5);
      items.push(label);

      for (const col of [0, 1] as const) {
        const value = scene.add
          .text(col === 0 ? 20 : 400, y, '', textStyle(18, col === 0 ? '#DDF6FF' : '#EFE8FF', true))
          .setFontFamily(MONO_FONT)
          .setOrigin(1, 0.5);
        this.resultCols[col].push(value);
        items.push(value);
      }
    });

    this.resultTime = scene.add.text(0, 164, '', { ...textStyle(15, '#F5C451'), letterSpacing: 1 }).setOrigin(0.5);

    const hintBg = scene.add.graphics();
    drawChamferPanel(hintBg, -300, 210, 600, 42, { cut: 8, alpha: 0.7 });
    const hint = scene.add
      .text(0, 231, 'ENTER 再来一局        R 返回角色选择        ESC 返回主菜单', textStyle(14, '#C6D2DF'))
      .setOrigin(0.5);

    items.push(this.resultTime, hintBg, hint);
    this.resultBox = scene.add
      .container(scene.scale.width / 2, scene.scale.height / 2, items)
      .setVisible(false);
  }

  setDepth(depth: number): void {
    for (const p of this.panels) {
      p.root.setDepth(depth);
      p.comboText.setDepth(depth + 2);
    }
    this.timerRoot.setDepth(depth);
    this.countdown.setDepth(depth + 2);
    this.banner.setDepth(depth + 3);
    this.controlsRoot.setDepth(depth);
    this.muteRoot.setDepth(depth);
    this.resultBox.setDepth(depth + 20);
  }

  onHit(hit: HitInfo): void {
    if (hit.blocked) return;
    const now = this.scene.time.now;
    for (const p of this.panels) {
      if (p.slot === hit.attackerSlot) {
        if (now > p.comboUntil) p.combo = 0;
        p.combo += 1;
        p.comboUntil = now + COMBAT.comboWindowMs;
      } else if (p.slot === hit.defenderSlot) {
        p.combo = 0;
        p.comboUntil = 0;
      }
    }
  }

  update(snapshot: Snapshot, mySlot: 0 | 1, roundTotal: number): void {
    const dt = Math.min(0.05, (this.scene.game.loop.delta || 16.7) / 1000);
    const now = this.scene.time.now;

    for (const panel of this.panels) {
      const player = snapshot.players.find((p) => p.slot === panel.slot);
      if (!player) {
        panel.name.setText('—');
        panel.fighter.setText('');
        panel.ping.setText('');
        panel.barFill.width = 0;
        panel.trailBar.width = 0;
        panel.dodgeFill.width = 0;
        panel.hpText.setText('');
        panel.comboText.setAlpha(0);
        continue;
      }

      const ratio = Phaser.Math.Clamp(player.hp / Math.max(1, player.maxHp), 0, 1);
      panel.displayRatio += (ratio - panel.displayRatio) * Math.min(1, dt * 18);
      if (Math.abs(panel.displayRatio - ratio) < 0.003) panel.displayRatio = ratio;
      panel.trailRatio = ratio > panel.trailRatio ? ratio : Math.max(ratio, panel.trailRatio - dt * 0.45);
      panel.barFill.width = Math.max(0, 320 * panel.displayRatio);
      panel.trailBar.width = Math.max(0, 320 * panel.trailRatio);
      panel.barFill.fillColor = ratio <= 0.25 ? ART.dangerRed : player.fighter === 'VOLT' ? ART.voltCyan : ART.titanPurple;

      const you = player.slot === mySlot ? '  (YOU)' : '';
      panel.name.setText(`${player.name}${you}`);
      panel.fighter.setText(player.fighter === 'VOLT' ? 'VOLT · ENERGY BLADE' : 'TITAN · HEAVY BLADE');
      panel.hpText.setText(`${Math.round(player.hp)} / ${player.maxHp}`);
      panel.ping.setText(player.slot === mySlot ? `PING ${Math.round(player.ping)} ms` : '');

      const effectiveDodgeCooldown = statsForRuleset(player.fighter, player.levels, snapshot.ruleset).dodgeCooldown;
      const dodgeRatio =
        player.dodgeCooldown <= 0.01
          ? 1
          : Phaser.Math.Clamp(1 - player.dodgeCooldown / Math.max(0.01, effectiveDodgeCooldown), 0, 1);
      panel.dodgeFill.width = 160 * dodgeRatio;
      panel.dodgeFill.fillColor = dodgeRatio >= 1 ? 0x65e6a5 : ART.steelBlueGray;
      panel.dodgeText.setText(dodgeRatio >= 1 ? '闪避就绪' : '冷却中').setColor(dodgeRatio >= 1 ? '#65E6A5' : '#8FA8C8');

      if (panel.combo >= 2 && now < panel.comboUntil && snapshot.phase === 'COMBAT') {
        const remain = (panel.comboUntil - now) / COMBAT.comboWindowMs;
        panel.comboText.setText(`${panel.combo} HITS`).setAlpha(Math.min(1, remain * 3));
      } else {
        panel.comboText.setAlpha(0);
      }
    }

    this.timerRoot.setVisible(snapshot.phase === 'COMBAT' || snapshot.phase === 'COUNTDOWN');
    if (snapshot.phase === 'COMBAT') {
      const remain = Math.max(0, snapshot.roundTime);
      const minutes = Math.floor(remain / 60);
      const seconds = Math.floor(remain % 60);
      this.timer.setText(`${minutes}:${seconds.toString().padStart(2, '0')}`);
      this.timer.setColor(remain <= 10 ? '#FF5D72' : '#F4F7FF');
      this.timerBar.width = 96 * Phaser.Math.Clamp(remain / roundTotal, 0, 1);
      this.timerBar.setVisible(true);
    } else if (snapshot.phase === 'COUNTDOWN') {
      this.timer.setText('2:00');
      this.timerBar.setVisible(true);
    } else {
      this.timerBar.setVisible(false);
    }

    if (snapshot.phase === 'COUNTDOWN') {
      const value = Math.ceil(snapshot.countdown);
      this.countdown.setText(value > 0 ? String(value) : 'FIGHT!').setAlpha(1);
      this.countdown.setScale(1 + (1 - (snapshot.countdown % 1)) * 0.1);
      this.banner.setAlpha(0);
    } else {
      this.countdown.setAlpha(0);
    }

    this.controlsRoot.setVisible(snapshot.phase === 'COMBAT' || snapshot.phase === 'COUNTDOWN');

    if (snapshot.phase === 'RESULT' && snapshot.result) {
      this.showResult(snapshot.result, mySlot);
    } else {
      this.resultBox.setVisible(false);
      this.lastResultKey = '';
    }
  }

  showMuteHint(): void {
    this.muteText
      .setText(audio.isMuted ? '已静音（M 取消）' : '音效开启（M 静音）')
      .setColor(audio.isMuted ? '#FF5D72' : '#65E6A5');
    this.muteRoot.setVisible(true).setAlpha(1);
    this.scene.tweens.killTweensOf(this.muteRoot);
    this.scene.tweens.add({ targets: this.muteRoot, alpha: 0, duration: 400, delay: 1100 });
  }

  /** 当前实时连击数，用于命中音效递进。 */
  comboCount(slot: 0 | 1): number {
    const panel = this.panels[slot];
    return panel && this.scene.time.now < panel.comboUntil ? panel.combo : 0;
  }

  private showResult(result: MatchResult, mySlot: 0 | 1): void {
    const key = `${result.reason}|${result.winnerSlot}|${result.matchTime}|${result.mode}|${result.players
      .map(
        (p) =>
          `${p.slot}:${p.name}:${p.hp}:${p.stats.totalDamage}:${p.stats.maxCombo}:${p.stats.hits}:${p.stats.swings}:${p.stats.dodges}:${p.stats.blocks}:${p.explore?.score ?? -1}`,
      )
      .join(';')}`;
    this.resultBox.setVisible(true);
    if (key === this.lastResultKey) return;
    this.lastResultKey = key;

    const winner = result.winnerSlot === null ? null : result.players.find((p) => p.slot === result.winnerSlot);
    if (!winner) {
      this.resultTitle.setText('DRAW · 平局').setColor('#F5C451');
    } else {
      this.resultTitle
        .setText(`WINNER · ${winner.name}`)
        .setColor(winner.slot === mySlot ? '#65E6A5' : '#FF5D72');
    }

    for (const slot of [0, 1] as const) {
      const player = result.players.find((p) => p.slot === slot);
      this.resultPlayers[slot].setText(player ? `${player.name}${slot === mySlot ? ' (YOU)' : ''}  ·  ${player.fighter}` : '—');
      this.rowValues(player).forEach((value, i) => this.resultCols[slot][i].setText(value));
    }

    const reasonText =
      result.reason === 'KO' ? 'KO' : result.reason === 'TIMEOUT' ? '时间耗尽 · 剩余生命判定' : '对手离开';
    const modeText = result.mode === 'FULL' ? 'FULL MATCH' : 'NEON CLASH';
    this.resultTime.setText(`${modeText}      MATCH TIME  ${formatClock(result.matchTime)}      ${reasonText}`);
  }

  private rowValues(player: MatchResultPlayer | undefined): string[] {
    if (!player) return ['—', '—', '—', '—', '—', '—'];
    const stats = player.stats;
    const accuracy = stats.swings > 0 ? Math.round((stats.hits / stats.swings) * 100) : 0;
    const explore = player.explore
      ? `${player.explore.score} · B${player.explore.crystals.BLUE} P${player.explore.crystals.PURPLE} G${player.explore.crystals.GOLD}`
      : '—';
    return [
      String(stats.totalDamage),
      String(stats.maxCombo),
      `${accuracy}%  (${stats.hits}/${stats.swings})`,
      `${stats.dodges} / ${stats.blocks}`,
      `${stats.hp} / ${stats.maxHp}`,
      explore,
    ];
  }

  showBanner(text: string, color = '#F5C451'): void {
    this.banner.setText(text).setColor(color).setAlpha(1).setScale(1.1);
    this.scene.tweens.killTweensOf(this.banner);
    this.scene.tweens.add({ targets: this.banner, scale: 1, alpha: 0, duration: 800, delay: 450, ease: 'Cubic.Out' });
  }

  resultVisible(): boolean {
    return this.resultBox.visible;
  }
}

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`;
}

import Phaser from 'phaser';
import type { MatchResult, Snapshot } from '@shared/protocol';

interface Panel {
  slot: 0 | 1;
  name: Phaser.GameObjects.Text;
  fighter: Phaser.GameObjects.Text;
  ping: Phaser.GameObjects.Text;
  barBg: Phaser.GameObjects.Rectangle;
  barFill: Phaser.GameObjects.Rectangle;
  hpText: Phaser.GameObjects.Text;
}

/**
 * 战斗 HUD：双方血量、角色名、网络延迟、倒计时与开赛提示。
 * 与战斗逻辑解耦：只读取快照渲染。
 */
export class CombatHUD {
  private readonly scene: Phaser.Scene;
  private readonly panels: Panel[] = [];
  private readonly timer: Phaser.GameObjects.Text;
  private readonly timerBar: Phaser.GameObjects.Rectangle;
  private readonly countdown: Phaser.GameObjects.Text;
  private readonly banner: Phaser.GameObjects.Text;
  private readonly resultBox: Phaser.GameObjects.Container;
  private readonly resultTitle: Phaser.GameObjects.Text;
  private readonly resultDetail: Phaser.GameObjects.Text;
  private readonly resultHint: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const { width } = scene.scale;

    for (const slot of [0, 1] as const) {
      const isLeft = slot === 0;
      const x = isLeft ? 40 : width - 340;

      const barBg = scene.add.rectangle(x, 96, 300, 22, 0x101a3a).setOrigin(isLeft ? 0 : 1, 0.5);
      const barFill = scene.add.rectangle(x, 96, 300, 22, isLeft ? 0x22e6ff : 0xff4bd8).setOrigin(isLeft ? 0 : 1, 0.5);

      const name = scene.add.text(x, 52, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '20px',
        color: isLeft ? '#22e6ff' : '#ff4bd8',
      });
      name.setOrigin(isLeft ? 0 : 1, 0.5);
      name.x = x;

      const fighter = scene.add.text(x, 74, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '13px',
        color: '#8ff6ff',
      });
      fighter.setOrigin(isLeft ? 0 : 1, 0.5);

      const ping = scene.add.text(x, 114, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '12px',
        color: '#5b6ea8',
      });
      ping.setOrigin(isLeft ? 0 : 1, 0.5);

      const hpText = scene.add.text(x, 96, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '15px',
        color: '#05060f',
        fontStyle: 'bold',
      });
      hpText.setOrigin(isLeft ? 0 : 1, 0.5);
      hpText.setPadding(8, 0, 8, 0);

      this.panels.push({ slot, name, fighter, ping, barBg, barFill, hpText });
    }

    this.timer = scene.add
      .text(scene.scale.width / 2, 60, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '44px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#22e6ff', 16, true, true);

    this.timerBar = scene.add
      .rectangle(scene.scale.width / 2, 92, 260, 4, 0x22e6ff)
      .setOrigin(0.5, 0.5);

    this.countdown = scene.add
      .text(scene.scale.width / 2, scene.scale.height * 0.42, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '140px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#22e6ff', 30, true, true)
      .setAlpha(0);

    this.banner = scene.add
      .text(scene.scale.width / 2, scene.scale.height * 0.42, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '72px',
        fontStyle: 'bold',
        color: '#ffd166',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#ffd166', 24, true, true)
      .setAlpha(0);

    this.resultTitle = scene.add
      .text(0, -70, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '64px',
        fontStyle: 'bold',
        color: '#22e6ff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#22e6ff', 24, true, true);

    this.resultDetail = scene.add
      .text(0, 10, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '20px',
        color: '#dff6ff',
        align: 'center',
        lineSpacing: 8,
      })
      .setOrigin(0.5);

    this.resultHint = scene.add
      .text(0, 110, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '16px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5);

    const bg = scene.add.rectangle(0, 0, 620, 380, 0x05060f, 0.88).setStrokeStyle(2, 0x22e6ff, 0.7);
    this.resultBox = scene.add
      .container(scene.scale.width / 2, scene.scale.height * 0.45, [bg, this.resultTitle, this.resultDetail, this.resultHint])
      .setVisible(false)
      .setDepth(1000);
  }

  setDepth(depth: number): void {
    for (const panel of this.panels) {
      panel.name.setDepth(depth);
      panel.fighter.setDepth(depth);
      panel.ping.setDepth(depth);
      panel.barBg.setDepth(depth);
      panel.barFill.setDepth(depth);
      panel.hpText.setDepth(depth);
    }
    this.timer.setDepth(depth);
    this.timerBar.setDepth(depth);
    this.countdown.setDepth(depth);
    this.banner.setDepth(depth);
  }

  update(snapshot: Snapshot, mySlot: 0 | 1, roundTotal: number): void {
    for (const panel of this.panels) {
      const player = snapshot.players.find((p) => p.slot === panel.slot);
      if (!player) {
        panel.name.setText('—');
        panel.fighter.setText('无玩家');
        panel.ping.setText('');
        panel.barFill.width = 0;
        panel.hpText.setText('');
        continue;
      }

      const ratio = Phaser.Math.Clamp(player.hp / Math.max(1, player.maxHp), 0, 1);
      const fullWidth = 300;
      panel.barFill.width = fullWidth * ratio;
      panel.barFill.fillColor = ratio > 0.5 ? (panel.slot === 0 ? 0x22e6ff : 0xff4bd8) : ratio > 0.2 ? 0xffd166 : 0xff3b3b;

      const you = player.slot === mySlot ? ' (YOU)' : '';
      panel.name.setText(`${player.name}${you}`);
      panel.fighter.setText(player.fighter === 'VOLT' ? 'VOLT // ENERGY BLADE' : 'TITAN // HEAVY BLADE');
      panel.ping.setText(`${Math.round(player.hp)} / ${player.maxHp} HP${player.slot === mySlot ? `   PING ${Math.round(snapshot.players.find((p) => p.slot === mySlot)?.ping ?? 0)}ms` : ''}`);
      panel.hpText.setText(`${Math.round(player.hp)}`);
    }

    // 计时器
    if (snapshot.phase === 'COMBAT') {
      const remain = Math.max(0, snapshot.roundTime);
      const minutes = Math.floor(remain / 60);
      const seconds = Math.floor(remain % 60);
      this.timer.setText(`${minutes}:${seconds.toString().padStart(2, '0')}`);
      this.timer.setColor(remain <= 10 ? '#ff4bd8' : '#ffffff');
      this.timerBar.width = 260 * Phaser.Math.Clamp(remain / roundTotal, 0, 1);
      this.timerBar.setVisible(true);
    } else {
      this.timer.setText('0:00');
      this.timerBar.setVisible(false);
    }

    // 倒计时数字
    if (snapshot.phase === 'COUNTDOWN') {
      const value = Math.ceil(snapshot.countdown);
      this.countdown.setText(value > 0 ? String(value) : 'FIGHT!');
      this.countdown.setAlpha(1);
      this.countdown.setScale(1 + (1 - (snapshot.countdown % 1)) * 0.12);
      this.banner.setAlpha(0);
    } else {
      this.countdown.setAlpha(0);
    }

    if (snapshot.phase === 'RESULT' && snapshot.result) {
      this.showResult(snapshot.result, mySlot);
    } else {
      this.resultBox.setVisible(false);
    }
  }

  private showResult(result: MatchResult, mySlot: 0 | 1): void {
    const winner = result.winnerSlot === null ? null : result.players.find((p) => p.slot === result.winnerSlot);

    if (!winner) {
      this.resultTitle.setText('DRAW').setColor('#ffd166');
      this.resultTitle.setShadow(0, 0, '#ffd166', 24, true, true);
    } else if (winner.slot === mySlot) {
      this.resultTitle.setText('YOU WIN').setColor('#7dffb0');
      this.resultTitle.setShadow(0, 0, '#7dffb0', 24, true, true);
    } else {
      this.resultTitle.setText('YOU LOSE').setColor('#ff4bd8');
      this.resultTitle.setShadow(0, 0, '#ff4bd8', 24, true, true);
    }

    const reasonText =
      result.reason === 'KO' ? 'KO' : result.reason === 'TIMEOUT' ? '时间结束 · 比较剩余生命值' : '对手离开 · 判定获胜';
    this.resultDetail.setText(
      `${result.players.map((p) => `PLAYER ${p.slot + 1}  ${p.name}  HP ${p.hp}/${p.maxHp}`).join('\n')}\n\n${reasonText}`,
    );
    this.resultHint.setText('ENTER 准备再来一局        ESC 返回大厅');
    this.resultBox.setVisible(true);
  }

  showBanner(text: string, color = '#ffd166'): void {
    this.banner.setText(text).setColor(color).setAlpha(1);
    this.scene.tweens.killTweensOf(this.banner);
    this.scene.tweens.add({ targets: this.banner, alpha: 0, duration: 900, delay: 500 });
  }

  resultVisible(): boolean {
    return this.resultBox.visible;
  }
}

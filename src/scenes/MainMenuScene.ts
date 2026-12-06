import Phaser from 'phaser';
import { COLORS } from '@/utils/textures';

interface MenuItem {
  label: string;
  hint: string;
  action: () => void;
  locked?: boolean;
}

/**
 * 主菜单。
 * 只暴露已经真实实现的功能入口；未完成模式明确标注为「未开放」，不做空壳界面。
 */
export default class MainMenuScene extends Phaser.Scene {
  private items: MenuItem[] = [];
  private labels: Phaser.GameObjects.Text[] = [];
  private cursor = 0;
  private hintText!: Phaser.GameObjects.Text;

  constructor() {
    super('MainMenuScene');
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(COLORS.bgDeep);

    this.buildBackground();

    const title = this.add
      .text(width / 2, height * 0.18, 'NEON RUSH', {
        fontFamily: 'Courier New, monospace',
        fontSize: '96px',
        fontStyle: 'bold',
        color: '#22e6ff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#22e6ff', 24, true, true);

    this.tweens.add({
      targets: title,
      alpha: { from: 0.85, to: 1 },
      duration: 1600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    this.add
      .text(width / 2, height * 0.18 + 62, 'EXPLORE.  EVOLVE.  FIGHT.', {
        fontFamily: 'Courier New, monospace',
        fontSize: '20px',
        color: '#8ff6ff',
        letterSpacing: 6,
      })
      .setOrigin(0.5)
      .setAlpha(0.75);

    this.items = [
      {
        label: 'NEON CLASH',
        hint: '局域网 1V1 剑术对战',
        action: () => this.scene.start('ConnectScene'),
      },
      {
        label: 'CRYSTAL HUNT',
        hint: '探索解谜模式（MILESTONE 04）',
        action: () => this.toast('CRYSTAL HUNT 尚未实现，将在 MILESTONE 04 开放'),
        locked: true,
      },
      {
        label: 'FULL MATCH',
        hint: '完整比赛流程（MILESTONE 06）',
        action: () => this.toast('FULL MATCH 需要两个阶段都完成，暂未开放'),
        locked: true,
      },
      {
        label: 'UPGRADE',
        hint: '晶块强化（MILESTONE 05）',
        action: () => this.toast('UPGRADE 尚未实现，将在 MILESTONE 05 开放'),
        locked: true,
      },
    ];

    const startY = height * 0.44;
    this.labels = this.items.map((item, i) =>
      this.add
        .text(width / 2, startY + i * 58, item.label, {
          fontFamily: 'Courier New, monospace',
          fontSize: '34px',
          color: item.locked ? '#43507a' : '#dff6ff',
        })
        .setOrigin(0.5),
    );

    this.hintText = this.add
      .text(width / 2, height * 0.78, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '18px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height - 32, '↑ ↓ 选择    ENTER 确认    需要 Windows 主机运行 LAN 服务器', {
        fontFamily: 'Courier New, monospace',
        fontSize: '15px',
        color: '#5b6ea8',
      })
      .setOrigin(0.5);

    this.input.keyboard?.on('keydown-UP', (e: KeyboardEvent) => {
      e.preventDefault();
      this.moveCursor(-1);
    });
    this.input.keyboard?.on('keydown-DOWN', (e: KeyboardEvent) => {
      e.preventDefault();
      this.moveCursor(1);
    });
    this.input.keyboard?.on('keydown-ENTER', (e: KeyboardEvent) => {
      e.preventDefault();
      this.confirm();
    });
    this.input.keyboard?.on('keydown-SPACE', (e: KeyboardEvent) => {
      e.preventDefault();
      this.confirm();
    });

    this.moveCursor(0);
  }

  private buildBackground(): void {
    const { width, height } = this.scale;

    const layers: Phaser.GameObjects.Rectangle[] = [];
    for (let i = 0; i < 6; i++) {
      const rect = this.add
        .rectangle(0, height * 0.45 + i * 26, width, 18, i % 2 === 0 ? COLORS.bgMid : COLORS.ground)
        .setOrigin(0, 0.5)
        .setAlpha(0.35 - i * 0.04);
      layers.push(rect);
    }

    this.add
      .rectangle(width / 2, height, width, 120, COLORS.ground)
      .setOrigin(0.5, 1)
      .setAlpha(0.9);
    this.add.rectangle(width / 2, height - 120, width, 2, 0x22e6ff).setOrigin(0.5, 0).setAlpha(0.6);

    this.tweens.add({
      targets: layers,
      alpha: '+=0.08',
      duration: 2400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      stagger: 120,
    });
  }

  private moveCursor(delta: number): void {
    this.cursor = Phaser.Math.Wrap(this.cursor + delta, 0, this.items.length);
    this.labels.forEach((label, i) => {
      const active = i === this.cursor;
      label.setColor(active ? '#ffffff' : this.items[i].locked ? '#43507a' : '#dff6ff');
      label.setAlpha(active ? 1 : 0.8);
      label.setScale(active ? 1.08 : 1);
    });
    const item = this.items[this.cursor];
    this.hintText.setText(`${item.locked ? '[未开放] ' : ''}${item.hint}`);
    this.hintText.setColor(item.locked ? '#6b7ba8' : '#8ff6ff');
  }

  private confirm(): void {
    const item = this.items[this.cursor];
    if (item.locked) {
      this.toast(item.hint);
      return;
    }
    item.action();
  }

  private toast(message: string): void {
    this.hintText.setText(message);
    this.hintText.setColor('#ff4bd8');
    this.tweens.killTweensOf(this.hintText);
    this.hintText.setAlpha(0.4);
    this.tweens.add({ targets: this.hintText, alpha: 1, duration: 220, yoyo: true, repeat: 2 });
  }
}

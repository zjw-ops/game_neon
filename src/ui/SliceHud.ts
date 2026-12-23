import Phaser from 'phaser';
import { ART, ART_CSS, UI_FONT } from '@/config/art.config';

/**
 * 美术垂直切片的基础 UI（art.md §8 Minimal Futuristic）：
 * 深色面板、细线框、无衬线字体、克制的颜色强调。
 */
export default class SliceHud {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly crystalText: Phaser.GameObjects.Text;
  private readonly totalText: Phaser.GameObjects.Text;
  private readonly hpText: Phaser.GameObjects.Text;
  private readonly toastText: Phaser.GameObjects.Text;
  private readonly hpSegments: Phaser.GameObjects.Rectangle[] = [];

  constructor(scene: Phaser.Scene, totalCrystals: number, hpMax: number) {
    this.scene = scene;
    const { width, height } = scene.scale;
    this.root = scene.add.container(0, 0).setScrollFactor(0).setDepth(100);

    // ---- 左上：角色状态面板 ----
    const panel = scene.add.graphics();
    panel.fillStyle(ART.spaceBlack, 0.82);
    panel.fillRect(24, 20, 372, 84);
    panel.lineStyle(1, ART.steelBlueGray, 0.9);
    panel.strokeRect(24.5, 20.5, 371, 83);
    panel.fillStyle(ART.voltCyan, 1);
    panel.fillRect(24, 20, 2, 84);
    this.root.add(panel);

    this.root.add(
      scene.add.text(44, 32, 'VOLT', {
        fontFamily: UI_FONT,
        fontSize: '13px',
        color: ART_CSS.lightGray,
        letterSpacing: 4,
      }),
    );

    const segW = 16;
    const segH = 8;
    for (let i = 0; i < hpMax; i++) {
      const seg = scene.add
        .rectangle(44 + i * (segW + 4) + segW / 2, 58 + segH / 2, segW, segH, ART.voltCyan)
        .setOrigin(0.5);
      this.hpSegments.push(seg);
      this.root.add(seg);
    }
    this.hpText = scene.add.text(44 + hpMax * (segW + 4) + 8, 54, `${hpMax}/${hpMax}`, {
      fontFamily: UI_FONT,
      fontSize: '13px',
      color: ART_CSS.lightGray,
    });
    this.root.add(this.hpText);

    // ---- 晶块计数 ----
    const divider = scene.add.graphics();
    divider.lineStyle(1, ART.steelBlueGray, 0.7);
    divider.lineBetween(306, 32, 306, 92);
    this.root.add(divider);

    const icon = scene.add.image(332, 56, 'crystal_blue').setScale(0.62);
    this.root.add(icon);
    this.crystalText = scene.add.text(352, 38, '0', {
      fontFamily: UI_FONT,
      fontSize: '30px',
      fontStyle: '600',
      color: ART_CSS.energyWhite,
    });
    this.root.add(this.crystalText);
    this.totalText = scene.add
      .text(352, 74, `/ ${totalCrystals}`, {
        fontFamily: UI_FONT,
        fontSize: '13px',
        color: ART_CSS.lightGray,
      })
      .setAlpha(0.8);
    this.root.add(this.totalText);

    // ---- 右上：区域标识 ----
    const area = scene.add
      .text(width - 28, 30, 'ENERGY LAB', {
        fontFamily: UI_FONT,
        fontSize: '15px',
        color: ART_CSS.lightGray,
        letterSpacing: 6,
      })
      .setOrigin(1, 0);
    this.root.add(area);
    const areaLine = scene.add.graphics();
    areaLine.lineStyle(1, ART.steelBlueGray, 0.9);
    areaLine.lineBetween(width - 168, 56, width - 28, 56);
    areaLine.fillStyle(ART.voltCyan, 1);
    areaLine.fillRect(width - 28 - 24, 55, 24, 2);
    this.root.add(areaLine);
    this.root.add(
      scene.add
        .text(width - 28, 66, 'ESC 返回主菜单', {
          fontFamily: UI_FONT,
          fontSize: '12px',
          color: ART_CSS.lightGray,
        })
        .setOrigin(1, 0)
        .setAlpha(0.7),
    );

    // ---- 底部：操作提示与反馈 ----
    this.root.add(
      scene.add
        .text(width / 2, height - 24, 'A / D 或 ← / → 移动      W / 空格 / ↑ 跳跃      J 轻斩      K 重斩·剑气      R 重置场景', {
          fontFamily: UI_FONT,
          fontSize: '13px',
          color: ART_CSS.lightGray,
        })
        .setOrigin(0.5)
        .setAlpha(0.6),
    );
    this.toastText = scene.add
      .text(width / 2, height - 72, '', {
        fontFamily: UI_FONT,
        fontSize: '18px',
        color: ART_CSS.energyWhite,
      })
      .setOrigin(0.5)
      .setAlpha(0);
    this.root.add(this.toastText);
  }

  setHp(value: number, max: number): void {
    this.hpSegments.forEach((seg, i) => {
      seg.setFillStyle(i < value ? ART.voltCyan : ART.steelBlueGray, i < value ? 1 : 0.35);
    });
    this.hpText.setText(`${value}/${max}`);
  }

  setCrystals(count: number): void {
    this.crystalText.setText(String(count));
    this.scene.tweens.killTweensOf(this.crystalText);
    this.crystalText.setScale(1.3);
    this.crystalText.setColor(ART_CSS.rewardGold);
    this.scene.tweens.add({
      targets: this.crystalText,
      scale: 1,
      duration: 260,
      ease: 'Cubic.Out',
      onComplete: () => this.crystalText.setColor(ART_CSS.energyWhite),
    });
  }

  toast(message: string): void {
    this.scene.tweens.killTweensOf(this.toastText);
    this.toastText.setText(message);
    this.toastText.setAlpha(0);
    this.scene.tweens.add({
      targets: this.toastText,
      alpha: 1,
      duration: 180,
      hold: 1600,
      yoyo: true,
      ease: 'Sine.InOut',
    });
  }
}

import Phaser from 'phaser';
import { FIGHTER_LABEL, type FighterKind } from '@shared/balance';
import type { PlayerSnapshot, Snapshot } from '@shared/protocol';
import { COLORS, BODY_TEXTURE, BLADE_TEXTURE, BODY_ORIGIN } from '@/utils/textures';
import { network } from '@/systems/NetworkManager';

interface SlotView {
  root: Phaser.GameObjects.Container;
  name: Phaser.GameObjects.Text;
  fighter: Phaser.GameObjects.Text;
  ready: Phaser.GameObjects.Text;
  body: Phaser.GameObjects.Image;
  blade: Phaser.GameObjects.Image;
  frame: Phaser.GameObjects.Rectangle;
}

/**
 * 房间大厅：等待第二名玩家，选择角色并准备。
 * 双方都 READY 后由服务器进入 COUNTDOWN，客户端切到战斗场景。
 */
export default class LobbyScene extends Phaser.Scene {
  private slots: SlotView[] = [];
  private roomText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private noticeText!: Phaser.GameObjects.Text;
  private leaving = false;

  constructor() {
    super('LobbyScene');
  }

  create(): void {
    const { width, height } = this.scale;
    this.leaving = false;
    this.cameras.main.setBackgroundColor(COLORS.bgDeep);

    this.add.rectangle(width / 2, height, width, 140, COLORS.ground).setOrigin(0.5, 1).setAlpha(0.9);

    this.roomText = this.add
      .text(width / 2, 64, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '30px',
        color: '#22e6ff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#22e6ff', 14, true, true);

    this.add
      .text(width / 2, 104, '← → 切换角色    ENTER 准备/取消    ESC 离开房间', {
        fontFamily: 'Courier New, monospace',
        fontSize: '16px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5)
      .setAlpha(0.75);

    this.slots = [this.createSlot(0, width * 0.28, height * 0.48), this.createSlot(1, width * 0.72, height * 0.48)];

    this.hintText = this.add
      .text(width / 2, height * 0.76, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '20px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5);

    this.noticeText = this.add
      .text(width / 2, height - 60, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '16px',
        color: '#ff4bd8',
      })
      .setOrigin(0.5);

    network.on('snapshot', this.handleSnapshot, this);
    network.on('notice', this.handleNotice, this);
    network.on('status', this.handleStatus, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      network.off('snapshot', this.handleSnapshot, this);
      network.off('notice', this.handleNotice, this);
      network.off('status', this.handleStatus, this);
    });

    const keyboard = this.input.keyboard;
    keyboard?.on('keydown-LEFT', (e: KeyboardEvent) => {
      e.preventDefault();
      this.cycleFighter(-1);
    });
    keyboard?.on('keydown-RIGHT', (e: KeyboardEvent) => {
      e.preventDefault();
      this.cycleFighter(1);
    });
    keyboard?.on('keydown-A', () => this.cycleFighter(-1));
    keyboard?.on('keydown-D', () => this.cycleFighter(1));
    keyboard?.on('keydown-ENTER', (e: KeyboardEvent) => {
      e.preventDefault();
      this.toggleReady();
    });
    keyboard?.on('keydown-ESC', () => this.leave());

    this.roomText.setText(`ROOM ${network.room}   ·   PING ${network.ping}ms`);
    if (network.latest) this.handleSnapshot(network.latest);
  }

  private createSlot(slot: 0 | 1, x: number, y: number): SlotView {
    const root = this.add.container(x, y);

    const frame = this.add
      .rectangle(0, 0, 420, 340, 0x0b1230, 0.85)
      .setStrokeStyle(2, slot === 0 ? 0x22e6ff : 0xff4bd8, 0.7);
    root.add(frame);

    const body = this.add.image(-90, 130, BODY_TEXTURE.VOLT).setOrigin(BODY_ORIGIN.VOLT.x, BODY_ORIGIN.VOLT.y);
    const blade = this.add.image(-60, 40, BLADE_TEXTURE.VOLT).setOrigin(0, 0.5);
    root.add([body, blade]);

    const name = this.add
      .text(0, -150, 'WAITING…', {
        fontFamily: 'Courier New, monospace',
        fontSize: '22px',
        color: slot === 0 ? '#22e6ff' : '#ff4bd8',
      })
      .setOrigin(0.5);
    const fighter = this.add
      .text(0, -116, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '16px',
        color: '#dff6ff',
      })
      .setOrigin(0.5);
    const ready = this.add
      .text(0, 152, 'NOT READY', {
        fontFamily: 'Courier New, monospace',
        fontSize: '20px',
        color: '#5b6ea8',
      })
      .setOrigin(0.5);

    root.add([name, fighter, ready]);
    return { root, name, fighter, ready, body, blade, frame };
  }

  private myState(): PlayerSnapshot | undefined {
    return network.me();
  }

  private cycleFighter(delta: number): void {
    const me = this.myState();
    if (!me) return;
    const order: FighterKind[] = ['VOLT', 'TITAN'];
    const index = order.indexOf(me.fighter);
    const next = order[Phaser.Math.Wrap(index + delta, 0, order.length)];
    if (next !== me.fighter) network.sendSelect(next);
  }

  private toggleReady(): void {
    const me = this.myState();
    if (!me) return;
    network.sendReady(!me.ready);
  }

  private leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    network.disconnect();
    this.scene.start('MainMenuScene');
  }

  private handleSnapshot = (snapshot: Snapshot): void => {
    if (this.leaving) return;

    if (snapshot.phase === 'COUNTDOWN' || snapshot.phase === 'COMBAT') {
      this.scene.start('NeonClashScene');
      return;
    }

    this.roomText.setText(`ROOM ${network.room}   ·   PING ${network.ping}ms`);

    this.slots.forEach((view, slot) => {
      const player = snapshot.players.find((p) => p.slot === slot);
      if (!player) {
        view.name.setText('WAITING…');
        view.fighter.setText('等待玩家加入');
        view.ready.setText('—');
        view.ready.setColor('#5b6ea8');
        view.body.setVisible(false);
        view.blade.setVisible(false);
        view.frame.setStrokeStyle(2, slot === 0 ? 0x22e6ff : 0xff4bd8, 0.25);
        return;
      }

      view.name.setText(`${player.name}${player.slot === network.slot ? ' (YOU)' : ''}`);
      view.fighter.setText(FIGHTER_LABEL[player.fighter]);
      view.ready.setText(player.ready ? 'READY' : 'NOT READY');
      view.ready.setColor(player.ready ? '#7dffb0' : '#5b6ea8');
      view.frame.setStrokeStyle(2, player.ready ? 0x7dffb0 : slot === 0 ? 0x22e6ff : 0xff4bd8, 0.8);

      view.body.setVisible(true).setTexture(BODY_TEXTURE[player.fighter]);
      const origin = BODY_ORIGIN[player.fighter];
      view.body.setOrigin(origin.x, origin.y);
      view.blade
        .setVisible(true)
        .setTexture(BLADE_TEXTURE[player.fighter])
        .setPosition(view.body.x + 18, view.body.y - 150)
        .setScale(1);
    });

    const me = this.myState();
    const opponent = snapshot.players.find((p) => p.slot !== network.slot);
    if (!opponent) {
      this.hintText.setText('等待第二名玩家加入房间…');
      this.hintText.setColor('#8ff6ff');
    } else if (me?.ready && !opponent.ready) {
      this.hintText.setText('已准备，等待对手…');
      this.hintText.setColor('#7dffb0');
    } else if (me?.ready && opponent.ready) {
      this.hintText.setText('双方就绪，准备开战！');
      this.hintText.setColor('#ffd166');
    } else {
      this.hintText.setText('按 ENTER 准备就绪');
      this.hintText.setColor('#8ff6ff');
    }
  };

  private handleNotice = (kind: string, message: string): void => {
    this.noticeText.setText(message);
    this.noticeText.setAlpha(1);
    this.tweens.killTweensOf(this.noticeText);
    this.tweens.add({ targets: this.noticeText, alpha: 0, delay: kind === 'left' ? 2600 : 1800, duration: 600 });
  };

  private handleStatus = (status: string, detail?: string): void => {
    if (status === 'error' || status === 'closed') {
      this.leaving = true;
      this.scene.start('ConnectScene');
      console.warn('[lobby] connection lost', detail);
    }
  };
}

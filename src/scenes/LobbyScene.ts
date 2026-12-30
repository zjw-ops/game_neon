import { createRoomArenaPicker } from '@/ui/RoomArenaPicker';
import Phaser from 'phaser';
import { FIGHTER_LABEL, type FighterKind } from '@shared/balance';
import type { PlayerSnapshot, Snapshot } from '@shared/protocol';
import { COLORS } from '@/utils/textures';
import FighterRig from '@/art/FighterRig';
import { network } from '@/systems/NetworkManager';

interface SlotView {
  root: Phaser.GameObjects.Container;
  name: Phaser.GameObjects.Text;
  fighter: Phaser.GameObjects.Text;
  ready: Phaser.GameObjects.Text;
  rig: FighterRig | null;
  shownFighter: FighterKind | null;
  frame: Phaser.GameObjects.Rectangle;
}

/**
 * 房间大厅：等待第二名玩家，选择角色并准备。
 * 双方都 READY 后由服务器进入 COUNTDOWN，客户端切到战斗场景。
 */
export default class LobbyScene extends Phaser.Scene {
  private slots: SlotView[] = [];
  private roomText!: Phaser.GameObjects.Text;
  private rulesetText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private noticeText!: Phaser.GameObjects.Text;
  private inviteText!: Phaser.GameObjects.Text;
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
      .text(width / 2, 104, '← → 切换角色    ENTER 准备/取消    C 复制邀请链接    ESC 离开房间', {
        fontFamily: 'Courier New, monospace',
        fontSize: '16px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5)
      .setAlpha(0.75);

    this.rulesetText = this.add
      .text(width / 2, 134, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '15px',
        color: '#ffd166',
      })
      .setOrigin(0.5);

    this.slots = [this.createSlot(0, width * 0.28, height * 0.48), this.createSlot(1, width * 0.72, height * 0.48)];

    this.hintText = this.add
      .text(width / 2, height * 0.76, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '20px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5);

    this.inviteText = this.add
      .text(width / 2, height - 108, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '15px',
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

    createRoomArenaPicker(this);
    network.on('snapshot', this.handleSnapshot, this);
    network.on('notice', this.handleNotice, this);
    network.on('status', this.handleStatus, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      network.off('snapshot', this.handleSnapshot, this);
      network.off('notice', this.handleNotice, this);
      network.off('status', this.handleStatus, this);
      for (const s of this.slots) s.rig?.destroy();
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
    keyboard?.on('keydown-C', (e: KeyboardEvent) => {
      e.preventDefault();
      void this.copyInvite();
    });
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
    return { root, name, fighter, ready, rig: null, shownFighter: null, frame };
  }

  override update(time: number, delta: number): void {
    for (const view of this.slots) {
      if (!view.rig || !view.shownFighter) continue;
      if (!view.rig.root.visible) continue;
      view.rig.update(time, delta, {
        fighter: view.shownFighter,
        x: view.root.x - 105,
        y: view.root.y + 116,
        vx: 0,
        vy: 0,
        facing: 1,
        grounded: true,
        state: 'IDLE',
        stateTime: 0,
        attack: null,
        attackSpeed: 1,
        invulnerable: false,
        scale: 1.55,
      });
    }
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

  private inviteLink(): string {
    const base = `${location.origin}${location.pathname}`;
    return `${base}?room=${encodeURIComponent(network.room)}&mode=${network.mode}`;
  }

  private async copyInvite(): Promise<void> {
    const link = this.inviteLink();
    try {
      await navigator.clipboard.writeText(link);
      this.showNotice('邀请链接已复制，发给同一 Wi-Fi 下的朋友即可加入');
    } catch {
      this.showNotice(`房间码 ${network.room}：朋友打开本页点「快速加入」或输入房间码`);
    }
  }

  private showNotice(message: string): void {
    this.noticeText.setText(message).setColor('#8ff6ff').setAlpha(1);
    this.tweens.killTweensOf(this.noticeText);
    this.tweens.add({ targets: this.noticeText, alpha: 0, delay: 2600, duration: 500 });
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

    this.roomText.setText(`房间码 ${network.room}   ·   PING ${network.ping}ms`);
    this.inviteText.setText(
      `邀请好友：同一 Wi-Fi 下打开本页点「快速加入」，或在连接页输入房间码 ${network.room}（按 C 复制邀请链接）`,
    );
    this.rulesetText
      .setText(
        snapshot.mode === 'FULL'
          ? snapshot.ruleset === 'FAIR'
            ? '标准对战 · 双方使用基础属性'
            : '本场强化生效 · 使用探索拾取晶块时选定的强化'
          : '标准对战 · 双方使用角色基础属性',
      )
      .setColor(snapshot.mode === 'FULL' && snapshot.ruleset !== 'FAIR' ? '#ffd166' : '#7dffb0');

    this.slots.forEach((view, slot) => {
      const player = snapshot.players.find((p) => p.slot === slot);
      if (!player) {
        view.name.setText('WAITING…');
        view.fighter.setText('等待玩家加入');
        view.ready.setText('—');
        view.ready.setColor('#5b6ea8');
        view.rig?.root.setVisible(false);
        view.frame.setStrokeStyle(2, slot === 0 ? 0x22e6ff : 0xff4bd8, 0.25);
        return;
      }

      view.name.setText(`${player.name}${player.slot === network.slot ? ' (YOU)' : ''}`);
      view.fighter.setText(FIGHTER_LABEL[player.fighter]);
      view.ready.setText(player.ready ? 'READY' : 'NOT READY');
      view.ready.setColor(player.ready ? '#7dffb0' : '#5b6ea8');
      view.frame.setStrokeStyle(2, player.ready ? 0x7dffb0 : slot === 0 ? 0x22e6ff : 0xff4bd8, 0.8);

      if (!view.rig) {
        view.rig = new FighterRig(this, player.fighter, view.root.x - 118, view.root.y + 100, 5);
      }
      view.rig.setFighter(player.fighter);
      view.shownFighter = player.fighter;
      view.rig.root.setVisible(true);
    });

    const me = this.myState();
    const opponent = snapshot.players.find((p) => p.slot !== network.slot);
    if (!opponent) {
      this.hintText.setText(`等待第二名玩家加入房间…（让朋友打开本页点「快速加入」或输入房间码 ${network.room}）`);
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
    this.showNotice(message);
    if (kind === 'left') {
      this.tweens.killTweensOf(this.noticeText);
      this.tweens.add({ targets: this.noticeText, alpha: 0, delay: 2600, duration: 600 });
    }
  };

  private handleStatus = (status: string, detail?: string): void => {
    if (status === 'error' || status === 'closed') {
      if (this.leaving) return;
      this.leaving = true;
      this.scene.start('ConnectScene', { mode: network.mode });
      console.warn('[lobby] connection lost', detail);
    }
  };
}

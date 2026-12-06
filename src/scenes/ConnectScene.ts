import Phaser from 'phaser';
import { DEFAULT_ROOM } from '@shared/balance';
import { COLORS } from '@/utils/textures';
import { network } from '@/systems/NetworkManager';

/**
 * 连接界面：填写 Windows 主机地址、房间号、玩家名。
 * 同一局域网的两台设备填写同一个主机地址与房间号即可配对。
 */
export default class ConnectScene extends Phaser.Scene {
  private statusText!: Phaser.GameObjects.Text;
  private errorText!: Phaser.GameObjects.Text;
  private form?: HTMLFormElement;
  private submitting = false;

  constructor() {
    super('ConnectScene');
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(COLORS.bgDeep);
    this.submitting = false;

    this.add
      .rectangle(width / 2, height, width, 120, COLORS.ground)
      .setOrigin(0.5, 1)
      .setAlpha(0.85);

    this.add
      .text(width / 2, 96, 'NEON CLASH · LAN', {
        fontFamily: 'Courier New, monospace',
        fontSize: '44px',
        fontStyle: 'bold',
        color: '#22e6ff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#22e6ff', 18, true, true);

    this.add
      .text(width / 2, 148, '两台设备需连接同一个局域网，并填写主机运行 LAN 服务器时显示的地址', {
        fontFamily: 'Courier New, monospace',
        fontSize: '16px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5)
      .setAlpha(0.8);

    this.form = this.buildForm();
    this.add.dom(width / 2, height * 0.52, this.form);

    this.statusText = this.add
      .text(width / 2, height * 0.78, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '18px',
        color: '#8ff6ff',
      })
      .setOrigin(0.5);

    this.errorText = this.add
      .text(width / 2, height - 96, '', {
        fontFamily: 'Courier New, monospace',
        fontSize: '16px',
        color: '#ff4bd8',
        align: 'center',
        wordWrap: { width: width - 120 },
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height - 40, 'ENTER 加入房间    ESC 返回主菜单', {
        fontFamily: 'Courier New, monospace',
        fontSize: '15px',
        color: '#5b6ea8',
      })
      .setOrigin(0.5);

    network.on('welcome', this.handleWelcome, this);
    network.on('status', this.handleStatus, this);
    network.on('error', this.handleError, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      network.off('welcome', this.handleWelcome, this);
      network.off('status', this.handleStatus, this);
      network.off('error', this.handleError, this);
    });

    this.input.keyboard?.on('keydown-ESC', () => {
      network.disconnect();
      this.scene.start('MainMenuScene');
    });
  }

  private buildForm(): HTMLFormElement {
    const form = document.createElement('form');
    form.style.cssText = 'display:flex;flex-direction:column;gap:14px;width:460px;font-family:"Courier New",monospace;';

    const defaultName = localStorage.getItem('neon.name') ?? `PLAYER-${Math.floor(Math.random() * 90 + 10)}`;
    const defaultRoom = localStorage.getItem('neon.room') ?? DEFAULT_ROOM;

    const field = (label: string, name: string, value: string, placeholder: string): string => `
      <label style="display:flex;flex-direction:column;gap:6px;color:#8ff6ff;font-size:14px;letter-spacing:1px">
        ${label}
        <input name="${name}" value="${value}" placeholder="${placeholder}" spellcheck="false"
          style="background:#0b1230;border:1px solid #22e6ff55;color:#dff6ff;padding:10px 12px;font-size:17px;
                 font-family:inherit;outline:none;letter-spacing:1px" />
      </label>`;

    form.innerHTML =
      field('服务器地址', 'server', localStorage.getItem('neon.server') ?? networkDefaultUrl(), 'ws://192.168.1.10:8080') +
      field('房间号', 'room', defaultRoom, DEFAULT_ROOM) +
      field('玩家名称', 'name', defaultName, 'PLAYER-01') +
      `<button type="submit"
        style="margin-top:8px;background:#22e6ff;border:none;color:#04121a;font-weight:bold;font-size:19px;
               padding:13px;font-family:inherit;letter-spacing:3px;cursor:pointer">JOIN ROOM</button>`;

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.submit(form);
    });

    // 防止 Phaser 抢走输入框键盘事件
    form.querySelectorAll('input').forEach((input) => {
      input.addEventListener('keydown', (event) => event.stopPropagation());
    });

    return form;
  }

  private submit(form: HTMLFormElement): void {
    if (this.submitting) return;
    const data = new FormData(form);
    const server = String(data.get('server') ?? '').trim();
    const room = String(data.get('room') ?? '').trim().toUpperCase() || DEFAULT_ROOM;
    const name = String(data.get('name') ?? '').trim() || 'PLAYER';

    localStorage.setItem('neon.server', server);
    localStorage.setItem('neon.room', room);
    localStorage.setItem('neon.name', name);

    this.submitting = true;
    this.errorText.setText('');
    this.statusText.setColor('#8ff6ff');
    this.statusText.setText(`正在连接 ${server} …`);
    network.connect(server, room, name);
  }

  private handleWelcome = (): void => {
    this.scene.start('LobbyScene');
  };

  private handleStatus = (status: string, detail?: string): void => {
    if (status === 'connecting') {
      this.statusText.setText('正在连接服务器…');
    } else if (status === 'online') {
      this.statusText.setText('已连接，正在进入房间…');
    } else if (status === 'error' || status === 'closed') {
      this.submitting = false;
      this.statusText.setText('');
      this.errorText.setText(detail ?? '连接失败');
    }
  };

  private handleError = (code: string, message: string): void => {
    this.submitting = false;
    this.errorText.setText(`[${code}] ${message}`);
  };
}

function networkDefaultUrl(): string {
  const host = typeof location !== 'undefined' && location.hostname ? location.hostname : 'localhost';
  return `ws://${host}:8080`;
}

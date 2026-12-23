import Phaser from 'phaser';
import { DEFAULT_ROOM } from '@shared/balance';
import type { MatchMode } from '@shared/protocol';
import { COLORS } from '@/utils/textures';
import { loadProfile, saveProfile } from '@/systems/ExplorationStore';
import { resetFullMatchSession } from '@/systems/FullMatchStore';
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
  private mode: MatchMode = 'CLASH';

  constructor() {
    super('ConnectScene');
  }

  init(data: { mode?: MatchMode }): void {
    this.mode = data.mode === 'FULL' ? 'FULL' : 'CLASH';
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(COLORS.bgDeep);
    this.submitting = false;
    const isFull = this.mode === 'FULL';

    this.add
      .rectangle(width / 2, height, width, 120, COLORS.ground)
      .setOrigin(0.5, 1)
      .setAlpha(0.85);

    this.add
      .text(width / 2, 96, isFull ? 'FULL MATCH · LAN' : 'NEON CLASH · LAN', {
        fontFamily: 'Courier New, monospace',
        fontSize: '44px',
        fontStyle: 'bold',
        color: '#22e6ff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#22e6ff', 18, true, true);

    this.add
      .text(
        width / 2,
        148,
        isFull
          ? '完整比赛：各自完成探索 → 赛前成长准备 → 1V1 对战 → 综合结算（永久成长与比赛奖励分开存储）'
          : '两台设备需连接同一个局域网，并填写主机运行 LAN 服务器时显示的地址',
        {
          fontFamily: 'Courier New, monospace',
          fontSize: '16px',
          color: '#8ff6ff',
        },
      )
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

    this.input.keyboard?.on('keydown-ESC', this.leaveToMenu);
  }

  private buildForm(): HTMLFormElement {
    const form = document.createElement('form');
    form.style.cssText = 'display:flex;flex-direction:column;gap:14px;width:460px;font-family:"Courier New",monospace;';

    const defaultName = readStorage('neon.name') ?? `PLAYER-${Math.floor(Math.random() * 90 + 10)}`;
    const defaultRoom = readStorage('neon.room') ?? DEFAULT_ROOM;
    const defaultServer = readStorage('neon.server') ?? networkDefaultUrl();

    const field = (label: string, name: string, value: string, placeholder: string): string => `
      <label style="display:flex;flex-direction:column;gap:6px;color:#8ff6ff;font-size:14px;letter-spacing:1px">
        ${label}
        <input name="${name}" value="${escapeAttribute(value)}" placeholder="${escapeAttribute(placeholder)}" spellcheck="false"
          style="background:#0b1230;border:1px solid #22e6ff55;color:#dff6ff;padding:10px 12px;font-size:17px;
                 font-family:inherit;outline:none;letter-spacing:1px" />
      </label>`;

    form.innerHTML =
      field('服务器地址', 'server', defaultServer, 'ws://192.168.1.10:8080') +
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
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          this.leaveToMenu();
        }
        event.stopPropagation();
      });
    });

    return form;
  }

  private submit(form: HTMLFormElement): void {
    if (this.submitting) return;
    const data = new FormData(form);
    const server = String(data.get('server') ?? '').trim();
    const room = String(data.get('room') ?? '').trim().toUpperCase() || DEFAULT_ROOM;
    const name = String(data.get('name') ?? '').trim() || 'PLAYER';

    writeStorage('neon.server', server);
    writeStorage('neon.room', room);
    writeStorage('neon.name', name);

    // 同一个玩家名对应同一份永久成长档案（晶块库存与升级等级）
    const profile = loadProfile(name);
    saveProfile(profile);
    // FULL MATCH 每次进入连接都开始一场新的比赛，比赛奖励不写入永久档案
    if (this.mode === 'FULL') resetFullMatchSession();

    this.submitting = true;
    this.errorText.setText('');
    this.statusText.setColor('#8ff6ff');
    this.statusText.setText(`正在连接 ${server} …`);
    network.connect(server, room, name, profile.upgrades, this.mode);
  }

  private handleWelcome = (): void => {
    // 以服务器确认的房间模式为准（第一名玩家决定房间模式）
    this.scene.start(network.mode === 'FULL' ? 'FullMatchScene' : 'LobbyScene');
  };

  private leaveToMenu = (): void => {
    network.disconnect();
    this.scene.start('MainMenuScene');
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

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 隐私模式下仍允许本次连接。
  }
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

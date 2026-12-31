import Phaser from 'phaser';
import type { MatchMode, RoomSummary } from '@shared/protocol';
import { ART } from '@/config/art.config';
import { audio } from '@/systems/AudioManager';
import { resetFullMatchSession } from '@/systems/FullMatchStore';
import { NetworkManager, network } from '@/systems/NetworkManager';
import { MONO_FONT, drawChamferPanel, textStyle } from '@/ui/UiTheme';

type Step = 'menu' | 'code';
type ActionId = 'quick' | 'create' | 'code' | 'back';
type JoinIntent = 'quick' | 'create' | 'code' | 'list';

interface MenuActionView {
  id: ActionId;
  accent: number;
  title: Phaser.GameObjects.Text;
  sub: Phaser.GameObjects.Text;
  redraw: (active: boolean) => void;
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const NAME_KEY = 'neon.name';

function normalizeRoomCode(value: string | null | undefined): string {
  return (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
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
    // 隐私模式下仍允许本次游戏。
  }
}

/**
 * 画布内的局域网房间入口（不再使用 DOM 表单，也不需要填写服务器地址）：
 *  - 默认连接与页面同源的服务器 / Vite 代理
 *  - 快速加入：自动进入等待中的房间，没有就立即创建
 *  - 创建房间 / 房间列表点击加入 / 输入房间码加入
 */
export default class ConnectScene extends Phaser.Scene {
  private mode: MatchMode = 'CLASH';
  private step: Step = 'menu';
  private cursor = 0;
  private serverUrl = '';
  private playerName = '';
  private rooms: RoomSummary[] = [];
  private inviteCode = '';
  private codeInput = '';
  private submitting = false;
  private quickJoining = false;
  private joinIntent: JoinIntent = 'quick';
  private joinCode = '';
  private quickRetries = 0;
  private alive = true;
  private serverReachable = false;

  private actions: MenuActionView[] = [];
  private pollEvent: Phaser.Time.TimerEvent | null = null;
  private errorText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private nameText!: Phaser.GameObjects.Text;
  private serverText!: Phaser.GameObjects.Text;
  private serverAddrText!: Phaser.GameObjects.Text;
  private listStatusText!: Phaser.GameObjects.Text;
  private roomListRoot!: Phaser.GameObjects.Container;
  private codePanel!: Phaser.GameObjects.Container;
  private codeBox!: Phaser.GameObjects.Rectangle;
  private codeText!: Phaser.GameObjects.Text;

  constructor() {
    super('ConnectScene');
  }

  init(data: { mode?: MatchMode; invite?: string }): void {
    const params = new URLSearchParams(location.search);
    this.mode = data.mode === 'FULL' ? 'FULL' : data.mode === 'CLASH' ? 'CLASH' : params.get('mode') === 'FULL' ? 'FULL' : 'CLASH';
    this.inviteCode = normalizeRoomCode(data.invite ?? params.get('room'));
  }

  create(): void {
    this.alive = true;
    this.step = 'menu';
    this.cursor = 0;
    this.submitting = false;
    this.quickJoining = false;
    this.quickRetries = 0;
    this.rooms = [];
    this.actions = [];
    this.codeInput = '';
    this.serverReachable = false;
    this.serverUrl = NetworkManager.defaultUrl();
    this.playerName = this.loadName();

    network.disconnect();
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(ART.spaceBlack);
    this.buildBackground(width, height);
    this.buildHeader(width);
    this.buildActions();
    this.buildCodePanel();
    this.buildRoomPanel(width);

    this.errorText = this.add
      .text(width / 2, 650, '', { ...textStyle(13.5, '#FF8FA3'), align: 'center', wordWrap: { width: 1150 } })
      .setOrigin(0.5);
    this.hintText = this.add.text(width / 2, 684, '', textStyle(12.5, '#6E839A')).setOrigin(0.5);

    network.on('welcome', this.handleWelcome, this);
    network.on('status', this.handleStatus, this);
    network.on('error', this.handleError, this);

    this.input.keyboard?.on('keydown', this.handleKey);
    this.input.once('pointerdown', () => audio.unlock());
    this.input.keyboard?.once('keydown', () => audio.unlock());

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.alive = false;
      this.pollEvent?.remove(false);
      this.pollEvent = null;
      network.off('welcome', this.handleWelcome, this);
      network.off('status', this.handleStatus, this);
      network.off('error', this.handleError, this);
      this.input.keyboard?.off('keydown', this.handleKey);
    });

    this.render();
    void this.refreshRooms();
    this.pollEvent = this.time.addEvent({
      delay: 2500,
      loop: true,
      callback: () => {
        if (this.alive) void this.refreshRooms();
      },
    });
  }

  private buildBackground(width: number, height: number): void {
    const g = this.add.graphics();
    g.fillGradientStyle(0x0e1723, 0x0b121c, 0x101d2e, 0x0b121c, 1);
    g.fillRect(0, 0, width, height);
    g.lineStyle(1, ART.deepNavy, 0.58);
    for (let x = 0; x < width; x += 64) g.lineBetween(x, 0, x, height);
    for (let y = 0; y < height; y += 64) g.lineBetween(0, y, width, y);
    g.fillStyle(0x162230, 1);
    g.fillRect(0, 0, width, 18);
    g.fillRect(0, height - 14, width, 14);
    g.fillStyle(this.mode === 'FULL' ? ART.titanPurple : ART.voltCyan, 0.6);
    g.fillRect(64, 102, 64, 3);
  }

  private buildHeader(width: number): void {
    this.add
      .text(64, 44, `LAN  ·  2-PLAYER  ·  ${this.mode === 'FULL' ? 'FULL MATCH' : 'NEON CLASH'}`, {
        ...textStyle(11.5, '#65C9E8'),
        letterSpacing: 2.5,
      })
      .setOrigin(0, 0.5);
    this.add
      .text(64, 74, '加入房间', { ...textStyle(40, '#F4F7FF', true), letterSpacing: 4 })
      .setOrigin(0, 0.5);
    this.add
      .text(
        64,
        126,
        this.mode === 'FULL'
          ? '两名玩家各自探索并即时选择本场强化，整备后进入 1V1 对战；无永久角色养成。'
          : '同一 Wi-Fi 下两台设备即可配对：快速加入会自动进入等待中的房间，也可以创建或输入房间码。',
        textStyle(13.5, '#AEBBCB'),
      )
      .setOrigin(0, 0.5);

    // 右上：服务器状态（地址自动取自页面来源）
    const serverBg = this.add.graphics();
    drawChamferPanel(serverBg, width - 344, 36, 280, 66, { cut: 10, alpha: 0.82, borderAlpha: 0.55 });
    this.add
      .text(width - 328, 52, 'LAN SERVER', { ...textStyle(10.5, '#6E839A'), letterSpacing: 1.5 })
      .setOrigin(0, 0.5);
    this.serverAddrText = this.add
      .text(width - 80, 52, '', { ...textStyle(10.5, '#6E839A'), fontFamily: MONO_FONT })
      .setOrigin(1, 0.5);
    this.serverText = this.add.text(width - 328, 79, '', textStyle(14, '#F5C451', true)).setOrigin(0, 0.5);

    // 玩家名（自动生成并记忆，可一键随机）
    this.nameText = this.add.text(64, 158, '', textStyle(13.5, '#C6D2DF')).setOrigin(0, 0.5);
    const rename = this.add
      .text(300, 158, '[ 随机昵称 ]', textStyle(12, '#65C9E8'))
      .setOrigin(0, 0.5)
      .setInteractive({ useHandCursor: true });
    rename.on('pointerover', () => rename.setColor('#F4F7FF'));
    rename.on('pointerout', () => rename.setColor('#65C9E8'));
    rename.on('pointerdown', () => {
      audio.unlock();
      this.rollName();
    });
  }

  private buildActions(): void {
    const top = 190;
    const widths = 424;
    const defs: Array<{ id: ActionId; h: number; title: string; sub: string; accent: number }> = [
      {
        id: 'quick',
        h: 86,
        title: '[ 1 ]  快速加入',
        sub: this.inviteCode ? `加入邀请房间 ${this.inviteCode}` : '自动进入等待中的房间；没有就立即创建',
        accent: ART.voltCyan,
      },
      { id: 'create', h: 66, title: '[ 2 ]  创建房间', sub: '生成房间码并等候朋友加入', accent: ART.voltCyan },
      { id: 'code', h: 66, title: '[ 3 ]  输入房间号', sub: '输入朋友分享的 4~8 位房间码', accent: ART.titanPurple },
      { id: 'back', h: 44, title: '[ ESC ]  返回主菜单', sub: '', accent: ART.steelBlueGray },
    ];
    let y = top;
    defs.forEach((def, index) => {
      const root = this.add.container(64, y).setDepth(2);
      const bg = this.add.graphics();
      const titleY = def.sub ? def.h * 0.36 : def.h * 0.5;
      const title = this.add.text(22, titleY, def.title, textStyle(def.h < 50 ? 15 : 22, '#F4F7FF', true)).setOrigin(0, 0.5);
      const sub = this.add.text(22, def.h * 0.68, def.sub, textStyle(12.5, '#8FA8C8')).setOrigin(0, 0.5);
      const hit = this.add
        .rectangle(widths / 2, def.h / 2, widths, def.h, 0xffffff, 0)
        .setInteractive({ useHandCursor: true });
      const redraw = (active: boolean) => {
        bg.clear();
        drawChamferPanel(bg, 0, 0, widths, def.h, {
          cut: def.h < 50 ? 8 : 12,
          fill: active ? ART.deepNavy : ART.spaceBlack,
          alpha: active ? 0.98 : 0.78,
          accent: active ? def.accent : undefined,
          borderAlpha: active ? 0.95 : 0.48,
        });
      };
      hit.on('pointerover', () => {
        if (this.step !== 'menu' || this.submitting || this.cursor === index) return;
        this.cursor = index;
        audio.uiMove();
        this.renderActions();
      });
      hit.on('pointerdown', () => {
        if (this.submitting) return;
        audio.unlock();
        if (this.step === 'code') {
          this.step = 'menu';
          this.codeInput = '';
        }
        this.cursor = index;
        audio.uiSelect();
        this.activateAction();
      });
      root.add([bg, title, sub, hit]);
      this.actions.push({ id: def.id, accent: def.accent, title, sub, redraw });
      y += def.h + 10;
    });
  }

  private buildCodePanel(): void {
    const bg = this.add.graphics();
    drawChamferPanel(bg, 0, 0, 424, 108, { cut: 10, alpha: 0.86, accent: ART.titanPurple, borderAlpha: 0.55 });
    const label = this.add
      .text(22, 22, '输入房间号（字母 / 数字，最多 8 位）', textStyle(12, '#AEBBCB'))
      .setOrigin(0, 0.5);
    this.codeBox = this.add
      .rectangle(22, 42, 380, 48, 0x0b1626, 0.95)
      .setOrigin(0, 0)
      .setStrokeStyle(2, ART.voltCyan, 0.8);
    this.codeText = this.add
      .text(212, 66, '', { ...textStyle(23, '#F4F7FF', true), fontFamily: MONO_FONT })
      .setOrigin(0.5);
    this.codePanel = this.add.container(64, 504, [bg, label, this.codeBox, this.codeText]).setDepth(2).setVisible(false);
  }

  private buildRoomPanel(width: number): void {
    const bg = this.add.graphics();
    drawChamferPanel(bg, 520, 170, width - 520 - 64, 474, { cut: 14, alpha: 0.82, borderAlpha: 0.55 });
    bg.lineStyle(1, ART.steelBlueGray, 0.28);
    bg.lineBetween(544, 226, width - 88, 226);
    this.add
      .text(544, 198, '', textStyle(15, '#F4F7FF', true))
      .setOrigin(0, 0.5)
      .setName('room-panel-title');
    // 标题在 render 中根据模式刷新
    const title = this.children.getByName('room-panel-title') as Phaser.GameObjects.Text;
    title.setText(`等待中的房间  ·  ${this.mode === 'FULL' ? 'FULL MATCH' : 'NEON CLASH'}`);
    this.listStatusText = this.add
      .text(width - 88, 198, '', textStyle(11.5, '#6E839A'))
      .setOrigin(1, 0.5);
    this.roomListRoot = this.add.container(0, 0).setDepth(1);
  }

  private loadName(): string {
    const saved = readStorage(NAME_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 16);
    const generated = `PLAYER-${Math.floor(Math.random() * 90 + 10)}`;
    writeStorage(NAME_KEY, generated);
    return generated;
  }

  private rollName(): void {
    if (this.submitting) return;
    const next = `PLAYER-${Math.floor(Math.random() * 90 + 10)}`;
    this.playerName = next === this.playerName ? `PLAYER-${Math.floor(Math.random() * 90 + 10)}` : next;
    writeStorage(NAME_KEY, this.playerName);
    audio.uiMove();
    this.renderActions();
  }

  private async refreshRooms(): Promise<void> {
    if (!this.alive) return;
    try {
      const rooms = await network.listRooms(this.serverUrl);
      if (!this.alive) return;
      this.rooms = rooms;
      this.serverReachable = true;
      this.render();
    } catch {
      if (!this.alive) return;
      this.serverReachable = false;
      this.render();
    }
  }

  private render(): void {
    this.serverAddrText.setText(this.serverUrl.replace(/^wss?:\/\//, '').replace(/\/ws$/, ''));
    if (this.serverReachable) {
      this.serverText.setText('● 服务器已连接').setColor('#65E6A5');
      this.listStatusText.setText('自动刷新中').setColor('#6E839A');
    } else {
      this.serverText.setText('○ 未检测到服务器').setColor('#F5C451');
      this.listStatusText.setText('等待主机启动服务').setColor('#F5C451');
    }
    this.nameText.setText(`玩家  ${this.playerName}`);

    const quickSub = this.actions[0]?.sub;
    if (quickSub) {
      if (this.inviteCode) quickSub.setText(`加入朋友邀请的房间 ${this.inviteCode}`);
      else if (!this.serverReachable) quickSub.setText('尚未检测到服务器；点击仍会尝试连接本机');
      else quickSub.setText('自动进入等待中的房间；没有就立即创建');
    }

    this.codePanel.setVisible(this.step === 'code');
    if (this.step === 'code') {
      this.codeText.setText(this.codeInput.length > 0 ? this.codeInput.split('').join(' ') : '输入房间码…');
      this.codeText.setColor(this.codeInput.length > 0 ? '#F4F7FF' : '#6E839A');
      this.codeBox.setStrokeStyle(2, ART.voltCyan, 0.95);
      this.hintText.setText('输入房间码    ENTER 加入    BACKSPACE 删除    ESC 取消');
    } else {
      this.hintText.setText('↑ ↓ 选择    1 快速加入    2 创建房间    3 输入房间码    ENTER 确认    ESC 返回主菜单');
    }

    this.renderActions();
    this.renderRoomList();
  }

  private renderActions(): void {
    this.actions.forEach((action, index) => {
      const active = index === this.cursor && !this.submitting;
      action.redraw(active);
      action.title.setColor(active ? '#FFFFFF' : this.submitting ? '#6E839A' : '#B6C2D0');
      action.sub.setColor(active ? '#C6D2DF' : '#7E93AB');
    });
  }

  private renderRoomList(): void {
    this.roomListRoot.removeAll(true);
    if (!this.serverReachable) {
      const line1 = this.add
        .text(868, 380, '未检测到局域网服务器', textStyle(22, '#F4F7FF', true))
        .setOrigin(0.5);
      const line2 = this.add
        .text(
          868,
          422,
          '请让主机运行  npm run host  （或 npm run dev:all）\n然后用服务器打印的  http://主机IP:8080  在浏览器打开本页。',
          { ...textStyle(14, '#AEBBCB'), align: 'center', lineSpacing: 8 },
        )
        .setOrigin(0.5);
      const line3 = this.add
        .text(868, 480, `当前连接地址：${this.serverUrl}`, { ...textStyle(11.5, '#6E839A'), fontFamily: MONO_FONT })
        .setOrigin(0.5);
      this.roomListRoot.add([line1, line2, line3]);
      return;
    }

    const visible = this.rooms
      .filter((room) => room.mode === this.mode)
      .sort((a, b) => Number(b.joinable && b.phase === 'LOBBY') - Number(a.joinable && a.phase === 'LOBBY') || a.code.localeCompare(b.code));

    if (visible.length === 0) {
      const line1 = this.add.text(868, 382, '当前没有等待中的房间', textStyle(22, '#F4F7FF', true)).setOrigin(0.5);
      const line2 = this.add
        .text(
          868,
          424,
          '点击左侧「快速加入」会立即创建一个新房间，\n朋友打开本页再点「快速加入」就能自动进入。',
          { ...textStyle(14, '#AEBBCB'), align: 'center', lineSpacing: 8 },
        )
        .setOrigin(0.5);
      this.roomListRoot.add([line1, line2]);
      return;
    }

    visible.slice(0, 5).forEach((room, index) => {
      const y = 236 + index * 70;
      const joinable = room.joinable && room.phase === 'LOBBY' && !this.submitting;
      const row = this.add.container(544, y);
      const bg = this.add
        .rectangle(0, 0, 648, 62, joinable ? 0x0f1d2f : 0x0b111b, 0.96)
        .setOrigin(0, 0)
        .setStrokeStyle(1, joinable ? ART.voltCyan : 0x334357, joinable ? 0.55 : 0.35);
      const codeText = this.add
        .text(20, 31, room.code, { ...textStyle(22, joinable ? '#F4F7FF' : '#6E839A', true), fontFamily: MONO_FONT })
        .setOrigin(0, 0.5);
      const count = this.add
        .text(178, 31, `${room.players} / ${room.maxPlayers}`, { ...textStyle(13.5, '#C6D2DF'), fontFamily: MONO_FONT })
        .setOrigin(0, 0.5);
      const names = this.add
        .text(
          278,
          31,
          room.slots.map((s) => s.name).join(' · ') || '等待加入',
          textStyle(12.5, '#8FA8C8'),
        )
        .setOrigin(0, 0.5);
      const status = !room.joinable
        ? room.phase === 'LOBBY'
          ? '已满'
          : '对战中'
        : room.phase === 'LOBBY'
          ? '等待加入'
          : '暂不可加入';
      const phaseText = this.add
        .text(536, 31, status, textStyle(12.5, joinable ? '#65E6A5' : '#8FA8C8'))
        .setOrigin(1, 0.5);
      const joinText = this.add
        .text(630, 31, joinable ? '点击加入 ›' : '—', textStyle(12.5, joinable ? '#65C9E8' : '#53657A', true))
        .setOrigin(1, 0.5);
      if (joinable) {
        bg.setInteractive({ useHandCursor: true });
        bg.on('pointerover', () => {
          bg.setFillStyle(0x14293f, 0.98).setStrokeStyle(2, ART.voltCyan, 0.95);
          joinText.setColor('#F4F7FF');
        });
        bg.on('pointerout', () => {
          bg.setFillStyle(0x0f1d2f, 0.96).setStrokeStyle(1, ART.voltCyan, 0.55);
          joinText.setColor('#65C9E8');
        });
        bg.on('pointerdown', () => {
          audio.unlock();
          audio.uiSelect();
          this.joinRoom(room.code, 'quick');
        });
      }
      row.add([bg, codeText, count, names, phaseText, joinText]);
      this.roomListRoot.add(row);
    });

    const footer = this.add
      .text(868, 612, '点击等待中的房间可直接加入  ·  列表每 2.5 秒自动刷新', textStyle(11.5, '#6E839A'))
      .setOrigin(0.5);
    this.roomListRoot.add(footer);
  }

  private handleKey = (event: KeyboardEvent): void => {
    if (!this.alive) return;
    if (this.step === 'code') {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.step = 'menu';
        this.codeInput = '';
        this.render();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!event.repeat && !this.submitting) this.submitCodeInput();
        return;
      }
      if (event.key === 'Backspace') {
        event.preventDefault();
        this.codeInput = this.codeInput.slice(0, -1);
        this.render();
        return;
      }
      if (/^[a-zA-Z0-9]$/.test(event.key)) {
        event.preventDefault();
        if (!this.submitting && this.codeInput.length < 8) {
          this.codeInput += event.key.toUpperCase();
          audio.uiMove();
          this.render();
        }
      }
      return;
    }

    if (this.submitting) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.moveCursor(-1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.moveCursor(1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) {
        audio.unlock();
        audio.uiSelect();
        this.activateAction();
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.leaveToMenu();
    } else if (event.key === '1') {
      event.preventDefault();
      this.cursor = 0;
      audio.uiSelect();
      this.activateAction();
    } else if (event.key === '2') {
      event.preventDefault();
      this.cursor = 1;
      audio.uiSelect();
      this.activateAction();
    } else if (event.key === '3') {
      event.preventDefault();
      this.cursor = 2;
      audio.uiSelect();
      this.activateAction();
    }
  };

  private moveCursor(delta: number): void {
    this.cursor = Phaser.Math.Wrap(this.cursor + delta, 0, this.actions.length);
    audio.uiMove();
    this.renderActions();
  }

  private activateAction(): void {
    const id = this.actions[this.cursor]?.id;
    if (!id || this.submitting) return;
    if (id === 'quick') {
      this.quickRetries = 0;
      this.quickJoin();
    } else if (id === 'create') {
      this.createRoom();
    } else if (id === 'code') {
      this.step = 'code';
      this.codeInput = this.inviteCode.length <= 8 ? this.inviteCode : '';
      this.errorText.setText('');
      this.render();
    } else {
      this.leaveToMenu();
    }
  }

  private async quickJoin(): Promise<void> {
    if (this.submitting || this.quickJoining) return;
    if (this.inviteCode) {
      this.joinRoom(this.inviteCode, 'code');
      return;
    }
    this.quickJoining = true;
    // 快速加入不能依赖 2.5 秒轮询缓存，否则同时点击的两名玩家会彼此看不到并创建两个房间。
    await this.refreshRooms();
    if (!this.alive) {
      this.quickJoining = false;
      return;
    }
    const open = this.rooms.find((room) => room.mode === this.mode && room.joinable && room.phase === 'LOBBY');
    if (open) {
      this.quickJoining = false;
      this.joinRoom(open.code, 'quick');
      return;
    }
    // 没有现成房间时，同时加入的玩家都先尝试同一个快速匹配房间，避免随机房码竞态。
    const quickCode = this.mode === 'FULL' ? 'QUICKF' : 'QUICKC';
    const matchingRoom = this.rooms.find((room) => room.code === quickCode);
    this.quickJoining = false;
    this.joinRoom(matchingRoom ? this.generateRoomCode() : quickCode, 'quick');
  }

  private createRoom(): void {
    if (this.submitting) return;
    this.joinRoom(this.generateRoomCode(), 'create');
  }

  private submitCodeInput(): void {
    const code = normalizeRoomCode(this.codeInput);
    if (code.length < 2) {
      this.errorText.setText('请输入至少 2 位房间号').setColor('#FF8FA3');
      audio.error();
      return;
    }
    this.joinRoom(code, 'code');
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      let code = '';
      for (let i = 0; i < 4; i += 1) {
        code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
      }
      if (!this.rooms.some((room) => room.code === code)) return code;
    }
    return `R${Math.floor(Math.random() * 90 + 10)}`;
  }

  private joinRoom(rawCode: string, intent: JoinIntent): void {
    if (this.submitting) return;
    const code = normalizeRoomCode(rawCode);
    if (code.length < 2) {
      this.errorText.setText('房间码无效，请重新输入').setColor('#FF8FA3');
      audio.error();
      return;
    }
    this.submitting = true;
    this.joinIntent = intent;
    this.joinCode = code;
    this.errorText.setText(`正在加入房间 ${code}…`).setColor('#8FF6FF');
    this.renderActions();
    if (this.mode === 'FULL') resetFullMatchSession();
    network.connect(this.serverUrl, code, this.playerName, this.mode);
  }

  private handleWelcome = (): void => {
    if (!this.alive) return;
    this.submitting = false;
    this.quickRetries = 0;
    audio.success();
    this.scene.start(network.mode === 'FULL' ? 'FullMatchScene' : 'LobbyScene');
  };

  private handleStatus = (status: string, detail?: string): void => {
    if (!this.alive) return;
    if (status === 'connecting') {
      this.errorText.setText(`正在连接房间 ${this.joinCode}…`).setColor('#8FF6FF');
    } else if (status === 'online') {
      this.errorText.setText('已连接，正在进入房间…').setColor('#8FF6FF');
    } else if (status === 'error' || status === 'closed') {
      if (!this.submitting) return;
      this.submitting = false;
      this.errorText.setText(detail ?? '连接已断开').setColor('#FF8FA3');
      this.renderActions();
    }
  };

  private handleError = (code: string, message: string): void => {
    if (!this.alive) return;
    this.submitting = false;
    this.errorText.setText(`[${code}] ${message}`).setColor('#FF8FA3');
    if (code === 'ROOM_FULL' && this.joinIntent === 'quick' && this.quickRetries < 2) {
      this.quickRetries += 1;
      this.errorText.setText('房间刚好满了，正在寻找其他房间…').setColor('#F5C451');
      this.time.delayedCall(260, () => {
        if (!this.alive) return;
        if (!this.submitting) void this.quickJoin();
      });
    }
    this.renderActions();
  };

  private leaveToMenu(): void {
    if (!this.alive) return;
    this.alive = false;
    network.disconnect();
    this.scene.start('MainMenuScene');
  }
}

import Phaser from 'phaser';
import {
  PROTOCOL_VERSION,
  type ClientMessage,
  type ExplorationReport,
  type GamePhase,
  type HitInfo,
  type MatchMode,
  type PlayerInput,
  type PlayerSnapshot,
  type ServerMessage,
  type Slot,
  type Snapshot,
} from '@shared/protocol';
import { DEFAULT_ROOM, DEFAULT_SERVER_PORT } from '@shared/balance';
import { emptyLevels, sanitizeLevels, type RuleSet, type UpgradeLevels } from '@shared/progression';

export type NetworkStatus = 'idle' | 'connecting' | 'online' | 'closed' | 'error';

interface NetworkEvents {
  status: (status: NetworkStatus, detail?: string) => void;
  welcome: (data: { playerId: string; slot: Slot; room: string }) => void;
  snapshot: (snapshot: Snapshot) => void;
  hit: (hit: HitInfo) => void;
  notice: (kind: string, message: string) => void;
  error: (code: string, message: string) => void;
}

/**
 * 与局域网权威服务器的连接管理。
 * 事件：status / welcome / snapshot / notice / error
 */
export class NetworkManager {
  readonly events = new Phaser.Events.EventEmitter();

  status: NetworkStatus = 'idle';
  playerId = '';
  slot: Slot = 0;
  room = DEFAULT_ROOM;
  /** 本局连接使用的玩家名（用于读取对应的永久成长档案） */
  playerName = 'PLAYER';
  /** 房间模式：CLASH 为直接对战；FULL 为探索 + 准备 + 对战完整比赛 */
  mode: MatchMode = 'CLASH';
  latest: Snapshot | null = null;
  ping = 0;
  /** 本次连接上报的永久成长等级（服务器会再做一次数值验证） */
  levels: UpgradeLevels = emptyLevels();

  private ws: WebSocket | null = null;
  private seq = 0;
  private pingTimer: number | null = null;

  on<K extends keyof NetworkEvents>(event: K, fn: NetworkEvents[K], ctx?: unknown): this {
    this.events.on(event, fn as unknown as (...args: unknown[]) => void, ctx);
    return this;
  }

  off<K extends keyof NetworkEvents>(event: K, fn: NetworkEvents[K], ctx?: unknown): this {
    this.events.off(event, fn as unknown as (...args: unknown[]) => void, ctx);
    return this;
  }

  /** 根据当前页面地址推断默认 WS 地址（Windows 主机 -> 局域网设备） */
  static defaultUrl(): string {
    const host = typeof location !== 'undefined' && location.hostname ? location.hostname : 'localhost';
    return `ws://${host}:${DEFAULT_SERVER_PORT}`;
  }

  connect(url: string, room: string, name: string, levels?: UpgradeLevels, mode: MatchMode = 'CLASH'): void {
    this.disconnect();
    this.setStatus('connecting');
    this.levels = levels ? sanitizeLevels(levels) : emptyLevels();
    this.playerName = name;
    this.mode = mode === 'FULL' ? 'FULL' : 'CLASH';

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (err) {
      this.setStatus('error', err instanceof Error ? err.message : '地址无效');
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.room = (room || DEFAULT_ROOM).toUpperCase().slice(0, 12);
      this.send({
        t: 'join',
        room: this.room,
        name,
        version: PROTOCOL_VERSION,
        levels: this.levels,
        mode: this.mode,
      });
    };

    ws.onmessage = (ev) => this.handleMessage(ev.data as string);

    ws.onerror = () => {
      this.setStatus('error', '无法连接到服务器，请检查主机 IP / 端口 / 防火墙');
    };

    ws.onclose = () => {
      if (this.status !== 'error') this.setStatus('closed', '连接已断开');
      this.stopPing();
    };
  }

  disconnect(): void {
    this.stopPing();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.latest = null;
    this.playerId = '';
    this.setStatus('idle');
  }

  get connected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  get phase(): GamePhase {
    return this.latest?.phase ?? 'LOBBY';
  }

  /** 当前房间的竞技规则（成长 / 公平） */
  get ruleset(): RuleSet {
    return this.latest?.ruleset ?? 'GROWTH';
  }

  me(): PlayerSnapshot | undefined {
    if (!this.latest || !this.playerId) return undefined;
    return this.latest.players.find((p) => p.id === this.playerId);
  }

  opponent(): PlayerSnapshot | undefined {
    if (!this.latest) return undefined;
    return this.latest.players.find((p) => p.id !== this.playerId);
  }

  sendInput(input: PlayerInput): void {
    if (this.phase !== 'COMBAT' && this.phase !== 'COUNTDOWN') return;
    this.send({ t: 'input', seq: ++this.seq, input });
  }

  sendReady(ready: boolean): void {
    this.send({ t: 'ready', ready });
  }

  sendSelect(fighter: 'VOLT' | 'TITAN'): void {
    this.send({ t: 'select', fighter });
  }

  sendRuleset(mode: RuleSet): void {
    this.send({ t: 'ruleset', mode });
  }

  /** FULL MATCH：上报本场探索结果 */
  sendExplore(report: ExplorationReport): void {
    this.send({ t: 'explore', report });
  }

  /** FULL MATCH：上报本场临时强化等级 */
  sendTemp(levels: UpgradeLevels): void {
    this.send({ t: 'temp', levels });
  }

  /** 结算界面返回角色选择 / 重新准备 */
  sendReset(): void {
    this.send({ t: 'reset' });
  }

  private send(msg: ClientMessage): void {
    if (!this.connected || !this.ws) return;
    this.ws.send(JSON.stringify(msg));
  }

  private handleMessage(raw: string): void {
    let msg: ServerMessage;
    try {
      msg = JSON.parse(raw) as ServerMessage;
    } catch {
      return;
    }

    switch (msg.t) {
      case 'welcome':
        this.playerId = msg.playerId;
        this.slot = msg.slot;
        this.room = msg.room;
        this.mode = msg.mode === 'FULL' ? 'FULL' : 'CLASH';
        this.setStatus('online');
        this.events.emit('welcome', { playerId: msg.playerId, slot: msg.slot, room: msg.room });
        this.startPing();
        break;
      case 'snapshot': {
        this.latest = msg;
        const me = msg.players.find((p) => p.id === this.playerId);
        if (me) me.ping = this.ping;
        this.events.emit('snapshot', msg);
        break;
      }
      case 'hit':
        this.events.emit('hit', msg.hit);
        break;
      case 'pong': {
        this.ping = Date.now() - msg.clientTime;
        break;
      }
      case 'notice':
        this.events.emit('notice', msg.kind, msg.message);
        break;
      case 'error':
        this.setStatus('error', msg.message);
        this.events.emit('error', msg.code, msg.message);
        break;
      default:
        break;
    }
  }

  private setStatus(status: NetworkStatus, detail?: string): void {
    this.status = status;
    this.events.emit('status', status, detail);
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = window.setInterval(() => {
      this.send({ t: 'ping', clientTime: Date.now() });
    }, 1000);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}

/** 全局单例：场景之间共享同一条连接 */
export const network = new NetworkManager();

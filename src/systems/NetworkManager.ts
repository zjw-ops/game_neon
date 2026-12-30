import type { ArenaId } from '@shared/arenas';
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
  type RoomSummary,
  type ServerMessage,
  type Slot,
  type Snapshot,
} from '@shared/protocol';
import { DEFAULT_ROOM, DEFAULT_SERVER_PORT } from '@shared/balance';
import { emptyLevels, type RuleSet, type UpgradeLevels } from '@shared/progression';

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
  /** 本局连接使用的玩家名 */
  playerName = 'PLAYER';
  /** 房间模式：CLASH 为直接对战；FULL 为探索 + 对战完整比赛 */
  mode: MatchMode = 'CLASH';
  latest: Snapshot | null = null;
  ping = 0;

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

  /**
   * 默认与打开页面的服务器同源连接（生产由 LAN 服务器托管页面，开发由 Vite 代理 /ws）。
   * 也支持通过 ?server=ws://... 手动覆盖。
   */
  static defaultUrl(): string {
    if (typeof location === 'undefined' || !location.host) {
      return `ws://localhost:${DEFAULT_SERVER_PORT}/ws`;
    }
    const override = new URLSearchParams(location.search).get('server');
    if (override) return override;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}/ws`;
  }

  /** 由 WebSocket 地址推导 HTTP 地址，用于读取 /health 房间列表。 */
  static healthUrl(wsUrl: string, pageHref?: string): string {
    try {
      const base = pageHref ?? (typeof location !== 'undefined' ? location.href : 'http://localhost/');
      const url = new URL(wsUrl, base);
      const proto = url.protocol === 'wss:' ? 'https:' : 'http:';
      return `${proto}//${url.host}/health`;
    } catch {
      return '/health';
    }
  }

  /** 读取当前服务器的房间摘要（仅用于画布房间列表，不参与对局协议）。 */
  async listRooms(wsUrl = NetworkManager.defaultUrl()): Promise<RoomSummary[]> {
    const res = await fetch(NetworkManager.healthUrl(wsUrl), { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { rooms?: RoomSummary[] };
    return Array.isArray(data.rooms) ? data.rooms : [];
  }

  connect(url: string, room: string, name: string, mode: MatchMode = 'CLASH'): void {
    this.disconnect();
    this.setStatus('connecting');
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
        // 没有永久成长：上报空等级，本场强化通过 FULL MATCH 的 temp 消息单独同步
        levels: emptyLevels(),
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

  sendArena(arena: ArenaId): void {
    this.send({ t: 'arena', arena });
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

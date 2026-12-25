/**
 * NEON RUSH 局域网权威服务器
 *
 * Windows 主机运行本进程：
 *   npm run host        # 构建前端 + 启动服务器（生产模式，单端口 8080）
 *   npm run dev:all     # 开发模式（Vite 5173 + 服务器 8080）
 *
 * 同一局域网的两台设备打开 http://<主机IP>:8080 即可加入对战。
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';

import { DEFAULT_SERVER_PORT, DEFAULT_ROOM } from '../shared/balance';
import {
  PROTOCOL_VERSION,
  type ClientMessage,
  type RoomSummary,
  type ServerMessage,
} from '../shared/protocol';
import { Room, type RoomPlayer } from './Room';

const PORT = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);
const HOST = process.env.HOST ?? '0.0.0.0';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.tmj': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const hasDist = fs.existsSync(path.join(DIST, 'index.html'));

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse): void {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (url.pathname === '/health') {
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    });
    res.end(JSON.stringify({ ok: true, rooms: describeRooms(), uptime: process.uptime() }));
    return;
  }

  if (!hasDist) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta charset="utf-8"><title>NEON RUSH Server</title>
<body style="background:#05060f;color:#dff6ff;font-family:monospace;padding:40px;line-height:1.8">
<h1 style="color:#22e6ff">NEON RUSH — LAN SERVER</h1>
<p>服务器已启动，但还没有构建前端资源 (<code>dist/</code>)。</p>
<p>请先在主机上运行：<code style="color:#ff4bd8">npm run host</code>（会先 build 再启动）。</p>
<p>开发模式请使用：<code style="color:#ff4bd8">npm run dev:all</code>，然后用 Vite 的地址访问。</p>
</body>`);
    return;
  }

  let rawPath: string;
  try {
    rawPath = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('Bad Request');
    return;
  }
  if (rawPath.includes('\0')) {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('Bad Request');
    return;
  }

  const rel = rawPath === '/' ? 'index.html' : rawPath.replace(/^\/+/, '');
  const filePath = path.resolve(DIST, rel);
  const relative = path.relative(DIST, filePath);

  // 防止目录穿越（包括 dist 前缀相同但实际位于相邻目录的路径）
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  const target = fs.existsSync(filePath) && fs.statSync(filePath).isFile() ? filePath : path.join(DIST, 'index.html');

  fs.readFile(target, (err, data) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(target).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(data);
  });
}

const server = http.createServer(serveStatic);
const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });

/** roomCode -> Room */
const rooms = new Map<string, Room>();
/** ws -> 房间与玩家 */
const sessions = new WeakMap<WebSocket, { room: Room; player: RoomPlayer }>();

function describeRooms(): RoomSummary[] {
  return [...rooms.values()].map((room) => ({
    code: room.code,
    players: room.size,
    maxPlayers: 2,
    mode: room.matchMode,
    phase: room.currentPhase,
    joinable: room.size < 2,
    slots: room.players.map((p) => ({ slot: p.slot, name: p.name, ready: p.ready })),
  }));
}

function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function getOrCreateRoom(code: unknown): Room {
  const input = typeof code === 'string' ? code : '';
  const normalized = (input || DEFAULT_ROOM).toUpperCase().slice(0, 12);
  let room = rooms.get(normalized);
  if (!room) {
    room = new Room(normalized);
    rooms.set(normalized, room);
    log(`room ${normalized} created`);
  }
  return room;
}

wss.on('connection', (ws: WebSocket) => {
  ws.on('message', (raw) => {
    let msg: ClientMessage;
    try {
      const parsed: unknown = JSON.parse(raw.toString());
      if (!parsed || typeof parsed !== 'object' || typeof (parsed as { t?: unknown }).t !== 'string') {
        send(ws, { t: 'error', code: 'BAD_MESSAGE', message: '消息格式无效' });
        return;
      }
      msg = parsed as ClientMessage;
    } catch {
      send(ws, { t: 'error', code: 'BAD_JSON', message: '无法解析消息' });
      return;
    }

    const session = sessions.get(ws);

    if (msg.t === 'join') {
      if (session) return;
      if (msg.version !== PROTOCOL_VERSION) {
        send(ws, {
          t: 'error',
          code: 'VERSION_MISMATCH',
          message: `协议版本不一致（服务器 ${PROTOCOL_VERSION} / 客户端 ${msg.version}），请刷新页面`,
        });
        return;
      }
      const room = getOrCreateRoom(msg.room);
      const player = room.addPlayer(ws, msg.name, msg.mode);
      if (!player) {
        send(ws, { t: 'error', code: 'ROOM_FULL', message: '房间已满（最多 2 人），请更换房间号' });
        return;
      }
      sessions.set(ws, { room, player });
      log(`join room=${room.code} slot=${player.slot} name=${player.name}`);
      return;
    }

    if (!session) {
      send(ws, { t: 'error', code: 'NOT_JOINED', message: '请先加入房间' });
      return;
    }

    if (msg.t === 'ping') {
      send(ws, { t: 'pong', clientTime: msg.clientTime, serverTime: Date.now() });
      return;
    }

    session.room.handleMessage(session.player, msg);
  });

  ws.on('close', () => {
    const session = sessions.get(ws);
    if (!session) return;
    sessions.delete(ws);
    session.room.removePlayer(session.player);
    log(`leave room=${session.room.code} slot=${session.player.slot}`);
    if (session.room.size === 0) {
      rooms.delete(session.room.code);
      log(`room ${session.room.code} closed`);
    }
  });

  ws.on('error', (err) => {
    log(`ws error: ${err.message}`);
  });
});

function log(message: string): void {
  const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  console.log(`[${stamp}] ${message}`);
}

function lanAddresses(): string[] {
  const result: string[] = [];
  for (const infos of Object.values(os.networkInterfaces())) {
    for (const info of infos ?? []) {
      if (info.family === 'IPv4' && !info.internal) result.push(info.address);
    }
  }
  return result;
}

server.listen(PORT, HOST, () => {
  const addresses = lanAddresses();
  console.log('');
  console.log('  ███ NEON RUSH — LAN SERVER ███');
  console.log(`  端口        : ${PORT}`);
  console.log(`  静态资源    : ${hasDist ? DIST : '未构建（先执行 npm run host）'}`);
  console.log(`  本机访问    : http://localhost:${PORT}`);
  for (const ip of addresses) console.log(`  局域网访问  : http://${ip}:${PORT}`);
  if (addresses.length === 0) console.log('  局域网访问  : 未检测到 IPv4 网卡地址');
  console.log('  状态检查    : /health');
  console.log('  等待两台设备连接…');
  console.log('');
});

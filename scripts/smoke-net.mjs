/**
 * 局域网联机冒烟测试（不需要浏览器）。
 * 用法：先启动 npm run server，再执行 node scripts/smoke-net.mjs
 *
 * 覆盖：加入房间 / 协议版本 / 角色选择 / 准备 / 倒计时 / 进入战斗 /
 *       输入驱动移动 / 快照下发 / 掉线还原。
 */
import { WebSocket } from 'ws';

const URL = process.env.NEON_WS ?? 'ws://127.0.0.1:8080';
const ROOM = 'SMOKE';

const log = (...args) => console.log('  ', ...args);
let failures = 0;

function check(name, condition, detail = '') {
  if (condition) {
    log(`✓ ${name}`);
  } else {
    failures += 1;
    log(`✗ ${name} ${detail}`);
  }
}

function connect(name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL);
    const client = { name, ws, latest: null, welcome: null };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', room: ROOM, name, version: 1 })));
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.t === 'welcome') {
        client.welcome = msg;
        resolve(client);
      } else if (msg.t === 'snapshot') {
        client.latest = msg;
      } else if (msg.t === 'error') {
        reject(new Error(`${name}: ${msg.code} ${msg.message}`));
      }
    });
    ws.on('error', reject);
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  log(`连接 ${URL} 房间 ${ROOM}`);
  const a = await connect('ALPHA');
  const b = await connect('BRAVO');

  check('两名玩家都拿到 welcome', Boolean(a.welcome && b.welcome));
  check('玩家分配到不同槽位', a.welcome.slot !== b.welcome.slot, `${a.welcome.slot}/${b.welcome.slot}`);

  await wait(200);
  check('房间内可见两名玩家', a.latest?.players.length === 2, `got ${a.latest?.players.length}`);

  a.ws.send(JSON.stringify({ t: 'select', fighter: 'TITAN' }));
  b.ws.send(JSON.stringify({ t: 'select', fighter: 'VOLT' }));
  await wait(150);
  check(
    '角色选择已同步',
    a.latest.players.find((p) => p.slot === a.welcome.slot)?.fighter === 'TITAN',
    JSON.stringify(a.latest.players.map((p) => p.fighter)),
  );

  a.ws.send(JSON.stringify({ t: 'ready', ready: true }));
  await wait(120);
  check('单人准备不触发开赛', a.latest.phase === 'LOBBY', a.latest.phase);

  b.ws.send(JSON.stringify({ t: 'ready', ready: true }));
  await wait(200);
  check('双方准备后进入倒计时', a.latest.phase === 'COUNTDOWN', a.latest.phase);

  const startX = a.latest.players.find((p) => p.slot === a.welcome.slot).x;
  await wait(3400);
  check('倒计时结束后进入战斗', a.latest.phase === 'COMBAT', a.latest.phase);

  // 持续按住右移 500ms
  const start = Date.now();
  while (Date.now() - start < 500) {
    a.ws.send(
      JSON.stringify({
        t: 'input',
        seq: 1,
        input: { left: false, right: true, jump: false, light: false, heavy: false, dodge: false, block: false },
      }),
    );
    await wait(16);
  }
  const movedX = a.latest.players.find((p) => p.slot === a.welcome.slot).x;
  check('输入可驱动角色移动', Math.abs(movedX - startX) > 20, `${startX.toFixed(1)} -> ${movedX.toFixed(1)}`);

  // 跳跃
  const beforeJump = a.latest.players.find((p) => p.slot === a.welcome.slot).y;
  a.ws.send(
    JSON.stringify({
      t: 'input',
      seq: 2,
      input: { left: false, right: false, jump: true, light: false, heavy: false, dodge: false, block: false },
    }),
  );
  await wait(180);
  const afterJump = a.latest.players.find((p) => p.slot === a.welcome.slot).y;
  check('跳跃生效', afterJump < beforeJump - 20, `${beforeJump.toFixed(1)} -> ${afterJump.toFixed(1)}`);

  // 靠近对手并连续轻攻击，验证伤害结算
  const chaseStart = Date.now();
  while (Date.now() - chaseStart < 4000) {
    const me = a.latest?.players.find((p) => p.slot === a.welcome.slot);
    const foe = b.latest?.players.find((p) => p.slot === b.welcome.slot);
    if (me && foe && Math.abs(foe.x - me.x) <= 85) break;
    const goRight = me && foe ? foe.x > me.x : true;
    a.ws.send(
      JSON.stringify({
        t: 'input',
        seq: 3,
        input: {
          left: !goRight,
          right: goRight,
          jump: false,
          light: false,
          heavy: false,
          dodge: false,
          block: false,
        },
      }),
    );
    await wait(16);
  }
  const beforeHit = b.latest.players.find((p) => p.slot === b.welcome.slot).hp;
  for (let i = 0; i < 3; i++) {
    a.ws.send(
      JSON.stringify({
        t: 'input',
        seq: 10 + i,
        input: { left: false, right: false, jump: false, light: true, heavy: false, dodge: false, block: false },
      }),
    );
    await wait(250);
  }
  const afterHit = b.latest.players.find((p) => p.slot === b.welcome.slot).hp;
  check('攻击造成伤害', afterHit < beforeHit, `${beforeHit} -> ${afterHit}`);

  // 掉线后对手获胜
  a.ws.close();
  await wait(400);
  check('对手掉线判定 FORFEIT', b.latest.phase === 'RESULT' && b.latest.result?.reason === 'FORFEIT', JSON.stringify(b.latest.result));

  b.ws.close();
  await wait(200);

  console.log('');
  if (failures === 0) {
    log('全部通过 ✅');
    process.exit(0);
  } else {
    log(`${failures} 项失败 ❌`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('测试异常:', err.message);
  process.exit(1);
});

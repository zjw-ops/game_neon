/**
 * 局域网联机冒烟测试（不需要浏览器）。
 * 用法：先启动 npm run server，再执行 node scripts/smoke-net.mjs
 *
 * 覆盖：加入房间 / 房间列表 / 协议版本 / 无永久成长（忽略旧等级） / 角色选择 / 准备 /
 *       倒计时 / 进入战斗 / 输入驱动移动 / 快照下发 / 命中事件 / 掉线还原 /
 *       FULL MATCH 探索上报 / 准备门槛 / 本场强化结算 / 战斗统计 / 返回准备阶段。
 */
import { WebSocket } from 'ws';

const URL = process.env.NEON_WS ?? 'ws://127.0.0.1:8080';
const ROOM = 'SMOKE';
const VERSION = 4;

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

function connect(name, levels, mode = 'CLASH', room = ROOM) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL);
    const client = { name, ws, latest: null, welcome: null, hits: [] };
    ws.on('open', () =>
      ws.send(JSON.stringify({ t: 'join', room, name, version: VERSION, levels, mode })),
    );
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.t === 'welcome') {
        client.welcome = msg;
        resolve(client);
      } else if (msg.t === 'snapshot') {
        client.latest = msg;
      } else if (msg.t === 'hit') {
        client.hits.push(msg.hit);
      } else if (msg.t === 'error') {
        reject(new Error(`${name}: ${msg.code} ${msg.message}`));
      }
    });
    ws.on('error', reject);
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const meOf = (client) => client.latest?.players.find((p) => p.slot === client.welcome.slot);

async function main() {
  log(`连接 ${URL} 房间 ${ROOM}`);
  const a = await connect('ALPHA', { atk: 2, hp: 99 });
  const b = await connect('BRAVO');

  check('两名玩家都拿到 welcome', Boolean(a.welcome && b.welcome));
  check('玩家分配到不同槽位', a.welcome.slot !== b.welcome.slot, `${a.welcome.slot}/${b.welcome.slot}`);

  await wait(200);
  check('房间内可见两名玩家', a.latest?.players.length === 2, `got ${a.latest?.players.length}`);

  b.ws.send(JSON.stringify({ t: 'arena', arena: 'orbit' }));
  a.ws.send(JSON.stringify({ t: 'arena', arena: 'invalid' }));
  await wait(150);
  check('拒绝非房主和无效地图', a.latest.arena === 'core' && b.latest.hostId === a.welcome.playerId);
  a.ws.send(JSON.stringify({ t: 'ready', ready: true }));
  a.ws.send(JSON.stringify({ t: 'arena', arena: 'abyss' }));
  await wait(150);
  check('切图同步并清除准备', a.latest.arena === 'abyss' && b.latest.arena === 'abyss' && !meOf(a).ready);

  // 不再有永久角色成长：旧客户端上报的 join.levels 会被忽略
  check('加入时上报的永久等级被忽略', meOf(a)?.maxHp === 100, `maxHp ${meOf(a)?.maxHp}`);
  check('未上报等级使用基础属性', meOf(b)?.maxHp === 100, `maxHp ${meOf(b)?.maxHp}`);

  const healthUrl = `${URL.replace(/^ws/, 'http').replace(/\/ws$/, '')}/health`;
  const health = await fetch(healthUrl).then((res) => res.json());
  const roomInfo = health.rooms?.find((room) => room.code === ROOM);
  check(
    '房间列表接口返回模式与可加入状态',
    Boolean(roomInfo) && roomInfo.mode === 'CLASH' && roomInfo.joinable === false && roomInfo.players === 2,
    JSON.stringify(roomInfo),
  );

  a.ws.send(JSON.stringify({ t: 'ruleset', mode: 'FAIR' }));
  await wait(150);
  check('公平竞技规则已同步', a.latest?.ruleset === 'FAIR', a.latest?.ruleset);
  check('公平竞技标准化双方生命值', meOf(a)?.maxHp === 100 && meOf(b)?.maxHp === 100, `${meOf(a)?.maxHp}/${meOf(b)?.maxHp}`);

  a.ws.send(JSON.stringify({ t: 'ruleset', mode: 'GROWTH' }));
  await wait(150);
  check('切回强化规则仍不继承旧等级', a.latest?.ruleset === 'GROWTH' && meOf(a)?.maxHp === 100, `${a.latest?.ruleset} ${meOf(a)?.maxHp}`);

  // 异常字段类型必须被服务器收敛，不能污染房间状态或使模拟崩溃
  a.ws.send(JSON.stringify({ t: 'input', seq: 0, input: null }));
  b.ws.send(JSON.stringify({ t: 'ready', ready: 'yes' }));
  await wait(150);
  check(
    '异常输入与准备字段被安全收敛',
    a.latest?.phase === 'LOBBY' && meOf(b)?.ready === false,
    JSON.stringify({ phase: a.latest?.phase, ready: meOf(b)?.ready }),
  );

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

  a.ws.send(JSON.stringify({ t: 'arena', arena: 'sunset' }));
  const startX = a.latest.players.find((p) => p.slot === a.welcome.slot).x;
  await wait(3400);
  check('倒计时结束后进入战斗', a.latest.phase === 'COMBAT', a.latest.phase);

  check('倒计时后锁定地图', a.latest.arena === 'abyss' && b.latest.arena === 'abyss');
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

  // 无永久成长：TITAN 首段轻攻击使用基础伤害 16
  check('基础攻击伤害结算', b.hits[0]?.damage === 16, JSON.stringify(b.hits[0]));

  // 打击反馈依赖命中事件广播
  check('服务器广播命中事件', b.hits.length > 0, `got ${b.hits.length}`);
  const lastHit = b.hits.at(-1);
  check(
    '命中事件包含伤害与坐标',
    Boolean(lastHit) && lastHit.damage > 0 && lastHit.attackerId === a.welcome.playerId && typeof lastHit.x === 'number',
    JSON.stringify(lastHit),
  );

  // 掉线后对手获胜
  a.ws.close();
  await wait(400);
  check('对手掉线判定 FORFEIT', b.latest.phase === 'RESULT' && b.latest.result?.reason === 'FORFEIT', JSON.stringify(b.latest.result));
  const clashResult = b.latest?.result;
  const attackerResult = clashResult?.players?.find((p) => p.slot === a.welcome.slot);
  check(
    '战斗统计记录出手、命中与连击',
    Boolean(attackerResult?.stats) &&
      attackerResult.stats.swings >= 1 &&
      attackerResult.stats.hits >= 1 &&
      attackerResult.stats.maxCombo >= 1,
    JSON.stringify(attackerResult?.stats),
  );

  b.ws.close();
  await wait(200);

  // ===== FULL MATCH（MILESTONE 06）=====
  log('测试 FULL MATCH 流程');
  const roomFull = 'SMOKEF';
  const c = await connect('CHARLIE', { atk: 1 }, 'FULL', roomFull);
  check('FULL MATCH 模式写入 welcome', c.welcome.mode === 'FULL', c.welcome.mode);
  await wait(200);
  check('FULL MATCH 房间模式同步', c.latest?.mode === 'FULL', c.latest?.mode);

  c.ws.send(JSON.stringify({ t: 'ready', ready: true }));
  await wait(150);
  check('未上报探索结果不能准备', meOf(c)?.ready === false, String(meOf(c)?.ready));
  c.ws.send(JSON.stringify({ t: 'ruleset', mode: 'FAIR' }));
  await wait(100);
  check('FULL MATCH 不允许切换到公平规则', c.latest?.ruleset === 'GROWTH', c.latest?.ruleset);

  const report = {
    score: 1820,
    elapsedMs: 95000,
    crystals: { BLUE: 4, PURPLE: 2, GOLD: 1 },
    collected: 7,
    puzzles: 3,
    hiddenAreaFound: true,
    skipped: 0,
  };
  c.ws.send(JSON.stringify({ t: 'explore', report }));
  await wait(150);
  check('探索结果已同步到快照', meOf(c)?.explore?.score === 1820, JSON.stringify(meOf(c)?.explore));

  c.ws.send(JSON.stringify({ t: 'select', fighter: 'VOLT' }));
  c.ws.send(JSON.stringify({ t: 'temp', levels: { hp: 2, atk: 2 } }));
  await wait(150);
  // 本场强化单独结算：生命 2 级 → 100 + 20 = 120（加入时的旧等级不参与）
  check('本场强化单独结算', meOf(c)?.maxHp === 120, `maxHp ${meOf(c)?.maxHp}`);
  check('本场强化等级已同步', meOf(c)?.tempLevels?.hp === 2, JSON.stringify(meOf(c)?.tempLevels));

  c.ws.send(JSON.stringify({ t: 'arena', arena: 'sunset' }));
  const d = await connect('DELTA', { hp: 1 }, 'FULL', roomFull);
  await wait(200);
  check('对手加入同一 FULL MATCH 房间', d.latest?.mode === 'FULL' && d.latest?.players.length === 2);
  d.ws.send(JSON.stringify({ t: 'explore', report: { ...report, score: 1500, crystals: { BLUE: 2, PURPLE: 1, GOLD: 0 } } }));
  await wait(120);
  check('双方探索结果互相可见', d.latest.players.every((p) => Boolean(p.explore)), JSON.stringify(d.latest.players.map((p) => p.explore?.score)));

  c.ws.send(JSON.stringify({ t: 'ready', ready: true }));
  await wait(150);
  check('单人准备不触发 FULL MATCH 开赛', c.latest?.phase === 'LOBBY', c.latest?.phase);
  d.ws.send(JSON.stringify({ t: 'ready', ready: true }));
  await wait(250);
  check('完整比赛地图同步', c.latest.arena === 'sunset' && d.latest.arena === 'sunset');
  check('FULL MATCH 双方准备后进入倒计时', c.latest?.phase === 'COUNTDOWN', c.latest?.phase);
  await wait(3400);
  check('FULL MATCH 进入战斗', c.latest?.phase === 'COMBAT', c.latest?.phase);

  d.ws.close();
  await wait(400);
  const fullResult = c.latest?.result;
  check(
    'FULL MATCH 掉线判定 FORFEIT',
    c.latest?.phase === 'RESULT' && fullResult?.reason === 'FORFEIT',
    JSON.stringify(fullResult),
  );
  check(
    '结算包含比赛模式与用时',
    fullResult?.mode === 'FULL' && typeof fullResult?.matchTime === 'number',
    JSON.stringify({ mode: fullResult?.mode, time: fullResult?.matchTime }),
  );
  const cp = fullResult?.players?.find((p) => p.slot === c.welcome.slot);
  check(
    '结算正确统计战斗数据',
    Boolean(cp?.stats) &&
      cp.stats.hp === cp.hp &&
      cp.stats.maxHp === 120 &&
      typeof cp.stats.totalDamage === 'number' &&
      typeof cp.stats.maxCombo === 'number' &&
      typeof cp.stats.dodges === 'number' &&
      typeof cp.stats.blocks === 'number',
    JSON.stringify(cp?.stats),
  );
  check('结算保留探索结果', cp?.explore?.score === 1820, JSON.stringify(cp?.explore));

  c.ws.send(JSON.stringify({ t: 'reset' }));
  await wait(200);
  check(
    '结算后可返回准备阶段（保留探索、清空本场强化）',
    c.latest?.phase === 'LOBBY' &&
      meOf(c)?.explore?.score === 1820 &&
      meOf(c)?.tempLevels?.hp === 0 &&
      meOf(c)?.maxHp === 100,
    JSON.stringify({ phase: c.latest?.phase, temp: meOf(c)?.tempLevels, hp: meOf(c)?.maxHp }),
  );
  c.ws.close();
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

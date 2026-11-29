import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattleLoop, scriptCpu, displayOrder, controlsState } from '../../web/src/game/battleLoop.js';
import { runBattle } from '../../src/sim/battle.js';
import { presetFormation } from '../../src/sim/formations.js';
import { MOVE_ORDER_COOLDOWN, TIME_LIMIT_TICKS, FORT_HP } from '../../src/sim/constants.js';

const SLOTS = ['melee', 'melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'healer', 'healer'];
const army = (over = {}) => ({
  slots: SLOTS,
  formation: presetFormation('gyorin'),
  general: 5,
  strategist: 9,
  schemes: [{ id: 'rakuseki', slots: [0, 1], at: { dx: 0, dy: 20 } }, { id: 'toki', slots: [6, 8], at: { dx: 0, dy: 20 } }],
  potions: SLOTS.map((r, i) => (r === 'healer' && i !== 9 ? 'heal' : null)),
  ...over,
});
const setup = (over = {}) => ({ seed: 3, mapId: 'heigen', red: army(), blue: army(), ...over });

test('青で遊ぶとき、画面の (x, y) をタップすると (20−x, 40−y) の移動指示が入る', () => {
  const loop = createBattleLoop({ setup: setup(), myTeam: 'blue' });
  loop.pushOrder(displayOrder('blue', 'move', 3.5, 7.25));
  loop.step();
  assert.deepEqual(loop.battle.teams.blue.waypoint, { x: 16.5, y: 32.75 });
  assert.deepEqual(loop.recordedOrders, [{ tick: 0, kind: 'move', x: 16.5, y: 32.75 }]);
  // 赤はそのまま
  const red = createBattleLoop({ setup: setup(), myTeam: 'red' });
  red.pushOrder(displayOrder('red', 'move', 3.5, 7.25));
  red.step();
  assert.deepEqual(red.battle.teams.red.waypoint, { x: 3.5, y: 7.25 });
});

test('displayOrder は格子へ丸め、計略の番号を持つ', () => {
  const o = displayOrder('blue', 'scheme', 3.1234567, 7.7654321, { scheme: 1 });
  assert.equal(o.kind, 'scheme');
  assert.equal(o.scheme, 1);
  assert.equal(o.x * 256, Math.round(o.x * 256));
  assert.equal(o.y * 256, Math.round(o.y * 256));
});

test('受け付けられた指示だけが記録される（待ち時間中の移動・使用済みの計略は記録しない）', () => {
  const loop = createBattleLoop({ setup: setup(), myTeam: 'red' });
  loop.pushOrder({ kind: 'move', x: 10, y: 20 });
  loop.step();
  loop.pushOrder({ kind: 'move', x: 5, y: 20 }); // 待ち時間中
  loop.pushOrder({ kind: 'scheme', scheme: 0, x: 10, y: 25 });
  loop.step();
  loop.pushOrder({ kind: 'scheme', scheme: 0, x: 10, y: 25 }); // 使用済み
  loop.pushOrder({ kind: 'ultimate', role: 'balance' }); // 役職ちがい
  loop.pushOrder({ kind: 'warp' }); // 知らない指示
  const r = loop.step();
  assert.deepEqual(loop.recordedOrders, [
    { tick: 0, kind: 'move', x: 10, y: 20 },
    { tick: 1, kind: 'scheme', scheme: 0, x: 10, y: 25 },
  ]);
  assert.deepEqual(r.accepted.map((a) => a.status), ['used', 'wrong-role', 'bad-order']);
  // 移動の待ち時間がすぎれば、また受け付ける
  while (loop.battle.tick < MOVE_ORDER_COOLDOWN) loop.step();
  loop.pushOrder({ kind: 'move', x: 5, y: 20 });
  loop.step();
  assert.deepEqual(loop.recordedOrders.at(-1), { tick: MOVE_ORDER_COOLDOWN, kind: 'move', x: 5, y: 20 });
});

test('CPU の指示は cpu.ordersAt(tick) から相手側に入る（記録はしない）', () => {
  const seen = [];
  const cpu = { ordersAt(t) { seen.push(t); return t === 2 ? [{ kind: 'move', x: 4, y: 30 }] : []; } };
  const loop = createBattleLoop({ setup: setup(), myTeam: 'red', cpu });
  for (let i = 0; i < 4; i++) loop.step();
  assert.deepEqual(seen, [0, 1, 2, 3]);
  assert.deepEqual(loop.battle.teams.blue.waypoint, { x: 4, y: 30 });
  assert.deepEqual(loop.recordedOrders, []);
});

test('step はその刻みのイベントだけを返し、決着後は何もしない', () => {
  const loop = createBattleLoop({ setup: setup(), myTeam: 'red' });
  let all = 0;
  while (!loop.battle.result) {
    const t = loop.battle.tick;
    const { events } = loop.step();
    assert.ok(events.every((e) => e.tick === t));
    all += events.length;
  }
  assert.equal(all, loop.battle.events.length);
  const tick = loop.battle.tick;
  const r = loop.step();
  assert.equal(loop.battle.tick, tick);
  assert.deepEqual(r.events, []);
});

test('同じ setup・同じ記録を再生すると同じ結果になる（自分が赤でも青でも）', () => {
  for (const myTeam of ['red', 'blue']) {
    const s = setup({ seed: 9 });
    const cpuOrders = [
      { tick: 5, kind: 'move', x: 6, y: 24 },
      { tick: 60, kind: 'scheme', scheme: 0, x: 10, y: 22 },
      { tick: 300, kind: 'move', x: 12, y: 8 },
    ];
    const cpuTeam = myTeam === 'red' ? 'blue' : 'red';
    const cpuInMyTeamFrame = myTeam === 'red' ? cpuOrders.map((o) => ({ ...o, x: 20 - o.x, y: 40 - o.y })) : cpuOrders;
    const loop = createBattleLoop({ setup: s, myTeam, cpu: scriptCpu(cpuInMyTeamFrame) });
    const taps = { 3: [8, 30], 10: [12, 26], 203: [4, 35], 204: [5, 5] };
    while (!loop.battle.result) {
      const t = loop.battle.tick;
      if (taps[t]) loop.pushOrder(displayOrder(myTeam, 'move', ...taps[t]));
      if (t === 40) loop.pushOrder(displayOrder(myTeam, 'scheme', 10, 25, { scheme: 0 }));
      if (t === 80) loop.pushOrder(displayOrder(myTeam, 'scheme', 10, 25, { scheme: 1 }));
      loop.step();
    }
    assert.ok(loop.recordedOrders.length >= 3, `${myTeam}: ${loop.recordedOrders.length}`);
    const replay = runBattle({
      ...s,
      [`${myTeam}Orders`]: loop.recordedOrders,
      [`${cpuTeam}Orders`]: cpuInMyTeamFrame,
    });
    assert.deepEqual(replay, loop.battle.result);
    // 記録から作り直した loop でも同じ
    const again = createBattleLoop({ setup: s, myTeam, cpu: scriptCpu(cpuInMyTeamFrame) });
    const mine = scriptCpu(loop.recordedOrders);
    while (!again.battle.result) { for (const o of mine.ordersAt(again.battle.tick)) again.pushOrder(o); again.step(); }
    assert.deepEqual(again.battle.result, loop.battle.result);
    assert.deepEqual(again.recordedOrders, loop.recordedOrders);
  }
});

test('setup を書き換えずに使う（記録の再生で同じ setup を使えるように）', () => {
  const s = setup();
  const before = JSON.stringify(s);
  const loop = createBattleLoop({ setup: s, myTeam: 'red' });
  for (let i = 0; i < 50; i++) loop.step();
  assert.equal(JSON.stringify(s), before);
});

test('controlsState：残り時間・人数・砦・移動の待ち時間', () => {
  const loop = createBattleLoop({ setup: setup(), myTeam: 'blue' });
  let c = controlsState(loop.battle, 'blue');
  assert.equal(c.timeLeftSec, TIME_LIMIT_TICKS / 20);
  assert.deepEqual(c.alive, { mine: 10, enemy: 10 });
  assert.deepEqual(c.forts, { mine: FORT_HP, enemy: FORT_HP, max: FORT_HP, maxes: { mine: FORT_HP, enemy: FORT_HP } });
  assert.equal(c.move.ready, true);
  assert.equal(c.move.fraction, 1);
  loop.pushOrder({ kind: 'move', x: 10, y: 20 });
  loop.step();
  c = controlsState(loop.battle, 'blue');
  assert.equal(c.move.ready, false);
  assert.ok(Math.abs(c.move.fraction - 1 / MOVE_ORDER_COOLDOWN) < 1e-9);
  loop.battle.units.find((u) => u.team === 'red' && u.slot === 0).alive = false;
  loop.battle.forts.red.hp = 100;
  c = controlsState(loop.battle, 'blue');
  assert.deepEqual(c.alive, { mine: 10, enemy: 9 });
  assert.equal(c.forts.enemy, 100);
});

test('controlsState：相手の将やボーナスは出さない', () => {
  const loop = createBattleLoop({ setup: setup(), myTeam: 'red' });
  const c = controlsState(loop.battle, 'red');
  const text = JSON.stringify(c);
  assert.ok(!/general|bonus/i.test(text), text);
});

test('controlsState：計略は自軍のものだけ。使用済み・軍師が倒れた・使う鬼が倒れたら使えない', () => {
  const loop = createBattleLoop({ setup: setup({ blue: army({ schemes: [{ id: 'kagemusha', slots: [3], at: { dx: 0, dy: 20 } }] }) }), myTeam: 'red' });
  const mine = (slot) => loop.battle.units.find((u) => u.team === 'red' && u.slot === slot);
  let c = controlsState(loop.battle, 'red');
  assert.deepEqual(c.schemes.map((s) => [s.index, s.id, s.name, s.enabled]), [
    [0, 'rakuseki', '落石', true],
    [1, 'toki', '鬨の声', true],
  ]);
  // 計略は「発動」だけ（場所は試合前に決めた場所）
  loop.pushOrder({ kind: 'scheme', scheme: 0 });
  loop.step();
  c = controlsState(loop.battle, 'red');
  assert.equal(c.schemes[0].enabled, false);
  assert.equal(c.schemes[0].reason, 'used');
  mine(6).alive = false;
  c = controlsState(loop.battle, 'red');
  assert.equal(c.schemes[1].enabled, false);
  assert.equal(c.schemes[1].reason, 'unit-lost');
  mine(6).alive = true;
  mine(9).alive = false;
  c = controlsState(loop.battle, 'red');
  assert.equal(c.schemes[1].enabled, false);
  assert.equal(c.schemes[1].reason, 'no-strategist');
});

test('controlsState：号令は自軍の分だけ。受け付けると号令中になり、待ち時間のゲージが戻っていく', async () => {
  const { RALLY_COOLDOWN, RALLY_DURATION } = await import('../../src/sim/constants.js');
  const loop = createBattleLoop({ setup: setup(), myTeam: 'blue', cpu: scriptCpu([{ tick: 0, kind: 'rally', stance: 'siege' }]) });
  let c = controlsState(loop.battle, 'blue');
  assert.deepEqual(c.rally, { ready: true, fraction: 1, active: null, activeFraction: 0 });
  // 相手の号令は見えない（自軍の rally は変わらない）。自分の号令の受け付け結果だけが accepted に入る
  let r = loop.step();
  assert.deepEqual(r.accepted, []);
  assert.deepEqual(controlsState(loop.battle, 'blue').rally.active, null);
  loop.pushOrder({ kind: 'rally', stance: 'guardFort' });
  r = loop.step();
  assert.deepEqual(r.accepted.map((a) => [a.order.kind, a.status]), [['rally', 'ok']]);
  c = controlsState(loop.battle, 'blue');
  assert.equal(c.rally.ready, false);
  assert.equal(c.rally.active, 'guardFort');
  assert.ok(c.rally.fraction > 0 && c.rally.fraction < 0.01);
  assert.ok(c.rally.activeFraction > 0.99);
  for (let i = 0; i < RALLY_DURATION; i++) loop.step();
  c = controlsState(loop.battle, 'blue');
  assert.equal(c.rally.active, null);
  assert.ok(!c.rally.ready);
  for (let i = 0; i < RALLY_COOLDOWN - RALLY_DURATION; i++) loop.step();
  assert.equal(controlsState(loop.battle, 'blue').rally.ready, true);
  assert.deepEqual(loop.recordedOrders.filter((o) => o.kind === 'rally'), [{ tick: 1, kind: 'rally', stance: 'guardFort' }]);
});

test('controlsState：陣形技は自軍の成り立っている陣形ボーナスごとに出て、使うと used になる', () => {
  const loop = createBattleLoop({ setup: setup(), myTeam: 'red' });
  loop.step();
  let c = controlsState(loop.battle, 'red');
  assert.ok(c.formationSkills.length > 0);
  for (const s of c.formationSkills) {
    assert.equal(typeof s.name, 'string');
    assert.ok(['ready', 'used', 'not-active'].includes(s.status));
    assert.equal(typeof s.fromName, 'string');
  }
  const ready = c.formationSkills.find((s) => s.status === 'ready');
  assert.ok(ready, JSON.stringify(c.formationSkills));
  loop.pushOrder({ kind: 'formationSkill', skill: ready.skill });
  const r = loop.step();
  assert.deepEqual(r.accepted.map((a) => a.status), ['ok']);
  c = controlsState(loop.battle, 'red');
  assert.equal(c.formationSkills.find((s) => s.skill === ready.skill).status, 'used');
});

test('controlsState：水攻めは川の戦場でしか使えない', () => {
  const S = ['melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'healer', 'healer'];
  const a = army({ slots: S, general: 4, strategist: 9, schemes: [{ id: 'mizuzeme', slots: [0, 1, 2], at: { dx: 0, dy: 20 } }], potions: S.map((r, i) => (r === 'healer' && i !== 9 ? 'heal' : null)) });
  const off = createBattleLoop({ setup: setup({ red: a }), myTeam: 'red' });
  assert.equal(controlsState(off.battle, 'red').schemes[0].enabled, false);
  const on = createBattleLoop({ setup: setup({ red: a, mapId: 'kawa' }), myTeam: 'red' });
  assert.equal(controlsState(on.battle, 'red').schemes[0].enabled, true);
});

test('controlsState：必殺技は5体以上（将・軍師を除く）が生きていて未使用のときだけ光る', () => {
  const loop = createBattleLoop({ setup: setup(), myTeam: 'red' });
  let c = controlsState(loop.battle, 'red');
  assert.deepEqual(c.ultimate, { role: 'melee', name: 'バーサーカー', ready: true });
  loop.battle.units.find((u) => u.team === 'red' && u.slot === 0).alive = false;
  c = controlsState(loop.battle, 'red');
  assert.equal(c.ultimate.ready, false);
  loop.battle.units.find((u) => u.team === 'red' && u.slot === 0).alive = true;
  loop.pushOrder({ kind: 'ultimate', role: 'melee' });
  loop.step();
  assert.equal(controlsState(loop.battle, 'red').ultimate.ready, false);
  // 必殺技のない軍
  const S = ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'healer', 'healer'];
  const plain = army({ slots: S, general: 2, strategist: null, schemes: [], potions: S.map((r) => (r === 'healer' ? 'heal' : null)) });
  const p = createBattleLoop({ setup: setup({ red: plain }), myTeam: 'red' });
  assert.equal(controlsState(p.battle, 'red').ultimate, null);
});

test('必殺技の使用済みは計略とちがう言葉で出す', async () => {
  const { orderStatusText } = await import('../../web/src/game/text.js');
  assert.equal(orderStatusText('ultimate-used'), '必殺技はもう使いました');
  assert.notEqual(orderStatusText('used'), orderStatusText('ultimate-used'));
});

test('step は相手の軍から見せてよい出来事だけを shown に入れる（秘密の計略は場所なし、敵の罠は出さない）', async () => {
  const { visibleEnemyIds } = await import('../../src/sim/visibility.js');
  const trapArmy = army({ schemes: [{ id: 'otoshiana', slots: [5, 6], at: { dx: 0, dy: 20 } }] });
  for (const myTeam of ['red', 'blue']) {
    const enemy = myTeam === 'red' ? 'blue' : 'red';
    const cpu = scriptCpu([{ tick: 2, kind: 'scheme', scheme: 0, x: 10, y: 20 }]);
    const loop = createBattleLoop({ setup: setup({ [enemy]: trapArmy, [myTeam]: trapArmy }), myTeam, cpu });
    const shown = [];
    const all = [];
    for (let i = 0; i < 80; i++) {
      if (i === 3) loop.pushOrder({ kind: 'scheme', scheme: 0, x: 10, y: 20 });
      const r = loop.step();
      assert.deepEqual([...r.visibleEnemies].sort(), [...visibleEnemyIds(loop.battle, myTeam)].sort());
      all.push(...r.events);
      shown.push(...r.shown);
    }
    const enemyCast = shown.find((e) => e.type === 'scheme-cast' && e.team === enemy);
    assert.ok(enemyCast && enemyCast.hideCoords === true, `${myTeam}: enemy cast ${JSON.stringify(enemyCast)}`);
    const myCast = shown.find((e) => e.type === 'scheme-cast' && e.team === myTeam);
    assert.ok(myCast && !myCast.hideCoords);
    assert.ok(all.some((e) => e.type === 'object' && e.kind === 'trap' && e.action === 'place' && e.team === enemy));
    assert.ok(!shown.some((e) => e.type === 'object' && e.kind === 'trap' && e.action === 'place' && e.team === enemy));
    assert.ok(shown.some((e) => e.type === 'object' && e.kind === 'trap' && e.action === 'place' && e.team === myTeam));
    // 隠したもの以外は、元の出来事と同じ中身
    for (const e of shown) {
      const { hideCoords, ...rest } = e;
      assert.ok(all.some((a) => JSON.stringify(a) === JSON.stringify(rest)));
    }
  }
});

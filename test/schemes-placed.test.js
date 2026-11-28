// 仕掛ける計略：試合前に決めた場所（schemes[i].at）へ担当が向かって待ち、発動はその場所に出る
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { validateArmy } from '../src/sim/army.js';
import { presetFormation } from '../src/sim/formations.js';
import { MAPS, terrainAt } from '../src/sim/maps.js';
import { SCHEME_POST } from '../src/sim/constants.js';
import { schemePlace } from '../src/sim/schemes.js';
import { visibleEnemyIds } from '../src/sim/visibility.js';
import { noAutoSkills, withPotions } from './helpers.js';

const army = (over = {}) => withPotions({
  slots: ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance'],
  formation: presetFormation('gyorin'),
  general: 2,
  strategist: 9,
  schemes: [{ id: 'kakei', slots: [4, 5, 6], at: { dx: 0, dy: 15 } }, { id: 'rakuseki', slots: [0, 1], at: { dx: -6, dy: 12 } }],
  ...over,
});
const noSchemes = () => army({ strategist: null, schemes: [] });
const byId = (b, id) => b.units.find((u) => u.id === id);
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
const run = (b, n, orders = () => ({})) => { for (let i = 0; i < n && !b.result; i++) stepBattle(b, orders(b.tick)); };

test('validateArmy：schemes[i].at がなければ scheme-no-place、範囲外・数でなければ scheme-bad-place', () => {
  assert.ok(validateArmy(army()).ok);
  const withAt = (at) => army({ schemes: [{ id: 'kakei', slots: [4, 5, 6], ...(at === 'omit' ? {} : { at }) }] });
  for (const at of ['omit', undefined, null]) {
    const v = validateArmy(withAt(at));
    assert.ok(!v.ok && v.errors.includes('scheme-no-place'), String(at));
  }
  for (const at of [{ dx: 10.01, dy: 5 }, { dx: -10.5, dy: 5 }, { dx: 0, dy: -0.1 }, { dx: 0, dy: 40.5 },
    { dx: NaN, dy: 3 }, { dx: 0, dy: Infinity }, { dx: '1', dy: 3 }, { dy: 3 }, 5, 'x', [1, 2]]) {
    const v = validateArmy(withAt(at));
    assert.ok(!v.ok && v.errors.includes('scheme-bad-place'), JSON.stringify(at));
  }
  for (const at of [{ dx: -10, dy: 0 }, { dx: 10, dy: 40 }, { dx: 3.3, dy: 21.7 }]) assert.ok(validateArmy(withAt(at)).ok, JSON.stringify(at));
});

test('schemePlace：赤は (10+dx, dy)、青は点対称', () => {
  const m = MAPS.heigen;
  assert.deepEqual(schemePlace(m, 'red', { dx: 2, dy: 15 }), { x: 12, y: 15 });
  assert.deepEqual(schemePlace(m, 'blue', { dx: 2, dy: 15 }), { x: 8, y: 25 });
  assert.deepEqual(schemePlace(m, 'red', { dx: -10, dy: 40 }), { x: 0, y: 40 });
});

test('schemePlace：通れない場所は、いちばん近い通れる点へ寄せる（赤青で鏡写し）', () => {
  const m = MAPS.tanimichi;
  // 左の壁 (0..7, 14..26) の中。右の縁の外 x=7+1/32 が、上下の縁より近い
  const p = schemePlace(m, 'red', { dx: -4, dy: 20 });
  assert.ok(terrainAt(m, p.x, p.y).passable);
  assert.equal(p.y, 20);
  assert.ok(p.x > 7 && p.x <= 7 + SCHEME_POST.searchStep + 1e-9, JSON.stringify(p));
  // 壁の下の縁ぎわ：下へ寄る
  const q = schemePlace(m, 'red', { dx: -8, dy: 14.5 });
  assert.ok(terrainAt(m, q.x, q.y).passable);
  assert.equal(q.x, 2);
  assert.ok(q.y < 14 && q.y >= 14 - SCHEME_POST.searchStep - 1e-9, JSON.stringify(q));
  // 鏡写し：いろいろな at（壁の中・縁・角を含む）で、青の答え＝赤の答えの点対称、どちらも通れる
  for (const mapId of Object.keys(MAPS)) {
    const map = MAPS[mapId];
    for (let dx = -10; dx <= 10; dx += 1.25) {
      for (let dy = 0; dy <= 40; dy += 1.75) {
        const at = { dx, dy };
        const r = schemePlace(map, 'red', at);
        const b = schemePlace(map, 'blue', at);
        assert.deepEqual(b, { x: 20 - r.x, y: 40 - r.y }, `${mapId} ${JSON.stringify(at)}`);
        assert.ok(terrainAt(map, r.x, r.y).passable && terrainAt(map, b.x, b.y).passable, `${mapId} ${JSON.stringify(at)}`);
      }
    }
  }
});

test('開戦すると、担当の鬼は仕掛けた場所へ向かい、着いたら待つ（隠れる・動かない）', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: noSchemes() });
  noAutoSkills(b);
  const place = { x: 10, y: 15 };
  run(b, 200);
  for (const id of [4, 5, 6]) {
    const u = byId(b, id);
    assert.ok(dist(u, place) <= 1.5, `slot ${id} at ${u.x},${u.y}`);
    assert.ok(u.holdUntil > b.tick, 'holdUntil indefinite');
    assert.ok(u.effects.some((e) => e.kind === 'hidden' && e.value === SCHEME_POST.hiddenRadius), 'hidden');
  }
  const before = [4, 5, 6].map((id) => ({ x: byId(b, id).x, y: byId(b, id).y }));
  run(b, 40);
  assert.deepEqual([4, 5, 6].map((id) => ({ x: byId(b, id).x, y: byId(b, id).y })), before);
  // 落石の担当は (4, 12) のそばへ
  for (const id of [0, 1]) assert.ok(dist(byId(b, id), { x: 4, y: 12 }) <= 1.5, `slot ${id}`);
  // 担当でない鬼は待たない
  assert.ok(!(byId(b, 3).holdUntil > b.tick));
});

test('待っているあいだは攻撃しない。攻撃されたら反撃する', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: noSchemes() });
  // 青は遠くで止めておく（1体だけ、あとで持ち場のとなりへ連れてくる）
  for (const u of b.units) if (u.team === 'blue') { u.holdUntil = Infinity; u.atk = 0; u.x = 18; u.y = 36; }
  run(b, 200);
  const u4 = byId(b, 4);
  const foe = byId(b, 10);
  const atkOf = (from, since) => b.events.filter((e) => e.type === 'attack' && e.from === from && e.tick >= since);
  // 届くところに敵がいても、攻撃されるまでは撃たない（砦も柵も叩かない）
  foe.x = u4.x + 1; foe.y = u4.y + 0.5;
  const t0 = b.tick;
  run(b, 60);
  for (const id of [4, 5, 6]) assert.deepEqual(atkOf(id, t0), [], `slot ${id} attacked while waiting`);
  assert.ok(u4.holdUntil > b.tick);
  // 敵が叩きはじめたら、反撃する（持ち場は離れない）
  foe.atk = 30;
  const t1 = b.tick;
  run(b, 60);
  assert.ok(b.events.some((e) => e.type === 'attack' && e.from === 10 && [4, 5, 6].includes(e.to) && e.tick >= t1), 'foe hit a posted unit');
  assert.ok([4, 5, 6].some((id) => atkOf(id, t1).some((e) => e.to === 10)), 'counter-attack');
  assert.ok(byId(b, 4).post && byId(b, 4).holdUntil > b.tick, 'still on post');
});

test('号令は待っている鬼を持ち場から動かさない', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: noSchemes() });
  noAutoSkills(b);
  run(b, 200);
  const before = [4, 5, 6].map((id) => [byId(b, id).x, byId(b, id).y]);
  stepBattle(b, { red: [{ tick: b.tick, kind: 'rally', stance: 'siege' }] });
  run(b, 60);
  assert.deepEqual([4, 5, 6].map((id) => [byId(b, id).x, byId(b, id).y]), before);
});

test('発動：{ kind: scheme, scheme } で仕掛けた場所に出る（指示の x, y は無視）。担当は持ち場を離れる', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: noSchemes() });
  run(b, 5);
  // まだ着いていなくても発動できる。古い形（x, y つき）も x, y は使わない
  const { accepted } = stepBattle(b, { red: [{ tick: b.tick, kind: 'scheme', scheme: 0, x: 3, y: 33 }] });
  assert.equal(accepted[0].status, 'ok');
  const p = b.pendingSchemes.find((s) => s.team === 'red');
  assert.deepEqual([p.x, p.y], [10, 15]);
  run(b, 60);
  const fire = b.zones.find((z) => z.kind === 'fire' && z.team === 'red');
  assert.ok(fire, 'fire zone');
  assert.deepEqual([fire.x, fire.y], [10, 15]);
  for (const id of [4, 5, 6]) {
    const u = byId(b, id);
    assert.ok(!(u.holdUntil > b.tick), `slot ${id} released`);
    assert.ok(!u.effects.some((e) => e.kind === 'hidden'), `slot ${id} not hidden`);
  }
  // x, y のない発動も受け付ける
  const r2 = stepBattle(b, { red: [{ tick: b.tick, kind: 'scheme', scheme: 1 }] });
  assert.equal(r2.accepted[0].status, 'ok');
  assert.deepEqual([b.pendingSchemes.at(-1).x, b.pendingSchemes.at(-1).y], [4, 12]);
});

test('鏡写し：同じ軍・同じ at を赤と青に持たせ、同じ刻みに発動すると毎刻み点対称', () => {
  for (const mapId of Object.keys(MAPS)) {
    const a = army({
      schemes: [{ id: 'kakei', slots: [4, 5, 6], at: { dx: -5.5, dy: 21.25 } }, { id: 'fukuhei', slots: [0, 1], at: { dx: 7, dy: 17 } }],
    });
    const b = createBattle({ seed: 2, mapId, red: a, blue: a });
    const orders = (t) => (t === 150 ? { red: [{ tick: t, kind: 'scheme', scheme: 0, x: 1, y: 1 }], blue: [{ tick: t, kind: 'scheme', scheme: 0, x: 4, y: 9 }] }
      : t === 300 ? { red: [{ tick: t, kind: 'scheme', scheme: 1 }], blue: [{ tick: t, kind: 'scheme', scheme: 1 }] } : {});
    while (!b.result && b.tick < 1200) {
      stepBattle(b, orders(b.tick));
      for (let k = 0; k < 10; k++) {
        const r = byId(b, k);
        const bl = byId(b, 10 + k);
        if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp) assert.fail(`${mapId} tick ${b.tick} slot ${k}: ${[r.x, r.y, r.hp]} vs ${[bl.x, bl.y, bl.hp]}`);
      }
    }
  }
});

// ---- 発動できなくなった計略の担当は、持ち場を離れる（fix round 1） ----
const onPost = (b, team, slots) => slots.filter((s) => b.units.find((u) => u.team === team && u.slot === s).post);
const slotOf = (b, team, s) => b.units.find((u) => u.team === team && u.slot === s);
const kill = (u) => { u.hp = 0; u.alive = false; u.diedAt = 0; };

test('軍師が倒れたら、どの計略の担当も持ち場を離れ、ふつうに動く', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: noSchemes() });
  run(b, 150);
  assert.deepEqual(onPost(b, 'red', [0, 1, 4, 5, 6]), [0, 1, 4, 5, 6]);
  kill(slotOf(b, 'red', 9));
  run(b, 1);
  assert.deepEqual(onPost(b, 'red', [0, 1, 4, 5, 6]), []);
  for (const s of [0, 1, 4, 5, 6]) {
    const u = slotOf(b, 'red', s);
    assert.ok(!(u.holdUntil > b.tick), `slot ${s} hold`);
    assert.deepEqual(u.route, []);
  }
  run(b, 2);
  for (const s of [4, 5, 6]) assert.ok(!slotOf(b, 'red', s).effects.some((e) => e.kind === 'hidden'), `slot ${s} hidden`);
  // ふつうに戦う（動きの優先へ戻る）：40刻みのうちに、動くか攻撃する
  const before = [4, 5, 6].map((s) => [slotOf(b, 'red', s).x, slotOf(b, 'red', s).y]);
  const t0 = b.tick;
  run(b, 40);
  [4, 5, 6].forEach((s, k) => {
    const u = slotOf(b, 'red', s);
    const moved = u.x !== before[k][0] || u.y !== before[k][1];
    const attacked = b.events.some((e) => e.type === 'attack' && e.from === u.id && e.tick >= t0);
    assert.ok(moved || attacked, `slot ${s} idle`);
  });
});

test('担当のだれかが倒れたら、その計略の残りの担当だけ持ち場を離れる', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: noSchemes() });
  run(b, 150);
  kill(slotOf(b, 'red', 5));
  run(b, 1);
  assert.deepEqual(onPost(b, 'red', [4, 6]), []);
  assert.deepEqual(onPost(b, 'red', [0, 1]), [0, 1]);
  assert.equal(b.schemeUsed.red[1], false);
});

test('この戦場で使えない計略（水攻め）の担当は、開戦から持ち場へ行かない', () => {
  const a = army({ schemes: [{ id: 'mizuzeme', slots: [0, 1, 8], at: { dx: 0, dy: 20 } }, { id: 'kakei', slots: [4, 5, 6], at: { dx: 0, dy: 15 } }] });
  const b = createBattle({ seed: 1, mapId: 'heigen', red: a, blue: a });
  for (const team of ['red', 'blue']) {
    assert.deepEqual(onPost(b, team, [0, 1, 8]), [], team);
    for (const s of [0, 1, 8]) assert.equal(slotOf(b, team, s).holdUntil, 0);
    assert.deepEqual(onPost(b, team, [4, 5, 6]), [4, 5, 6], team);
  }
  const k = createBattle({ seed: 1, mapId: 'kawa', red: a, blue: a });
  assert.deepEqual(onPost(k, 'red', [0, 1, 8]), [0, 1, 8]);
});

test('鏡写し：軍師・担当が両軍で同時に倒れて持ち場を離れても、毎刻み点対称', () => {
  const a = army({ schemes: [{ id: 'mizuzeme', slots: [0, 1, 8], at: { dx: 0, dy: 20 } }, { id: 'kakei', slots: [4, 5, 6], at: { dx: -3, dy: 16 } }] });
  for (const [mapId, victim] of [['heigen', 9], ['tanimichi', 5], ['kawa', 0], ['heigen', null]]) {
    const b = createBattle({ seed: 4, mapId, red: a, blue: a });
    let released = false;
    while (!b.result && b.tick < 900) {
      if (b.tick === 120 && victim !== null) { kill(slotOf(b, 'red', victim)); kill(slotOf(b, 'blue', victim)); }
      stepBattle(b, {});
      if (b.tick === 121) released = onPost(b, 'red', [4, 5, 6]).length < 3;
      for (let k = 0; k < 10; k++) {
        const r = byId(b, k);
        const bl = byId(b, 10 + k);
        if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp || !!bl.post !== !!r.post) assert.fail(`${mapId} tick ${b.tick} slot ${k}`);
      }
    }
    if (victim === 9 || victim === 5) assert.ok(released, `${mapId} released`);
  }
});

test('持ち場で待っている鬼は、必殺技（百発万中・バーサーカー）に加わらない', () => {
  const R = 'ranged';
  const a = withPotions({
    slots: [R, R, R, R, R, R, R, 'balance', 'melee', 'balance'], formation: presetFormation('gyorin'), general: 7, strategist: 9,
    schemes: [{ id: 'kakei', slots: [0, 1, 2], at: { dx: 0, dy: 14 } }],
  });
  const b = createBattle({ seed: 1, mapId: 'heigen', red: a, blue: noSchemes() });
  for (const u of b.units) if (u.team === 'blue') { u.holdUntil = Infinity; u.atk = 0; u.hp = 1e9; u.maxHp = 1e9; u.x = 10; u.y = 12; }
  run(b, 200);
  assert.deepEqual(onPost(b, 'red', [0, 1, 2]), [0, 1, 2]);
  const t = b.tick;
  const { accepted } = stepBattle(b, { red: [{ tick: t, kind: 'ultimate', role: R }] });
  assert.equal(accepted[0].status, 'ok');
  const volley = b.events.filter((e) => e.tick === t && e.type === 'attack');
  assert.ok(volley.some((e) => [3, 4, 5, 6].includes(e.from)), 'free archers fired');
  assert.ok(!volley.some((e) => [0, 1, 2].includes(e.from)), 'posted archers did not fire');
  for (const s of [0, 1, 2]) assert.ok(!slotOf(b, 'red', s).effects.some((e) => e.source === 'ultimate:hyappatsu'), `slot ${s} buff`);
  assert.ok(slotOf(b, 'red', 3).effects.some((e) => e.source === 'ultimate:hyappatsu'));

  const M = 'melee';
  const m = withPotions({
    slots: [M, M, M, M, M, M, 'balance', 'ranged', 'healer', 'balance'], formation: presetFormation('gyorin'), general: 6, strategist: 9,
    schemes: [{ id: 'rakuseki', slots: [0, 1], at: { dx: 0, dy: 14 } }],
  });
  const c = createBattle({ seed: 1, mapId: 'heigen', red: m, blue: noSchemes() });
  run(c, 5);
  assert.equal(stepBattle(c, { red: [{ tick: c.tick, kind: 'ultimate', role: M }] }).accepted[0].status, 'ok');
  for (const s of [0, 1]) assert.ok(!slotOf(c, 'red', s).effects.some((e) => e.source === 'ultimate:berserker'), `slot ${s}`);
  assert.ok(slotOf(c, 'red', 2).effects.some((e) => e.source === 'ultimate:berserker'));
});

// ---- 持ち場へ向かうあいだも隠れる（final review Important 1） ----
test('持ち場へ向かう鬼も、開戦の刻みから敵に見えない（hiddenRadius より近い敵からだけ見える）。赤青どちらでも', () => {
  const posted = army({
    schemes: [{ id: 'kakei', slots: [4, 5, 6], at: { dx: 7, dy: 18 } }, { id: 'fukuhei', slots: [0, 1], at: { dx: -6, dy: 25 } }],
  });
  for (const mapId of Object.keys(MAPS)) {
    for (const team of ['red', 'blue']) {
      const foe = team === 'red' ? 'blue' : 'red';
      const b = createBattle({ seed: 3, mapId, red: team === 'red' ? posted : noSchemes(), blue: team === 'blue' ? posted : noSchemes() });
      let travelling = 0;
      for (let t = 0; t <= 240 && !b.result; t++) {
        const seen = visibleEnemyIds(b, foe);
        for (const u of b.units) {
          if (u.team !== team || !u.alive || !u.post) continue;
          if (u.route && u.route.length > 0) travelling++;
          const near = b.units.some((v) => v.alive && v.team === foe && dist(v, u) <= SCHEME_POST.hiddenRadius);
          if (!near) assert.ok(!seen.has(u.id), `${mapId} ${team} tick ${b.tick} slot ${u.slot} seen (route ${u.route?.length})`);
        }
        stepBattle(b, {});
      }
      assert.ok(travelling > 0, `${mapId} ${team}: someone travelled`);
    }
  }
});

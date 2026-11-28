import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMES, applySchemeOrder } from '../src/sim/schemes.js';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';
import { FORTS } from '../src/sim/maps.js';
import { atOf, placeAt, withPotions } from './helpers.js';
import { ROLE_STATS, TIME_LIMIT_TICKS } from '../src/sim/constants.js';

const army = (schemes) => withPotions({
  slots: ['melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'healer', 'melee'],
  formation: presetFormation('gyorin'), general: 4, strategist: 9, schemes,
});
// 計略だけを確かめるので、陣形ボーナスは外す
// at：仕掛ける場所（省略時は戦場のまん中）
const mk = (id, slots, mapId = 'heigen', at = atOf(10, 20)) => {
  const b = createBattle({ seed: 3, mapId, red: army([{ id, slots, at }]), blue: army([{ id, slots, at }]) });
  b.formationBonuses = { red: [], blue: [] };
  return b;
};
const red = (b, slot) => b.units.find((u) => u.team === 'red' && u.slot === slot);
const blue = (b, slot) => b.units.find((u) => u.team === 'blue' && u.slot === slot);
// 敵の動きと攻撃を止める（試験用）
const freezeBlue = (b) => { for (const u of b.units) if (u.team === 'blue') u.busyUntil = 1e9; };
const freezeOthers = (b, slots) => { for (const u of b.units) if (u.team === 'red' && !slots.includes(u.slot)) u.busyUntil = 1e9; };
// 仕掛けた場所を (x, y) に置きかえてから発動する（場所の決め方は test/schemes-placed.test.js で確かめる）
const cast = (b, team, x, y) => {
  placeAt(b, team, 0, x, y);
  return stepBattle(b, { [team]: [{ tick: b.tick, kind: 'scheme', scheme: 0 }] });
};
const run = (b, n) => { for (let i = 0; i < n && !b.result; i++) stepBattle(b, {}); };

test('SCHEMES：動きの計略の表の値', () => {
  assert.deepEqual(SCHEMES.kishuu.req, { melee: 2 });
  assert.equal(SCHEMES.kishuu.castTicks, 20);
  assert.equal(SCHEMES.kishuu.hiddenRadius, 3);
  assert.equal(SCHEMES.kishuu.atkMul, 1.5);
  assert.equal(SCHEMES.kishuu.atkTicks, 200);
  assert.deepEqual(SCHEMES.fukuhei.req, { melee: 2 });
  assert.equal(SCHEMES.fukuhei.hiddenRadius, 2);
  assert.equal(SCHEMES.fukuhei.forestHiddenRadius, 1);
  assert.equal(SCHEMES.fukuhei.holdTicks, 600);
  assert.equal(SCHEMES.fukuhei.firstHitMul, 2);
  assert.deepEqual(SCHEMES.mizuzeme.req, { melee: 3 });
  assert.equal(SCHEMES.mizuzeme.castTicks, 80);
  assert.deepEqual(SCHEMES.mizuzeme.maps, ['kawa']);
  assert.equal(SCHEMES.mizuzeme.damage, 40);
  assert.equal(SCHEMES.mizuzeme.rootTicks, 40);
});

test('奇襲：端を回って敵の砦の4m手前へ。途中は hidden 3、着いたら atk 1.5 を200刻み', () => {
  const b = mk('kishuu', [0, 1]);
  freezeBlue(b);
  freezeOthers(b, [0, 1, 9]);
  cast(b, 'red', 5, 10);
  run(b, 20);
  const u = red(b, 0);
  assert.ok(u.route.length >= 2);
  assert.ok(u.route.every((p) => p.x === 1));
  assert.deepEqual(u.route.at(-1), { x: 1, y: FORTS.blue.y - 4 });
  run(b, 5);
  assert.equal(u.hiddenRadius, 3);
  let maxY = 0;
  let arrivedAt = null;
  for (let i = 0; i < 700 && arrivedAt === null; i++) {
    stepBattle(b, {});
    maxY = Math.max(maxY, u.y);
    if (u.route.length === 0) arrivedAt = b.tick;
  }
  assert.ok(arrivedAt !== null, 'arrived');
  // 最後の点の 1m 以内に着いたら「着いた」
  assert.ok(maxY >= FORTS.blue.y - 4 - 1 - 1e-9, `y ${maxY}`);
  assert.ok(FORTS.blue.y - u.y <= 5);
  stepBattle(b, {});
  assert.equal(u.hiddenRadius, null);
  assert.equal(u.atkMul, 1.5);
  run(b, 200);
  assert.equal(u.atkMul, 1);
});

test('奇襲：指示の x が10未満なら左の端(1)、10以上なら右の端(19)。青は鏡写し', () => {
  const edge = (team, x) => {
    const b = mk('kishuu', [0, 1]);
    cast(b, team, x, team === 'red' ? 10 : 30);
    run(b, 20);
    return (team === 'red' ? red(b, 0) : blue(b, 0)).route[0].x;
  };
  assert.equal(edge('red', 9.5), 1);
  assert.equal(edge('red', 10), 19);
  assert.equal(edge('red', 15), 19);
  assert.equal(edge('blue', 20 - 9.5), 19);
  assert.equal(edge('blue', 10), 1);
  assert.equal(edge('blue', 20 - 15), 1);
  const b = mk('kishuu', [0, 1]);
  cast(b, 'blue', 15, 30);
  run(b, 20);
  assert.deepEqual(blue(b, 0).route.at(-1), { x: 19, y: FORTS.red.y + 4 });
});

test('伏兵：指示の地点へ行って、隠れて待つ。3m先の敵からは見えず、最初の一撃は2倍', () => {
  const b = mk('fukuhei', [0, 1]);
  freezeBlue(b);
  freezeOthers(b, [0, 1, 9]);
  cast(b, 'red', 10, 12);
  let t = 0;
  // 持ち場を離れたあと（発動後）、伏兵として待ちはじめるまで
  while (!(red(b, 0).holdUntil > 0 && !red(b, 0).post) && t++ < 600) stepBattle(b, {});
  const u = red(b, 0);
  assert.ok(u.holdUntil > 0);
  assert.equal(u.holdUntil, b.tick - 1 + 600);
  run(b, 40);
  assert.equal(u.hiddenRadius, 2);
  const p = { x: u.x, y: u.y };
  const foe = blue(b, 5);
  foe.x = u.x + 3; foe.y = u.y;
  run(b, 100);
  assert.deepEqual({ x: u.x, y: u.y }, p);
  assert.equal(foe.hp, foe.maxHp);
  // 敵が1m まで近づくと、最初の一撃は ×2 で、待ちは終わる
  foe.x = u.x + 1; foe.y = u.y;
  const hp0 = foe.hp;
  run(b, 1);
  assert.equal(hp0 - foe.hp, ROLE_STATS.melee.atk * 2 * 1.5);
  run(b, 1);
  assert.ok(!(u.holdUntil > b.tick));
  assert.equal(u.hiddenRadius, null);
  run(b, 25);
  assert.equal(hp0 - foe.hp, ROLE_STATS.melee.atk * 2 * 1.5 + ROLE_STATS.melee.atk * 1.5);
});

test('伏兵：森の中なら hidden 1。時間(600刻み)が来たら待ちは終わる', () => {
  const b = mk('fukuhei', [0, 1], 'mori');
  freezeBlue(b);
  freezeOthers(b, [0, 1, 9]);
  cast(b, 'red', 10, 17);
  let t = 0;
  // 持ち場を離れたあと（発動後）、伏兵として待ちはじめるまで
  while (!(red(b, 0).holdUntil > 0 && !red(b, 0).post) && t++ < 600) stepBattle(b, {});
  const u = red(b, 0);
  run(b, 3);
  assert.equal(u.hiddenRadius, 1);
  const until = u.holdUntil;
  while (b.tick < until + 2 && !b.result) stepBattle(b, {});
  assert.equal(u.holdUntil, 0);
  assert.equal(u.hiddenRadius, null);
});

test('伏兵：通れない地点へ向かう route は、40刻み進めなければ飛ばされる（待ち伏せはしない）', () => {
  const b = mk('fukuhei', [0, 1], 'tanimichi');
  freezeBlue(b);
  freezeOthers(b, [0, 1, 9]);
  // 試験用：壁の中の点を（寄せずに）そのまま置く。ふつうは schemePlace が通れる点へ寄せる
  cast(b, 'red', 3, 20);
  run(b, 21);
  assert.equal(red(b, 0).route.length, 1);
  let t = 0;
  while (red(b, 0).route.length > 0 && t++ < 800) stepBattle(b, {});
  assert.equal(red(b, 0).route.length, 0, 'gave up the unreachable point');
  assert.equal(red(b, 0).holdUntil, 0);
});

test('水攻め：浅瀬の中の敵すべてに40ダメージと root 40。赤は +x、青は −x へ4m（深い川の手前で止まる）', () => {
  const b = mk('mizuzeme', [0, 1, 2], 'kawa');
  freezeBlue(b);
  freezeOthers(b, [0, 1, 2]);
  const [a, c, far, onBridge] = [blue(b, 5), blue(b, 6), blue(b, 7), blue(b, 8)];
  // 浅瀬は x 8..12（両側は深い川）。橋（x 3..5）の上は川の中ではない
  a.x = 8.5; a.y = 20; c.x = 9; c.y = 19; far.x = 10; far.y = 30; onBridge.x = 4; onBridge.y = 20;
  const farHp = far.hp;
  const bridgeHp = onBridge.hp;
  cast(b, 'red', 10, 20);
  run(b, 80);
  assert.equal(a.hp, a.maxHp - 40);
  assert.equal(c.hp, c.maxHp - 40);
  assert.equal(far.hp, farHp);
  assert.equal(onBridge.hp, bridgeHp);
  assert.equal(a.x, 11.75);
  assert.equal(c.x, 11.75);
  assert.equal(far.x, 10);
  run(b, 1);
  assert.equal(a.rooted, true);
  run(b, 41);
  assert.equal(a.rooted, false);
  // 青が使うと −x
  const b2 = mk('mizuzeme', [0, 1, 2], 'kawa');
  for (const u of b2.units) if (u.team === 'red' || u.slot > 2) u.busyUntil = 1e9;
  const r = red(b2, 5);
  r.x = 11.5; r.y = 20;
  cast(b2, 'blue', 10, 20);
  run(b2, 80);
  assert.equal(r.x, 8.25);
  assert.equal(r.hp, r.maxHp - 40);
});

test('水攻め：川のない戦場では wrong-map', () => {
  const b = mk('mizuzeme', [0, 1, 2], 'heigen');
  assert.equal(applySchemeOrder(b, 'red', { tick: 0, kind: 'scheme', scheme: 0, x: 10, y: 20 }), 'wrong-map');
});

// ---- 鏡写し ----
const cases = [
  ['kishuu', [0, 1], 'heigen', 5, 10], ['kishuu', [0, 1], 'heigen', 10, 12], ['kishuu', [0, 1], 'tanimichi', 14, 10],
  ['fukuhei', [0, 1], 'heigen', 9, 15], ['fukuhei', [0, 1], 'mori', 10, 17], ['fukuhei', [0, 1], 'tanimichi', 3, 20],
  ['mizuzeme', [0, 1, 2], 'kawa', 10, 20],
];
for (const [id, slots, mapId, x, y] of cases) {
  test(`鏡写し：${id} を両チームが点対称に使う（${mapId} ${x},${y}）`, () => {
    const b = mk(id, slots, mapId, atOf(x, y));
    // 敵を川へ引き込むため、少し進めてから使う
    for (let i = 0; i < 700 && !b.result; i++) {
      const o = i === 60 || (id === 'kishuu' && i === 0) || (id === 'fukuhei' && i === 0)
        ? { kind: 'scheme', scheme: 0, tick: i } : null;
      stepBattle(b, o
        ? { red: [{ ...o, x, y }], blue: [{ ...o, x: 20 - x, y: 40 - y }] }
        : {});
      for (let k = 0; k < 10; k++) {
        const r = b.units[k];
        const bl = b.units[10 + k];
        if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp || bl.alive !== r.alive) assert.fail(`${id} ${mapId} tick ${b.tick} slot ${k}`);
      }
    }
    assert.ok(b.events.some((e) => e.type === 'scheme' && e.id === id && e.team === 'red'));
    assert.ok(b.events.some((e) => e.type === 'scheme' && e.id === id && e.team === 'blue'));
  });
}

// ---- 最終レビューの修正（I1・I6） ----
import { MAPS, terrainAt } from '../src/sim/maps.js';

const maneuverOf = (b, unit) => (b.maneuvers ?? []).find((m) => m.unitId === unit.id);

for (const team of ['red', 'blue']) {
  test(`奇襲（谷道・${team}）：道はどこも通れて、壁を回って敵の砦の手前まで行き、着いてから atk 1.5`, () => {
    const b = mk('kishuu', [0, 1], 'tanimichi');
    for (const u of b.units) if (u.team !== team || ![0, 1, 9].includes(u.slot)) u.busyUntil = 1e9;
    const x = team === 'red' ? 5 : 15;
    const y = team === 'red' ? 10 : 30;
    cast(b, team, x, y);
    run(b, 21);
    const u = (team === 'red' ? red : blue)(b, 0);
    const endY = team === 'red' ? FORTS.blue.y - 4 : FORTS.red.y + 4;
    assert.ok(u.route.length >= 3, `route ${JSON.stringify(u.route)}`);
    for (const p of u.route) assert.ok(terrainAt(MAPS.tanimichi, p.x, p.y).passable, `passable ${p.x},${p.y}`);
    assert.deepEqual(u.route.at(-1), { x: team === 'red' ? 1 : 19, y: endY });
    let buffAt = null;
    for (let i = 0; i < 900 && buffAt === null && !b.result; i++) {
      stepBattle(b, {});
      if (u.effects.some((e) => e.source === 'kishuu' && e.kind === 'atk')) buffAt = { x: u.x, y: u.y };
    }
    assert.ok(buffAt, 'got the buff');
    const dx = buffAt.x - (team === 'red' ? 1 : 19);
    const dy = buffAt.y - endY;
    assert.ok(Math.sqrt(dx * dx + dy * dy) <= 1, `buff at ${buffAt.x},${buffAt.y}`);
    assert.equal(maneuverOf(b, u), undefined);
  });
}

test('奇襲：鏡写しの同時使用（谷道、左右の端）でも毎刻み点対称', () => {
  for (const x of [5, 15]) {
    const b = mk('kishuu', [0, 1], 'tanimichi', atOf(x, 10));
    for (let i = 0; i < 600 && !b.result; i++) {
      const o = i === 0 ? { kind: 'scheme', scheme: 0, tick: 0 } : null;
      stepBattle(b, o ? { red: [{ ...o, x, y: 10 }], blue: [{ ...o, x: 20 - x, y: 30 }] } : {});
      for (let k = 0; k < 10; k++) {
        const r = b.units[k];
        const bl = b.units[10 + k];
        if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp) assert.fail(`x ${x} tick ${b.tick} slot ${k}`);
      }
    }
  }
});

test('奇襲：最後の点が飛ばされたら（たどり着けない）atk は付かず、奇襲は終わる', () => {
  const b = mk('kishuu', [0, 1], 'tanimichi');
  freezeBlue(b);
  freezeOthers(b, [0, 1, 9]);
  cast(b, 'red', 5, 10);
  run(b, 21);
  const u = red(b, 0);
  // 試験用：最後の点を壁の奥にする
  const m = maneuverOf(b, u);
  m.end = { x: 3, y: 20 };
  u.route = [{ x: 3, y: 20 }];
  for (let i = 0; i < 200 && u.route.length > 0; i++) stepBattle(b, {});
  assert.equal(u.route.length, 0, 'dropped');
  run(b, 3);
  assert.equal(u.effects.some((e) => e.source === 'kishuu'), false);
  assert.equal(u.atkMul, 1);
  assert.equal(u.hiddenRadius, null);
  assert.equal(maneuverOf(b, u), undefined);
});

test('伏兵：指示の点が飛ばされたら（たどり着けない）待ち伏せしない', () => {
  const b = mk('fukuhei', [0, 1], 'tanimichi');
  freezeBlue(b);
  freezeOthers(b, [0, 1, 9]);
  // 試験用：壁の中の点を（寄せずに）そのまま置く。ふつうは schemePlace が通れる点へ寄せる
  cast(b, 'red', 3, 20);
  const u = red(b, 0);
  let t = 0;
  while (t++ < 800 && (b.tick < 21 || u.route.length > 0)) stepBattle(b, {});
  assert.equal(u.route.length, 0);
  run(b, 3);
  assert.equal(u.holdUntil, 0);
  assert.equal(u.hiddenRadius, null);
  assert.equal(u.firstHitMul, 1);
  assert.equal(maneuverOf(b, u), undefined);
});

test('createBattle / spawnArmy：maneuvers・holdUntil・routeProg は最初から入っている', () => {
  const b = mk('kishuu', [0, 1]);
  assert.deepEqual(b.maneuvers, []);
  for (const u of b.units) {
    // 計略の担当（slot 0・1）は持ち場で待つので、holdUntil は試合の終わりまで
    assert.equal(u.holdUntil, u.post ? TIME_LIMIT_TICKS : 0);
    assert.equal(!!u.post, u.slot === 0 || u.slot === 1);
    assert.equal(u.routeProg, null);
  }
});

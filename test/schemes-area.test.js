import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_STATS } from '../src/sim/constants.js';
import { MAPS } from '../src/sim/maps.js';
import { SCHEMES, applySchemeOrder, tickSchemes } from '../src/sim/schemes.js';
import { chooseTarget, resolveAttacks } from '../src/sim/combat.js';
import { knockback } from '../src/sim/movement.js';

let nextId = 0;
const mk = (role, team, slot, x, y, o = {}) => {
  const st = ROLE_STATS[role];
  return {
    id: nextId++, team, slot, role, x, y,
    hp: st.hp, maxHp: st.hp, baseMaxHp: st.hp, atk: st.atk, baseAtk: st.atk,
    range: st.range, speed: st.speed, attackTicks: st.attackTicks,
    kills: 0, scale: 1, isGeneral: false, isStrategist: false, alive: true,
    busyUntil: 0, attackReadyAt: 0, lastDamageDealtAt: -Infinity,
    bonuses: [], atkMul: 1, takenMul: 1, effects: [], ...o,
  };
};

// 赤の slot 0,1 が計略役、slot 2 が軍師、slot 3 は味方。青は敵
function setup(id, mapId = 'heigen') {
  nextId = 0;
  const units = [
    mk('ranged', 'red', 0, 5, 5), mk('ranged', 'red', 1, 6, 5),
    mk('balance', 'red', 2, 10, 5, { isStrategist: true, atk: 0, baseAtk: 0 }),
    mk('melee', 'red', 3, 10, 20.5),
    mk('melee', 'blue', 0, 10, 20), mk('melee', 'blue', 1, 12, 20), mk('melee', 'blue', 2, 10, 30),
  ];
  const b = {
    tick: 0, map: MAPS[mapId], units, events: [],
    forts: { red: { hp: 600 }, blue: { hp: 600 } },
    armies: { red: { schemes: [{ id, slots: [0, 1] }], strategist: 2 }, blue: { schemes: [], strategist: null } },
    schemeUsed: { red: [false], blue: [] },
    pendingSchemes: [], zones: [],
  };
  return b;
}
const fire = (b, x, y, ticks) => {
  assert.equal(applySchemeOrder(b, 'red', { tick: 0, kind: 'scheme', scheme: 0, x, y }), 'ok');
  b.tick = ticks;
  tickSchemes(b);
};
const approx = (a, e) => assert.ok(Math.abs(a - e) < 1e-9, `${a} != ${e}`);

test('SCHEMES：表の値', () => {
  assert.deepEqual(SCHEMES.bakudan.req, { ranged: 2, bomb: 1 });
  assert.equal(SCHEMES.bakudan.castTicks, 40);
  assert.deepEqual(SCHEMES.enmaku.req, { heal: 2 });
  assert.deepEqual(SCHEMES.dokuen.req, { heal: 2, poison: 1 });
  assert.deepEqual(SCHEMES.mahi.req, { ranged: 2, poison: 1 });
  assert.deepEqual(SCHEMES.toki.req, { balance: 1, heal: 1 });
  assert.equal(SCHEMES.toki.castTicks, 20);
});

test('爆弾投擲：半径3に40ダメージ、外向きに3m吹き飛ばす。味方は無傷', () => {
  const b = setup('bakudan');
  fire(b, 8, 20, 40);
  const [near, far, out] = [b.units[4], b.units[5], b.units[6]];
  assert.equal(near.hp, ROLE_STATS.melee.hp - 40); // (10,20) は中心から2m
  assert.equal(far.hp, ROLE_STATS.melee.hp); // 4m：半径の外
  assert.equal(out.hp, ROLE_STATS.melee.hp);
  approx(near.x, 13); // +x へ3m
  approx(near.y, 20);
  assert.equal(far.x, 12);
  assert.equal(b.units[3].hp, ROLE_STATS.melee.hp); // 味方
  assert.equal(b.units[3].x, 10);
});

test('爆弾投擲：中心ぴったりの赤は -y、青は +y', () => {
  const b = setup('bakudan');
  b.units[4].x = 8; b.units[4].y = 20; // 青
  b.units[3].x = 8; b.units[3].y = 20; // 赤（味方）は当たらない
  fire(b, 8, 20, 40);
  assert.equal(b.units[4].x, 8);
  assert.equal(b.units[4].y, 23);
  const m = MAPS.heigen;
  const u = mk('melee', 'red', 9, 8, 20);
  knockback(u, 8, 20, 3, m);
  assert.deepEqual([u.x, u.y], [8, 17]);
});

test('吹き飛ばしは壁の手前で止まる', () => {
  const m = MAPS.tanimichi; // 左の壁は x<=7, 14<=y<=26
  const u = mk('melee', 'blue', 0, 9, 20);
  knockback(u, 12, 20, 3, m); // -x へ。x=7 は壁
  assert.ok(u.x > 7 && u.x <= 7.25 + 1e-9, `x=${u.x}`);
  assert.equal(u.y, 20);
  const edge = mk('melee', 'blue', 1, 1, 10);
  knockback(edge, 5, 10, 3, MAPS.heigen); // 戦場の端 x=0 で止まる
  assert.equal(edge.x, 0);
});

test('煙幕：半径4の煙ゾーンを160刻み', () => {
  const b = setup('enmaku');
  fire(b, 10, 20, 40);
  assert.deepEqual(b.zones, [{ kind: 'smoke', team: 'red', x: 10, y: 20, radius: 4, untilTick: 200, source: 'enmaku', id: 1 }]);
});

test('毒煙：煙と毒（dps 4）が同じ場所に160刻み', () => {
  const b = setup('dokuen');
  fire(b, 10, 20, 40);
  assert.deepEqual(b.zones.map((z) => z.kind).sort(), ['poison', 'smoke']);
  const p = b.zones.find((z) => z.kind === 'poison');
  assert.deepEqual(p, { kind: 'poison', team: 'red', x: 10, y: 20, radius: 4, untilTick: 200, dps: 4, source: 'dokuen', id: 2 });
  assert.equal(b.zones.find((z) => z.kind === 'smoke').untilTick, 200);
  approx(b.units[4].hp, ROLE_STATS.melee.hp - 4 / 20);
});

test('麻痺毒散布：半径3.5の敵を80刻み動けなくし、毒（dps 4）80刻み', () => {
  const b = setup('mahi');
  b.units[5].x = 13.4;
  b.units[6].x = 13.6;
  b.units[6].y = 20;
  fire(b, 10, 20, 40);
  assert.deepEqual(b.units[4].effects.filter((e) => e.kind === 'root'), [{ kind: 'root', value: 1, untilTick: 120, source: 'mahi' }]);
  const roots = (u) => u.effects.filter((e) => e.kind === 'root').length;
  assert.equal(roots(b.units[5]), 1); // 3.4m
  assert.equal(roots(b.units[6]), 0); // 3.6m
  assert.equal(roots(b.units[3]), 0); // 味方
  const z = b.zones[0];
  assert.deepEqual(z, { kind: 'poison', team: 'red', x: 10, y: 20, radius: 3.5, untilTick: 120, dps: 4, source: 'mahi', id: 1 });
});

test('鬨の声：生きている味方全員に atk 1.3 を200刻み', () => {
  const b = setup('toki');
  b.units[3].alive = false;
  fire(b, 0, 0, 20);
  const eff = { kind: 'atk', value: 1.3, untilTick: 220, source: 'toki' };
  for (const i of [0, 1, 2]) assert.deepEqual(b.units[i].effects, [eff]);
  assert.deepEqual(b.units[3].effects, []);
  for (const i of [4, 5, 6]) assert.deepEqual(b.units[i].effects, []);
});

test('煙：煙の中の敵は弓に狙われないが、近接には狙われる', () => {
  const b = setup('enmaku');
  b.units = [mk('ranged', 'red', 0, 10, 10), mk('melee', 'red', 1, 10, 12), mk('melee', 'blue', 0, 10, 15)];
  const [archer, knight, foe] = b.units;
  b.zones = [{ kind: 'smoke', team: 'blue', x: 10, y: 15, radius: 1, untilTick: 99, source: 'x' }];
  assert.equal(chooseTarget(archer, [foe], b.map, b.zones), null);
  assert.equal(chooseTarget(knight, [foe], b.map, b.zones), foe);
  // 攻撃する側が煙の中でも狙えない
  b.zones = [{ kind: 'smoke', team: 'red', x: 10, y: 10, radius: 1, untilTick: 99, source: 'x' }];
  assert.equal(chooseTarget(archer, [foe], b.map, b.zones), null);
  // 煙がなければ狙える
  assert.equal(chooseTarget(archer, [foe], b.map, []), foe);
  // resolveAttacks 経由でも弓は撃たない
  b.zones = [{ kind: 'smoke', team: 'blue', x: 10, y: 15, radius: 1, untilTick: 99, source: 'x' }];
  b.units = [archer, foe];
  resolveAttacks(b);
  assert.equal(b.events.filter((e) => e.type === 'attack' && e.to === foe.id).length, 0);
});

function mirrorSetup(mapId) {
  nextId = 0;
  const m = MAPS[mapId];
  const mir = (x, y) => [m.width - x, m.length - y];
  const units = [];
  const red = [['ranged', 3, 5], ['ranged', 4, 5], ['balance', 5, 5], ['melee', 12, 22], ['melee', 11.5, 21], ['melee', 14.5, 22.5], ['melee', 12.5, 24]];
  red.forEach(([r, x, y], slot) => units.push(mk(r, 'red', slot, x, y, slot === 2 ? { isStrategist: true, atk: 0, baseAtk: 0 } : {})));
  red.forEach(([r, x, y], slot) => {
    const [mx, my] = mir(x, y);
    units.push(mk(r, 'blue', slot, mx, my, slot === 2 ? { isStrategist: true, atk: 0, baseAtk: 0 } : {}));
  });
  const army = { schemes: [{ id: 'bakudan', slots: [0, 1] }], strategist: 2 };
  return {
    tick: 0, map: m, units, events: [],
    forts: { red: { hp: 600 }, blue: { hp: 600 } },
    armies: { red: { ...army }, blue: { ...army } },
    schemeUsed: { red: [false], blue: [false] },
    pendingSchemes: [], zones: [],
  };
}

for (const mapId of ['heigen', 'tanimichi', 'mori']) {
  test(`爆弾投擲：同じ刻みに点対称へ投げ合っても鏡写し（${mapId}）`, () => {
    const b = mirrorSetup(mapId);
    const { width, length } = b.map;
    // 赤の slot 3 (12,22) は青の爆弾の中心ぴったり、青の slot 3 (8,18) は赤の爆弾の中心ぴったり
    assert.equal(applySchemeOrder(b, 'red', { tick: 0, kind: 'scheme', scheme: 0, x: 8, y: 18 }), 'ok');
    assert.equal(applySchemeOrder(b, 'blue', { tick: 0, kind: 'scheme', scheme: 0, x: width - 8, y: length - 18 }), 'ok');
    b.tick = 40;
    tickSchemes(b);
    let hurt = 0;
    for (let slot = 0; slot < 7; slot++) {
      const r = b.units.find((u) => u.team === 'red' && u.slot === slot);
      const bl = b.units.find((u) => u.team === 'blue' && u.slot === slot);
      assert.equal(bl.x, width - r.x, `slot ${slot} x`);
      assert.equal(bl.y, length - r.y, `slot ${slot} y`);
      assert.equal(bl.hp, r.hp, `slot ${slot} hp`);
      if (r.hp < r.maxHp) hurt++;
    }
    assert.ok(hurt >= 3);
  });
}

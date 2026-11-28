import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_STATS } from '../src/sim/constants.js';
import { MAPS } from '../src/sim/maps.js';
import { SCHEMES, SCHEME_HANDLERS, applySchemeOrder, tickSchemes } from '../src/sim/schemes.js';
import { resolveAttacks } from '../src/sim/combat.js';
import { moveToward } from '../src/sim/movement.js';

let nextId = 0;
const mk = (role, team, slot, x, y, o = {}) => {
  const st = ROLE_STATS[role];
  return {
    id: nextId++, team, slot, role, x, y,
    hp: st.hp, maxHp: st.hp, baseMaxHp: st.hp, atk: st.atk, baseAtk: st.atk,
    range: st.range, speed: st.speed, attackTicks: st.attackTicks,
    kills: 0, scale: 1, isGeneral: false, isStrategist: false, alive: true,
    busyUntil: 0, attackReadyAt: 0, lastDamageDealtAt: -Infinity, slowUntil: 0,
    bonuses: [], atkMul: 1, takenMul: 1, ...o,
  };
};

// red: slot0..2 弓, slot3,4 近接, slot5 軍師。blue: 敵が数体
function setup() {
  nextId = 0;
  const units = [
    mk('ranged', 'red', 0, 5, 5), mk('ranged', 'red', 1, 6, 5), mk('ranged', 'red', 2, 7, 5),
    mk('melee', 'red', 3, 8, 5), mk('melee', 'red', 4, 9, 5),
    mk('balance', 'red', 5, 10, 5, { isStrategist: true, atk: 0, baseAtk: 0 }),
    mk('melee', 'blue', 0, 10, 20), mk('melee', 'blue', 1, 12, 20), mk('melee', 'blue', 2, 10, 30),
  ];
  const army = {
    schemes: [{ id: 'kakei', slots: [0, 1, 2] }, { id: 'rakuseki', slots: [3, 4] }],
    strategist: 5,
  };
  return {
    tick: 0, map: MAPS.heigen, units, events: [],
    forts: { red: { hp: 600 }, blue: { hp: 600 } },
    armies: { red: army, blue: { schemes: [], strategist: null } },
    schemeUsed: { red: [false, false], blue: [] },
    pendingSchemes: [], zones: [],
  };
}
const cast = (b, scheme, x, y) => ({ tick: b.tick, kind: 'scheme', scheme, x, y });

test('計略：軍師が死んでいたら no-strategist', () => {
  const b = setup();
  b.units[5].alive = false;
  assert.equal(applySchemeOrder(b, 'red', cast(b, 0, 10, 20)), 'no-strategist');
  assert.equal(b.pendingSchemes.length, 0);
  const b2 = setup();
  b2.armies.red.strategist = null;
  assert.equal(applySchemeOrder(b2, 'red', cast(b2, 0, 10, 20)), 'no-strategist');
});

test('計略：割り振った弓が1体死んでいたら unit-lost', () => {
  const b = setup();
  b.units[1].alive = false;
  assert.equal(applySchemeOrder(b, 'red', cast(b, 0, 10, 20)), 'unit-lost');
  assert.equal(b.schemeUsed.red[0], false);
  assert.equal(b.units[0].busyUntil, 0);
});

test('計略：2回目は used。存在しない番号は bad-index', () => {
  const b = setup();
  assert.equal(applySchemeOrder(b, 'red', cast(b, 0, 10, 20)), 'ok');
  assert.equal(applySchemeOrder(b, 'red', cast(b, 0, 10, 20)), 'used');
  assert.equal(applySchemeOrder(b, 'red', cast(b, 2, 10, 20)), 'bad-index');
  assert.equal(applySchemeOrder(b, 'red', cast(b, -1, 10, 20)), 'bad-index');
  assert.equal(applySchemeOrder(b, 'blue', cast(b, 0, 10, 20)), 'bad-index');
});

test('ok：busyUntil と予約とイベント', () => {
  const b = setup();
  b.tick = 10;
  assert.equal(applySchemeOrder(b, 'red', cast(b, 0, 10, 20)), 'ok');
  assert.deepEqual(b.units.slice(0, 3).map((u) => u.busyUntil), [70, 70, 70]);
  assert.equal(b.units[3].busyUntil, 0);
  assert.deepEqual(b.pendingSchemes, [{ team: 'red', scheme: 0, id: 'kakei', x: 10, y: 20, fireTick: 70 }]);
  assert.equal(b.schemeUsed.red[0], true);
  assert.deepEqual(b.events, [{ tick: 10, type: 'scheme-cast', team: 'red', id: 'kakei', x: 10, y: 20 }]);
});

test('火計：60刻み後に発動し、味方は燃えない', () => {
  const b = setup();
  const ally = mk('melee', 'red', 6, 10.5, 20);
  b.units.push(ally);
  applySchemeOrder(b, 'red', cast(b, 0, 10, 20));
  b.tick = 59;
  tickSchemes(b);
  assert.equal(b.units[6].hp, ROLE_STATS.melee.hp);
  assert.equal(b.zones.length, 0);
  b.tick = 60;
  tickSchemes(b);
  assert.deepEqual(b.events.at(-1), { tick: 60, type: 'scheme', team: 'red', id: 'kakei', x: 10, y: 20 });
  assert.deepEqual(b.zones, [{ kind: 'fire', team: 'red', x: 10, y: 20, radius: 4, untilTick: 160, dps: 8, source: 'kakei', id: 1 }]);
  assert.equal(b.units[6].hp, ROLE_STATS.melee.hp - 8 / 20);
  assert.equal(b.units[7].hp, ROLE_STATS.melee.hp - 8 / 20);
  assert.equal(b.units[8].hp, ROLE_STATS.melee.hp); // 半径4の外
  assert.equal(ally.hp, ROLE_STATS.melee.hp);
  b.tick = 160;
  tickSchemes(b);
  assert.equal(b.zones.length, 0);
  assert.ok(Math.abs(b.units[6].hp - (ROLE_STATS.melee.hp - 16 / 20)) < 1e-9); // 160 の刻みまで燃えて、その後に消える
  b.tick = 161;
  tickSchemes(b);
  assert.ok(Math.abs(b.units[6].hp - (ROLE_STATS.melee.hp - 16 / 20)) < 1e-9);
});

test('落石：一度に60ダメージ、遅くする', () => {
  const b = setup();
  applySchemeOrder(b, 'red', cast(b, 1, 10, 20));
  b.tick = 60;
  tickSchemes(b);
  assert.equal(b.units[6].hp, ROLE_STATS.melee.hp - 60);
  assert.equal(b.units[7].hp, ROLE_STATS.melee.hp - 60);
  assert.equal(b.units[8].hp, ROLE_STATS.melee.hp);
});

test('計略中の鬼は busyUntil まで動かず攻撃しない', () => {
  const b = setup();
  b.units.push(mk('melee', 'blue', 3, 5, 6)); // 弓0の目の前
  applySchemeOrder(b, 'red', cast(b, 0, 10, 20));
  const archer = b.units[0];
  const x0 = archer.x, y0 = archer.y;
  b.tick = 30;
  moveToward(archer, { x: 5, y: 15 }, b.map, 0.05, 30);
  assert.equal(archer.x, x0);
  assert.equal(archer.y, y0);
  b.units = b.units.filter((u) => u.team === 'red' || u.id === 9);
  const foe = b.units.find((u) => u.team === 'blue');
  resolveAttacks(b);
  assert.equal(b.events.filter((e) => e.type === 'attack' && e.from === archer.id).length, 0);
  assert.ok(foe.hp <= ROLE_STATS.melee.hp);
  b.tick = 60;
  moveToward(archer, { x: 5, y: 15 }, b.map, 0.05, 60);
  assert.ok(archer.y > y0);
});

test('落石は遅くする（slowUntil）', () => {
  const b = setup();
  applySchemeOrder(b, 'red', cast(b, 1, 10, 20));
  b.tick = 60;
  tickSchemes(b);
  assert.deepEqual(b.units[6].effects, [{ kind: 'speed', value: 0.5, untilTick: 120, source: 'rakuseki' }]);
  assert.deepEqual(b.units[8].effects ?? [], []);
});

test('計略で倒しても kill は from null で、誰も成長しない', () => {
  const b = setup();
  b.units[6].hp = 30;
  applySchemeOrder(b, 'red', cast(b, 1, 10, 20));
  b.tick = 60;
  tickSchemes(b);
  assert.equal(b.units[6].alive, false);
  assert.equal(b.units[6].hp, 0);
  assert.deepEqual(b.events.at(-1), { tick: 60, type: 'kill', from: null, to: b.units[6].id });
  assert.ok(b.units.every((u) => u.kills === 0 && u.scale === 1));
});

test('予約は軍師が途中で死んでも発動する', () => {
  const b = setup();
  applySchemeOrder(b, 'red', cast(b, 1, 10, 20));
  b.units[5].alive = false;
  b.tick = 60;
  tickSchemes(b);
  assert.equal(b.units[6].hp, ROLE_STATS.melee.hp - 60);
});

test('SCHEMES データ', () => {
  assert.equal(SCHEMES.kakei.dps, 8);
});

const fireAt = (b, scheme, x, y) => {
  applySchemeOrder(b, 'red', cast(b, scheme, x, y));
  b.tick = 60;
  tickSchemes(b);
};

test('火計：森の中心なら半径6、そうでなければ4', () => {
  const b = setup();
  b.map = MAPS.mori;
  fireAt(b, 0, 10, 20);
  assert.equal(b.zones[0].radius, 6);
  const c = setup();
  fireAt(c, 0, 10, 20); // 平原
  assert.equal(c.zones[0].radius, 4);
  const d = setup();
  d.map = MAPS.mori;
  fireAt(d, 0, 10, 10); // 森の外
  assert.equal(d.zones[0].radius, 4);
});

test('落石：谷道の壁ぎわで半径4.5、離れていれば3', () => {
  const b = setup();
  b.map = MAPS.tanimichi;
  b.units.push(mk('melee', 'blue', 3, 10, 24)); // 中心(10,20)から4m。壁(x<=7..13)から3m以内
  fireAt(b, 1, 10, 20); // 壁 x1=7 まで3m
  assert.equal(b.units[9].hp, ROLE_STATS.melee.hp - 60); // 半径4.5なので届く
  const d = setup();
  d.map = MAPS.tanimichi;
  d.units.push(mk('melee', 'blue', 3, 10, 24));
  fireAt(d, 1, 10, 30); // 壁まで約5.8m: ブースト無し、半径3。(10,24)は6m
  assert.equal(d.units[9].hp, ROLE_STATS.melee.hp);
  const e = setup();
  e.map = MAPS.tanimichi;
  e.units.push(mk('melee', 'blue', 3, 10, 23.5));
  fireAt(e, 1, 10, 20); // 3.5mはブーストあり（4.5）なら届く
  assert.equal(e.units[9].hp, ROLE_STATS.melee.hp - 60);
  const f = setup();
  f.units.push(mk('melee', 'blue', 3, 10, 23.5));
  fireAt(f, 1, 10, 20); // 平原：半径3で届かない
  assert.equal(f.units[9].hp, ROLE_STATS.melee.hp);
});

test('落石：高台の上なら半径4.5', () => {
  const b = setup();
  b.map = MAPS.takadai;
  b.units.push(mk('melee', 'blue', 3, 4 + 4, 15)); // 高台(0..8,12.5..18)内の(4,15)から4m
  fireAt(b, 1, 4, 15);
  assert.equal(b.units[9].hp, ROLE_STATS.melee.hp - 60);
  const c = setup();
  c.map = MAPS.takadai;
  c.units.push(mk('melee', 'blue', 3, 4 + 4, 25));
  fireAt(c, 1, 4, 25); // 高台でない（崖からも3m より遠い）
  assert.equal(c.units[9].hp, ROLE_STATS.melee.hp);
});

test('maps 指定の計略は対象外の戦場で wrong-map、使用済みにならない', () => {
  const b = setup();
  const defs = { ...SCHEMES, kawaOnly: { ...SCHEMES.kakei, id: 'kawaOnly', maps: ['kawa'] } };
  b.armies.red.schemes[0] = { id: 'kawaOnly', slots: [0, 1, 2] };
  assert.equal(applySchemeOrder(b, 'red', cast(b, 0, 10, 20), defs), 'wrong-map');
  assert.equal(b.schemeUsed.red[0], false);
  assert.equal(b.pendingSchemes.length, 0);
  assert.equal(b.units[0].busyUntil, 0);
  // 確認順：used は wrong-map より先、wrong-map は no-strategist より先
  b.schemeUsed.red[0] = true;
  assert.equal(applySchemeOrder(b, 'red', cast(b, 0, 10, 20), defs), 'used');
  b.schemeUsed.red[0] = false;
  b.units[5].alive = false;
  assert.equal(applySchemeOrder(b, 'red', cast(b, 0, 10, 20), defs), 'wrong-map');
  b.map = MAPS.kawa;
  assert.equal(applySchemeOrder(b, 'red', cast(b, 0, 10, 20), defs), 'no-strategist');
});

test('登録表：すべての計略に onCast と onFire がある', () => {
  for (const id of Object.keys(SCHEMES)) {
    assert.equal(typeof SCHEME_HANDLERS[id].onCast, 'function', id);
    assert.equal(typeof SCHEME_HANDLERS[id].onFire, 'function', id);
  }
});

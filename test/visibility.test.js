import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';
import { VISIBILITY } from '../src/sim/constants.js';
import { SCHEMES } from '../src/sim/schemes.js';
import { visibleEnemyIds, eventVisibleTo } from '../src/sim/visibility.js';
import { withPotions } from './helpers.js';

const army = () => withPotions({
  slots: ['melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'healer', 'melee'],
  formation: presetFormation('gyorin'), general: 4, strategist: 9, schemes: [],
});
const mk = (mapId = 'heigen') => createBattle({ seed: 1, mapId, red: army(), blue: army() });
const u = (b, team, slot) => b.units.find((x) => x.team === team && x.slot === slot);
// 赤は全員 (10, 2) 付近、青は1体だけ動かして試す
const park = (b) => {
  for (const x of b.units) { x.x = x.team === 'red' ? 2 + x.slot : 18 - x.slot; x.y = x.team === 'red' ? 2 : 38; }
};
const blueIds = (b) => b.units.filter((x) => x.team === 'blue').map((x) => x.id);

test('VISIBILITY の値', () => {
  assert.equal(VISIBILITY.smokeSightRange, 4);
  assert.deepEqual(Object.keys(SCHEMES).filter((id) => SCHEMES[id].secret).sort(), ['dokuana', 'fukuhei', 'kishuu', 'otoshiana']);
});

test('visibleEnemyIds：ふつうは生きている敵が全員見える。倒れた敵は入らない', () => {
  const b = mk();
  assert.deepEqual([...visibleEnemyIds(b, 'red')].sort((a, c) => a - c), blueIds(b));
  const d = u(b, 'blue', 3);
  d.alive = false;
  assert.equal(visibleEnemyIds(b, 'red').has(d.id), false);
});

test('visibleEnemyIds：hiddenRadius より遠い味方しかいなければ見えない。近い味方が1体いれば見える（倒れた味方は数えない）', () => {
  const b = mk();
  park(b);
  const e = u(b, 'blue', 0);
  e.x = 10; e.y = 20; e.hiddenRadius = 2;
  assert.equal(visibleEnemyIds(b, 'red').has(e.id), false);
  const spotter = u(b, 'red', 5);
  spotter.x = 10; spotter.y = 18.5;
  assert.equal(visibleEnemyIds(b, 'red').has(e.id), true);
  spotter.alive = false;
  assert.equal(visibleEnemyIds(b, 'red').has(e.id), false);
});

test('visibleEnemyIds：森の中の敵は 4m 以内の味方からだけ見える', () => {
  const b = mk('mori');
  park(b);
  const e = u(b, 'blue', 0);
  e.x = 10; e.y = 20;
  assert.equal(visibleEnemyIds(b, 'red').has(e.id), false);
  u(b, 'red', 2).x = 10; u(b, 'red', 2).y = 16.5;
  assert.equal(visibleEnemyIds(b, 'red').has(e.id), true);
});

test('visibleEnemyIds：煙の中の敵は smokeSightRange 以内の味方からだけ見える', () => {
  const b = mk();
  park(b);
  const e = u(b, 'blue', 0);
  e.x = 10; e.y = 20;
  b.zones.push({ id: 1, kind: 'smoke', team: 'blue', x: 10, y: 20, radius: 4, untilTick: 999, source: 'enmaku' });
  assert.equal(visibleEnemyIds(b, 'red').has(e.id), false);
  u(b, 'red', 2).x = 10; u(b, 'red', 2).y = 16;
  assert.equal(visibleEnemyIds(b, 'red').has(e.id), true);
});

test('visibleEnemyIds：赤と青で鏡写し', () => {
  const b = mk('mori');
  for (const x of b.units) {
    const rx = 3 + x.slot * 1.5; const ry = 12 + (x.slot % 3) * 3;
    if (x.team === 'red') { x.x = rx; x.y = ry; } else { x.x = 20 - rx; x.y = 40 - ry; }
  }
  const slotsOf = (team) => [...visibleEnemyIds(b, team)].map((id) => b.units.find((x) => x.id === id).slot).sort((a, c) => a - c);
  assert.deepEqual(slotsOf('red'), slotsOf('blue'));
  assert.ok(slotsOf('red').length < 10);
});

const opts = (show, coords) => ({ show, coords });

test('eventVisibleTo：自分の軍の出来事はすべて見せる', () => {
  const b = mk();
  for (const id of ['otoshiana', 'fukuhei', 'kakei']) {
    assert.deepEqual(eventVisibleTo({ tick: 0, type: 'scheme-cast', team: 'red', id, x: 3, y: 4 }, 'red', b), opts(true, true));
  }
  assert.deepEqual(eventVisibleTo({ tick: 0, type: 'object', action: 'place', kind: 'trap', team: 'red', id: 1, x: 1, y: 1 }, 'red', b), opts(true, true));
});

test('eventVisibleTo：敵の隠れる計略（落とし穴・毒落とし穴・伏兵・奇襲）は名前だけ、ほかの計略は場所も', () => {
  const b = mk();
  for (const type of ['scheme-cast', 'scheme']) {
    for (const id of ['otoshiana', 'dokuana', 'fukuhei', 'kishuu']) {
      assert.deepEqual(eventVisibleTo({ tick: 0, type, team: 'blue', id, x: 3, y: 4 }, 'red', b), opts(true, false), `${type} ${id}`);
    }
    assert.deepEqual(eventVisibleTo({ tick: 0, type, team: 'blue', id: 'kakei', x: 3, y: 4 }, 'red', b), opts(true, true));
  }
});

test('eventVisibleTo：敵の罠を置いたことは見せない。踏まれたら見せる。敵の柵・旗は見せる', () => {
  const b = mk();
  const ev = (action, kind) => ({ tick: 0, type: 'object', action, kind, team: 'blue', id: 1, x: 3, y: 4 });
  assert.deepEqual(eventVisibleTo(ev('place', 'trap'), 'red', b), opts(false, false));
  assert.deepEqual(eventVisibleTo(ev('trigger', 'trap'), 'red', b), opts(true, true));
  assert.deepEqual(eventVisibleTo(ev('place', 'fence'), 'red', b), opts(true, true));
  assert.deepEqual(eventVisibleTo(ev('destroy', 'fence'), 'red', b), opts(true, true));
  assert.deepEqual(eventVisibleTo(ev('place', 'decoy'), 'red', b), opts(true, true));
});

test('eventVisibleTo：見えない敵からの攻撃・撃破は、当たったことだけ（どこから来たかは出さない）', () => {
  const b = mk();
  park(b);
  const e = u(b, 'blue', 6);
  const mine = u(b, 'red', 0);
  const atk = { tick: 0, type: 'attack', from: e.id, to: mine.id, amount: 10 };
  const kill = { tick: 0, type: 'kill', from: e.id, to: mine.id };
  assert.deepEqual(eventVisibleTo(atk, 'red', b), opts(true, true));
  e.hiddenRadius = 1;
  assert.deepEqual(eventVisibleTo(atk, 'red', b), opts(true, false));
  assert.deepEqual(eventVisibleTo(kill, 'red', b), opts(true, false));
  // 自分の攻撃・計略での撃破（from null）は見せる
  assert.deepEqual(eventVisibleTo({ tick: 0, type: 'attack', from: mine.id, to: e.id, amount: 1 }, 'red', b), opts(true, true));
  assert.deepEqual(eventVisibleTo({ tick: 0, type: 'kill', from: null, to: mine.id }, 'red', b), opts(true, true));
  assert.deepEqual(eventVisibleTo({ tick: 0, type: 'attack', from: e.id, to: 'fort:red', amount: 1 }, 'red', b), opts(true, false));
});

test('eventVisibleTo：敵の戦場の天使は、よみがえった鬼が見えるときだけ場所も', () => {
  const b = mk();
  park(b);
  const e = u(b, 'blue', 1);
  const ev = { tick: 0, type: 'ultimate', team: 'blue', id: 'tenshi', revived: e.id, x: e.x, y: e.y };
  assert.deepEqual(eventVisibleTo(ev, 'red', b), opts(true, true));
  e.hiddenRadius = 1;
  assert.deepEqual(eventVisibleTo(ev, 'red', b), opts(true, false));
  assert.deepEqual(eventVisibleTo({ tick: 0, type: 'ultimate', team: 'blue', id: 'berserker' }, 'red', b), opts(true, true));
});

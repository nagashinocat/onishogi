import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heroLines, tookGeneral } from '../../web/src/game/heroes.js';
import { initialWardrobe, setName } from '../../web/src/game/wardrobe.js';

const u = (id, team, slot, role, extra = {}) => ({ id, team, slot, role, isGeneral: false, alive: true, kills: 0, ...extra });
function make(extra = {}) {
  return {
    result: { winner: 'red' },
    units: [
      u('r0', 'red', 0, 'melee', { kills: 4 }),
      u('r1', 'red', 1, 'ranged', { isGeneral: true }),
      u('b0', 'blue', 0, 'melee'),
      u('b1', 'blue', 1, 'balance', { isGeneral: true, alive: false }),
    ],
    events: [{ tick: 5, type: 'kill', from: 'r0', to: 'b1' }, ...[1, 2, 3].map((i) => ({ tick: 6 + i, type: 'kill', from: 'r0', to: `x${i}` }))],
    ...extra,
  };
}
const named = setName(setName(initialWardrobe(), 0, 'ごん太'), 1, 'たま');

test('将を討った鬼・いちばん倒した鬼・生きのこった将', () => {
  assert.deepEqual(heroLines(make(), 'red', named), ['ごん太が将を討ち取った！', 'ごん太が4体たおした！', '将のたまが生きのこった！']);
});

test('名前がない鬼は役職名', () => {
  const st = setName(initialWardrobe(), 1, 'たま');
  assert.equal(heroLines(make(), 'red', st)[0], '近接の鬼が将を討ち取った！');
});

test('名前が1つもないと空', () => {
  assert.deepEqual(heroLines(make(), 'red', initialWardrobe()), []);
});

test('計略で倒れた将は討ち取ったに入らない', () => {
  const b = make({ events: [{ tick: 5, type: 'kill', from: null, to: 'b1' }] });
  assert.equal(tookGeneral(b, 'red'), false);
  assert.ok(!heroLines(b, 'red', named).some((l) => l.includes('討ち取った')));
});

test('相手の軍の鬼の名前は出ない・青で遊んでも自軍の slot を使う', () => {
  const b = make({ result: { winner: 'blue' }, events: [{ tick: 5, type: 'kill', from: 'b0', to: 'r1' }] });
  b.units[1].alive = false; b.units[1].isGeneral = true; b.units[3].alive = true;
  const st = setName(initialWardrobe(), 0, 'ごん太');
  const lines = heroLines(b, 'blue', st);
  assert.equal(lines[0], 'ごん太が将を討ち取った！'); // 青 slot0 = b0
  assert.ok(!lines.some((l) => l.includes('4体'))); // 赤の kills は数えない
});

test('負けたときは生きのこったの行なし・1体だけなら倒した行なし', () => {
  const b = make({ result: { winner: 'blue' }, events: [{ tick: 5, type: 'kill', from: 'r0', to: 'b1' }] });
  b.units[0].kills = 1;
  assert.deepEqual(heroLines(b, 'red', named), ['ごん太が将を討ち取った！']);
});

test('撃破数は kills ではなく出来事から数える（sim の kills は5で止まる）', () => {
  const ev = Array.from({ length: 6 }, (_, i) => ({ tick: i, type: 'kill', from: 'r0', to: `x${i}` }));
  const b = make({ events: ev });
  b.units[0].kills = 5;
  assert.ok(heroLines(b, 'red', named).includes('ごん太が6体たおした！'));
});

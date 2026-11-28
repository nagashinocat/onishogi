import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, stepBattle } from '../../src/sim/battle.js';
import { ownSchemeMarks } from '../../web/src/game/schemeMarks.js';
import { STAGES } from '../../web/src/game/stages.js';

const s4 = STAGES.find((s) => s.id === 's4'); // 青は伏兵と火計を持つ
const mine = STAGES.find((s) => s.id === 's2').enemy; // 逆茂木
const s5 = STAGES.find((s) => s.id === 's5').enemy; // 水攻め（川だけ）・毒煙

test('自軍の計略の置き場所だけを返す（相手の置き場所は入らない）', () => {
  const b = createBattle({ seed: 1, mapId: 'mori', red: mine, blue: s4.enemy });
  const red = ownSchemeMarks(b, 'red');
  assert.deepEqual(red.map((m) => m.id), ['sakamogi']);
  assert.deepEqual({ x: red[0].x, y: red[0].y }, { x: b.schemePlaces.red[0].x, y: b.schemePlaces.red[0].y });
  for (const p of b.schemePlaces.blue) assert.ok(!red.some((m) => m.x === p.x && m.y === p.y), '相手の場所が入っている');
  const blue = ownSchemeMarks(b, 'blue');
  assert.deepEqual(blue.map((m) => m.id), ['fukuhei', 'kakei']);
  assert.deepEqual(blue.map((m) => [m.x, m.y]), b.schemePlaces.blue.map((p) => [p.x, p.y]));
});

test('使った計略は used、この戦場で使えない計略は出さない', () => {
  const b = createBattle({ seed: 1, mapId: 'mori', red: s5, blue: s4.enemy });
  assert.deepEqual(ownSchemeMarks(b, 'red').map((m) => [m.id, m.index, m.used]), [['dokuen', 1, false]]);
  b.schemeUsed.red[1] = true;
  assert.equal(ownSchemeMarks(b, 'red')[0].used, true);
  // 壊れた・試しの battle でも落ちない
  assert.deepEqual(ownSchemeMarks({}, 'red'), []);
  stepBattle(b, { red: [], blue: [] });
});

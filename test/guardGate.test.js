import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';
import { GUARD_FORT_ANSWER_TICKS } from '../src/sim/constants.js';
import { withPotions } from './helpers.js';

// 城攻め（shiro）：門を外から射る敵に、砦守りの遠距離が答える（門から出て射程まで寄り、倒したら持ち場へ戻る）
const army = (stances) => withPotions({
  slots: ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance'],
  formation: presetFormation('gyorin'), general: 2, strategist: null, schemes: [], stances,
});
const all = (s) => Array(10).fill(s);
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

// guard 側の砦守りの軍と、相手は遠距離1体だけ（ほかは倒れている。将は遠くで止まって無敵）
function setup(guard) {
  const sieger = guard === 'red' ? 'blue' : 'red';
  const b = createBattle({ seed: 1, mapId: 'shiro', [guard]: army(all('guardFort')), [sieger]: army(all('siege')) });
  const s = sieger === 'red' ? 1 : -1; // 鏡写しの向き：赤の座標 (x, y) は青で (20 − x, 40 − y)
  const at = (x, y) => (sieger === 'blue' ? { x, y } : { x: 20 - x, y: 40 - y });
  for (const u of b.units) {
    if (u.team !== sieger) continue;
    if (u.isGeneral) { Object.assign(u, at(1, 38)); u.holdUntil = Infinity; u.atk = 0; u.hp = 1e9; u.maxHp = 1e9; continue; }
    if (u.slot !== 4) { u.alive = false; u.hp = 0; continue; }
    Object.assign(u, at(10, 23)); // 門（守る側の門の外の縁から 9.5 m）を射る位置。そこから動かない
    u.holdUntil = Infinity;
    u.hp = 1e6; u.maxHp = 1e6;
  }
  return { b, archer: b.units.find((u) => u.team === sieger && u.slot === 4), s };
}

function run(guard, { noSieger = false } = {}) {
  const { b, archer } = setup(guard);
  if (noSieger) { archer.alive = false; archer.hp = 0; }
  const mine = b.units.find((u) => u.team === guard && u.slot === 4); // 守る側の遠距離
  let shotGate = -1, answered = -1, died = -1;
  const trace = [];
  for (let t = 0; t < 1200 && !b.result; t++) {
    b.events = [];
    stepBattle(b, {});
    if (shotGate < 0 && b.events.some((e) => e.type === 'attack' && e.from === archer.id && String(e.to).startsWith('object:'))) shotGate = t;
    if (answered < 0 && b.events.some((e) => e.type === 'attack' && e.from === mine.id && e.to === archer.id)) answered = t;
    // 答えてから少したったら、門を射る敵は倒れたことにする（そのあと持ち場へ戻るかを見る）
    if (answered >= 0 && t === answered + 40 && archer.alive) { archer.alive = false; archer.hp = 0; }
    if (died < 0 && !archer.alive) died = t;
    trace.push([mine.x, mine.y]);
  }
  return { b, mine, shotGate, answered, died, trace };
}

test('城攻め：門を外から射る敵に、砦守りの遠距離が答えて撃つ（守る範囲の外でも）', () => {
  const r = run('red');
  assert.ok(r.shotGate >= 0, '相手が門を射ていない');
  assert.ok(r.answered >= 0, '砦守りの遠距離が答えない');
  assert.ok(r.answered <= r.shotGate + GUARD_FORT_ANSWER_TICKS + 200, `答えるのが遅い ${r.shotGate} → ${r.answered}`);
});

test('城攻め：門を射る敵を倒したら、砦守りは持ち場へ戻る', () => {
  const r = run('red');
  // 持ち場：門を射る敵がいないときに落ちつく場所
  const post = run('red', { noSieger: true }).mine;
  assert.ok(r.died >= 0);
  const out = r.trace.reduce((m, [x, y]) => Math.max(m, dist({ x, y }, post)), 0);
  assert.ok(out > 3, `持ち場から出ていない（最大 ${out.toFixed(2)} m）`);
  assert.ok(dist(r.mine, post) < 0.5, `持ち場へ戻らない：(${r.mine.x.toFixed(2)}, ${r.mine.y.toFixed(2)}) 持ち場 (${post.x.toFixed(2)}, ${post.y.toFixed(2)})`);
});

test('城攻め：門を射る敵への答えは、赤と青で鏡写し', () => {
  const red = run('red');
  const blue = run('blue');
  assert.equal(red.answered, blue.answered);
  assert.equal(red.died, blue.died);
  assert.equal(red.trace.length, blue.trace.length);
  red.trace.forEach(([x, y], i) => {
    const [bx, by] = blue.trace[i];
    assert.ok(Math.abs(x - (20 - bx)) < 1e-9 && Math.abs(y - (40 - by)) < 1e-9, `刻み ${i}: (${x}, ${y}) と (${bx}, ${by})`);
  });
});

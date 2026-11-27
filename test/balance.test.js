import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compositions, roundRobin, armyFor, DEFAULT_VARIANTS } from '../tools/balance.js';

test('compositions(5) は10通りで、どれも合計10', () => {
  const comps = compositions(5);
  assert.equal(comps.length, 10);
  for (const c of comps) assert.equal(c.melee + c.balance + c.ranged + c.healer, 10);
});

test('roundRobin の勝ち+負け+引き分けは全組み合わせで同じ', () => {
  const comps = compositions(5);
  const rows = roundRobin(comps, 'heigen', [1]);
  const valid = comps.filter((c) => c.melee + c.balance + c.ranged > 0);
  assert.equal(rows.length, valid.length);
  const totals = rows.map((r) => r.wins + r.losses + r.draws);
  assert.ok(totals[0] > 0);
  for (const t of totals) assert.equal(t, totals[0]);
  for (const r of rows) assert.ok(r.winRate >= 0 && r.winRate <= 1);
});

test('roundRobin は将の位置（先頭・最後の非ヒーラー）と陣形（魚鱗・鶴翼）の全組で測る', () => {
  assert.deepEqual(DEFAULT_VARIANTS.map((v) => [v.general, v.formation]),
    [['first', 'gyorin'], ['last', 'gyorin'], ['first', 'kakuyoku'], ['last', 'kakuyoku']]);
  const comps = compositions(5);
  const valid = comps.filter((c) => c.melee + c.balance + c.ranged > 0);
  const rows = roundRobin(comps, 'heigen', [1]);
  const V = DEFAULT_VARIANTS.length;
  for (const r of rows) {
    // 自分の各型 × 相手の各編成・各型 × 赤青
    assert.equal(r.wins + r.losses + r.draws, valid.length * V * V * 2);
    assert.deepEqual(Object.keys(r.byVariant), DEFAULT_VARIANTS.map((v) => v.id));
    const avg = Object.values(r.byVariant).reduce((s, x) => s + x, 0) / V;
    assert.ok(Math.abs(avg - r.winRate) < 1e-9);
  }
});

test('armyFor：将の位置と陣形が型どおり', () => {
  const c = { melee: 2, balance: 2, ranged: 2, healer: 4 };
  const first = armyFor(c, { general: 'first', formation: 'gyorin' });
  const last = armyFor(c, { general: 'last', formation: 'kakuyoku' });
  assert.deepEqual(first.slots, ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'healer', 'healer', 'healer', 'healer']);
  assert.equal(first.general, 0);
  assert.equal(first.formation.name, '魚鱗');
  assert.equal(last.general, 5);
  assert.equal(last.formation.name, '鶴翼');
});

test('1つの型だけを指定しても動く（以前の表と同じ数の試合）', () => {
  const comps = compositions(5);
  const valid = comps.filter((c) => c.melee + c.balance + c.ranged > 0);
  const rows = roundRobin(comps, 'heigen', [1], [DEFAULT_VARIANTS[0]]);
  for (const r of rows) assert.equal(r.wins + r.losses + r.draws, valid.length * 2);
});

test('armyFor：ヒーラーの slot は heal、ほかは null', () => {
  const a = armyFor({ melee: 3, balance: 3, ranged: 2, healer: 2 });
  assert.deepEqual(a.potions, [null, null, null, null, null, null, null, null, 'heal', 'heal']);
});

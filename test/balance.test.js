import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compositions, roundRobin } from '../tools/balance.js';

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

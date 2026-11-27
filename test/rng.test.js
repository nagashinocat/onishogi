import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/sim/rng.js';

test('同じシードなら同じ並び', () => {
  const a = createRng(42), b = createRng(42);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
});
test('違うシードなら違う並び', () => {
  assert.notEqual(createRng(1).next(), createRng(2).next());
});
test('next は 0以上1未満、int(6) は 0..5', () => {
  const r = createRng(7);
  for (let i = 0; i < 1000; i++) {
    const v = r.next(); assert.ok(v >= 0 && v < 1);
    const k = r.int(6); assert.ok(Number.isInteger(k) && k >= 0 && k < 6);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roadRows } from '../../web/src/game/stageRoad.js';

test('道の地図：巻物の高さに合わせて行を広げ、下から其の一…と重ならずに並べる', () => {
  const heights = [80, 140, 60, 120, 100, 90];
  const L = roadRows(heights, { top: 128, bottom: 18, gap: 10, minRow: 84 });
  assert.equal(L.ys.length, 6);
  // 下から上へ（y は上が 0）
  for (let i = 1; i < 6; i++) assert.ok(L.ys[i] < L.ys[i - 1]);
  // となりの巻物どうしは gap 以上はなれる（中心 ± 高さ/2）
  for (let i = 1; i < 6; i++) {
    const lowerTop = L.ys[i - 1] - heights[i - 1] / 2;
    const upperBottom = L.ys[i] + heights[i] / 2;
    assert.ok(lowerTop - upperBottom >= 10 - 1e-9, `row ${i}`);
  }
  // 一番下は bottom の上、一番上はお城の下
  assert.ok(L.height - (L.ys[0] + heights[0] / 2) >= 18 - 1e-9);
  assert.ok(L.ys[5] - heights[5] / 2 >= 128 - 1e-9);
  // 低い巻物でも行は minRow
  const S = roadRows([20, 20], { top: 0, bottom: 0, gap: 0, minRow: 84 });
  assert.equal(S.height, 168);
  assert.deepEqual(S.ys, [126, 42]);
});

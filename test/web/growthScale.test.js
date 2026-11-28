// 倒した鬼が大きくなるのが見えない（plan 5 Task 1）：シミュレーションの scale（1撃破で 1.08）は表示まで届いていたが、
// 8% では小さな鬼の見た目がほとんど変わらなかった。表示では大きくなる分を強めて描く
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { growthDisplayScale } from '../../web/src/render/units.js';
import { GROWTH } from '../../src/sim/constants.js';

test('撃破0の鬼は大きさ1のまま', () => {
  assert.equal(growthDisplayScale(1), 1);
  assert.equal(growthDisplayScale(undefined), 1);
});

test('1体倒すと見た目で15%以上大きくなり、倒すほど大きくなる（上限まで）', () => {
  const sizes = [];
  for (let k = 0; k <= GROWTH.maxKills; k++) sizes.push(growthDisplayScale(1 + GROWTH.scalePerKill * k));
  assert.ok(sizes[1] >= 1.15, `1撃破 ${sizes[1]}`);
  for (let k = 1; k < sizes.length; k++) assert.ok(sizes[k] > sizes[k - 1]);
  assert.ok(sizes.at(-1) <= 2, `最大 ${sizes.at(-1)}`);
});

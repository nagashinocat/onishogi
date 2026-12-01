// 鬼を大きく見せる小窓：カメラの寄り方（DOM・3D なしで決まる部分）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stageFraming, STAGE_FOV } from '../../web/src/ui/stageFraming.js';

const H = 1.9;
const seen = (f, aspect) => {
  // その距離で見える縦・横の幅（m）
  const vh = 2 * f.dist * Math.tan((STAGE_FOV * Math.PI) / 360);
  return { vh, vw: vh * aspect };
};

test('提灯ざお・頭の飾りがあると引く（高さの分だけ）', () => {
  const plain = stageFraming(H, false, false, 0.6);
  const pole = stageFraming(H, true, false, 0.6);
  const top = stageFraming(H, false, true, 0.6);
  const both = stageFraming(H, true, true, 0.6);
  assert.ok(pole.dist > plain.dist);
  assert.ok(top.dist > plain.dist);
  assert.ok(both.dist >= Math.max(pole.dist, top.dist));
});

test('ねらう高さは、飾りがあるほど上がる', () => {
  const plain = stageFraming(H, false, false, 0.6);
  const both = stageFraming(H, true, true, 0.6);
  assert.ok(both.lookY > plain.lookY);
  assert.ok(plain.lookY > 0 && plain.lookY < H);
});

test('縦長でも横長でも、足もとから頭の飾りまで全部入る', () => {
  for (const aspect of [0.45, 0.6, 1, 1.6, 2.4]) {
    for (const [pole, top] of [[false, false], [true, false], [false, true], [true, true]]) {
      const f = stageFraming(H, pole, top, aspect);
      const { vh, vw } = seen(f, aspect);
      const need = H * (1 + (pole ? 0.3 : 0) + (top ? 0.18 : 0));
      assert.ok(vh >= need - 1e-9, `縦 aspect=${aspect}`);
      assert.ok(vw >= H * 0.5 * (pole ? 1.5 : 1.2) - 1e-9, `横 aspect=${aspect}`);
      assert.ok(f.lookY - vh / 2 <= 1e-9, '足もとが切れない');
      assert.ok(f.lookY + vh / 2 >= need - 1e-9 + 0, '頭の上まで入る');
    }
  }
});

test('細長い窓ほど遠くなる（横が収まるように）', () => {
  assert.ok(stageFraming(H, true, true, 0.3).dist > stageFraming(H, true, true, 1.2).dist);
});

test('おかしな値でも有限の数を返す', () => {
  for (const a of [0, NaN, -1, Infinity]) {
    const f = stageFraming(NaN, true, true, a);
    assert.ok(Number.isFinite(f.dist) && Number.isFinite(f.lookY));
  }
});

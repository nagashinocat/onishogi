// 福引の画面の流れ（DOM なしの状態機械）と、画面に出す小さな計算のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fukubikiStep, IDLE, pityLeft, pityText, shardText, forcedRng, SPIN_MS,
} from '../../web/src/game/fukubikiFlow.js';
import { pull, PULL_COST, PITY_AFTER, SHARDS_PER_EXCHANGE } from '../../web/src/game/fukubiki.js';
import { initialWardrobe } from '../../web/src/game/wardrobe.js';

test('はじめは idle', () => {
  assert.deepEqual(IDLE, { phase: 'idle' });
});

test('idle →（回す・小判あり）spinning → （時間）reveal →（とじる）idle', () => {
  const a = fukubikiStep(IDLE, { type: 'spin', koban: PULL_COST });
  assert.equal(a.state.phase, 'spinning');
  assert.equal(a.action, 'pull');
  const b = fukubikiStep(a.state, { type: 'time' });
  assert.equal(b.state.phase, 'reveal');
  assert.equal(b.action, null);
  const c = fukubikiStep(b.state, { type: 'close' });
  assert.equal(c.state.phase, 'idle');
  assert.equal(c.action, null);
});

test('spinning 中の「回す」は無視（連打しても1回ずつ）', () => {
  const a = fukubikiStep(IDLE, { type: 'spin', koban: 999 });
  const b = fukubikiStep(a.state, { type: 'spin', koban: 999 });
  assert.equal(b.state, a.state);
  assert.equal(b.action, null);
  assert.equal(b.notice, undefined);
});

test('reveal 中の「回す」も無視（当たりを閉じてから）', () => {
  const r = fukubikiStep(fukubikiStep(IDLE, { type: 'spin', koban: 99 }).state, { type: 'time' }).state;
  const b = fukubikiStep(r, { type: 'spin', koban: 99 });
  assert.equal(b.state, r);
  assert.equal(b.action, null);
});

test('小判なしの「回す」は idle のまま notice:koban', () => {
  const a = fukubikiStep(IDLE, { type: 'spin', koban: PULL_COST - 1 });
  assert.equal(a.state.phase, 'idle');
  assert.equal(a.action, null);
  assert.equal(a.notice, 'koban');
  const b = fukubikiStep(IDLE, { type: 'spin' }); // 数がわからないときも回さない
  assert.equal(b.state.phase, 'idle');
  assert.equal(b.notice, 'koban');
});

test('引けなかった（pull の error）ときは spinning から idle にもどる', () => {
  const a = fukubikiStep(IDLE, { type: 'spin', koban: 99 });
  const b = fukubikiStep(a.state, { type: 'fail' });
  assert.equal(b.state.phase, 'idle');
  assert.equal(b.notice, 'koban');
});

test('かけらで交換：idle からすぐ reveal（回さない）。回っている間・当たりの間は交換しない', () => {
  const a = fukubikiStep(IDLE, { type: 'exchange' });
  assert.equal(a.state.phase, 'reveal');
  assert.equal(a.action, null);
  const s = fukubikiStep(IDLE, { type: 'spin', koban: 99 }).state;
  assert.equal(fukubikiStep(s, { type: 'exchange' }).state, s);
  assert.equal(fukubikiStep(a.state, { type: 'exchange' }).state, a.state);
});

test('場ちがいのできごとは何もしない', () => {
  assert.equal(fukubikiStep(IDLE, { type: 'time' }).state, IDLE);
  assert.equal(fukubikiStep(IDLE, { type: 'close' }).state, IDLE);
  const s = fukubikiStep(IDLE, { type: 'spin', koban: 99 }).state;
  assert.equal(fukubikiStep(s, { type: 'close' }).state, s); // 回っている途中では閉じない
  assert.equal(fukubikiStep(IDLE, null).state, IDLE);
  assert.equal(fukubikiStep(IDLE, { type: 'nope' }).state, IDLE);
});

test('回る時間は約1.4秒', () => {
  assert.ok(SPIN_MS >= 1200 && SPIN_MS <= 1600);
});

test('天井のめやす：あと何回までに赤以上が出るか', () => {
  const st = initialWardrobe();
  assert.equal(pityLeft({ ...st, pity: 0 }), PITY_AFTER + 1);
  assert.equal(pityLeft({ ...st, pity: 7 }), 4);
  assert.equal(pityLeft({ ...st, pity: PITY_AFTER }), 1);
  assert.equal(pityLeft({ ...st, pity: PITY_AFTER + 5 }), 1);
  assert.equal(pityText({ ...st, pity: PITY_AFTER }), 'つぎは赤以上がかならず出るよ！');
  assert.equal(pityText({ ...st, pity: 7 }), 'あと4回までに赤以上がかならず出るよ');
});

test('天井のめやすは本物の pull と合う（その回数のうちに必ず赤以上）', () => {
  // 白・青しか出ない乱数でも、pityLeft 回目には赤以上
  for (const start of [0, 3, 9, 10]) {
    let st = { ...initialWardrobe(), koban: 10000, pity: start };
    const n = pityLeft(st);
    let got = null;
    for (let i = 1; i <= n; i++) {
      const r = pull(st, () => 0.05); // 0.05*100=5 → 白（天井なら赤）
      st = r.st;
      if (r.ball === 'red' || r.ball === 'gold') { got = i; break; }
    }
    assert.equal(got, n, `pity=${start}`);
  }
});

test('かけらの字', () => {
  assert.equal(shardText({ shards: 7 }), `${7}/${SHARDS_PER_EXCHANGE}`);
  assert.equal(shardText({ shards: 23 }), `23/${SHARDS_PER_EXCHANGE}`);
});

test('forcedRng（開発・撮影用）で玉の色を決められる。小判は本物どおり減る', () => {
  for (const ball of ['white', 'blue', 'red', 'gold']) {
    const st = { ...initialWardrobe(), koban: 100 };
    const r = pull(st, forcedRng(ball, st));
    assert.equal(r.ball, ball);
    assert.equal(r.st.koban, 100 - PULL_COST);
  }
  // 天井のときは赤か金だけ
  const st = { ...initialWardrobe(), koban: 100, pity: PITY_AFTER };
  assert.equal(pull(st, forcedRng('gold', st)).ball, 'gold');
  assert.equal(pull(st, forcedRng('red', st)).ball, 'red');
  // 小判が足りなければ forcedRng でも引けない
  assert.equal(pull({ ...initialWardrobe(), koban: 0 }, forcedRng('gold', initialWardrobe())).error, 'koban');
});

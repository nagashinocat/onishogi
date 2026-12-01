import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PULL_COST, FIRST_GIFT, RARITY_WEIGHTS, PITY_AFTER, SHARDS_PER_EXCHANGE, pull, exchange, kobanFor, claimGift } from '../../web/src/game/fukubiki.js';
import { initialWardrobe, PRIZES } from '../../web/src/game/wardrobe.js';

const rich = (extra = {}) => ({ ...initialWardrobe(), koban: 3000, ...extra });
const fixed = (v) => () => v;

test('定数', () => {
  assert.deepEqual([PULL_COST, FIRST_GIFT, PITY_AFTER, SHARDS_PER_EXCHANGE], [30, 60, 10, 10]);
  assert.deepEqual(RARITY_WEIGHTS, { white: 62, blue: 27, red: 9, gold: 2 });
});

test('小判不足は error で state そのまま', () => {
  const st = { ...initialWardrobe(), koban: 29 };
  const r = pull(st, fixed(0));
  assert.equal(r.error, 'koban');
  assert.equal(r.st, st);
});

test('rng 0 は白、0.999 は金。小判が30減る', () => {
  const a = pull(rich(), fixed(0));
  assert.equal(a.ball, 'white');
  assert.equal(a.st.koban, 3000 - 30);
  assert.equal(a.prize.rarity, 'white');
  assert.ok(a.st.owned.includes(a.prize.id));
  assert.equal(a.pity, false);
  const b = pull(rich(), fixed(0.999));
  assert.equal(b.ball, 'gold');
  assert.equal(b.prize.rarity, 'gold');
  assert.equal(pull(rich(), fixed(0.7)).ball, 'blue');
  assert.equal(pull(rich(), fixed(0.9)).ball, 'red');
});

test('天井：白・青が10回続いたら次は赤以上、出たら pity は0', () => {
  let st = rich();
  for (let i = 0; i < PITY_AFTER; i++) {
    const r = pull(st, fixed(i % 2 ? 0.7 : 0));
    assert.ok(r.ball === 'white' || r.ball === 'blue');
    st = r.st;
  }
  assert.equal(st.pity, 10);
  const r = pull(st, fixed(0));
  assert.equal(r.pity, true);
  assert.equal(r.ball, 'red');
  assert.equal(r.st.pity, 0);
  assert.equal(pull(st, fixed(0.95)).ball, 'gold');
  // 天井でなくても赤が出れば戻る
  assert.equal(pull({ ...st, pity: 4 }, fixed(0.9)).st.pity, 0);
});

test('重複はかけら+1で owned は増えない。全部持っていても回せる', () => {
  const all = rich({ owned: PRIZES.map((p) => p.id) });
  const r = pull(all, fixed(0));
  assert.equal(r.duplicate, true);
  assert.equal(r.st.shards, 1);
  assert.equal(r.st.owned.length, 33);
});

test('exchange', () => {
  const st = rich({ shards: 10 });
  const r = exchange(st, 'hair-gold');
  assert.equal(r.shards, 0);
  assert.ok(r.owned.includes('hair-gold'));
  assert.equal(exchange(rich({ shards: 9 }), 'hair-gold'), null);
  assert.equal(exchange(r.shards === 0 ? { ...r, shards: 10 } : r, 'hair-gold'), null);
  assert.equal(exchange(st, 'nope'), null);
});

test('kobanFor', () => {
  assert.equal(kobanFor({ mode: 'stage', outcome: 'win', firstClear: true, tookGeneral: true }), 70);
  assert.equal(kobanFor({ mode: 'stage', outcome: 'win', firstClear: true }), 60);
  assert.equal(kobanFor({ mode: 'stage', outcome: 'win' }), 20);
  assert.equal(kobanFor({ mode: 'stage', outcome: 'win', tookGeneral: true }), 30);
  assert.equal(kobanFor({ mode: 'stage', outcome: 'lose' }), 5);
  assert.equal(kobanFor({ mode: 'stage', outcome: 'draw', firstClear: true }), 5);
  assert.equal(kobanFor({ mode: 'challenge', outcome: 'win', tookGeneral: true }), 20);
  assert.equal(kobanFor({ mode: 'sender', outcome: 'win' }), 20);
  assert.equal(kobanFor({ mode: 'challenge', outcome: 'lose' }), 5);
});

test('claimGift は1回目だけ60', () => {
  const a = claimGift(initialWardrobe());
  assert.equal(a.amount, 60);
  assert.equal(a.st.koban, 60);
  const b = claimGift(a.st);
  assert.equal(b.amount, 0);
  assert.equal(b.st.koban, 60);
});

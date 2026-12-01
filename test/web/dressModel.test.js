import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prizesOfPart, partCounts, collectedCount, tagStyleOf, typeName } from '../../web/src/game/dressModel.js';
import { initialWardrobe, SLOTS, PRIZES, NAME_MAX } from '../../web/src/game/wardrobe.js';

test('partCounts は10種で、持っている数を数える', () => {
  const st = { ...initialWardrobe(), owned: ['hair-pink', 'hair-gold', 'tag-sakura'] };
  const c = partCounts(st);
  assert.deepEqual(c.map((x) => x.part), [...SLOTS]);
  assert.equal(c.find((x) => x.part === 'hair').owned, 2);
  assert.equal(c.find((x) => x.part === 'hair').total, 5);
  assert.equal(c.find((x) => x.part === 'tag').owned, 1);
  assert.equal(c.find((x) => x.part === 'mask').owned, 0);
  assert.equal(c.reduce((n, x) => n + x.total, 0), PRIZES.length);
});

test('prizesOfPart は持っているかを付ける', () => {
  const st = { ...initialWardrobe(), owned: ['top-kasa'] };
  const l = prizesOfPart(st, 'top');
  assert.equal(l.length, 4);
  assert.deepEqual(l.filter((x) => x.owned).map((x) => x.prize.id), ['top-kasa']);
});

test('tagStyleOf は名札の景品の絵柄、なければ null（木）', () => {
  assert.equal(tagStyleOf({ tag: 'tag-gold' }), 'gold');
  assert.equal(tagStyleOf({}), null);
  assert.equal(tagStyleOf({ tag: 'nope' }), null);
});

test('typeName は6文字で切り、キャレットを文字の中に置く', () => {
  assert.deepEqual(typeName('ごん太', 3), { value: 'ごん太', caret: 3 });
  const r = typeName('あいうえおかき', 7);
  assert.equal(r.value, 'あいうえおか');
  assert.ok(r.caret <= r.value.length);
  const e = typeName('😀😀😀😀😀😀😀', 14);
  assert.equal(Array.from(e.value).length, NAME_MAX);
  assert.ok(e.caret <= e.value.length);
});

test('<b>x</b> は字のまま残る（タグにはしない。表示側は textContent）', () => {
  assert.equal(typeName('<b>x</b>', 8).value, '<b>x</b'.slice(0, 6));
});

test('collectedCount は持っている景品の数と全部の数（33）', () => {
  assert.deepEqual(collectedCount(initialWardrobe()), { owned: 0, total: PRIZES.length });
  assert.equal(PRIZES.length, 33);
  const st = { ...initialWardrobe(), owned: ['hair-pink', 'tag-sakura', 'nanika-nai-id'] };
  assert.deepEqual(collectedCount(st), { owned: 2, total: 33 });
  assert.deepEqual(collectedCount({ ...initialWardrobe(), owned: PRIZES.map((p) => p.id) }), { owned: 33, total: 33 });
});

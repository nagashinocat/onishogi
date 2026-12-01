import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SLOTS, SLOT_NAMES, PRIZES, prizeOf, NAME_MAX, cleanName, loadWardrobe, saveWardrobe, updateWardrobe,
  setName, setLook, setTagsOn, nameOf, initialWardrobe,
} from '../../web/src/game/wardrobe.js';
import { createMemoryStorage } from '../../web/src/game/clears.js';
import { encodeChallenge } from '../../web/src/game/share.js';
import { newArmy } from '../../web/src/game/strategyModel.js';

const count = (r) => PRIZES.filter((p) => p.rarity === r).length;

test('景品は33個で、id は重ならず、色ごとの数が表のとおり', () => {
  assert.equal(PRIZES.length, 33);
  assert.equal(new Set(PRIZES.map((p) => p.id)).size, 33);
  assert.deepEqual([count('white'), count('blue'), count('red'), count('gold')], [9, 12, 7, 5]);
  for (const p of PRIZES) {
    assert.ok(SLOTS.includes(p.slot), p.id);
    assert.ok(SLOT_NAMES[p.slot]);
    assert.equal(typeof p.look, 'object');
  }
  assert.equal(prizeOf('hair-gold').rarity, 'gold');
  assert.equal(prizeOf('nope'), null);
});

test('壊れた保存でも初期値で始まる', () => {
  for (const raw of [null, '{', '[]', JSON.stringify({ v: 1, koban: 'x' }), '"str"', JSON.stringify({ v: 9, koban: 5 })]) {
    const s = createMemoryStorage();
    if (raw !== null) s.setItem('oni-shogi.wardrobe', raw);
    const st = loadWardrobe(s);
    assert.equal(st.koban, 0);
    assert.deepEqual(st.names, Array(10).fill(''));
    assert.deepEqual(st.looks, Array.from({ length: 10 }, () => ({})));
    assert.equal(st.tagsOn, true);
    assert.deepEqual(st.owned, []);
  }
});

test('足りない欄・知らない景品・持っていない着せかえは直して読む', () => {
  const s = createMemoryStorage();
  s.setItem('oni-shogi.wardrobe', JSON.stringify({
    v: 1, koban: 12, owned: ['hair-gold', 'xx'], names: ['あ'], looks: [{ hair: 'hair-gold', top: 'top-kasa', pole: 'hair-gold' }],
  }));
  const st = loadWardrobe(s);
  assert.equal(st.koban, 12);
  assert.deepEqual(st.owned, ['hair-gold']);
  assert.equal(st.names.length, 10);
  assert.deepEqual(st.looks[0], { hair: 'hair-gold' });
});

test('保存先が例外を投げても止まらない', () => {
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('y'); } };
  assert.equal(loadWardrobe(bad).koban, 0);
  assert.doesNotThrow(() => saveWardrobe(initialWardrobe(), bad));
});

test('保存して読み直せる', () => {
  const s = createMemoryStorage();
  let st = { ...initialWardrobe(), owned: ['hair-pink'], koban: 7 };
  st = setLook(setName(st, 2, 'ごん'), 2, 'hair', 'hair-pink');
  saveWardrobe(st, s);
  assert.deepEqual(loadWardrobe(s), st);
});

test('cleanName は6文字・制御文字なし・絵文字は1文字', () => {
  assert.equal(NAME_MAX, 6);
  assert.equal(Array.from(cleanName('ごん太ごん太ごん太')).length, 6);
  assert.equal(Array.from(cleanName('🐱🐱🐱🐱🐱🐱🐱')).length, 6);
  assert.equal(cleanName(' a\nb '), 'ab');
  assert.equal(cleanName(null), '');
  assert.equal(cleanName('abcde fgh'), 'abcde'); // 6文字で切ったあとの空白も取る
  assert.equal(cleanName('<b>太字</b>'), '<b>太字<');
});

test('setLook は持っている景品だけ付けられ、null で外せる。元は変えない', () => {
  const st0 = { ...initialWardrobe(), owned: ['hair-pink'] };
  assert.equal(setLook(st0, 0, 'hair', 'hair-gold'), st0);
  assert.equal(setLook(st0, 0, 'top', 'hair-pink'), st0);
  const st1 = setLook(st0, 0, 'hair', 'hair-pink');
  assert.equal(st1.looks[0].hair, 'hair-pink');
  assert.deepEqual(st0.looks[0], {});
  assert.equal(setLook(st1, 0, 'hair', null).looks[0].hair, undefined);
  assert.equal(setTagsOn(st0, false).tagsOn, false);
});

test('nameOf は名前がなければ役職名', () => {
  const st = setName(initialWardrobe(), 1, 'ごん');
  assert.equal(nameOf(st, 1, 'melee'), 'ごん');
  assert.equal(nameOf(st, 0, 'melee'), '近接の鬼');
});

test('名前・着せかえを保存しても作戦コードは変わらない', () => {
  const army = newArmy();
  const before = encodeChallenge({ army, mapId: 'mori', name: 'ねこ', orders: [] });
  const s = createMemoryStorage();
  let st = { ...initialWardrobe(), owned: ['hair-pink'] };
  st = setLook(setName(st, 0, 'ごん太'), 0, 'hair', 'hair-pink');
  saveWardrobe(st, s);
  loadWardrobe(s);
  assert.equal(encodeChallenge({ army, mapId: 'mori', name: 'ねこ', orders: [] }), before);
});

test('updateWardrobe は保存の直前に読みなおして、変えた所だけ書く', () => {
  const s = createMemoryStorage();
  saveWardrobe({ ...initialWardrobe(), koban: 5 }, s);
  const mine = loadWardrobe(s); // 古い写し
  saveWardrobe({ ...loadWardrobe(s), koban: 9 }, s); // 別の所が更新
  const next = updateWardrobe((st) => setName(st, 0, 'ごん'), s);
  assert.equal(mine.koban, 5);
  assert.equal(next.koban, 9);
  assert.equal(loadWardrobe(s).names[0], 'ごん');
  assert.equal(loadWardrobe(s).koban, 9);
});

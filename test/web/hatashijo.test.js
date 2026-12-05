// 果たし状（友だちへの作戦リンク）の文面：手紙の行、判の字、開く手順
import test from 'node:test';
import assert from 'node:assert/strict';
import { letterColumns, sealChar, letterStep, LETTER_STEPS } from '../../web/src/game/hatashijo.js';

test('手紙の行：右から読む順に、見出し・戦場・申しこみ・隠しごと・決まり文句', () => {
  const cols = letterColumns({ name: 'ながしの猫', mapName: '森' });
  assert.equal(cols[0], '果たし状');
  const all = cols.join('');
  assert.ok(all.includes('合戦の場は「森」なり'), all);
  assert.ok(all.includes('勝負を申しこむ'), all);
  assert.ok(all.includes('陣形と将は'), all); // 相手の編成と将は終わるまで隠れている
  assert.ok(all.includes('いざ尋常に勝負されたし'), all);
  // 名前は手紙の最後（差出人）にだけ出す。本文の行には入れない（長い名前でも行がくずれない）
  assert.ok(!all.includes('ながしの猫'), all);
});

test('判の字：名前の最初の1文字（名前がなければ「名無しの鬼」の「名」）', () => {
  assert.equal(sealChar('ながしの猫'), 'な');
  assert.equal(sealChar(''), '名');
  assert.equal(sealChar('​猫'), '猫'); // 見えない文字は除いてから
  assert.equal(sealChar('😺ねこ'), '😺'); // サロゲートペアも1文字
});

test('開く手順：届いた → 開く → 開いた。開いたあとは何をしても開いたまま', () => {
  assert.deepEqual(LETTER_STEPS, ['arrived', 'opening', 'open']);
  assert.equal(letterStep('arrived', 'tap'), 'opening');
  assert.equal(letterStep('opening', 'done'), 'open');
  assert.equal(letterStep('opening', 'tap'), 'opening'); // 二度押ししても開きなおさない
  assert.equal(letterStep('open', 'tap'), 'open');
  // 動きを減らす設定では、開くとすぐ開いた状態に
  assert.equal(letterStep('arrived', 'tap', { reducedMotion: true }), 'open');
  assert.equal(letterStep('nanika', 'tap'), 'arrived');
});

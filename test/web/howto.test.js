import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOWTO_PAGES } from '../../web/src/game/howtoPages.js';
import { MOVE_ORDER_COOLDOWN, TICKS_PER_SEC, TIME_LIMIT_TICKS, ULTIMATE_RULES } from '../../src/sim/constants.js';

test('遊び方：作戦と戦闘の両方の章があり、決められた話題をすべて説明する', () => {
  const parts = new Set(HOWTO_PAGES.map((p) => p.part));
  assert.deepEqual([...parts], ['作戦', '戦闘']);
  const all = HOWTO_PAGES.map((p) => `${p.title} ${p.lines.join(' ')}`).join(' ');
  for (const word of ['編成', '陣形', '将', '軍師', '計略', '薬', '必殺技', 'タップ', '勝ち']) {
    assert.ok(all.includes(word), `「${word}」の説明がない`);
  }
  const sakusen = HOWTO_PAGES.filter((p) => p.part === '作戦').map((p) => p.title + p.lines.join('')).join('');
  for (const w of ['編成', '陣形', '将', '軍師', '計略', '薬', '必殺技']) assert.ok(sakusen.includes(w), `作戦の章に「${w}」がない`);
  const sentou = HOWTO_PAGES.filter((p) => p.part === '戦闘').map((p) => p.title + p.lines.join('')).join('');
  for (const w of ['タップ', '計略', '必殺技', '勝ち']) assert.ok(sentou.includes(w), `戦闘の章に「${w}」がない`);
});

test('遊び方：数字はシミュレーションの決まりと同じ', () => {
  const all = HOWTO_PAGES.map((p) => p.lines.join(' ')).join(' ');
  assert.ok(all.includes(`${MOVE_ORDER_COOLDOWN / TICKS_PER_SEC}秒`));
  assert.ok(all.includes(`${TIME_LIMIT_TICKS / TICKS_PER_SEC / 60}分`));
  assert.ok(all.includes(`${ULTIMATE_RULES.minCount}体`));
});

test('遊び方：各ページは短く（4行まで・1行21字まで＝390pxの画面で1行に収まる）、図の種類がある', () => {
  assert.ok(HOWTO_PAGES.length >= 6 && HOWTO_PAGES.length <= 10);
  for (const p of HOWTO_PAGES) {
    assert.ok(p.title && p.title.length <= 12, p.title);
    assert.ok(p.lines.length >= 1 && p.lines.length <= 4, p.title);
    for (const l of p.lines) assert.ok([...l].length <= 21, `${p.title}: ${l}`);
    assert.equal(typeof p.art, 'string');
  }
  assert.equal(new Set(HOWTO_PAGES.map((p) => p.art)).size, HOWTO_PAGES.length);
});

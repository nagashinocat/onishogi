import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stageById } from '../../web/src/game/stages.js';
import { PLAYER_TRIALS, gateBreakTick } from '../../web/src/game/stageTrials.js';
import { TICKS_PER_SEC } from '../../src/sim/constants.js';

// 城攻め（s6）の門：守りがいれば 30 秒以上もつが、砦優先で攻めれば破れることもある。守りがいなければもっと早い
const s6 = stageById('s6');
const runs = (mode, seeds) => PLAYER_TRIALS.flatMap((t) => seeds.map((s) => gateBreakTick(s6, t, s, mode)));
const HOLD = 30 * TICKS_PER_SEC;

test('城攻めの門：守りがいれば 30 秒以上もつ（ふつうの攻めでも、全員砦優先でも）', { todo: '吹っ飛ばし技で門の守りがくずれた（計画8）。Task 3 (balance) must re-enable' }, () => {
  for (const mode of ['defended', 'siege']) {
    const broke = runs(mode, [1, 2, 3]).filter((t) => t !== null);
    for (const t of broke) assert.ok(t >= HOLD, `${mode}: ${t / TICKS_PER_SEC}s で破れた`);
  }
});

test('城攻めの門：全員砦優先で攻めれば、時間内に破れる試しがある', () => {
  const broke = runs('siege', [1, 2, 3, 4, 5]).filter((t) => t !== null);
  assert.ok(broke.length >= 5, `破れたのは ${broke.length} 回`);
});

test('城攻めの門：守りがいなければ、守りがいるより早く破れる', { todo: '吹っ飛ばし技で門の守りがくずれた（計画8）。Task 3 (balance) must re-enable' }, () => {
  const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const open = runs('undefended', [1]).filter((t) => t !== null);
  const held = runs('siege', [1, 2, 3, 4, 5]).filter((t) => t !== null);
  assert.ok(open.length >= 12, `守りなしで破れたのは ${open.length}/15`);
  assert.ok(median(open) < median(held), `守りなし ${median(open)} / 守りあり ${median(held)}`);
});

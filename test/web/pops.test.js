import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPopLimiter, eventPops, POP_WORD, POP_MAX } from '../../web/src/render/pops.js';

test('擬音の出しすぎを抑える：同時6つまで、同じ相手には120ms あける、0.5秒で空く', () => {
  const lim = createPopLimiter();
  let ok = 0;
  for (let i = 0; i < 10; i++) if (lim.allow(i, 0 + i * 0.01)) ok++;
  assert.equal(ok, POP_MAX);
  assert.equal(lim.allow(99, 0.2), false);
  assert.equal(lim.allow(99, 0.55), true); // 最初の1つが消えたあと
  const l2 = createPopLimiter();
  assert.equal(l2.allow('a', 1), true);
  assert.equal(l2.allow('a', 1.1), false);
  assert.equal(l2.allow('b', 1.1), true); // 別の相手
  assert.equal(l2.allow('a', 1.13), true);
});

const units = [
  { id: 1, team: 'red', role: 'melee', x: 5, y: 6 }, { id: 2, team: 'red', role: 'ranged', x: 6, y: 6 }, { id: 3, team: 'red', role: 'balanced', x: 7, y: 6 },
  { id: 11, team: 'blue', role: 'melee', x: 8, y: 20 }, { id: 12, team: 'blue', role: 'ranged', x: 9, y: 20 }, { id: 13, team: 'blue', role: 'balanced', x: 10, y: 20 },
];
const byId = new Map(units.map((u) => [u.id, u]));
const ctx = { own: 'red', byId, seen: (u) => u.team === 'red' || u.id !== 12 && u.id !== 13 };
const words = (evs, c = ctx) => eventPops(evs, c).map((p) => p.word);

test('擬音：近接ポカッ・剣ズバッ・盾カン！・弓ペチッ・砦ドン・倒れてぷしゅ〜、数字は出さない', () => {
  assert.deepEqual(words([{ type: 'attack', from: 1, to: 11 }]), ['ポカッ']);
  assert.deepEqual(words([{ type: 'attack', from: 3, to: 11 }]), ['ズバッ']);
  assert.deepEqual(words([{ type: 'attack', from: 11, to: 3 }]), ['カン！']);
  assert.deepEqual(words([{ type: 'attack', from: 2, to: 11 }]), ['ペチッ']);
  assert.deepEqual(words([{ type: 'attack', from: 1, to: 'fort:blue' }]), ['ドン']);
  assert.deepEqual(words([{ type: 'kill', from: 1, to: 11 }]), ['ぷしゅ〜']);
  for (const w of Object.values(POP_WORD)) assert.ok(!/[0-9０-９]/.test(w));
});

test('見えない敵の場所には出さない：見えない鬼への当たり・場所のない出来事は出ない', () => {
  assert.deepEqual(words([{ type: 'attack', from: 1, to: 12 }]), []);
  assert.deepEqual(words([{ type: 'kill', from: 1, to: 13 }]), []);
  assert.deepEqual(words([{ type: 'heal-zone', from: 12, x: 9, y: 20 }]), []);
  assert.deepEqual(words([{ type: 'potion', from: 11, potion: 'bomb', x: 4, y: 4, hideCoords: true }]), []);
  assert.deepEqual(words([{ type: 'scheme', team: 'blue', id: 'bakudan', x: 3, y: 3, hideCoords: true }]), []);
  // 見えない敵の弓が自分の鬼に当たった：当たった自分の鬼のところに出る
  const p = eventPops([{ type: 'attack', from: 12, to: 1, hideCoords: true }], ctx);
  assert.deepEqual(p.map((q) => [q.word, q.x, q.y]), [['ポカッ', 5, 6]]);
  // 見えている敵の薬は着地点に出る
  assert.deepEqual(words([{ type: 'potion', from: 11, potion: 'bomb', x: 4, y: 4 }]), ['ボフン']);
  assert.deepEqual(words([{ type: 'potion', from: 1, potion: 'poison', x: 4, y: 4 }]), ['ポコポコ']);
  assert.deepEqual(words([{ type: 'heal-zone', from: 1, x: 4, y: 4 }]), ['キラリン']);
});

test('擬音：門を叩くとドン、橋が落ちるとドボーン！、門が壊れるとバキーン！（両軍に見せる）', () => {
  const objects = [{ id: 7, kind: 'gate', team: 'blue', x: 10, y: 27 }];
  const c = { ...ctx, objects };
  const pops = eventPops([{ type: 'attack', from: 1, to: 'object:7' }], c);
  assert.deepEqual(pops.map((p) => [p.word, p.x, p.y]), [['ドン', 10, 27]]);
  // 見えない敵が自分の門を叩いても、門の場所に出してよい（門は両軍に見える）
  assert.deepEqual(words([{ type: 'attack', from: 13, to: 'object:7' }], c), ['ドン']);
  assert.deepEqual(words([{ type: 'object', action: 'destroy', kind: 'bridge', id: 3, x: 4, y: 20 }], c), ['ドボーン！']);
  assert.deepEqual(words([{ type: 'object', action: 'destroy', kind: 'gate', team: 'blue', id: 7, x: 10, y: 27 }], c), ['バキーン！']);
  // 柵がこわれたときは今までどおり字を出さない
  assert.deepEqual(words([{ type: 'object', action: 'destroy', kind: 'fence', team: 'blue', id: 9, x: 10, y: 20 }], c), []);
  assert.ok(POP_WORD.bridgeFall && POP_WORD.gateBreak);
});

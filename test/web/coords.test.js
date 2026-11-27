import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toSim, fromSim, snapOrder } from '../../web/src/game/coords.js';
import { armyErrorText, ARMY_ERROR_CODES, roleName, potionName } from '../../web/src/game/text.js';
import { snapPoint } from '../../src/sim/movement.js';
import { readFileSync } from 'node:fs';

test('赤の toSim/fromSim はそのまま', () => {
  assert.deepEqual(toSim('red', 3, 7), { x: 3, y: 7 });
  assert.deepEqual(fromSim('red', 3, 7), { x: 3, y: 7 });
});

test('青の toSim は (20-x, 40-y)', () => {
  assert.deepEqual(toSim('blue', 3, 7), { x: 17, y: 33 });
});

test('青の toSim/fromSim は往復で元に戻る', () => {
  for (const [x, y] of [[0, 0], [20, 40], [3.25, 7.5], [10, 20], [19.75, 0.5]]) {
    const s = toSim('blue', x, y);
    assert.deepEqual(fromSim('blue', s.x, s.y), { x, y });
    const r = toSim('red', x, y);
    assert.deepEqual(fromSim('red', r.x, r.y), { x, y });
  }
});

test('snapOrder は snapPoint と同じ格子', () => {
  const map = { width: 20, length: 40 };
  for (const [x, y] of [[3.14, 7.77], [10.01, 19.99], [0, 40], [17.3, 22.2]]) {
    assert.deepEqual(snapOrder(x, y), snapPoint(map, x, y));
  }
});

test('army.js に出てくるエラーコードはすべて日本語に変換される', () => {
  const src = readFileSync(new URL('../../src/sim/army.js', import.meta.url), 'utf8');
  const codes = new Set([...src.matchAll(/add\('([a-z0-9-]+)'\)|errors: \['([a-z0-9-]+)'\]/g)].map((m) => m[1] || m[2]));
  assert.ok(codes.size >= 15, `codes found: ${codes.size}`);
  for (const c of codes) {
    const t = armyErrorText(c);
    assert.ok(/[぀-ヿ一-鿿]/.test(t), `${c} -> ${t}`);
    assert.ok(ARMY_ERROR_CODES.includes(c), c);
  }
  assert.match(armyErrorText('???'), /[぀-ヿ一-鿿]/);
});

test('役職名・薬名', () => {
  assert.equal(roleName('melee'), '近接');
  assert.equal(potionName('heal'), '回復薬');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, FORTS, FORT_RADIUS, terrainAt } from '../src/sim/maps.js';

test('谷道の壁は通れない、谷の中は通れる', () => {
  assert.equal(terrainAt(MAPS.tanimichi, 3, 20).passable, false);
  assert.equal(terrainAt(MAPS.tanimichi, 10, 20).passable, true);
});
test('川の浅瀬は速さ半分（今までの川と同じ）、深い川は通れない', () => {
  assert.equal(terrainAt(MAPS.kawa, 10, 20).speedMul, 0.5);
  assert.equal(terrainAt(MAPS.kawa, 2, 20).passable, false);
});
test('戦場の外は通れない', () => assert.equal(terrainAt(MAPS.heigen, -1, 5).passable, false));
test('どの戦場も点対称', () => {
  for (const m of Object.values(MAPS)) for (const z of m.zones)
    assert.ok(m.zones.some(w => w.type === z.type && w.x0 === 20 - z.x1 && w.y0 === 40 - z.y1 && w.x1 === 20 - z.x0 && w.y1 === 40 - z.y0), `${m.id}`);
});
test('高台と森の地形フラグ、ゾーンの端は含む', () => {
  assert.equal(terrainAt(MAPS.takadai, 2, 13).high, true);
  assert.equal(terrainAt(MAPS.takadai, 9, 13).high, false);
  assert.equal(terrainAt(MAPS.mori, 5, 20).forest, true);
  assert.equal(terrainAt(MAPS.heigen, 5, 20).forest, false);
  assert.equal(terrainAt(MAPS.heigen, 10, 20).speedMul, 1);
});
test('砦は赤と青の両側にあり、半径は1.5', () => {
  assert.equal(FORT_RADIUS, 1.5);
  assert.deepEqual(FORTS, { red: { x: 10, y: 2 }, blue: { x: 10, y: 38 } });
});

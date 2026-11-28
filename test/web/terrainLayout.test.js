import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../../src/sim/maps.js';
import {
  TERRAIN_HEIGHTS, MINI_FILL, groundHeight, pickHeight, slopeRamp, miniTerrainShapes, bridgeArch,
} from '../../web/src/render/terrainLayout.js';

const objectsOf = (mapId) => (MAPS[mapId].objects ?? []).map((o, i) => ({ ...o, hp: 100, maxHp: 100, id: i + 1 }));

test('地図：すべての戦場の地形に色がある（灰色の代わりの色にならない）', () => {
  for (const map of Object.values(MAPS)) {
    for (const z of map.zones) assert.ok(MINI_FILL[z.type], `${map.id} ${z.type}`);
  }
  // 深い川と浅瀬は色がちがう
  assert.notEqual(MINI_FILL.deep, MINI_FILL.shallow);
});

test('地図：橋と門も描く。門は軍の色で、自分の門が下（青は点対称）', () => {
  for (const team of ['red', 'blue']) {
    const shapes = miniTerrainShapes('shiro', team);
    const gates = shapes.filter((s) => s.kind === 'gate');
    const bridges = shapes.filter((s) => s.kind === 'bridge');
    assert.equal(gates.length, 2);
    assert.equal(bridges.length, 2);
    const mine = gates.find((g) => g.team === team);
    const theirs = gates.find((g) => g.team !== team);
    assert.ok(mine.y + mine.h / 2 > 20 && theirs.y + theirs.h / 2 < 20, `${team}: own gate is at the bottom`);
    assert.notEqual(mine.fill, theirs.fill);
  }
  // 地形の長方形は戦場の中（表示の座標、上が 0）
  for (const id of Object.keys(MAPS)) {
    for (const s of miniTerrainShapes(id, 'blue')) {
      assert.ok(s.x >= 0 && s.x + s.w <= 20 && s.y >= 0 && s.y + s.h <= 40, `${id} ${s.kind}`);
    }
  }
});

test('地図：橋は深い川より上、茂みや高台より先に深い川を描く', () => {
  const kinds = miniTerrainShapes('kawa', 'red').map((s) => s.kind);
  assert.ok(kinds.lastIndexOf('deep') < kinds.indexOf('bridge'));
});

test('高さ：坂は、高台の側に向かってなめらかに上がる', () => {
  const map = MAPS.heigen; // 坂 y 16〜17、高台 y 17〜19.5（x 3〜6）
  const slope = map.zones.find((z) => z.type === 'slope' && z.y0 === 16);
  assert.deepEqual(slopeRamp(map, slope), { axis: 'y', dir: 1 });
  assert.equal(groundHeight(map, 4.5, 15), 0);
  assert.ok(Math.abs(groundHeight(map, 4.5, 16)) < 1e-9);
  assert.ok(Math.abs(groundHeight(map, 4.5, 16.5) - TERRAIN_HEIGHTS.high / 2) < 1e-9);
  assert.ok(Math.abs(groundHeight(map, 4.5, 17) - TERRAIN_HEIGHTS.high) < 1e-9);
  assert.equal(groundHeight(map, 4.5, 18), TERRAIN_HEIGHTS.high);
  // 点対称の坂は下へ向かって上がる
  const other = map.zones.find((z) => z.type === 'slope' && z.y0 === 23);
  assert.deepEqual(slopeRamp(map, other), { axis: 'y', dir: -1 });
  assert.ok(Math.abs(groundHeight(map, 15.5, 23.5) - groundHeight(map, 4.5, 16.5)) < 1e-9);
  // 高台の坂も
  const t = MAPS.takadai;
  for (const z of t.zones.filter((q) => q.type === 'slope')) assert.ok(slopeRamp(t, z), 'takadai slope ramp');
});

test('高さ：浅瀬は少し沈み、橋の上は橋の板の高さ（落ちた橋は数えない）', () => {
  const map = MAPS.kawa;
  assert.ok(groundHeight(map, 10, 20) < 0);
  const objs = objectsOf('kawa');
  assert.ok(Math.abs(groundHeight(map, 4, 20, objs) - bridgeArch(objs[0], 20)) < 1e-9);
  assert.ok(bridgeArch(objs[0], 20) > bridgeArch(objs[0], 18.5));
  assert.ok(bridgeArch(objs[0], 20) > 0.15);
  objs[0].hp = 0;
  assert.ok(groundHeight(map, 4, 20, objs) <= 0);
});

test('タップ：城壁の上は城壁の高さ、崖は崖の高さ', () => {
  assert.equal(pickHeight(MAPS.shiro, 3, 13), TERRAIN_HEIGHTS.castleWall);
  assert.equal(pickHeight(MAPS.tanimichi, 3, 20), TERRAIN_HEIGHTS.wall);
  assert.equal(pickHeight(MAPS.shiro, 10, 20), 0);
});

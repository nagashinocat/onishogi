import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAPS } from '../../src/sim/maps.js';
import { MAP_LOOKS, createSharedUniforms } from '../../web/src/render/atmosphere.js';
import { createTerrainBuilder } from '../../web/src/render/terrainMeshes.js';

function fakeCanvasDocument() {
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, { get: (_, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => gradient : () => {}), set: () => true });
  return { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
}

// 地形を作り、GPU に載せたつもりで数え、捨てたら何も残らないことを確かめる
function build(mapId, viewTeam = 'red') {
  globalThis.document ??= fakeCanvasDocument();
  const root = new THREE.Group();
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };
  const instanced = [];
  const ctx = {
    root, map: MAPS[mapId], viewTeam, look: MAP_LOOKS[mapId], rnd: Math.random, instanced, waterRects: [],
    swayUniforms: createSharedUniforms(), blob: () => {}, track, geo: track,
    toon: (color, extra = {}) => track(new THREE.MeshToonMaterial({ color, ...extra })),
  };
  const t = createTerrainBuilder(ctx);
  for (const z of ctx.map.zones) t.addZone(z);
  t.finish();
  t.update(1.2);
  return { root, disposables, instanced, ctx };
}

test('地形の3D：6つの戦場・赤青で作れて、捨てると GPU に何も残らない', () => {
  for (const id of Object.keys(MAPS)) {
    for (const team of ['red', 'blue']) {
      const { root, disposables, instanced } = build(id, team);
      const gpu = new Set();
      const onDispose = (e) => gpu.delete(e.target);
      const up = (o) => { if (!gpu.has(o)) { gpu.add(o); o.addEventListener('dispose', onDispose); } };
      root.traverse((o) => {
        if (o.geometry) up(o.geometry);
        if (o.isInstancedMesh) up(o);
        for (const m of [o.material].flat().filter(Boolean)) { up(m); if (m.map) up(m.map); }
      });
      for (const d of disposables) d.dispose();
      for (const m of instanced) m.dispose();
      assert.deepEqual([...gpu].map((o) => o.type || o.constructor.name), [], `${id}/${team}`);
    }
  }
});

test('地形の3D：深い川と浅瀬は色がちがい、ちょうちんは城攻めだけ', () => {
  const kawa = build('kawa');
  assert.equal(kawa.ctx.waterRects.filter((r) => r.deep).length, 2);
  assert.equal(kawa.ctx.waterRects.filter((r) => !r.deep).length, 1);
  const colors = new Set();
  kawa.root.traverse((o) => { if (o.renderOrder === 2 && o.material?.color && o.material.opacity > 0.65) colors.add(o.material.color.getHex()); });
  assert.ok(colors.size >= 2);
  assert.ok(!kawa.ctx.lanternCount);
  assert.ok(build('shiro').ctx.lanternCount >= 6);
  // 茂みは1つの InstancedMesh
  assert.equal(build('heigen').instanced.filter((m) => m.renderOrder === 4).length, 1);
});

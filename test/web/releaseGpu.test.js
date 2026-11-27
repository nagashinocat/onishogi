import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { riggedTemplate, prepareOniTemplates, instantiate, releaseTemplatesGpu } from '../../web/src/render/units.js';

// three.js の WebGLRenderer と同じように、形・マテリアル・画像に 'dispose' の受け手を付ける「にせの renderer」。
// 受け手は呼ばれたら自分を外す（three.js と同じ）。gpu は renderer が持っている GPU 側のもの
function fakeRenderer() {
  const gpu = new Set();
  const calls = [];
  const onDispose = (e) => { calls.push(e.target); gpu.delete(e.target); e.target.removeEventListener('dispose', onDispose); };
  const upload = (obj) => { if (!gpu.has(obj)) { gpu.add(obj); obj.addEventListener('dispose', onDispose); } };
  function render(root) {
    root.traverse((o) => {
      if (o.geometry) upload(o.geometry);
      for (const m of [o.material].flat().filter(Boolean)) {
        upload(m);
        for (const v of Object.values(m)) if (v && v.isTexture) upload(v);
      }
    });
  }
  return { gpu, calls, render, listeners: (obj) => obj._listeners?.dispose?.length ?? 0 };
}

function templatesWithTexture() {
  const models = prepareOniTemplates(new Map()); // 読みこみなし → 8体とも代わりの形
  const tpl = riggedTemplate(models, 'red-melee');
  tpl.material.map = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
  return models;
}

test('releaseTemplatesGpu：使い回しの形・マテリアル・画像を renderer から外し、受け手も残さない', () => {
  const models = templatesWithTexture();
  const r = fakeRenderer();
  const shown = [...models.values()].map((g) => instantiate(g.userData.oniRig).object);
  for (const o of shown) r.render(o);
  const tpl = riggedTemplate(models, 'red-melee');
  assert.ok(r.gpu.has(tpl.material.map), '画像も送られている');
  assert.ok(r.gpu.size > 0);
  const uploaded = [...r.gpu];

  releaseTemplatesGpu(models);
  assert.equal(r.gpu.size, 0, 'GPU 側はすべて外れた');
  for (const obj of uploaded) assert.equal(r.listeners(obj), 0, '古い renderer の受け手が残っていない');
  assert.equal(new Set(r.calls).size, r.calls.length, '同じものを2回外していない');
});

test('releaseTemplatesGpu：元のデータ（頂点・画像）は残り、次の renderer がまた送れる', () => {
  const models = templatesWithTexture();
  const tpl = riggedTemplate(models, 'red-melee');
  let mesh = null;
  tpl.root.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  const count = mesh.geometry.attributes.position.count;
  const array = mesh.geometry.attributes.position.array;
  const image = tpl.material.map.image;

  const r1 = fakeRenderer();
  r1.render(instantiate(tpl).object);
  releaseTemplatesGpu(models);
  assert.equal(mesh.geometry.attributes.position.count, count);
  assert.equal(mesh.geometry.attributes.position.array, array);
  assert.equal(tpl.material.map.image, image);

  // 次の戦闘：同じ元から複製して、新しい renderer が送りなおす。外すとまたその renderer からも外れる
  const r2 = fakeRenderer();
  const again = instantiate(tpl).object;
  let m2 = null;
  again.traverse((o) => { if (o.isMesh && !m2) m2 = o; });
  assert.equal(m2.geometry, mesh.geometry, '形は共有のまま');
  r2.render(again);
  assert.ok(r2.gpu.has(mesh.geometry) && r2.gpu.has(tpl.material.map));
  releaseTemplatesGpu(models);
  assert.equal(r2.gpu.size, 0);
  assert.equal(r1.gpu.size, 0);
});

test('releaseTemplatesGpu：まだ読みこんでいない（null）ときは何もしない', () => {
  assert.doesNotThrow(() => releaseTemplatesGpu(null));
  assert.doesNotThrow(() => releaseTemplatesGpu(new Map()));
});

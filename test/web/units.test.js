import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { riggedTemplate, prepareOniTemplates } from '../../web/src/render/units.js';
import { MODEL_KEYS } from '../../web/src/render/rigConfig.js';

test('骨入りで投げたモデルは簡単な形の代わりになり、key ごとに1回だけ作る', () => {
  const broken = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()); // 位置がない
  const scene = new THREE.Group();
  scene.add(broken);
  const models = new Map([['red-melee', { scene, userData: {} }]]);
  const warn = console.warn;
  console.warn = () => {};
  try {
    const a = riggedTemplate(models, 'red-melee');
    assert.ok(a.root.children[0].isSkinnedMesh);
    assert.ok(a.material.vertexColors, 'fallback material');
    assert.equal(riggedTemplate(models, 'red-melee'), a, 'cached');
  } finally {
    console.warn = warn;
  }
});

test('prepareOniTemplates は8体ぶん（ない分は代わり）を先に作り、薬師には3つの薬の色を用意する', () => {
  const models = prepareOniTemplates(new Map());
  for (const key of MODEL_KEYS) {
    const t = models.get(key).userData.oniRig;
    assert.ok(t, key);
    if (key.endsWith('healer')) assert.deepEqual(Object.keys(t.potionMaterials).sort(), ['bomb', 'heal', 'poison']);
  }
});

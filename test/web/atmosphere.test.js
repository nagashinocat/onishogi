import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAP_LOOKS, MAX_PARTICLES, particleTotal, ridgeProfile, luminance } from '../../web/src/render/atmosphere.js';

const MAP_IDS = ['heigen', 'tanimichi', 'takadai', 'mori', 'kawa', 'shiro'];

test('6つの戦場すべてに見た目の設定がある（城攻めは夜の城下とちょうちん）', () => {
  assert.ok(MAP_LOOKS.shiro.lanterns && MAP_LOOKS.shiro.moon && MAP_LOOKS.shiro.keep);
  for (const id of MAP_IDS) {
    const look = MAP_LOOKS[id];
    assert.ok(look, id);
    assert.equal(look.sky.length >= 3, true, `${id} sky stops`);
    assert.ok(look.ridges.length >= 2, `${id} ridges`);
    assert.ok(look.hemi && look.sun && look.ground, `${id} light/ground`);
    assert.ok(look.particles && look.particles.kind, `${id} particles`);
  }
});

test('舞う粒は戦場ごとに合計 200 以下', () => {
  assert.equal(MAX_PARTICLES, 200);
  for (const id of MAP_IDS) {
    const n = particleTotal(MAP_LOOKS[id]);
    assert.ok(n > 0 && n <= MAX_PARTICLES, `${id}: ${n}`);
  }
});

test('戦場の地面は暗くしすぎない（夕焼け・霧でも鬼が見える明るさ）', () => {
  for (const id of MAP_IDS) {
    const g = MAP_LOOKS[id].ground;
    assert.ok(luminance(g.a) > 0.5 && luminance(g.b) > 0.45, `${id} ground too dark`);
    const light = MAP_LOOKS[id].hemi.intensity + MAP_LOOKS[id].sun.intensity;
    assert.ok(light >= 2.8, `${id} light ${light}`);
  }
});

test('遠景の稜線は毎回同じ形で、幅いっぱいに続く', () => {
  for (const kind of ['round', 'rocky', 'treesRound', 'treesPine', 'roofs']) {
    const a = ridgeProfile({ kind, seed: 3, height: 4, width: 120 });
    const b = ridgeProfile({ kind, seed: 3, height: 4, width: 120 });
    assert.deepEqual(a, b, kind);
    assert.ok(a.length > 20, kind);
    assert.ok(a[0].x <= -60 && a[a.length - 1].x >= 60, kind);
    for (const p of a) assert.ok(Number.isFinite(p.y) && p.y >= 0 && p.y <= 4 * 1.6, `${kind} y=${p.y}`);
  }
});

// ---- createAtmosphere を node で動かす（canvas はにせもの、renderer は releaseGpu.test.js と同じ「にせの renderer」） ----
import * as THREE from 'three';
import { createAtmosphere } from '../../web/src/render/atmosphere.js';

function fakeCanvasDocument() {
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, { get: (_, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => gradient : () => {}), set: () => true });
  return { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
}

function fakeRenderer() {
  const gpu = new Set();
  const onDispose = (e) => { gpu.delete(e.target); e.target.removeEventListener('dispose', onDispose); };
  const upload = (obj) => { if (!gpu.has(obj)) { gpu.add(obj); obj.addEventListener('dispose', onDispose); } };
  function render(root) {
    root.traverse((o) => {
      if (o.geometry) upload(o.geometry);
      if (o.isInstancedMesh) upload(o);
      for (const m of [o.material].flat().filter(Boolean)) {
        upload(m);
        for (const v of Object.values(m)) if (v && v.isTexture) upload(v);
        for (const u of Object.values(m.uniforms ?? {})) if (u.value?.isTexture) upload(u.value);
      }
    });
  }
  return { gpu, render, getDrawingBufferSize: (v) => v.set(390, 844) };
}

function build(mapId, patch = {}, rivers = null) {
  globalThis.document ??= fakeCanvasDocument();
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const renderer = fakeRenderer();
  const camera = new THREE.PerspectiveCamera(38, 390 / 844, 0.5, 220);
  const look = { ...MAP_LOOKS[mapId], ...patch };
  const forestRects = mapId === 'mori' ? [{ cx: 0, cz: 0, w: 20, d: 12 }] : [];
  const riverRects = rivers ?? (mapId === 'kawa' ? [{ cx: 0, cz: 0, w: 20, d: 3 }] : []);
  const atm = createAtmosphere({ scene, root, renderer, camera, look, isFree: () => true, forestRects, riverRects });
  return { scene, root, renderer, atm };
}

test('createAtmosphere：粒の設定が 200 を超えても 200 個までしか作らない', () => {
  const big = { ...MAP_LOOKS.heigen.particles, count: 5000 };
  const { root, atm } = build('heigen', { particles: big });
  assert.equal(atm.particleCount, MAX_PARTICLES);
  let points = null;
  root.traverse((o) => { if (o.isPoints) points = o; });
  assert.equal(points.geometry.attributes.aSeed.count, MAX_PARTICLES);
  atm.update(1.5); // 時間を進めても落ちない
});

test('createAtmosphere：dispose で形・マテリアル・画像をすべて GPU から外す（6つの戦場）', () => {
  for (const id of MAP_IDS) {
    const { root, renderer, atm, scene } = build(id);
    renderer.render(root);
    assert.ok(renderer.gpu.size > 10, `${id}: uploaded ${renderer.gpu.size}`);
    assert.ok([...renderer.gpu].some((o) => o.isTexture) || id === 'heigen' || id === 'tanimichi' || id === 'takadai', `${id}: textures uploaded`);
    atm.dispose();
    const left = [...renderer.gpu].map((o) => o.type || o.constructor.name);
    assert.deepEqual(left, [], `${id}: not released`);
    assert.equal(scene.background, null);
  }
});

test('createAtmosphere：川の波の筋は、川の面ごとに自分の大きさで繰り返す（幅のちがう面で伸びない）', () => {
  const rivers = [{ cx: 0, cz: -8, w: 20, d: 3 }, { cx: -6, cz: 0, w: 6, d: 2 }, { cx: 4, cz: 8, w: 11, d: 4.5 }];
  const { root, renderer, atm } = build('kawa', {}, rivers);
  const water = [];
  root.traverse((o) => { if (o.isMesh && o.renderOrder === 3 && o.material.map) water.push(o); });
  assert.equal(water.length, rivers.length * 2);
  for (const m of water) {
    const rr = rivers.find((r) => Math.abs(r.cx - m.position.x) < 1e-6 && Math.abs(r.cz - m.position.z) < 1e-6);
    assert.ok(rr, 'mesh matches a river rect');
    const uv = m.geometry.getAttribute('uv');
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < uv.count; i++) { u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i)); v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i)); }
    const rep = m.material.map.repeat;
    // 波の筋の繰り返しの数 = UV の幅 × テクスチャの repeat。幅 7 m・奥行き 3 m ごとに1回
    assert.ok(Math.abs((u1 - u0) * rep.x - rr.w / 7) < 1e-6, `u ${rr.w}: ${(u1 - u0) * rep.x}`);
    assert.ok(Math.abs((v1 - v0) * rep.y - rr.d / 3) < 1e-6, `v ${rr.d}: ${(v1 - v0) * rep.y}`);
  }
  renderer.render(root);
  atm.dispose();
  assert.deepEqual([...renderer.gpu].map((o) => o.type || o.constructor.name), [], 'all released');
});

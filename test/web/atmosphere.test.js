import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAP_LOOKS, MAX_PARTICLES, particleTotal, ridgeProfile, luminance } from '../../web/src/render/atmosphere.js';

const MAP_IDS = ['heigen', 'tanimichi', 'takadai', 'mori', 'kawa'];

test('5つの戦場すべてに見た目の設定がある', () => {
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
  for (const kind of ['round', 'rocky', 'treesRound', 'treesPine']) {
    const a = ridgeProfile({ kind, seed: 3, height: 4, width: 120 });
    const b = ridgeProfile({ kind, seed: 3, height: 4, width: 120 });
    assert.deepEqual(a, b, kind);
    assert.ok(a.length > 20, kind);
    assert.ok(a[0].x <= -60 && a[a.length - 1].x >= 60, kind);
    for (const p of a) assert.ok(Number.isFinite(p.y) && p.y >= 0 && p.y <= 4 * 1.6, `${kind} y=${p.y}`);
  }
});

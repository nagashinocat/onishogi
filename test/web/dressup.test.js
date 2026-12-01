// 着せかえの3D（render/dressup.js）：全部の置き場所で作れて、捨てるとすべて GPU から外れる。薬師の薬の色の上でも髪の色が効く。
// 戦場では自軍の鬼にだけ着せかえ・名札がつく。名札は画面の上で重ならないようにずらす
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBattle } from '../../src/sim/battle.js';
import { presetFormation } from '../../src/sim/formations.js';
import { SLOTS, PRIZES } from '../../web/src/game/wardrobe.js';

// node には document がないので、何を呼んでも何かを返す空の DOM を置く（canvas の絵は見ない）
function stub() {
  const store = {};
  const f = function () {};
  return new Proxy(f, {
    get(_, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.iterator) return function* () {};
      if (k in store) return store[k];
      return stub();
    },
    set(_, k, v) { store[k] = v; return true; },
    apply() { return stub(); },
  });
}
globalThis.document ??= stub();
const { prepareOniTemplates, riggedTemplate, instantiate, createUnitViews, snapshotUnits } = await import('../../web/src/render/units.js');
const { applyDress, createNameTag, dressFit, layoutTags, createDressCache } = await import('../../web/src/render/dressup.js');

const models = prepareOniTemplates(new Map()); // 読みこみなし → 8体とも代わりの形
const firstOf = (slot) => PRIZES.find((p) => p.slot === slot).id;
const ALL = Object.fromEntries(SLOTS.filter((s) => s !== 'tag').map((s) => [s, firstOf(s)]));

// 作った形・マテリアル・画像を、その下の物と差しかえたマテリアルから集める
function gpuThings(root, extraMaterials = []) {
  const set = new Set();
  const addMat = (m) => {
    if (!m || set.has(m)) return;
    set.add(m);
    for (const v of Object.values(m)) if (v && v.isTexture) set.add(v);
  };
  root.traverse((o) => {
    if (o.geometry && !o.isSprite) set.add(o.geometry); // スプライトの形は three.js の中で全部共有（捨てない）
    [o.material].flat().forEach(addMat);
  });
  extraMaterials.forEach(addMat);
  return set;
}
function spyDispose(things) {
  const done = new Set();
  for (const t of things) t.addEventListener('dispose', () => done.add(t));
  return done;
}

test('dressFit：モデルごとに1回だけ読み、置き場所が数で出る', () => {
  const tpl = riggedTemplate(models, 'red-melee');
  const fit = dressFit(tpl);
  assert.equal(dressFit(tpl), fit, 'キャッシュ');
  assert.ok(Number.isFinite(fit.hairTop));
  assert.equal(fit.horns.length, 2);
  assert.ok(Number.isFinite(fit.band.rx) && fit.band.rx > 0);
});

for (const key of ['red-melee', 'blue-balance', 'red-ranged', 'blue-healer']) {
  test(`applyDress（${key}）：全部の置き場所を着せても例外なし、dispose で作った物をすべて捨てて元に戻す`, () => {
    const tpl = riggedTemplate(models, key);
    const inst = instantiate(tpl);
    const before = new Set(gpuThings(inst.object));
    const baseMat = inst.mesh.material;
    const childCount = inst.object.children.length;
    const h = applyDress(inst, tpl, ALL);
    assert.notEqual(inst.mesh.material, baseMat, '髪・武器で材質を差しかえる');
    const made = [...gpuThings(inst.object, [inst.mesh.material])].filter((x) => !before.has(x));
    assert.ok(made.some((x) => x.isBufferGeometry), '形を作った');
    assert.ok(made.some((x) => x.isTexture), '画像を作った（法被・提灯）');
    h.update(0.5);
    h.update(1.2);
    const done = spyDispose(made);
    h.dispose();
    const left = made.filter((x) => !done.has(x));
    assert.equal(left.length, 0, `捨てていない物：${left.map((x) => x.type).join(',')}`);
    assert.equal(inst.mesh.material, baseMat, '材質はもとに戻る');
    assert.equal(inst.object.children.length, childCount, '殻を外した');
    let extra = 0;
    for (const b of Object.values(inst.bones)) extra += b.children.filter((c) => !c.isBone).length;
    assert.equal(extra, 0, '骨につけた物を外した');
    assert.doesNotThrow(() => h.dispose(), '2回目は何もしない');
  });
}

test('applyDress（only）：戦場の4つだけ着せる。weapon は色だけで梅の鋲は付けず、dispose は釣り合う', () => {
  const tpl = riggedTemplate(models, 'red-melee');
  const inst = instantiate(tpl);
  const base = inst.mesh.material;
  const childCount = inst.object.children.length;
  const boneKids = () => Object.values(inst.bones).reduce((n, b) => n + b.children.filter((c) => !c.isBone).length, 0);
  const looks = { ...ALL, weapon: 'weapon-plum' };
  const before = new Set(gpuThings(inst.object));
  const h = applyDress(inst, tpl, looks, { only: ['hair', 'pole', 'top', 'weapon'] });
  assert.equal(inst.object.children.length, childCount, '法被・はちまきの殻は付けない');
  // 付いた物は頭の飾り・提灯ざおだけ（お面・角飾り・腰提灯・梅の鋲は付けない）
  const full = applyDress(instantiate(tpl), tpl, looks);
  assert.ok(h.top !== null && h.top === full.top, '頭の上の高さは同じ');
  assert.equal(h.lanterns.length, 1, '背中の提灯ざおはある');
  assert.notEqual(inst.mesh.material, base, '髪・武器の材質は差しかえる');
  const only = boneKids();
  assert.ok(only > 0);
  const gold = applyDress(inst, tpl, { ...looks, weapon: 'weapon-gold' }, { only: ['hair', 'pole', 'top', 'weapon'] });
  assert.equal(boneKids(), only * 2, '梅の鋲は付けない（金の武器と同じ数の小物）');
  gold.dispose();
  const made = [...gpuThings(inst.object, [inst.mesh.material])].filter((x) => !before.has(x));
  const done = spyDispose(made);
  h.dispose();
  assert.equal(made.filter((x) => !done.has(x)).length, 0);
  assert.equal(inst.mesh.material, base);
  assert.equal(boneKids(), 0);
  // 何も選ばないと何も付かない
  const none = applyDress(inst, tpl, looks, { only: [] });
  assert.equal(inst.mesh.material, base);
  assert.equal(none.top, null);
  none.dispose();
  full.dispose();
});

test('applyDress：知らない id・置き場所ちがいの id・空は無視する', () => {
  const tpl = riggedTemplate(models, 'red-ranged');
  const inst = instantiate(tpl);
  const base = inst.mesh.material;
  const h = applyDress(inst, tpl, { hair: 'nope', pole: 'hair-pink', top: null });
  assert.equal(inst.mesh.material, base);
  h.dispose();
  assert.doesNotThrow(() => applyDress(inst, tpl, null).dispose());
});

test('applyDress：提灯ざお・頭の飾りは頭の上の高さ（top）を返す', () => {
  const tpl = riggedTemplate(models, 'red-ranged');
  const inst = instantiate(tpl);
  const none = applyDress(inst, tpl, {});
  assert.equal(none.top, null);
  none.dispose();
  const h = applyDress(inst, tpl, { pole: 'pole-red-oni' });
  assert.ok(h.top > dressFit(tpl).hairTop + 0.3, `提灯は髪より上：${h.top}`);
  h.dispose();
});

test('共有の置き場（cache）：同じ景品の形と画像は使い回し、cache.dispose で捨てる', () => {
  const tpl = riggedTemplate(models, 'blue-melee');
  const cache = createDressCache();
  const a = instantiate(tpl), b = instantiate(tpl);
  const ha = applyDress(a, tpl, { pole: 'pole-gold-oni', happi: 'happi-red' }, { cache });
  const hb = applyDress(b, tpl, { pole: 'pole-gold-oni', happi: 'happi-red' }, { cache });
  const ga = gpuThings(a.object), gb = gpuThings(b.object);
  const shared = [...ga].filter((x) => gb.has(x) && x.isTexture);
  assert.ok(shared.length > 0, '画像は共有');
  const done = spyDispose(shared);
  ha.dispose(); hb.dispose();
  assert.equal(done.size, 0, '鬼ごとの dispose では共有の物は捨てない');
  cache.dispose();
  assert.equal(done.size, shared.length, 'cache.dispose で捨てる');
});

test('薬師（毒）の髪の色：薬の材質をもとにした新しい材質で、瓶の塗りかえも残り、dispose で薬の材質に戻る', () => {
  const tpl = riggedTemplate(models, 'red-healer');
  const inst = instantiate(tpl);
  const poison = tpl.potionMaterials.poison;
  inst.mesh.material = poison;
  const h = applyDress(inst, tpl, { hair: 'hair-green' });
  const m = inst.mesh.material;
  assert.notEqual(m, poison);
  assert.equal(m.userData.dressBase, poison, '薬の材質をもとにする');
  // シェーダーに瓶の塗りかえと髪の色の両方が入り、瓶の印（bottleMask）の宣言は1つだけ
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(shader, {});
  assert.ok('uBottleTint' in shader.uniforms && 'uHair' in shader.uniforms);
  assert.equal(shader.vertexShader.split('attribute float bottleMask;').length - 1, 1);
  assert.ok(shader.fragmentShader.includes('uBottleTint') && shader.fragmentShader.includes('uHair'));
  assert.notEqual(m.customProgramCacheKey(), poison.customProgramCacheKey());
  const done = spyDispose([m]);
  h.dispose();
  assert.equal(inst.mesh.material, poison);
  assert.equal(done.size, 1, '髪の材質を捨てた');
});

test('createNameTag：4種の札、dispose で画像と材質を捨てる', () => {
  for (const style of [null, 'tag-urushi', 'tag-sakura', 'tag-gold', 'nope']) {
    const t = createNameTag('ごん太', style);
    assert.ok(t.sprite.isSprite);
    assert.ok(t.sprite.scale.x > t.sprite.scale.y);
    const things = [t.sprite.material, t.sprite.material.map];
    const done = spyDispose(things);
    t.dispose();
    assert.equal(done.size, 2);
  }
});

// ---- 戦場（createUnitViews） ----
const SLOTS10 = ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'healer', 'healer'];
const army = (general) => ({
  slots: SLOTS10, formation: presetFormation('gyorin'), general, strategist: null, schemes: [],
  potions: SLOTS10.map((r, i) => (r === 'healer' ? ['heal', 'poison', 'bomb'][i - 7] : null)),
});
function battle() {
  return createBattle({ seed: 3, mapId: 'heigen', red: army(2), blue: army(3) });
}
const fullDress = () => ({
  looks: Array.from({ length: 10 }, () => ({ hair: 'hair-pink', pole: 'pole-red-oni', top: 'top-flower', tag: 'tag-gold' })),
  names: ['ごん太', 'おにまる', 'もも', 'くすりん', 'あお吉', 'たて坊', 'ひゅん', 'ぷく', 'つの丸', ''],
  tagsOn: true,
});

test('createUnitViews：自軍の鬼にだけ着せかえ・名札（相手は同じ slot でも何もつかない）、名前が空なら名札なし', () => {
  for (const viewTeam of ['red', 'blue']) {
    const b = battle();
    const views = createUnitViews(new THREE.Group(), models, b, viewTeam, fullDress());
    for (const u of b.units) {
      const v = views.views.get(u.id);
      if (u.team === viewTeam) {
        assert.ok(v.dress, `own ${u.slot} dressed`);
        if (u.slot === 9) assert.equal(v.tag, null, '名前が空');
        else assert.ok(v.tag && v.tag.sprite.parent, `own ${u.slot} tag`);
      } else {
        assert.equal(v.dress, null, 'enemy never dressed');
        assert.equal(v.tag, null, 'enemy never tagged');
        const base = u.role === 'healer' ? v.tpl.potionMaterials[u.potion] : v.tpl.material;
        assert.equal(v.inst.mesh.material, base, 'enemy material untouched');
      }
    }
    views.update(snapshotUnits(b.units), snapshotUnits(b.units), 1, [], 0.5);
    views.dispose();
  }
});

test('createUnitViews：tagsOn が false なら名札なし（着せかえはつく）。dress なしでも今までどおり', () => {
  const b = battle();
  const views = createUnitViews(new THREE.Group(), models, b, 'red', { ...fullDress(), tagsOn: false });
  for (const v of views.views.values()) {
    assert.equal(v.tag, null);
    if (v.own) assert.ok(v.dress);
  }
  views.dispose();
  const plain = createUnitViews(new THREE.Group(), models, battle(), 'red');
  for (const v of plain.views.values()) { assert.equal(v.dress, null); assert.equal(v.tag, null); }
  plain.dispose();
});

test('createUnitViews：薬師の髪の色は薬の材質の上にかかり、dispose で薬の材質に戻る。着せかえ・名札も捨てる', () => {
  const b = battle();
  const views = createUnitViews(new THREE.Group(), models, b, 'red', fullDress());
  const healer = [...views.views.values()].find((v) => v.own && v.role === 'healer' && b.units.find((u) => u.id === v.id).potion === 'poison');
  const poison = healer.tpl.potionMaterials.poison;
  assert.equal(healer.inst.mesh.material.userData.dressBase, poison);
  const made = new Set();
  for (const v of views.views.values()) {
    if (!v.own) continue;
    for (const x of gpuThings(v.holder, [v.inst.mesh.material])) made.add(x);
  }
  // 元のモデル（共有）と、もとからの印・体力バー・影は除く
  for (const key of ['red-melee', 'red-balance', 'red-ranged', 'red-healer']) {
    const t = riggedTemplate(models, key);
    for (const x of gpuThings(t.root, [t.material, ...Object.values(t.potionMaterials)])) made.delete(x);
  }
  const done = spyDispose(made);
  views.dispose();
  assert.equal(healer.inst.mesh.material, poison);
  const left = [...made].filter((x) => !done.has(x));
  assert.equal(left.length, 0, `捨てていない物：${left.map((x) => x.type).join(',')}`);
});

test('createUnitViews：倒れて薄くなるときも髪の色を保ち、終わったら着せかえの材質に戻る', () => {
  const b = battle();
  const views = createUnitViews(new THREE.Group(), models, b, 'red', fullDress());
  const v = [...views.views.values()].find((x) => x.own && x.role === 'healer');
  const dressed = v.inst.mesh.material;
  const snap = snapshotUnits(b.units);
  const dead = snap.map((s) => (s.id === v.id ? { ...s, alive: false, hp: 0 } : s));
  views.update(snap, dead, 1, [], 1);
  const fade = v.inst.mesh.material;
  assert.notEqual(fade, dressed);
  assert.ok(fade.transparent);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  fade.onBeforeCompile(shader, {});
  assert.ok('uHair' in shader.uniforms, '薄くなる材質にも髪の色');
  views.update(dead, dead, 1, [], 3);
  assert.equal(v.inst.mesh.material, dressed);
  views.dispose();
});

test('layoutTags：同じ場所の名札は、ずらしたあと画面の上で重ならない。離れていればずらさない', () => {
  const camera = new THREE.PerspectiveCamera(38, 390 / 844, 0.5, 220);
  camera.position.set(0, 30, 30);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const mk = (x, z) => {
    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    const t = createNameTag('ごん太', null);
    t.baseY = 3;
    t.sprite.position.y = 3;
    holder.add(t.sprite);
    holder.updateMatrixWorld(true);
    return { tag: t, holder };
  };
  const views = [mk(0, 0), mk(0.1, 0), mk(0.2, 0.1), mk(8, 0)];
  layoutTags(views, camera, 1);
  const rects = views.map((v) => {
    v.holder.updateMatrixWorld(true);
    const s = v.tag.sprite;
    const c = new THREE.Vector3().setFromMatrixPosition(s.matrixWorld);
    const top = c.clone().add(new THREE.Vector3(0, s.scale.y / 2, 0)).project(camera);
    const bot = c.clone().add(new THREE.Vector3(0, -s.scale.y / 2, 0)).project(camera);
    const l = c.clone().add(new THREE.Vector3(-s.scale.x / 2, 0, 0)).project(camera);
    const r = c.clone().add(new THREE.Vector3(s.scale.x / 2, 0, 0)).project(camera);
    return { x0: l.x, x1: r.x, y0: bot.y, y1: top.y };
  });
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const a = rects[i], b = rects[j];
    const overlap = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    assert.ok(!overlap, `tags ${i} and ${j} overlap`);
  }
  assert.equal(views[3].tag.shift, 0, '離れた名札は動かない');
  assert.ok(views.slice(0, 3).every((v) => v.tag.shift >= 0), '上にだけずらす（体力バーにかからない）');
});

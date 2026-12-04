// 戦場の名札・法被・体力バー（計画10のあと）：法被は戦場ではつけない（髪に隠れて見えないので）。
//  名札は画面の上でほぼ一定の大きさで、混んでも重ならない（上だけでなく横にもずらす）。体力バー・冠・提灯にはかからない。
//  体力バーはすべての鬼で同じ高さで、いちばん高い着せかえ（提灯ざお）より上
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBattle } from '../../src/sim/battle.js';
import { presetFormation } from '../../src/sim/formations.js';
import { PRIZES } from '../../web/src/game/wardrobe.js';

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
const { prepareOniTemplates, riggedTemplate, instantiate, createUnitViews, snapshotUnits, BAR_Y, MODEL_SCALE } = await import('../../web/src/render/units.js');
const { applyDress, createNameTag, layoutTags, createDressCache } = await import('../../web/src/render/dressup.js');
const { TAG_PX } = await import('../../web/src/render/dress/tags.js');
const { tapAction } = await import('../../web/src/game/nameTags.js');

const models = prepareOniTemplates(new Map()); // 読みこみなし → 8体とも代わりの形
const FEET = 0.95;
const KEYS = ['red-melee', 'red-balance', 'red-ranged', 'red-healer', 'blue-melee', 'blue-balance', 'blue-ranged', 'blue-healer'];
const ids = (slot) => PRIZES.filter((p) => p.slot === slot).map((p) => p.id);

const SLOTS10 = ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'healer', 'healer'];
const army = (general) => ({
  slots: SLOTS10, formation: presetFormation('gyorin'), general, strategist: 8, schemes: [],
  potions: SLOTS10.map((r, i) => (r === 'healer' && i !== 8 ? ['heal', 'poison', 'bomb'][i - 7] : null)),
});
const battle = () => createBattle({ seed: 3, mapId: 'heigen', red: army(2), blue: army(3) });
const poles = ids('pole'), tops = ids('top'), happis = ids('happi'), hairs = ids('hair');
// 半分は着せかえなし（提灯も飾りもない鬼とくらべる）
const mixedDress = () => ({
  looks: Array.from({ length: 10 }, (_, i) => (i % 2 ? {} : {
    pole: poles[i % poles.length], top: i % 4 ? tops[i % tops.length] : undefined, happi: happis[i % happis.length], hair: hairs[i % hairs.length],
  })),
  names: ['ごん太', 'おにまる', 'もも', 'くすりん', 'あお吉', 'たて坊', 'ひゅん', 'ぷく', 'つの丸', 'しまじろう'],
  tagsOn: true,
});

// 名札の時計は1フレームで 0.1 秒までしか進まないので、0.1 秒ずつ進める
function runTo(views, prev, curr, from, to) {
  for (let t = from; t <= to + 1e-9; t += 0.1) views.update(prev, curr, 1, [], t);
}
const meshCount = (root) => { let n = 0; root.traverse((o) => { if (o.isMesh || o.isSkinnedMesh) n++; }); return n; };
const compile = (m) => {
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(shader, {});
  return shader;
};

// ---- 体力バー ----
test('体力バー：自軍・相手、着せかえのあり・なし、どちらの軍から見ても、みな同じ高さ（BAR_Y）。冠・扇もみな同じ高さ', () => {
  for (const viewTeam of ['red', 'blue']) {
    const views = createUnitViews(new THREE.Group(), models, battle(), viewTeam, mixedDress());
    views.reveal(); // 相手の将の冠も出す
    const ys = new Set(), marks = new Set();
    for (const v of views.views.values()) {
      ys.add(v.bar.position.y.toFixed(6));
      ys.add(v.barBg.position.y.toFixed(6));
      if (v.mark) marks.add(v.mark.position.y.toFixed(6));
    }
    assert.deepEqual([...ys], [BAR_Y.toFixed(6)], `${viewTeam}：体力バーの高さ ${[...ys]}`);
    assert.equal(marks.size, 1, `冠・扇の高さ ${[...marks]}`);
    assert.ok(Number([...marks][0]) > BAR_Y);
    views.dispose();
  }
});

test('体力バー：どのモデルでも、提灯ざおの先・頭の飾りより上（バーの下のはしが着せかえの上のはしより上）', () => {
  const barBottom = BAR_Y - (0.11 * Math.sqrt(MODEL_SCALE / 0.72) + 0.06) / 2;
  for (const key of KEYS) {
    const tpl = riggedTemplate(models, key);
    for (const id of [...poles, ...tops]) {
      const inst = instantiate(tpl);
      const slot = PRIZES.find((p) => p.id === id).slot;
      const h = applyDress(inst, tpl, { [slot]: id });
      const topM = (h.top + FEET) * MODEL_SCALE;
      assert.ok(topM < barBottom, `${key} ${id}：着せかえの上 ${topM.toFixed(3)} m ≥ バーの下 ${barBottom.toFixed(3)} m`);
      h.dispose();
    }
  }
});

// ---- 法被 ----
test('法被：戦場ではつけない（殻も塗りもなし、材質も変えない）。近くの小窓は殻', () => {
  const b = battle();
  const withHappi = mixedDress();
  const noHappi = mixedDress();
  noHappi.looks = noHappi.looks.map(({ happi, ...rest }) => rest);
  const g1 = new THREE.Group(), g2 = new THREE.Group();
  const a = createUnitViews(g1, models, b, 'red', withHappi);
  const c = createUnitViews(g2, models, battle(), 'red', noHappi);
  assert.equal(meshCount(g1), meshCount(g2), '法被で形が増えない');
  const keys = (vs) => [...vs.views.values()].map((v) => v.inst.mesh.material.customProgramCacheKey());
  assert.deepEqual(keys(a), keys(c), '材質の塗りかえも同じ');
  for (const k of keys(a)) assert.ok(!k.includes('happi'));
  a.dispose();
  c.dispose();
  const tpl = riggedTemplate(models, 'blue-balance');
  const inst = instantiate(tpl);
  const n0 = inst.object.children.length;
  const shell = applyDress(inst, tpl, { happi: 'happi-red' });
  assert.equal(inst.object.children.length, n0 + 1, '小窓は殻を足す');
  shell.dispose();
  assert.equal(inst.object.children.length, n0);
});

test('塗りかえの重ね：薬（毒）＋髪＋金の武器が1つのシェーダーに入り、瓶の印の宣言は1つ。キーは組み合わせだけで決まる', () => {
  const cache = createDressCache();
  const keyOf = (key, potion, looks) => {
    const tpl = riggedTemplate(models, key);
    const inst = instantiate(tpl);
    if (potion) inst.mesh.material = tpl.potionMaterials[potion];
    const h = applyDress(inst, tpl, looks, { cache, only: ['hair', 'pole', 'top', 'weapon'] });
    const m = inst.mesh.material;
    const k = m.customProgramCacheKey();
    const sh = compile(m);
    h.dispose();
    return { k, sh };
  };
  const all = keyOf('red-healer', 'poison', { happi: 'happi-gold', hair: 'hair-green', weapon: 'weapon-gold' });
  for (const u of ['uBottleTint', 'uHair']) assert.ok(u in all.sh.uniforms, u);
  assert.ok(!('uHappiMap' in all.sh.uniforms), '戦場に法被の塗りはない');
  assert.equal(all.sh.vertexShader.split('attribute float bottleMask;').length - 1, 1, '瓶の印は1つだけ宣言');
  assert.equal(keyOf('blue-healer', 'poison', { hair: 'hair-silver', weapon: 'weapon-gold' }).k, all.k, '色・モデルがちがっても同じ組み合わせなら同じキー');
  assert.notEqual(keyOf('red-healer', 'poison', { hair: 'hair-green' }).k, all.k);
  cache.dispose();
});

// ---- 名札 ----
const VIEW_H = 844;
function battleCamera() {
  const camera = new THREE.PerspectiveCamera(38, 390 / 844, 0.5, 220);
  camera.position.set(0, 46, 22);
  camera.lookAt(0, 0, -2);
  camera.updateMatrixWorld(true);
  return camera;
}
// 画面の矩形（CSS 画素）
function screenRect(s, camera) {
  s.updateWorldMatrix(true, false);
  const c = new THREE.Vector3().setFromMatrixPosition(s.matrixWorld);
  const sc = new THREE.Vector3().setFromMatrixScale(s.matrixWorld);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  c.addScaledVector(right, (0.5 - s.center.x) * sc.x).addScaledVector(up, (0.5 - s.center.y) * sc.y);
  const p = (v) => v.clone().project(camera);
  const m = p(c), r = p(c.clone().addScaledVector(right, sc.x / 2)), t = p(c.clone().addScaledVector(up, sc.y / 2));
  const W = VIEW_H * camera.aspect;
  const hw = Math.abs(r.x - m.x) * W / 2, hh = Math.abs(t.y - m.y) * VIEW_H / 2;
  const x = (m.x + 1) * W / 2, y = (1 - m.y) * VIEW_H / 2;
  return { x0: x - hw, x1: x + hw, y0: y - hh, y1: y + hh };
}
const overlap = (a, b, eps = 0.3) => a.x0 < b.x1 - eps && b.x0 < a.x1 - eps && a.y0 < b.y1 - eps && b.y0 < a.y1 - eps;

// 体力バーつきの鬼（名札のよける物）を、ほぼ同じ所に n 体並べる
function crowd(n, spread = 0.9) {
  const views = [];
  for (let i = 0; i < n; i++) {
    const holder = new THREE.Group();
    holder.position.set(((i % 4) - 1.5) * spread, 0, Math.floor(i / 4) * spread);
    const barBg = new THREE.Sprite(new THREE.SpriteMaterial());
    barBg.center.set(0, 0.5);
    barBg.scale.set(1.3, 0.2, 1);
    barBg.position.set(-0.65, BAR_Y, 0);
    holder.add(barBg);
    const t = createNameTag(['ごん太', 'おにまる', 'しまじろう', 'もも'][i % 4], null, { compact: true });
    t.anchorY = BAR_Y + 0.15;
    holder.add(t.sprite);
    holder.updateMatrixWorld(true);
    views.push({ tag: t, holder, barBg, isGeneral: i === n - 1 });
  }
  return views;
}

test('layoutTags：画面の上の札の高さは TAG_PX 前後（遠くても近くても）で、字が読める大きさ', () => {
  const camera = battleCamera();
  const views = [crowd(1)[0]];
  const far = crowd(1)[0];
  far.holder.position.z = -18; far.holder.updateMatrixWorld(true);
  views.push(far);
  layoutTags(views, camera, 1, { viewH: VIEW_H });
  for (const v of views) {
    const r = screenRect(v.tag.sprite, camera);
    const h = r.y1 - r.y0;
    assert.ok(Math.abs(h - TAG_PX) < 0.6, `札の高さ ${h.toFixed(2)} px`);
  }
});

test('layoutTags：3段に入りきらないほど混んでも、3段より上へは積まない（縮めて、かかりの少ない所に置く）', () => {
  const camera = battleCamera();
  const views = crowd(16, 0.15); // ほぼ同じ所に16体
  layoutTags(views, camera, 1, { viewH: VIEW_H });
  const bars = views.map((v) => screenRect(v.barBg, camera));
  // 重なるなら札どうしで（体力バーにはかからない）
  const tags = views.map((v) => screenRect(v.tag.sprite, camera));
  const onBars = tags.filter((t) => bars.some((b) => overlap(t, b, 1))).length;
  assert.ok(onBars <= 2, `体力バーにかかった札 ${onBars}`);
  for (const v of views) {
    const r = screenRect(v.tag.sprite, camera), b = screenRect(v.barBg, camera);
    const h = r.y1 - r.y0;
    assert.ok((b.y0 - r.y1) / (h * 1.1) <= 2 + 0.2 + 0.5, '3段まで');
  }
});

test('layoutTags：10体の陣形（間 0.9 m）でも、札どうし・札と体力バーは重ならない。横にもずらし、積む高さには限りがある。将の札がいちばん低い', () => {
  const camera = battleCamera();
  const views = crowd(10, 0.9);
  for (let f = 0; f < 3; f++) layoutTags(views, camera, 1, { viewH: VIEW_H });
  const tags = views.map((v) => screenRect(v.tag.sprite, camera));
  const bars = views.map((v) => screenRect(v.barBg, camera));
  for (let i = 0; i < tags.length; i++) {
    for (let j = i + 1; j < tags.length; j++) assert.ok(!overlap(tags[i], tags[j]), `札 ${i} と ${j} が重なる`);
    for (let j = 0; j < bars.length; j++) assert.ok(!overlap(tags[i], bars[j]), `札 ${i} が体力バー ${j} にかかる`);
  }
  assert.ok(views.some((v) => Math.abs(v.tag.shiftX) > 1e-3), '横にもずらす');
  // 自分の鬼の上から外れすぎない（札の横の長さの 0.6 まで）
  for (const v of views) {
    const w = v.tag.sprite.scale.x;
    assert.ok(Math.abs(v.tag.shiftX) <= 0.6 * w + 1e-3, `横のずらしは札の 0.6 まで：${v.tag.shiftX.toFixed(2)} / ${w.toFixed(2)}`);
  }
  // 将の札を先に置く：同じ列（いちばん手前）の隣の鬼より、自分のバーに近い
  const rise = (i) => screenRect(views[i].barBg, camera).y0 - tags[i].y1;
  assert.ok(rise(9) <= rise(8), `将の札 ${rise(9).toFixed(1)} px、隣 ${rise(8).toFixed(1)} px`);
  assert.ok(Math.abs(views[9].tag.shiftX) < 1e-6, '将の札は横にずらさない');
  // 積む高さ：どの札も、自分の札の下のはし（バーのすぐ上）から 3 段まで
  for (const v of views) {
    const r = screenRect(v.tag.sprite, camera), b = screenRect(v.barBg, camera);
    const rows = (b.y0 - r.y0) / ((r.y1 - r.y0) * 1.1);
    assert.ok(rows <= 3 + 0.05, `札は 3 段まで：${rows.toFixed(2)} 段`);
  }
});

test('layoutTags：離れた札はずらさない（横 0、バーのすぐ上）。同じ入力なら毎回同じ置き場所（揺れない）', () => {
  const camera = battleCamera();
  const views = crowd(2, 8);
  layoutTags(views, camera, 1, { viewH: VIEW_H });
  const first = views.map((v) => [v.tag.shift, v.tag.shiftX, v.tag.size]);
  for (const v of views) assert.ok(Math.abs(v.tag.shiftX) < 1e-6, '横にずらさない');
  for (let f = 0; f < 5; f++) layoutTags(views, camera, 0.3, { viewH: VIEW_H });
  assert.deepEqual(views.map((v) => [v.tag.shift, v.tag.shiftX, v.tag.size]), first);
});

test('layoutTags：毎フレームの呼び出しで、作業用の物を作り足さない（2回目以降に new しない）', () => {
  const camera = battleCamera();
  const views = crowd(10, 0.8);
  layoutTags(views, camera, 1, { viewH: VIEW_H }); // 作業用の物は1回目で用意する
  const orig = THREE.Vector3.prototype.clone;
  let clones = 0;
  THREE.Vector3.prototype.clone = function () { clones++; return orig.call(this); };
  try {
    for (let f = 0; f < 20; f++) layoutTags(views, camera, 0.5, { viewH: VIEW_H });
  } finally {
    THREE.Vector3.prototype.clone = orig;
  }
  assert.equal(clones, 0);
});

test('createUnitViews：名札は細い札（字に合わせた横）で、下のはしは冠・体力バーより上。ふだんは隠し、名乗りで出て、死んだ鬼の札は消える', () => {
  const b = battle();
  const views = createUnitViews(new THREE.Group(), models, b, 'red', mixedDress());
  const tagged = [...views.views.values()].filter((x) => x.tag);
  assert.equal(tagged.length, 10);
  for (const v of tagged) {
    assert.ok(v.tag.aspect > 0 && v.tag.aspect <= 1 / 1.4 + 1e-9);
    assert.ok(v.tag.anchorY > BAR_Y);
    if (v.mark) assert.ok(v.tag.anchorY > v.mark.position.y);
    assert.equal(v.tag.sprite.visible, false, 'ふだんは隠す');
  }
  const snap = snapshotUnits(b.units);
  views.update(snap, snap, 1, [], 10);
  assert.ok(tagged.every((v) => !v.tag.sprite.visible), '名乗りの前は出ない');
  views.rollCall();
  views.update(snap, snap, 1, [], 11);
  views.update(snap, snap, 1, [], 11.5);
  assert.ok(tagged.every((v) => v.tag.sprite.visible), '名乗りで出る');
  const v = tagged[0];
  views.update(snap, snap.map((s) => (s.id === v.id ? { ...s, alive: false, hp: 0 } : s)), 1, [], 12);
  assert.equal(v.tag.sprite.visible, false, '死んだ鬼の札は消える');
  runTo(views, snap, snap, 12.1, 16);
  assert.ok(tagged.every((x) => !x.tag.sprite.visible), '名乗りのあとは隠す');
  views.dispose();
});

test('createUnitViews：tagsOn が false なら名乗りも札もない', () => {
  const b = battle();
  const views = createUnitViews(new THREE.Group(), models, b, 'red', { ...mixedDress(), tagsOn: false });
  views.rollCall();
  const snap = snapshotUnits(b.units);
  views.update(snap, snap, 1, [], 1);
  views.update(snap, snap, 1, [], 1.5);
  assert.ok([...views.views.values()].every((v) => v.tag === null));
  assert.equal(views.tapName(10, 10), null);
  views.dispose();
});

test('createUnitViews.tapName：自軍の名前のある鬼の上をタップすると、その札だけ出る。相手の上・何もない所では出ない。もう一度で消える', () => {
  const b = battle();
  const camera = battleCamera();
  const rect = { left: 0, top: 0, width: VIEW_H * camera.aspect, height: VIEW_H };
  const target = { scene: new THREE.Scene(), camera, renderer: { domElement: { clientHeight: VIEW_H, getBoundingClientRect: () => rect } } };
  const views = createUnitViews(target, models, b, 'red', mixedDress());
  const snap = snapshotUnits(b.units);
  views.update(snap, snap, 1, [], 1);
  const screenOf = (v) => {
    const p = new THREE.Vector3(0, 1.3, 0); // 体のまん中
    v.holder.localToWorld(p).project(camera);
    return [(p.x + 1) / 2 * rect.width, (1 - p.y) / 2 * rect.height];
  };
  const all = [...views.views.values()];
  const own = all.find((v) => v.tag);
  // namedAt は当たりを見るだけ（札は出さない）
  assert.equal(views.namedAt(...screenOf(own)) !== null, true);
  views.update(snap, snap, 1, [], 1.1);
  assert.ok(all.every((v) => !v.tag || !v.tag.sprite.visible), 'namedAt だけでは出ない');
  const id = views.tapName(...screenOf(own));
  assert.ok(id !== null);
  const picked = views.views.get(id);
  assert.ok(picked.own && picked.tag, '自軍の名前のある鬼');
  views.update(snap, snap, 1, [], 1.5);
  assert.equal(picked.tag.sprite.visible, true);
  assert.equal(all.filter((v) => v.tag && v.tag.sprite.visible).length, 1, 'その札だけ');
  // 体のすぐ横（いちばん左の自軍の鬼の、左へ 40 px）は外れ → タップは今までどおり移動
  const left = all.filter((v) => v.tag).reduce((m, v) => (screenOf(v)[0] < screenOf(m)[0] ? v : m));
  const [lx, ly] = screenOf(left);
  assert.equal(views.namedAt(lx - 40, ly), null, '体の横は外れ');
  assert.equal(tapAction({ hitNamed: views.namedAt(lx - 40, ly) !== null, canOrder: true }), 'order', '体の横のタップは移動');
  assert.equal(tapAction({ hitNamed: views.namedAt(lx, ly) !== null, canOrder: true }), 'name', '体の上のタップは名札だけ');
  // 相手の鬼の上（自軍から離れている）
  const enemy = all.find((v) => !v.own);
  assert.equal(views.tapName(...screenOf(enemy)), null);
  assert.equal(views.tapName(-500, -500), null);
  // もう一度で消える
  views.tapName(...screenOf(picked));
  runTo(views, snap, snap, 1.6, 2.2);
  assert.equal(picked.tag.sprite.visible, false);
  views.dispose();
});

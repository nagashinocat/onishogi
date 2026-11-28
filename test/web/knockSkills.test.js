// 吹っ飛ばし技（17章）の画面：見せる出来事・音・擬音・エフェクト・鬼の動き。
// 見えない敵への当たりは、描かない・鳴らさない・向かない（hiddenHits.test.js と同じ決まり）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBattle } from '../../src/sim/battle.js';
import { resolveAutoSkills } from '../../src/sim/autoSkills.js';
import { presetFormation } from '../../src/sim/formations.js';
import { visibleEnemyIds } from '../../src/sim/visibility.js';
import { visibleEvents } from '../../web/src/game/battleLoop.js';
import { eventPops, POP_WORD } from '../../web/src/render/pops.js';
import { eventSounds, SFX_NAMES, POWER_IMPACT } from '../../web/src/audio/sfx.js';
import { fromSim } from '../../web/src/game/coords.js';
import { displayToWorld } from '../../web/src/render/sceneMath.js';
import { withPotions } from '../helpers.js';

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
globalThis.innerWidth ??= 390;
globalThis.innerHeight ??= 844;
const { createEffects } = await import('../../web/src/render/effects.js');
const { createUnitViews, prepareOniTemplates, snapshotUnits } = await import('../../web/src/render/units.js');

const SLOTS = ['melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer'];
const ARMY = withPotions({ slots: SLOTS, formation: presetFormation('houen'), general: 0, strategist: 9, schemes: [] });
const put = (x, px, py) => { x.x = px; x.y = py; x.prevX = px; x.prevY = py; };
const u = (b, team, slot) => b.units.find((x) => x.team === team && x.slot === slot);

// 赤の近接（slot 0）が回転斬り。青の2体は見えて、1体（slot 5）は見えない（hidePin なら、赤の回す鬼も青から見えない）
function spinScene({ hideFoe = true, hideSpinner = false } = {}) {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: ARMY, blue: ARMY });
  b.units.forEach((x, i) => { x.atk0 = x.atk; x.atk = 0; x.holdUntil = Infinity; put(x, 0.5 + (i % 10) * 2, x.team === 'red' ? 0.5 : 39.5); });
  const m = u(b, 'red', 0);
  m.atk = m.atk0; m.holdUntil = 0; put(m, 10, 20);
  const e1 = u(b, 'blue', 3); put(e1, 10, 21.5);
  const e2 = u(b, 'blue', 4); put(e2, 11.5, 20);
  const foe = u(b, 'blue', 5); put(foe, 10, 17.7); // 後ろ 2.3m（当たる）
  if (hideFoe) foe.hiddenRadius = 0.5;
  if (hideSpinner) m.hiddenRadius = 0.5;
  const pre = { x: foe.x, y: foe.y };
  const prev = snapshotUnits(b.units);
  const visBefore = { red: visibleEnemyIds(b, 'red'), blue: visibleEnemyIds(b, 'blue') };
  resolveAutoSkills(b);
  const events = b.events.filter((e) => e.type === 'autoSkill');
  assert.equal(events.length, 1);
  return { b, m, e1, e2, foe, pre, prev, events, visBefore };
}
const shownFor = (s, team) => visibleEvents(s.events, team, s.b);
const ctxFor = (s, team) => {
  const visible = visibleEnemyIds(s.b, team);
  return { own: team, byId: new Map(s.b.units.map((x) => [x.id, x])), seen: (x) => x.team === team || visible.has(x.id), visible };
};

test('見せる出来事：自軍の回転斬りは、見えない敵への当たりを除いて見せる。敵の技は自分の鬼への当たりを全部', () => {
  const s = spinScene();
  const red = shownFor(s, 'red');
  assert.equal(red.length, 1);
  assert.deepEqual(red[0].hits.map((h) => h.to).sort(), [s.e1.id, s.e2.id].sort());
  assert.ok(!red[0].hideCoords);
  assert.equal(s.events[0].hits.length, 3, 'the sim event itself is untouched');
  const blue = shownFor(s, 'blue');
  assert.equal(blue[0].hits.length, 3);
  // 回した鬼が青から見えない：名前だけ（hideCoords）で、当たりは青の鬼のもの
  const h = spinScene({ hideSpinner: true });
  const hb = shownFor(h, 'blue');
  assert.equal(hb.length, 1);
  assert.equal(hb[0].hideCoords, true);
  assert.equal(hb[0].hits.length, 3);
});

test('音：回転斬りブンッ・盾押しドンッ・強射ドーン（見えない弓からは着弾だけ）。音の名前は効果音にある', () => {
  for (const n of ['spin', 'shove', 'powerShot', 'powerShotHit']) assert.ok(SFX_NAMES.includes(n), n);
  const s = spinScene();
  assert.deepEqual(eventSounds(shownFor(s, 'red'), ctxFor(s, 'red')).map(([n]) => n), ['spin']);
  const h = spinScene({ hideSpinner: true });
  assert.deepEqual(eventSounds(shownFor(h, 'blue'), ctxFor(h, 'blue')).map(([n]) => n), ['spin']);
  const byId = new Map([[1, { id: 1, team: 'red', role: 'ranged', x: 1, y: 1 }], [11, { id: 11, team: 'blue', role: 'melee', x: 1, y: 5 }]]);
  const c = { own: 'blue', byId, seen: () => false };
  assert.deepEqual(eventSounds([{ type: 'autoSkill', skill: 'powerShot', team: 'red', unit: 1, hits: [{ to: 11 }], hideCoords: true }], c).map(([n]) => n), ['powerShotHit']);
  assert.deepEqual(eventSounds([{ type: 'autoSkill', skill: 'powerShot', team: 'red', unit: 1, hits: [{ to: 11 }] }], { ...c, seen: () => true }).map(([n]) => n), ['powerShot']);
  assert.deepEqual(eventSounds([{ type: 'autoSkill', skill: 'shove', team: 'blue', unit: 11, hits: [] }], c).map(([n]) => n), ['shove']);
  assert.ok(POWER_IMPACT > 0.25 && POWER_IMPACT < 0.6);
});

test('擬音：技を出した鬼のところに、見えない敵の技なら当たった自分の鬼のところに出る', () => {
  assert.equal(POP_WORD.spin, 'ブンッ！');
  assert.equal(POP_WORD.shove, 'ドンッ！');
  assert.equal(POP_WORD.powerShot, 'ドーン！');
  const s = spinScene();
  const p = eventPops(shownFor(s, 'red'), ctxFor(s, 'red'));
  assert.deepEqual(p.map((q) => [q.word, q.x, q.y]), [['ブンッ！', s.m.x, s.m.y]]);
  const h = spinScene({ hideSpinner: true });
  const hp = eventPops(shownFor(h, 'blue'), ctxFor(h, 'blue'));
  assert.equal(hp.length, 1);
  assert.notDeepEqual([hp[0].x, hp[0].y], [h.m.x, h.m.y], 'not at the hidden spinner');
  assert.ok(h.b.units.some((x) => x.team === 'blue' && x.x === hp[0].x && x.y === hp[0].y), 'at an own hit unit');
  // 強射の擬音は、矢が届くころ（見えている弓のとき）
  const byId = new Map([[1, { id: 1, team: 'red', role: 'ranged', x: 1, y: 1 }], [11, { id: 11, team: 'blue', role: 'melee', x: 1, y: 5 }]]);
  const ps = eventPops([{ type: 'autoSkill', skill: 'powerShot', team: 'red', unit: 1, hits: [{ to: 11 }] }], { own: 'red', byId, seen: () => true });
  assert.deepEqual(ps.map((q) => [q.word, q.x, q.y, q.delay]), [['ドーン！', 1, 5, POWER_IMPACT]]);
});

const near = (obj, p, r = 1.2) => Math.hypot(obj.x - p.x, obj.z - p.z) < r;
function marksNear(group, p, r = 1.2) {
  let n = 0;
  group.traverse((o) => {
    if (!o.visible) return;
    if (o.isPoints) {
      const pos = o.geometry.getAttribute('position');
      const size = o.geometry.getAttribute('size');
      for (let i = 0; i < pos.count; i++) if (size.getX(i) > 0 && near({ x: pos.getX(i), z: pos.getZ(i) }, p, r)) n++;
    } else if ((o.isSprite || o.isMesh) && near(o.getWorldPosition(new THREE.Vector3()), p, r)) n++;
  });
  return n;
}
const worldOf = (team, x, y) => { const d = fromSim(team, x, y); return displayToWorld(d.x, d.y); };

test('エフェクト：見えない敵の場所（当たる前・吹っ飛んだあと）には何も出さない。見える敵・回した鬼には出す', () => {
  for (const hideFoe of [true, false]) {
    const s = spinScene({ hideFoe });
    const fx = createEffects(new THREE.Group(), 'red');
    // 前の刻みの位置を覚えさせてから、技の刻み
    fx.onEvents([], { ...s.b, units: s.b.units.map((x) => (x.id === s.foe.id ? { ...x, x: s.pre.x, y: s.pre.y } : x)) }, s.visBefore.red);
    fx.onEvents(shownFor(s, 'red'), s.b, visibleEnemyIds(s.b, 'red'));
    let maxPre = 0, maxPost = 0, atSpinner = 0;
    for (let k = 0; k < 8; k++) {
      fx.update(0.05);
      maxPre = Math.max(maxPre, marksNear(fx.group, worldOf('red', s.pre.x, s.pre.y), 0.6)); // 風の輪（回した鬼のまわり 1.6m まで）とは分ける
      maxPost = Math.max(maxPost, marksNear(fx.group, worldOf('red', s.foe.x, s.foe.y), 0.6));
      atSpinner = Math.max(atSpinner, marksNear(fx.group, worldOf('red', s.m.x, s.m.y)));
    }
    assert.ok(atSpinner > 0, 'wind ring at the spinner');
    if (hideFoe) { assert.equal(maxPre, 0, `marks at hidden foe (before): ${maxPre}`); assert.equal(maxPost, 0, `after: ${maxPost}`); } else assert.ok(maxPre + maxPost > 0, 'control: marks at a visible foe');
    fx.dispose();
  }
  // 見えない敵の回転斬り：回した鬼のところには何も出さない
  const h = spinScene({ hideSpinner: true });
  const fx = createEffects(new THREE.Group(), 'blue');
  fx.onEvents(shownFor(h, 'blue'), h.b, visibleEnemyIds(h.b, 'blue'));
  let at = 0;
  for (let k = 0; k < 8; k++) { fx.update(0.05); at = Math.max(at, marksNear(fx.group, worldOf('blue', h.m.x, h.m.y))); }
  assert.equal(at, 0, 'no wind ring at a hidden enemy spinner');
  fx.dispose();
});

test('鬼の動き：回した鬼は回り、見える敵は吹っ飛ぶ。見えない敵は吹っ飛ばない・光らない。見えない敵の技は回らない', () => {
  const models = prepareOniTemplates(new Map());
  const s = spinScene();
  const views = createUnitViews(new THREE.Group(), models, s.b, 'red');
  views.update(s.prev, s.prev, 1, [], 1, s.visBefore.red);
  views.update(s.prev, snapshotUnits(s.b.units), 1, shownFor(s, 'red'), 1.02, visibleEnemyIds(s.b, 'red'));
  const v = (x) => views.views.get(x.id);
  assert.equal(v(s.m).action?.kind, 'spin');
  assert.ok(v(s.e1).knock && v(s.e2).knock, 'visible foes are knocked');
  assert.equal(v(s.foe).knock, null);
  assert.equal(v(s.foe).hitAt, -Infinity);
  assert.equal(v(s.foe).skillHitAt, -Infinity, 'hidden foe gets no skill hit flash');
  assert.ok(v(s.e1).skillHitAt > -Infinity, 'visible foe flashes');
  // 吹っ飛ぶ途中：当たる前の場所から、少しずつ飛んでいく（いきなり飛ばない）
  const e1Before = worldOf('red', 10, 21.5), e1After = worldOf('red', s.e1.x, s.e1.y);
  const hp = v(s.e1).holder.position;
  const total = Math.hypot(e1After.x - e1Before.x, e1After.z - e1Before.z);
  const done = Math.hypot(hp.x - e1Before.x, hp.z - e1Before.z);
  assert.ok(done < total * 0.6, `still flying: ${done.toFixed(2)} of ${total.toFixed(2)}`);
  views.update(s.prev, snapshotUnits(s.b.units), 1, [], 2.5, visibleEnemyIds(s.b, 'red'));
  assert.ok(Math.hypot(hp.x - e1After.x, hp.z - e1After.z) < 0.05, 'lands where the sim put it');
  views.dispose();

  const h = spinScene({ hideSpinner: true });
  const bv = createUnitViews(new THREE.Group(), models, h.b, 'blue');
  bv.update(h.prev, snapshotUnits(h.b.units), 1, shownFor(h, 'blue'), 1, visibleEnemyIds(h.b, 'blue'));
  assert.equal(bv.views.get(h.m.id).action, null, 'hidden enemy spinner does not animate');
  assert.ok(bv.views.get(h.e1.id).knock, 'own units are knocked');
  bv.dispose();
});

test('エフェクト：当たる前は隠れていて、吹っ飛んで見えた敵 — 隠れていた場所には星も土煙も出さない', () => {
  // 回転斬り：茂みの代わりに hiddenRadius で隠し、当てたあと見えるようにする
  const s = spinScene({ hideFoe: true });
  s.foe.hiddenRadius = undefined; // 吹っ飛んで、茂みの外へ出た
  const shown = shownFor(s, 'red');
  assert.ok(shown[0].hits.some((h) => h.to === s.foe.id && h.seen === false), 'kept: alive and visible now, but not seen before');
  const fx = createEffects(new THREE.Group(), 'red');
  fx.onEvents([], { ...s.b, units: s.b.units.map((x) => (x.id === s.foe.id ? { ...x, x: s.pre.x, y: s.pre.y } : x)) }, s.visBefore.red);
  fx.onEvents(shown, s.b, visibleEnemyIds(s.b, 'red'));
  let maxPre = 0;
  for (let k = 0; k < 8; k++) { fx.update(0.05); maxPre = Math.max(maxPre, marksNear(fx.group, worldOf('red', s.pre.x, s.pre.y), 0.6)); }
  assert.equal(maxPre, 0, `marks at the old hidden spot: ${maxPre}`);
  fx.dispose();
});

test('エフェクト：隠れていた敵の盾押しが茂みから踏みこんで見えた — 隠れていた場所には何も出さない', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: ARMY, blue: ARMY });
  b.units.forEach((x, i) => { x.atk0 = x.atk; x.atk = 0; x.holdUntil = Infinity; put(x, 0.5 + (i % 10) * 2, x.team === 'red' ? 0.5 : 39.5); });
  const sh = u(b, 'blue', 3); sh.atk = sh.atk0; sh.holdUntil = 0; put(sh, 10, 23);
  const mine = u(b, 'red', 0); put(mine, 10, 22); // 青の前（青は -y が前）1m
  sh.hiddenRadius = 0.5;
  const pre = { x: sh.x, y: sh.y };
  const visBefore = visibleEnemyIds(b, 'red');
  assert.equal(visBefore.has(sh.id), false);
  const before = b.units.map((x) => ({ ...x }));
  resolveAutoSkills(b);
  const ev = b.events.filter((e) => e.type === 'autoSkill');
  assert.deepEqual(ev.map((e) => e.skill), ['shove']);
  sh.hiddenRadius = undefined; // 踏みこんで、見えるところへ出た
  const shown = visibleEvents(ev, 'red', b);
  assert.ok(!shown[0].hideCoords, 'enemy shover visible now');
  assert.ok(Math.abs(sh.y - pre.y) > 1, 'shover lunged');
  const fx = createEffects(new THREE.Group(), 'red');
  fx.onEvents([], { ...b, units: before }, visBefore);
  fx.onEvents(shown, b, visibleEnemyIds(b, 'red'));
  let at = 0;
  for (let k = 0; k < 2; k++) { fx.update(0.05); at = Math.max(at, marksNear(fx.group, worldOf('red', pre.x, pre.y), 0.5)); }
  assert.equal(at, 0, `marks at the shover's hidden spot: ${at}`);
  fx.dispose();
});

test('音：ふつうの攻撃は本物の役職で — 盾持ち（balance）へはカン！、バランスの剣はズバッ', async () => {
  const { eventSounds: es } = await import('../../web/src/audio/sfx.js');
  const b = createBattle({ seed: 1, mapId: 'heigen', red: ARMY, blue: ARMY });
  const byId = new Map(b.units.map((x) => [x.id, x]));
  const c = { own: 'red', byId, seen: () => true };
  const bal = u(b, 'red', 3), foeBal = u(b, 'blue', 3), foeMelee = u(b, 'blue', 0), mel = u(b, 'red', 0);
  assert.equal(bal.role, 'balance');
  assert.deepEqual(es([{ type: 'attack', from: mel.id, to: foeBal.id }], c).map(([n]) => n), ['shield']);
  assert.deepEqual(es([{ type: 'attack', from: bal.id, to: foeMelee.id }], c).map(([n]) => n), ['slash']);
  assert.deepEqual(eventPops([{ type: 'attack', from: bal.id, to: foeMelee.id }], c).map((p) => p.word), ['ズバッ']);
});

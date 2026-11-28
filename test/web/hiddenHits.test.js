// 見えない敵への当たり（final review Important 2）：シールドバッシュは見えない敵にも当たる（シミュレーションはそのまま）が、
// 画面は当たり・矢・斬撃・向き・音を、見ている側に見えない敵の場所に出さない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBattle, stepBattle } from '../../src/sim/battle.js';
import { addEffect } from '../../src/sim/modifiers.js';
import { visibleEnemyIds } from '../../src/sim/visibility.js';
import { visibleEvents } from '../../web/src/game/battleLoop.js';
import { eventPops } from '../../web/src/render/pops.js';
import { eventSounds, hitsUnseen } from '../../web/src/audio/sfx.js';
import { fromSim } from '../../web/src/game/coords.js';
import { displayToWorld } from '../../web/src/render/sceneMath.js';
import { withPotions } from '../helpers.js';

// node には document がないので、何を呼んでも何かを返す空の DOM を置く（canvas の絵・帯の DOM は見ない）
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

// 前列のバランス3体（シールドバッシュ）。青は遠くで止めておき、1体だけ盾の正面 2.6m（届く 3m の中、hiddenRadius 2 の外）に隠す
const ROWS = [
  ['balance', -1, 4], ['balance', 0, 4], ['balance', 1, 4],
  ['melee', -1.5, 1.5], ['melee', -0.5, 1.5], ['melee', 0.5, 1.5], ['melee', 1.5, 1.5],
  ['melee', 6, 0], ['healer', 0, -1], ['ranged', -4, -2],
];
const army = withPotions({
  slots: ROWS.map((r) => r[0]), formation: { name: 'test', offsets: ROWS.map((r) => ({ dx: r[1], dy: r[2] })) },
  general: 1, strategist: null, schemes: [],
});
const put = (x, px, py) => { x.x = px; x.y = py; x.prevX = px; x.prevY = py; };

function bashHidden(hide = true) {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army, blue: army });
  b.units.filter((x) => x.team === 'blue').forEach((x, i) => { x.holdUntil = Infinity; x.atk = 0; put(x, 1 + i * 2, 39); });
  const shield = b.units.find((x) => x.team === 'red' && x.slot === 1);
  const foe = b.units.find((x) => x.team === 'blue' && x.slot === 9);
  put(foe, shield.x, shield.y + 2.6);
  if (hide) addEffect(foe, 'hidden', 2, 100000, 'test');
  const prev = snapshotUnits(b.units);
  stepBattle(b, { red: [{ tick: 0, kind: 'formationSkill', skill: 'tatemusou' }] });
  const shown = visibleEvents(b.events.filter((e) => e.tick === 0), 'red', b);
  return { b, shield, foe, prev, shown, visible: visibleEnemyIds(b, 'red') };
}

const near = (obj, p) => Math.hypot(obj.x - p.x, obj.z - p.z) < 1.2;
// 効果の group の中で、いま出ている物（スプライト・板・粒）が p のそばにあるか
function marksNear(group, p) {
  let n = 0;
  group.traverse((o) => {
    if (!o.visible) return;
    if (o.isPoints) {
      const pos = o.geometry.getAttribute('position');
      const count = Math.min(pos.count, o.geometry.drawRange.count);
      for (let i = 0; i < count; i++) if (near({ x: pos.getX(i), z: pos.getZ(i) }, p) && pos.getY(i) > -50) n++;
    } else if ((o.isSprite || o.isMesh) && near(o.getWorldPosition(new THREE.Vector3()), p)) n++;
  });
  return n;
}
const worldOf = (x, y) => { const d = fromSim('red', x, y); return displayToWorld(d.x, d.y); };

test('シールドバッシュは見えない敵にも当たる（シミュレーション）。その当たりは赤に見せる出来事に残る', () => {
  const { foe, shown, visible } = bashHidden();
  assert.equal(visible.has(foe.id), false, 'foe hidden from red');
  assert.ok(foe.hp < foe.maxHp, 'bash hit the hidden foe');
  assert.ok(shown.some((e) => e.type === 'attack' && e.to === foe.id), 'own attack event is shown');
});

test('見えない敵への当たり：音・擬音を出さない（見えるときは出す）', () => {
  for (const hide of [true, false]) {
    const { b, foe, shown, visible } = bashHidden(hide);
    const byId = new Map(b.units.map((u) => [u.id, u]));
    const seen = (u) => u.team === 'red' || visible.has(u.id);
    const hits = shown.filter((e) => e.type === 'attack' && e.to === foe.id);
    assert.ok(hits.length > 0);
    for (const e of hits) assert.equal(hitsUnseen(e, { own: 'red', byId, seen }), hide);
    const sounds = eventSounds(hits, { own: 'red', byId, seen });
    const pops = eventPops(hits, { own: 'red', byId, seen });
    if (hide) { assert.deepEqual(sounds, []); assert.deepEqual(pops, []); } else { assert.ok(sounds.length > 0); assert.ok(pops.length > 0); }
  }
});

test('見えない敵への当たり：effects は見えない敵の場所に当たりの印を出さない（見えるときは出す）', () => {
  for (const hide of [true, false]) {
    const { b, foe, shown, visible } = bashHidden(hide);
    const scene = new THREE.Group();
    const fx = createEffects(scene, 'red');
    fx.onEvents(shown, b, visible);
    fx.update(0.05);
    const n = marksNear(fx.group, worldOf(foe.x, foe.y));
    if (hide) assert.equal(n, 0, `marks at hidden foe: ${n}`);
    else assert.ok(n > 0, 'control: a mark at a visible foe');
    fx.dispose();
  }
});

test('見えない敵への当たり：自軍の盾はその敵のほうへ向かない（見えるときは向く）', () => {
  const models = prepareOniTemplates(new Map());
  for (const hide of [true, false]) {
    const { b, shield, foe, prev, shown, visible } = bashHidden(hide);
    const views = createUnitViews(new THREE.Group(), models, b, 'red');
    views.update(prev, snapshotUnits(b.units), 1, shown, 1, visible);
    const v = views.views.get(shield.id);
    const t = views.views.get(foe.id);
    if (hide) {
      assert.equal(v.face, null, 'no facing toward the hidden foe');
      assert.equal(t.hitAt, -Infinity, 'hidden foe gets no hit flash');
    } else {
      assert.ok(v.face, 'control: faces the visible foe');
    }
    views.dispose();
  }
});

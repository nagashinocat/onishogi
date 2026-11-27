import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, terrainAt } from '../src/sim/maps.js';
import { MOVE_ORDER_COOLDOWN, TICKS_PER_SEC, UNIT_RADIUS } from '../src/sim/constants.js';
import { presetFormation } from '../src/sim/formations.js';
import { applyMoveOrder, desiredPoint, moveToward, separate } from '../src/sim/movement.js';

const DT = 1 / TICKS_PER_SEC;
const mk = (o = {}) => ({
  id: 0, team: 'red', slot: 0, role: 'melee', x: 10, y: 10, speed: 2, scale: 1,
  alive: true, busyUntil: 0, slowUntil: 0, ...o,
});
const zeroFormation = () => ({ name: 'zero', offsets: Array.from({ length: 10 }, () => ({ dx: 0, dy: 0 })) });

test('移動指示は待ち時間中は捨てられる', () => {
  const ts = { waypoint: { x: 10, y: 38 }, lastMoveOrderTick: -Infinity };
  assert.equal(applyMoveOrder(ts, { tick: 0, kind: 'move', x: 5, y: 20 }, 0), true);
  assert.equal(applyMoveOrder(ts, { tick: MOVE_ORDER_COOLDOWN - 1, kind: 'move', x: 15, y: 20 }, 199), false);
  assert.deepEqual(ts.waypoint, { x: 5, y: 20 });
  assert.equal(applyMoveOrder(ts, { tick: MOVE_ORDER_COOLDOWN, kind: 'move', x: 15, y: 20 }, 200), true);
  assert.deepEqual(ts.waypoint, { x: 15, y: 20 });
});

test('川では遅い', () => {
  const a = mk({ x: 10, y: 5 });
  const b = mk({ x: 10, y: 19 });
  for (let t = 0; t < 20; t++) {
    moveToward(a, { x: 10, y: 38 }, MAPS.kawa, DT, t);
    moveToward(b, { x: 10, y: 38 }, MAPS.kawa, DT, t);
  }
  assert.ok(Math.abs((a.y - 5) - 2 * (b.y - 19)) < 1e-9);
});

test('スロー中は半分の速さ', () => {
  const a = mk({ y: 5 });
  const b = mk({ y: 5, slowUntil: 100 });
  for (let t = 0; t < 20; t++) {
    moveToward(a, { x: 10, y: 38 }, MAPS.heigen, DT, t);
    moveToward(b, { x: 10, y: 38 }, MAPS.heigen, DT, t);
  }
  assert.ok(Math.abs((b.y - 5) * 2 - (a.y - 5)) < 1e-9);
  assert.ok(a.y > 5);
});

test('目標を行き過ぎない、stopDist で止まる', () => {
  const u = mk({ x: 10, y: 10, speed: 100 });
  moveToward(u, { x: 10.5, y: 10.5 }, MAPS.heigen, DT, 0);
  assert.ok(Math.abs(u.x - 10.5) < 1e-9 && Math.abs(u.y - 10.5) < 1e-9);
  const v = mk({ x: 10, y: 10, speed: 200 });
  moveToward(v, { x: 10, y: 20 }, MAPS.heigen, DT, 0, 3);
  assert.ok(Math.abs(v.y - 17) < 1e-9);
  const w = mk({ x: 10, y: 10 });
  moveToward(w, { x: 10, y: 11 }, MAPS.heigen, DT, 0, 3);
  assert.equal(w.y, 10);
});

test('busy や死亡では動かない', () => {
  const a = mk({ busyUntil: 5 });
  moveToward(a, { x: 10, y: 30 }, MAPS.heigen, DT, 4);
  assert.equal(a.y, 10);
  moveToward(a, { x: 10, y: 30 }, MAPS.heigen, DT, 5);
  assert.ok(a.y > 10);
  const d = mk({ alive: false });
  moveToward(d, { x: 10, y: 30 }, MAPS.heigen, DT, 0);
  assert.equal(d.y, 10);
});

test('desiredPoint：waypoint＋ずれ、青は反転、壁の中なら同じ y の最寄りの通れる x', () => {
  const f = zeroFormation();
  f.offsets[1] = { dx: 2, dy: 1 };
  const ts = { waypoint: { x: 10, y: 20 }, lastMoveOrderTick: -Infinity };
  assert.deepEqual(desiredPoint(mk({ slot: 1 }), ts, f, MAPS.heigen), { x: 12, y: 21 });
  assert.deepEqual(desiredPoint(mk({ slot: 1, team: 'blue' }), ts, f, MAPS.heigen), { x: 8, y: 19 });
  const ts2 = { waypoint: { x: 3, y: 20 }, lastMoveOrderTick: -Infinity };
  const p = desiredPoint(mk(), ts2, f, MAPS.tanimichi);
  assert.equal(p.y, 20);
  assert.ok(p.x > 7 && p.x < 7.2);
  assert.equal(terrainAt(MAPS.tanimichi, p.x, p.y).passable, true);
  const ts3 = { waypoint: { x: 50, y: -5 }, lastMoveOrderTick: -Infinity };
  assert.deepEqual(desiredPoint(mk(), ts3, f, MAPS.heigen), { x: 20, y: 0 });
});

test('谷道：壁の外から始まった鬼も時間内に谷を抜ける', () => {
  const u = mk({ x: 2, y: 8, speed: 1.6 });
  const f = zeroFormation();
  const ts = { waypoint: { x: 10, y: 38 }, lastMoveOrderTick: -Infinity };
  for (let t = 0; t < 1200; t++) {
    moveToward(u, desiredPoint(u, ts, f, MAPS.tanimichi), MAPS.tanimichi, DT, t);
    assert.equal(terrainAt(MAPS.tanimichi, u.x, u.y).passable, true, `tick ${t}`);
  }
  assert.ok(u.y > 27, `y=${u.y}`);
});

test('separate：近い鬼を id 昇順に押し離す、壁の中へは押さない', () => {
  const a = mk({ id: 0, x: 10, y: 10 });
  const b = mk({ id: 1, x: 10.2, y: 10 });
  separate([b, a], MAPS.heigen);
  assert.ok(Math.abs((b.x - a.x) - 2 * UNIT_RADIUS) < 1e-9);
  const c = mk({ id: 2, x: 5, y: 5 });
  const d = mk({ id: 3, x: 5, y: 5 });
  separate([c, d], MAPS.heigen);
  assert.ok(d.x - c.x > 0);
  const dead = mk({ id: 4, x: 5, y: 5, alive: false });
  const e = mk({ id: 5, x: 5, y: 5.1 });
  separate([dead, e], MAPS.heigen);
  assert.equal(e.y, 5.1);
  const w1 = mk({ id: 6, x: 7.1, y: 20 });
  const w2 = mk({ id: 7, x: 7.2, y: 20 });
  separate([w1, w2], MAPS.tanimichi);
  assert.equal(w1.x, 7.1);
  assert.equal(terrainAt(MAPS.tanimichi, w2.x, w2.y).passable, true);
});

test('presetFormation と組み合わせて desiredPoint が使える', () => {
  const f = presetFormation('gyorin');
  const ts = { waypoint: { x: 10, y: 20 }, lastMoveOrderTick: -Infinity };
  const p = desiredPoint(mk({ slot: 3 }), ts, f, MAPS.heigen);
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_STATS } from '../src/sim/constants.js';
import { MAPS } from '../src/sim/maps.js';
import { addEffect, recomputeModifiers } from '../src/sim/modifiers.js';
import { moveToward, currentRouteTarget } from '../src/sim/movement.js';
import { damage, canSee, effectiveRange, resolveAttacks } from '../src/sim/combat.js';
import { withPotions } from './helpers.js';
import { spawnArmy, presetFormation } from '../src/sim/formations.js';

const DT = 1 / 20;
const army = () => withPotions({
  slots: ['melee', 'melee', 'ranged', 'ranged', 'balance', 'balance', 'healer', 'melee', 'ranged', 'melee'],
  formation: presetFormation('gyorin'), general: 0, strategist: null, schemes: [],
});
const mkBattle = (tick = 0) => {
  const units = [...spawnArmy('red', army(), 0), ...spawnArmy('blue', army(), 10)];
  return { tick, map: MAPS.heigen, units, zones: [], events: [], forts: { red: { hp: 600 }, blue: { hp: 600 } } };
};

test('効果は掛け算で重なり、期限で消える', () => {
  const b = mkBattle(0);
  const u = b.units[5];
  u.x = 0; u.y = 0; // 将の陣頭指揮の外
  addEffect(u, 'atk', 1.3, 50, 'a');
  addEffect(u, 'atk', 1.2, 30, 'b');
  recomputeModifiers(b);
  assert.ok(Math.abs(u.atkMul - 1.56) < 1e-12);
  b.tick = 30;
  recomputeModifiers(b);
  assert.equal(u.atkMul, 1.3);
  b.tick = 50;
  recomputeModifiers(b);
  assert.equal(u.atkMul, 1);
  assert.equal(u.effects.length, 0);
});

test('同じ source は上書き', () => {
  const b = mkBattle(0);
  const u = b.units[5];
  u.x = 0; u.y = 0; // 将の陣頭指揮の外
  addEffect(u, 'atk', 1.3, 50, 'a');
  addEffect(u, 'atk', 1.1, 70, 'a');
  assert.equal(u.effects.length, 1);
  recomputeModifiers(b);
  assert.equal(u.atkMul, 1.1);
});

test('倍率の項目と状態の項目に写る', () => {
  const b = mkBattle(0);
  const u = b.units[5];
  addEffect(u, 'taken', 0.5, 9, 's1');
  addEffect(u, 'speed', 0.5, 9, 's2');
  addEffect(u, 'range', 1.5, 9, 's3');
  addEffect(u, 'attackRate', 2, 9, 's4');
  addEffect(u, 'heal', 2, 9, 's5');
  addEffect(u, 'rangedTaken', 0.25, 9, 's6');
  addEffect(u, 'firstHit', 3, 9, 's7');
  addEffect(u, 'noHeal', 1, 9, 's8');
  addEffect(u, 'root', 1, 9, 's9');
  addEffect(u, 'hidden', 5, 9, 'h1');
  addEffect(u, 'hidden', 3, 9, 'h2');
  recomputeModifiers(b);
  assert.deepEqual(
    [u.takenMul, u.speedMul, u.rangeMul, u.attackRateMul, u.healMul, u.rangedTakenMul, u.firstHitMul],
    [0.5, 0.5, 1.5, 2, 2, 0.25, 3],
  );
  assert.deepEqual([u.noHeal, u.rooted, u.hiddenRadius], [true, true, 3]);
  b.tick = 9;
  recomputeModifiers(b);
  assert.deepEqual([u.noHeal, u.rooted, u.hiddenRadius, u.speedMul], [false, false, null, 1]);
});

test('将ボーナスと効果が掛け合わさる', () => {
  const b = mkBattle(0);
  const g = b.units[0];
  g.x = 10; g.y = 20; // 孤軍・勇猛などは条件次第。効果だけでも掛かる
  addEffect(g, 'atk', 2, 9, 'x');
  recomputeModifiers(b);
  assert.equal(g.atkMul, 2 * g.bonuses.reduce((m, id) => m * ({ kogun: 1.2, ikki: 1.2, fukuhei: 1.5, shikaku: 1.2 }[id] ?? 1), 1));
});

const mkMover = (o = {}) => ({
  id: 0, team: 'red', slot: 0, role: 'melee', x: 10, y: 5, speed: 2, scale: 1,
  alive: true, busyUntil: 0, speedMul: 1, rooted: false, route: [], ...o,
});

test('root 効果で動かない、speed 0.5 で半分', () => {
  const a = mkMover();
  const r = mkMover({ rooted: true });
  const s = mkMover({ speedMul: 0.5 });
  for (let t = 0; t < 20; t++) for (const u of [a, r, s]) moveToward(u, { x: 10, y: 38 }, MAPS.heigen, DT, t);
  assert.equal(r.y, 5);
  assert.ok(Math.abs((s.y - 5) * 2 - (a.y - 5)) < 1e-9);
  assert.ok(a.y > 5);
});

test('route があると先頭へ向かい、着いたら外す', () => {
  const u = mkMover({ route: [{ x: 10, y: 5.2 }, { x: 14, y: 5 }] });
  assert.deepEqual(currentRouteTarget(u), { x: 14, y: 5 }); // 0.2m は 0.3m 以内なので外れる
  assert.equal(u.route.length, 1);
  assert.deepEqual(currentRouteTarget(u), { x: 14, y: 5 });
  u.x = 13.8;
  assert.equal(currentRouteTarget(u), null);
  assert.equal(u.route.length, 0);
  assert.equal(currentRouteTarget(mkMover()), null);
});

const mkFighter = (role, team, x, y, o = {}) => {
  const st = ROLE_STATS[role];
  return {
    id: 0, team, slot: 0, role, x, y, hp: st.hp, maxHp: st.hp, baseMaxHp: st.hp,
    atk: st.atk, baseAtk: st.atk, range: st.range, speed: st.speed, attackTicks: st.attackTicks,
    kills: 0, scale: 1, isGeneral: false, isStrategist: false, alive: true,
    busyUntil: 0, attackReadyAt: 0, lastDamageDealtAt: -Infinity, bonuses: [],
    atkMul: 1, takenMul: 1, rangeMul: 1, attackRateMul: 1, rangedTakenMul: 1, firstHitMul: 1,
    hiddenRadius: null, effects: [], diedAt: null, ...o,
  };
};

test('rangedTakenMul は遠距離の攻撃にだけ効く', () => {
  const target = mkFighter('melee', 'blue', 0, 0, { rangedTakenMul: 0.5 });
  const archer = mkFighter('ranged', 'red', 5, 0);
  const sword = mkFighter('melee', 'red', 1, 0);
  assert.equal(damage(archer, target), ROLE_STATS.ranged.atk * 1.5 * 0.5);
  assert.equal(damage(sword, target), ROLE_STATS.melee.atk);
});

test('rangeMul は射程に、attackRateMul は間隔に効く', () => {
  const m = mkFighter('melee', 'red', 0, 0, { rangeMul: 2 });
  assert.equal(effectiveRange(m, mkFighter('melee', 'blue', 5, 0), MAPS.heigen), ROLE_STATS.melee.range * 2);
  const a = mkFighter('melee', 'red', 0, 0, { id: 1, attackRateMul: 1.5 });
  const t = mkFighter('melee', 'blue', 1, 0, { id: 2 });
  const battle = { tick: 7, map: MAPS.heigen, units: [a, t], forts: { red: { hp: 600 }, blue: { hp: 600 } }, events: [] };
  resolveAttacks(battle);
  assert.equal(a.attackReadyAt, 7 + Math.floor(ROLE_STATS.melee.attackTicks / 1.5));
});

test('最初の一撃は firstHitMul、当てたら firstHit 効果が消える', () => {
  const a = mkFighter('melee', 'red', 0, 0, { id: 1, firstHitMul: 3, effects: [{ kind: 'firstHit', value: 3, untilTick: 99, source: 'x' }] });
  const t = mkFighter('melee', 'blue', 1, 0, { id: 2 });
  const battle = { tick: 0, map: MAPS.heigen, units: [a, t], forts: { red: { hp: 600 }, blue: { hp: 600 } }, events: [] };
  resolveAttacks(battle);
  assert.equal(t.hp, ROLE_STATS.melee.hp - ROLE_STATS.melee.atk * 3);
  assert.equal(a.effects.length, 0);
});

test('hiddenRadius より遠い敵からは見えない', () => {
  const seer = mkFighter('melee', 'red', 0, 0);
  const hid = mkFighter('melee', 'blue', 4, 0, { hiddenRadius: 3 });
  assert.equal(canSee(seer, hid, MAPS.heigen), false);
  hid.x = 3;
  assert.equal(canSee(seer, hid, MAPS.heigen), true);
});

test('倒したとき diedAt に tick が入る', () => {
  const a = mkFighter('melee', 'red', 0, 0, { id: 1 });
  const t = mkFighter('melee', 'blue', 1, 0, { id: 2, hp: 1 });
  const battle = { tick: 12, map: MAPS.heigen, units: [a, t], forts: { red: { hp: 600 }, blue: { hp: 600 } }, events: [] };
  resolveAttacks(battle);
  assert.equal(t.alive, false);
  assert.equal(t.diedAt, 12);
});

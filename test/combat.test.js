import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/sim/maps.js';
import { ROLE_STATS, FORT_HP } from '../src/sim/constants.js';
import { effectiveRange, canSee, chooseTarget, damage, resolveAttacks, applyKill } from '../src/sim/combat.js';

let nextId = 0;
const mk = (role, x = 0, y = 0, o = {}) => {
  const st = ROLE_STATS[role];
  return {
    id: nextId++, team: 'red', slot: 0, role, x, y,
    hp: st.hp, maxHp: st.hp, baseMaxHp: st.hp, atk: st.atk, baseAtk: st.atk,
    range: st.range, speed: st.speed, attackTicks: st.attackTicks,
    kills: 0, scale: 1, isGeneral: false, isStrategist: false, alive: true,
    busyUntil: 0, attackReadyAt: 0, lastDamageDealtAt: -Infinity, slowUntil: 0,
    bonuses: [], atkMul: 1, takenMul: 1, ...o,
  };
};
const mkBattle = (units, map = MAPS.heigen, tick = 0) => ({
  tick, map, units, forts: { red: { hp: FORT_HP }, blue: { hp: FORT_HP } }, events: [],
});

test('近接はバランスに1.5倍、バランスから近接へは0.67倍', () => {
  const m = mk('melee'), b = mk('balance');
  assert.equal(damage(m, b), ROLE_STATS.melee.atk * 1.5);
  assert.equal(damage(b, m), ROLE_STATS.balance.atk * 0.67);
  assert.equal(damage(m, mk('melee')), ROLE_STATS.melee.atk);
});

test('高台の弓は射程1.4倍、森では0.6倍', () => {
  assert.equal(effectiveRange(mk('ranged', 5, 15), mk('melee', 5, 5), MAPS.takadai), 9 * 1.4);
  assert.equal(effectiveRange(mk('ranged', 10, 20), mk('melee', 10, 10), MAPS.mori), 9 * 0.6);
  assert.equal(effectiveRange(mk('melee', 5, 15), mk('melee', 5, 5), MAPS.takadai), 1.2);
});

test('森の中の敵は4mより遠いと見えない', () => {
  assert.equal(canSee(mk('ranged', 10, 9), mk('melee', 10, 15), MAPS.mori), false);
  assert.equal(canSee(mk('ranged', 10, 11), mk('melee', 10, 15), MAPS.mori), true);
});

test('敵を倒すと大きく強くなり、5体で頭打ち', () => {
  const u = mk('melee');
  for (let i = 0; i < 7; i++) applyKill(u);
  assert.equal(u.kills, 5);
  assert.ok(Math.abs(u.atk - ROLE_STATS.melee.atk * 1.5) < 1e-9);
  assert.ok(Math.abs(u.scale - 1.4) < 1e-9);
  assert.ok(Math.abs(u.maxHp - ROLE_STATS.melee.hp * 1.5) < 1e-9);
  assert.ok(Math.abs(u.hp - ROLE_STATS.melee.hp * 1.5) < 1e-9);
});

test('chooseTarget は最も近い敵、同距離なら id が小さい方、遠すぎれば null', () => {
  const me = mk('melee', 10, 10);
  const far = mk('melee', 10, 17, { team: 'blue' });
  const a = mk('melee', 12, 10, { team: 'blue' });
  const b = mk('melee', 8, 10, { team: 'blue' });
  assert.equal(chooseTarget(me, [far, b, a], MAPS.heigen), a);
  assert.equal(chooseTarget(me, [far], MAPS.heigen), far);
  assert.equal(chooseTarget(me, [mk('melee', 10, 19, { team: 'blue' })], MAPS.heigen), null);
});

test('同時に殴り合って両方倒れる（処理の順番に左右されない）', () => {
  const a = mk('melee', 10, 10, { hp: 1 });
  const b = mk('melee', 10.5, 10, { team: 'blue', hp: 1 });
  const bt = mkBattle([a, b], MAPS.heigen, 5);
  resolveAttacks(bt);
  assert.equal(a.alive, false);
  assert.equal(b.alive, false);
  assert.equal(a.attackReadyAt, 25);
  assert.equal(a.lastDamageDealtAt, 5);
  assert.equal(bt.events.filter((e) => e.type === 'kill').length, 2);
});

test('攻撃イベントと攻撃間隔', () => {
  const a = mk('melee', 10, 10);
  const b = mk('balance', 10.5, 10, { team: 'blue' });
  const bt = mkBattle([a, b]);
  resolveAttacks(bt);
  assert.equal(b.hp, ROLE_STATS.balance.hp - ROLE_STATS.melee.atk * 1.5);
  assert.equal(a.hp, ROLE_STATS.melee.hp - ROLE_STATS.balance.atk * 0.67);
  assert.deepEqual(bt.events[0], { tick: 0, type: 'attack', from: a.id, to: b.id, amount: ROLE_STATS.melee.atk * 1.5 });
  const n = bt.events.length;
  resolveAttacks(bt); // まだ attackReadyAt に届いていない
  assert.equal(bt.events.length, n);
});

test('砦は敵の鬼がいないときだけ攻撃される', () => {
  const a = mk('melee', 10, 35.5, { team: 'red' });
  const bt = mkBattle([a]);
  resolveAttacks(bt);
  assert.equal(bt.forts.blue.hp, FORT_HP - ROLE_STATS.melee.atk);
  assert.equal(bt.events[0].to, 'fort:blue');
  const e = mk('melee', 10, 33, { team: 'blue' });
  const b2 = mkBattle([mk('melee', 10, 35.5), e]);
  b2.units[1].x = 10; b2.units[1].y = 35.9;
  resolveAttacks(b2);
  assert.equal(b2.forts.blue.hp, FORT_HP);
  assert.equal(b2.units[1].hp, ROLE_STATS.melee.hp - ROLE_STATS.melee.atk);
});

test('とどめはダメージが大きい方に、一度だけ', () => {
  const t = mk('balance', 10, 10, { team: 'blue', hp: 20 });
  const small = mk('balance', 10.5, 10); // 12
  const big = mk('melee', 9.5, 10); // 27
  const bt = mkBattle([small, big, t]);
  resolveAttacks(bt);
  assert.equal(t.alive, false);
  assert.equal(big.kills, 1);
  assert.equal(small.kills, 0);
  assert.equal(bt.events.filter((e) => e.type === 'kill').length, 1);
  assert.deepEqual(bt.events.find((e) => e.type === 'kill'), { tick: 0, type: 'kill', from: big.id, to: t.id });
});

test('busy や atk 0 の鬼は攻撃しない', () => {
  const healer = mk('healer', 10, 10);
  const busy = mk('melee', 10, 10.2, { busyUntil: 5 });
  const e = mk('melee', 10, 10.5, { team: 'blue' });
  const bt = mkBattle([healer, busy, e]);
  resolveAttacks(bt);
  assert.equal(e.hp, ROLE_STATS.melee.hp - 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_STATS, HEAL, POTIONS } from '../src/sim/constants.js';
import { resolveHealers } from '../src/sim/healing.js';
import { MAPS } from '../src/sim/maps.js';
import { tickZones } from '../src/sim/zones.js';

let nextId = 0;
const mk = (role, team, x, y, o = {}) => {
  const st = ROLE_STATS[role];
  return {
    id: nextId++, team, slot: 0, role, x, y,
    hp: st.hp, maxHp: st.hp, baseMaxHp: st.hp, atk: st.atk, baseAtk: st.atk,
    range: st.range, speed: st.speed, attackTicks: st.attackTicks,
    kills: 0, scale: 1, isGeneral: false, isStrategist: false, alive: true,
    busyUntil: 0, attackReadyAt: 0, lastDamageDealtAt: -Infinity, slowUntil: 0,
    bonuses: [], atkMul: 1, takenMul: 1, effects: [], potion: role === 'healer' ? 'heal' : null, ...o,
  };
};
const mkBattle = (units, tick = 0) => ({ tick, units, zones: [], events: [], map: MAPS.heigen });

test('傷ついた味方の足元にエリアを置く', () => {
  const healer = mk('healer', 'red', 10, 10);
  const a = mk('melee', 'red', 12, 10, { hp: 100 });
  const b = mk('melee', 'red', 10, 13, { hp: 60 });
  const far = mk('melee', 'red', 10, 30, { hp: 1 });
  const battle = mkBattle([healer, a, b, far], 5);
  resolveHealers(battle);
  assert.deepEqual(battle.zones, [{ kind: 'heal', team: 'red', x: 10, y: 13, radius: HEAL.radius, untilTick: 5 + HEAL.durationTicks, source: 'healer', id: 1 }]);
  assert.deepEqual(battle.events, [{ tick: 5, type: 'heal-zone', from: healer.id, x: 10, y: 13 }]);
  assert.equal(healer.attackReadyAt, 5 + HEAL.cooldownTicks);
});

test('割合が同じなら id の小さいほうの足元に置く', () => {
  const healer = mk('healer', 'red', 10, 10);
  const a = mk('melee', 'red', 11, 10, { hp: 60 });
  const b = mk('melee', 'red', 9, 10, { hp: 60 });
  const battle = mkBattle([healer, a, b]);
  resolveHealers(battle);
  assert.equal(battle.zones[0].x, 11);
});

test('範囲内の敵は回復しない', () => {
  const ally = mk('melee', 'red', 10, 10, { hp: 50 });
  const enemy = mk('melee', 'blue', 10, 10, { hp: 50 });
  const battle = mkBattle([ally, enemy]);
  battle.zones.push({ kind: 'heal', team: 'red', x: 10, y: 10, radius: HEAL.radius, untilTick: 80 });
  tickZones(battle);
  assert.equal(ally.hp, 50 + HEAL.perSec / 20);
  assert.equal(enemy.hp, 50);
});

test('maxHp を超えない', () => {
  const ally = mk('melee', 'red', 10, 10, { hp: ROLE_STATS.melee.hp - 0.1 });
  const battle = mkBattle([ally]);
  battle.zones.push({ kind: 'heal', team: 'red', x: 10, y: 10, radius: HEAL.radius, untilTick: 80 });
  tickZones(battle);
  assert.equal(ally.hp, ROLE_STATS.melee.hp);
});

test('80刻みで消える', () => {
  const healer = mk('healer', 'red', 10, 10);
  const ally = mk('melee', 'red', 10, 10, { hp: 10 });
  const battle = mkBattle([healer, ally], 0);
  resolveHealers(battle);
  battle.tick = 79;
  tickZones(battle);
  assert.equal(battle.zones.length, 1);
  battle.tick = 80;
  tickZones(battle);
  assert.equal(battle.zones.length, 0);
});

test('満タンの味方しかいなければ置かない', () => {
  const healer = mk('healer', 'red', 10, 10);
  const ally = mk('melee', 'red', 11, 10);
  const battle = mkBattle([healer, ally]);
  resolveHealers(battle);
  assert.equal(battle.zones.length, 0);
  assert.equal(battle.events.length, 0);
  assert.equal(healer.attackReadyAt, 0);
});

test('役職が healer でも軍師は置かない', () => {
  const strat = mk('healer', 'red', 10, 10, { isStrategist: true });
  const ally = mk('melee', 'red', 11, 10, { hp: 10 });
  const battle = mkBattle([strat, ally]);
  resolveHealers(battle);
  assert.equal(battle.zones.length, 0);
});

test('待ち時間の間は2回目を置かない', () => {
  const healer = mk('healer', 'red', 10, 10);
  const ally = mk('melee', 'red', 11, 10, { hp: 10 });
  const battle = mkBattle([healer, ally], 0);
  resolveHealers(battle);
  battle.tick = HEAL.cooldownTicks - 1;
  resolveHealers(battle);
  assert.equal(battle.zones.length, 1);
  battle.tick = HEAL.cooldownTicks;
  resolveHealers(battle);
  assert.equal(battle.zones.length, 2);
});

test('毒の薬師は敵が密集した場所に毒を置く', () => {
  const healer = mk('healer', 'red', 10, 10, { potion: 'poison' });
  const lone = mk('melee', 'blue', 10, 14);
  const a = mk('melee', 'blue', 14, 10);
  const b = mk('melee', 'blue', 15, 10);
  const c = mk('melee', 'blue', 15, 11);
  const battle = mkBattle([healer, lone, a, b, c], 3);
  resolveHealers(battle);
  // a(14,10) は射程 4 以内で、半径2.5に3体入る。最初に最大になる a が選ばれる
  const P = POTIONS.poison;
  assert.deepEqual(battle.zones, [{ kind: 'poison', team: 'red', x: 14, y: 10, radius: P.radius, untilTick: 3 + P.durationTicks, dps: P.dps, source: 'poison', id: 1 }]);
  assert.deepEqual(battle.events, [{ tick: 3, type: 'potion', from: healer.id, potion: 'poison', x: 14, y: 10 }]);
  assert.equal(healer.attackReadyAt, 3 + P.cooldownTicks);
});

test('毒：敵が射程外・いなければ置かない', () => {
  const healer = mk('healer', 'red', 10, 10, { potion: 'poison' });
  const far = mk('melee', 'blue', 10, 30);
  const battle = mkBattle([healer, far]);
  resolveHealers(battle);
  assert.equal(battle.zones.length, 0);
  assert.equal(healer.attackReadyAt, 0);
});

test('毒ゾーンは中の敵に継続ダメージと noHeal', () => {
  const healer = mk('healer', 'red', 10, 10, { potion: 'poison' });
  const e = mk('melee', 'blue', 12, 10);
  const battle = mkBattle([healer, e]);
  resolveHealers(battle);
  tickZones(battle);
  assert.equal(e.hp, ROLE_STATS.melee.hp - POTIONS.poison.dps / 20);
  assert.ok(e.effects.some((x) => x.kind === 'noHeal'));
});

test('爆弾は近くの敵にダメージ、味方は無傷', () => {
  const healer = mk('healer', 'red', 10, 10, { potion: 'bomb' });
  const near = mk('melee', 'blue', 14, 10);
  const splash = mk('melee', 'blue', 15, 10, { takenMul: 1.5 });
  const outside = mk('melee', 'blue', 17, 10);
  const ally = mk('melee', 'red', 14.5, 10);
  const battle = mkBattle([healer, near, splash, outside, ally], 4);
  resolveHealers(battle);
  assert.equal(near.hp, ROLE_STATS.melee.hp - POTIONS.bomb.damage);
  assert.equal(splash.hp, ROLE_STATS.melee.hp - POTIONS.bomb.damage * 1.5);
  assert.equal(outside.hp, ROLE_STATS.melee.hp);
  assert.equal(ally.hp, ROLE_STATS.melee.hp);
  assert.deepEqual(battle.events, [{ tick: 4, type: 'potion', from: healer.id, potion: 'bomb', x: 14, y: 10 }]);
  assert.equal(healer.attackReadyAt, 4 + POTIONS.bomb.cooldownTicks);
});

test('爆弾：相手が castRange より遠ければ投げない', () => {
  const healer = mk('healer', 'red', 10, 10, { potion: 'bomb' });
  const e = mk('melee', 'blue', 10 + POTIONS.bomb.castRange + 0.5, 10);
  const battle = mkBattle([healer, e]);
  resolveHealers(battle);
  assert.equal(e.hp, ROLE_STATS.melee.hp);
  assert.equal(battle.events.length, 0);
});

test('同じ刻みの爆弾どうしは相打ち（先に当たらない）', () => {
  const r = mk('healer', 'red', 10, 10, { potion: 'bomb', hp: 15 });
  const b = mk('healer', 'blue', 12, 10, { potion: 'bomb', hp: 15 });
  const battle = mkBattle([r, b]);
  resolveHealers(battle);
  assert.equal(r.alive, false);
  assert.equal(b.alive, false);
});

test('軍師のヒーラーは薬を使わない', () => {
  const strat = mk('healer', 'red', 10, 10, { isStrategist: true, potion: 'bomb' });
  const e = mk('melee', 'blue', 12, 10);
  const battle = mkBattle([strat, e]);
  resolveHealers(battle);
  assert.equal(e.hp, ROLE_STATS.melee.hp);
  assert.equal(battle.events.length, 0);
});

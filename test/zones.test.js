import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_STATS, HEAL, TICKS_PER_SEC } from '../src/sim/constants.js';
import { addZone, tickZones, inZone } from '../src/sim/zones.js';

let nextId = 0;
const mk = (team, x, y, o = {}) => {
  const st = ROLE_STATS.melee;
  return {
    id: nextId++, team, role: 'melee', x, y, hp: st.hp - 50, maxHp: st.hp, alive: true,
    takenMul: 1, healMul: 1, noHeal: false, effects: [], diedAt: null, ...o,
  };
};
const mkBattle = (units, tick = 0) => ({ tick, units, zones: [], events: [] });
const zone = (kind, team, o = {}) => ({ kind, team, x: 10, y: 10, radius: 3, untilTick: 50, dps: 20, source: 't', ...o });

test('noHeal のユニットは回復エリアで回復しない', () => {
  const a = mk('red', 10, 10);
  const n = mk('red', 10, 10, { noHeal: true });
  const b = mkBattle([a, n]);
  addZone(b, zone('heal', 'red'));
  tickZones(b);
  assert.equal(a.hp, ROLE_STATS.melee.hp - 50 + HEAL.perSec / TICKS_PER_SEC);
  assert.equal(n.hp, ROLE_STATS.melee.hp - 50);
});

test('healMul は回復量に掛かる', () => {
  const a = mk('red', 10, 10, { healMul: 2 });
  const b = mkBattle([a]);
  addZone(b, zone('heal', 'red'));
  tickZones(b);
  assert.equal(a.hp, ROLE_STATS.melee.hp - 50 + (HEAL.perSec / TICKS_PER_SEC) * 2);
});

test('毒ゾーン：敵だけにダメージ、noHeal がつく', () => {
  const foe = mk('blue', 11, 10, { takenMul: 0.5 });
  const ally = mk('red', 10, 10);
  const far = mk('blue', 20, 20);
  const b = mkBattle([foe, ally, far], 5);
  addZone(b, zone('poison', 'red'));
  tickZones(b);
  assert.equal(foe.hp, ROLE_STATS.melee.hp - 50 - (20 / TICKS_PER_SEC) * 0.5);
  assert.equal(ally.hp, ROLE_STATS.melee.hp - 50);
  assert.equal(far.hp, ROLE_STATS.melee.hp - 50);
  assert.deepEqual(foe.effects.map((e) => [e.kind, e.untilTick]), [['noHeal', 25]]);
  assert.equal(ally.effects.length, 0);
});

test('火ゾーンは敵に燃えて、倒れたら diedAt', () => {
  const foe = mk('blue', 10, 10, { hp: 0.5 });
  const b = mkBattle([foe], 7);
  addZone(b, zone('fire', 'red'));
  tickZones(b);
  assert.equal(foe.alive, false);
  assert.equal(foe.diedAt, 7);
  assert.deepEqual(b.events.at(-1), { tick: 7, type: 'kill', from: null, to: foe.id });
});

test('期限で消える（untilTick の刻みまでは働く）', () => {
  const b = mkBattle([mk('red', 10, 10)], 49);
  addZone(b, zone('heal', 'red'));
  tickZones(b);
  assert.equal(b.zones.length, 1);
  b.tick = 50;
  tickZones(b);
  assert.equal(b.zones.length, 0);
});

test('inZone：種類・位置・チームで判定', () => {
  const b = mkBattle([]);
  addZone(b, zone('smoke', 'blue'));
  assert.equal(inZone(b, 'smoke', 11, 10, 'blue'), true);
  assert.equal(inZone(b, 'smoke', 11, 10, 'red'), false);
  assert.equal(inZone(b, 'smoke', 11, 10), true);
  assert.equal(inZone(b, 'smoke', 14, 10, 'blue'), false);
  assert.equal(inZone(b, 'fire', 11, 10, 'blue'), false);
  tickZones(b); // smoke は何もしないが期限までは残る
  assert.equal(b.zones.length, 1);
});

test('addZone はゾーンに id を付ける（1, 2, …）', () => {
  const b = mkBattle([]);
  addZone(b, zone('fire', 'red'));
  addZone(b, zone('smoke', 'blue'));
  assert.deepEqual(b.zones.map((z) => z.id), [1, 2]);
});

test('dps のない火・毒ゾーンはダメージ0（NaN にならない）', () => {
  const a = mk('blue', 10, 10);
  const hp = a.hp;
  const b = mkBattle([a]);
  addZone(b, zone('fire', 'red', { dps: undefined }));
  addZone(b, zone('poison', 'red', { dps: undefined }));
  tickZones(b);
  assert.equal(a.hp, hp);
  assert.equal(a.alive, true);
});

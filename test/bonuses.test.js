import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_STATS } from '../src/sim/constants.js';
import { MAPS } from '../src/sim/maps.js';
import { BONUSES, computeBonuses, bonusAtkMul, bonusTakenMul } from '../src/sim/bonuses.js';
import { damage } from '../src/sim/combat.js';

let nextId = 0;
const mk = (role, team, x, y, o = {}) => {
  const st = ROLE_STATS[role];
  return {
    id: nextId++, team, slot: 0, role, x, y,
    hp: st.hp, maxHp: st.hp, baseMaxHp: st.hp, atk: st.atk, baseAtk: st.atk,
    range: st.range, speed: st.speed, attackTicks: st.attackTicks,
    kills: 0, scale: 1, isGeneral: false, isStrategist: false, alive: true,
    busyUntil: 0, attackReadyAt: 0, lastDamageDealtAt: -Infinity, slowUntil: 0,
    bonuses: [], atkMul: 1, takenMul: 1, ...o,
  };
};
const plain = MAPS.heigen;

test('孤軍奮闘：遠距離の将が5m以内に味方なしで発動、味方が来たら消える', () => {
  const g = mk('ranged', 'red', 10, 10, { isGeneral: true });
  const far = mk('melee', 'red', 10, 16);
  assert.deepEqual(computeBonuses(g, [g, far], [], plain, 0), ['kogun']);
  assert.equal(g.atkMul, 1.2);
  const near = mk('melee', 'red', 10, 15);
  assert.deepEqual(computeBonuses(g, [g, far, near], [], plain, 1), []);
  assert.deepEqual(g.bonuses, []);
  assert.equal(g.atkMul, 1);
  const dead = mk('melee', 'red', 10, 11, { alive: false });
  assert.deepEqual(computeBonuses(g, [g, dead], [], plain, 2), ['kogun']);
});

test('一騎当千：近接の将が孤立しているとき。バランスの将には出ない', () => {
  const g = mk('melee', 'red', 10, 10, { isGeneral: true });
  assert.deepEqual(computeBonuses(g, [g], [], plain, 0), ['ikki']);
  const b = mk('balance', 'red', 10, 10, { isGeneral: true });
  assert.deepEqual(computeBonuses(b, [b], [], plain, 0), []);
  const mate = mk('melee', 'red', 10, 14);
  assert.deepEqual(computeBonuses(g, [g, mate], [], plain, 0), []);
});

test('勇猛果敢で被ダメージ0.8倍', () => {
  const g = mk('balance', 'red', 10, 10, { isGeneral: true });
  const foe = mk('balance', 'blue', 10, 12.5);
  assert.deepEqual(computeBonuses(g, [g], [foe], plain, 0), ['yuumou']);
  assert.equal(g.takenMul, 0.8);
  assert.equal(bonusTakenMul(g), 0.8);
  const attacker = mk('balance', 'blue', 10, 11);
  assert.equal(damage(attacker, g), 12 * 0.8);
  const away = mk('balance', 'blue', 10, 13.5);
  assert.deepEqual(computeBonuses(g, [g], [away], plain, 1), []);
  assert.equal(g.takenMul, 1);
  const deadFoe = mk('balance', 'blue', 10, 11, { alive: false });
  assert.deepEqual(computeBonuses(g, [g], [deadFoe], plain, 2), []);
});

test('伏兵：森の中で100刻み以上攻撃していないとき', () => {
  const mori = MAPS.mori;
  const g = mk('balance', 'red', 10, 20, { isGeneral: true, lastDamageDealtAt: 50 });
  assert.deepEqual(computeBonuses(g, [g], [], mori, 149), []);
  assert.deepEqual(computeBonuses(g, [g], [], mori, 150), ['fukuhei']);
  assert.equal(g.atkMul, 1.5);
  assert.deepEqual(computeBonuses(g, [g], [], plain, 500), []);
  const fresh = mk('balance', 'red', 10, 20, { isGeneral: true });
  assert.deepEqual(computeBonuses(fresh, [fresh], [], mori, 0), ['fukuhei']);
});

test('刺客：敵陣の奥。赤は y>30、青は y<10', () => {
  const r = mk('balance', 'red', 10, 30.5, { isGeneral: true });
  assert.deepEqual(computeBonuses(r, [r], [], plain, 0), ['shikaku']);
  r.y = 30;
  assert.deepEqual(computeBonuses(r, [r], [], plain, 0), []);
  const b = mk('balance', 'blue', 10, 9.5, { isGeneral: true });
  assert.deepEqual(computeBonuses(b, [b], [], plain, 0), ['shikaku']);
  b.y = 10;
  assert.deepEqual(computeBonuses(b, [b], [], plain, 0), []);
});

test('重なったら掛け算。死んだ将は空', () => {
  const g = mk('melee', 'red', 10, 30.5, { isGeneral: true });
  assert.deepEqual(computeBonuses(g, [g], [], plain, 0), ['ikki', 'shikaku']);
  assert.equal(bonusAtkMul(g), 1.2 * 1.2);
  assert.equal(BONUSES.fukuhei.atkMul, 1.5);
  g.alive = false;
  assert.deepEqual(computeBonuses(g, [g], [], plain, 0), []);
  assert.equal(g.atkMul, 1);
  assert.equal(g.takenMul, 1);
});

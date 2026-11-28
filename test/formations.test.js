import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATION_PRESETS, FORMATION_AREA, presetFormation, formationOffset, spawnArmy, ANCHOR_FORWARD } from '../src/sim/formations.js';
import { validateArmy } from '../src/sim/army.js';
import { ROLE_STATS, STRATEGIST_STATS, GENERAL_HP_MUL } from '../src/sim/constants.js';
import { withPotions } from './helpers.js';

test('名前つき陣形は8つ、どれも validateArmy を通る形', () => {
  assert.equal(Object.keys(FORMATION_PRESETS).length, 8);
  for (const f of Object.values(FORMATION_PRESETS)) {
    assert.equal(f.offsets.length, 10);
    assert.equal(new Set(f.offsets.map(o => `${o.dx},${o.dy}`)).size, 10);
    for (const o of f.offsets) assert.ok(Math.abs(o.dx) <= 7 && Math.abs(o.dy) <= 4);
  }
});
test('どの名前つき陣形も validateArmy を通る', () => {
  for (const id of Object.keys(FORMATION_PRESETS)) {
    const army = withPotions({ slots: Array(10).fill('melee'), formation: presetFormation(id), general: 0, strategist: null, schemes: [] });
    assert.deepEqual(validateArmy(army), { ok: true, errors: [] }, id);
  }
});
test('2体の間隔は minGap 以上', () => {
  for (const f of Object.values(FORMATION_PRESETS)) {
    for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) {
      const d = Math.sqrt((f.offsets[i].dx - f.offsets[j].dx) ** 2 + (f.offsets[i].dy - f.offsets[j].dy) ** 2);
      assert.ok(d >= FORMATION_AREA.minGap, `${f.id} ${i}-${j}`);
    }
  }
});
test('presetFormation はコピーを返す', () => {
  const a = presetFormation('houen'); a.offsets[0].dx = 99;
  assert.notEqual(FORMATION_PRESETS.houen.offsets[0].dx, 99);
});
test('青は赤の点対称の位置に出る', () => {
  const army = { slots: Array(10).fill('balance'), formation: presetFormation('kakuyoku'), general: 0, strategist: null, schemes: [] };
  const r = spawnArmy('red', army, 0), b = spawnArmy('blue', army, 10);
  r.forEach((u, i) => { assert.equal(b[i].x, 20 - u.x); assert.equal(b[i].y, 40 - u.y); });
});
test('軍師は攻撃力0、将の印が立つ', () => {
  const army = { slots: Array(10).fill('melee'), formation: presetFormation('gyorin'), general: 2, strategist: 3, schemes: [] };
  const u = spawnArmy('red', army, 0);
  assert.equal(u[3].atk, 0); assert.ok(u[3].isStrategist); assert.ok(u[2].isGeneral);
});
test('ユニットの形と陣の中心', () => {
  assert.equal(ANCHOR_FORWARD, 6);
  const army = withPotions({ slots: ['ranged', ...Array(9).fill('melee')], formation: presetFormation('gyorin'), general: 1, strategist: 0, schemes: [] });
  const r = spawnArmy('red', army, 5);
  assert.deepEqual(formationOffset('red', army.formation, 0), { dx: 0, dy: 4 });
  assert.deepEqual(formationOffset('blue', army.formation, 0), { dx: -0, dy: -4 });
  assert.equal(r[0].id, 5); assert.equal(r[9].id, 14);
  assert.equal(r[0].x, 10); assert.equal(r[0].y, 12);
  assert.equal(r[0].role, 'ranged');
  assert.equal(r[0].hp, STRATEGIST_STATS.hp); assert.equal(r[0].range, 0);
  assert.equal(r[2].hp, ROLE_STATS.melee.hp); assert.equal(r[2].baseAtk, ROLE_STATS.melee.atk);
  assert.deepEqual(r[2], {
    id: 7, team: 'red', slot: 2, role: 'melee', x: r[2].x, y: r[2].y,
    hp: ROLE_STATS.melee.hp, maxHp: ROLE_STATS.melee.hp, baseMaxHp: ROLE_STATS.melee.hp, atk: ROLE_STATS.melee.atk, baseAtk: ROLE_STATS.melee.atk, range: ROLE_STATS.melee.range, speed: ROLE_STATS.melee.speed, attackTicks: ROLE_STATS.melee.attackTicks,
    kills: 0, scale: 1, isGeneral: false, isStrategist: false, alive: true,
    busyUntil: 0, attackReadyAt: 0, lastDamageDealtAt: -Infinity, lastDamagedAt: -Infinity, diedAt: null, bonuses: [], effects: [], route: [], routeProg: null, holdUntil: 0, post: null,
    atkMul: 1, takenMul: 1, speedMul: 1, rangeMul: 1, attackRateMul: 1, healMul: 1, rangedTakenMul: 1, firstHitMul: 1,
    rooted: false, noHeal: false, hiddenRadius: null, potion: null, prevX: r[2].x, prevY: r[2].y,
  });
  assert.equal(r[1].isGeneral, true);
  // 将は体力が GENERAL_HP_MUL 倍
  assert.equal(r[1].hp, ROLE_STATS.melee.hp * GENERAL_HP_MUL);
  assert.equal(r[1].maxHp, ROLE_STATS.melee.hp * GENERAL_HP_MUL);
  assert.equal(r[1].baseMaxHp, ROLE_STATS.melee.hp * GENERAL_HP_MUL);
});

test('将の体力の倍率は1より大きい（将がすぐ倒れて戦いが終わらないように）', () => {
  assert.ok(GENERAL_HP_MUL > 1);
});

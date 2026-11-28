import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withPotions } from './helpers.js';
import * as C from '../src/sim/constants.js';
import { MAPS, FORTS } from '../src/sim/maps.js';
import { FORMATION_PRESETS, FORMATION_AREA } from '../src/sim/formations.js';
import { SCHEMES } from '../src/sim/schemes.js';
import { BONUSES } from '../src/sim/bonuses.js';
import { createBattle, runBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';

const isDeepFrozen = (v) => {
  if (v === null || typeof v !== 'object') return true;
  if (!Object.isFrozen(v)) return false;
  return Object.values(v).every(isDeepFrozen);
};

test('定数の表は深く凍っている', () => {
  const tables = {
    ROLES: C.ROLES, ROLE_STATS: C.ROLE_STATS, STRATEGIST_STATS: C.STRATEGIST_STATS, COUNTER: C.COUNTER,
    GROWTH: C.GROWTH, HEAL: C.HEAL, BONUS_RULES: C.BONUS_RULES, TERRAIN_RULES: C.TERRAIN_RULES,
    MAPS, FORTS, FORMATION_PRESETS, FORMATION_AREA, SCHEMES, BONUSES,
  };
  for (const [name, t] of Object.entries(tables)) {
    assert.ok(t && typeof t === 'object', name);
    assert.ok(isDeepFrozen(t), name);
  }
});

test('地形の倍率は TERRAIN_RULES にある', () => {
  assert.deepEqual(C.TERRAIN_RULES, {
    highRangeMul: 1.4, forestRangeMul: 0.6, forestSightRange: 4,
    downhillMeleeMul: 1.2, bushSightRange: 2, bridgeHp: 100, gateHp: 1100,
  });
});

test('戦闘を走らせても凍った表のまま（変更されない）', () => {
  const army = withPotions({ slots: ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance'],
    formation: presetFormation('gyorin'), general: 2, strategist: 9,
    schemes: [{ id: 'kakei', slots: [4, 5, 6], at: { dx: 0, dy: 20 } }, { id: 'rakuseki', slots: [0, 1], at: { dx: 0, dy: 20 } }] });
  const before = JSON.stringify([C.ROLE_STATS, MAPS, FORMATION_PRESETS, SCHEMES, BONUSES]);
  for (const mapId of Object.keys(MAPS)) {
    runBattle({ seed: 1, mapId, red: army, blue: army,
      redOrders: [{ tick: 0, kind: 'scheme', scheme: 0, x: 10, y: 20 }, { tick: 5, kind: 'scheme', scheme: 1, x: 10, y: 20 }],
      blueOrders: [] });
  }
  createBattle({ seed: 1, mapId: 'heigen', red: army, blue: army });
  assert.equal(JSON.stringify([C.ROLE_STATS, MAPS, FORMATION_PRESETS, SCHEMES, BONUSES]), before);
});

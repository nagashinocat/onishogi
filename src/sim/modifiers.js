// 修正値フェーズ：将ボーナス → 陣形ボーナス → 陣形の型 → 効果 の順に、毎刻み倍率と状態を作りなおす。

import { computeBonuses } from './bonuses.js';
import { applyFormationBonuses } from './formationBonuses.js';
import { applyFormationTypes } from './formationTypes.js';

// 効果の種類 → 掛ける倍率の項目
const MUL_FIELD = {
  atk: 'atkMul', taken: 'takenMul', speed: 'speedMul', range: 'rangeMul',
  attackRate: 'attackRateMul', heal: 'healMul', rangedTaken: 'rangedTakenMul', firstHit: 'firstHitMul',
};

// 同じ source の効果は上書きする
export function addEffect(unit, kind, value, untilTick, source) {
  if (!unit.effects) unit.effects = [];
  const e = { kind, value, untilTick, source };
  const i = unit.effects.findIndex((x) => x.source === source && x.kind === kind);
  if (i >= 0) unit.effects[i] = e;
  else unit.effects.push(e);
}

function resetModifiers(u) {
  u.atkMul = 1; u.takenMul = 1; u.speedMul = 1; u.rangeMul = 1; u.attackRateMul = 1;
  u.healMul = 1; u.rangedTakenMul = 1; u.firstHitMul = 1;
  u.rooted = false; u.noHeal = false; u.hiddenRadius = null; u.followId = null;
}

function applyEffects(u) {
  for (const e of u.effects) {
    if (Object.hasOwn(MUL_FIELD, e.kind)) u[MUL_FIELD[e.kind]] *= e.value;
    else if (e.kind === 'root') u.rooted = true;
    else if (e.kind === 'noHeal') u.noHeal = true;
    else if (e.kind === 'hidden') u.hiddenRadius = u.hiddenRadius === null ? e.value : Math.min(u.hiddenRadius, e.value);
  }
}

export function recomputeModifiers(battle) {
  const { units, tick, map } = battle;
  for (const u of units) {
    u.effects = u.effects.filter((e) => e.untilTick > tick);
    resetModifiers(u);
  }
  // 将ボーナス（atkMul / takenMul を入れる）
  for (const team of ['red', 'blue']) {
    const general = units.find((u) => u.team === team && u.isGeneral);
    const allies = units.filter((u) => u.team === team && u.alive && u !== general);
    const enemies = units.filter((u) => u.team !== team && u.alive);
    computeBonuses(general, allies, enemies, map, tick, { firstStrike: battle.firstStrike });
  }
  // 陣形ボーナス
  applyFormationBonuses(battle);
  // 陣形の型（自分で並べた陣形だけ）
  applyFormationTypes(battle);
  for (const u of units) applyEffects(u);
}

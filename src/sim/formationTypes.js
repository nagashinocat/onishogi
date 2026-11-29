// 自分で並べた陣形の「型」ボーナス（18章）。決まった8つの陣形では付かない。
// 条件はどれも同じ種類の鬼が4体以上（将・軍師もふくむ10体から数える）。2つ以上そろっても付くのは1つだけで、
// どれにするかはプレイヤーが選ぶ（army.formationType = 型の id か null）。選んだ型が条件を満たすかは validateArmy が確かめる。
//   堅城の陣 kenjou：解決後の優先（自動で後ろ＝味方守りになった鬼もふくむ）が砦守りか味方守り → 自軍の砦の体力 +30%
//   猛攻の陣 mouko：近接 → 与えるダメージ ×1.15（atk）
//   金剛の陣 kongou：バランス → 受けるダメージ ×0.85（taken）
//   慈雨の陣 jiu：ヒーラー → 回復量 ×1.3（heal：受ける側の倍率）
//   鷹の目の陣 takanome：弓 → 弓（軍師でない遠距離）の射程 +1m（はじめの射程に足す）
import { FORMATION_TYPE_RULES as R } from './constants.js';
import { FORMATION_PRESETS } from './formations.js';
import { autoStance } from './stances.js';
import { addEffect } from './modifiers.js';

export const FORMATION_TYPE_IDS = Object.freeze(['kenjou', 'mouko', 'kongou', 'jiu', 'takanome']);
export const FORMATION_TYPE_NAMES = Object.freeze({
  kenjou: '堅城の陣', mouko: '猛攻の陣', kongou: '金剛の陣', jiu: '慈雨の陣', takanome: '鷹の目の陣',
});

const posKey = (offsets) => offsets.map((o) => `${o.dx},${o.dy}`).sort().join('|');
const PRESET_KEYS = new Map(Object.values(FORMATION_PRESETS).map((p) => [posKey(p.offsets), p.id]));

// 決まった陣形の id（位置の集まりが決まった陣形とぴったり同じなら。鬼の入れ替えは同じ陣形）。ちがえば null
export function presetIdOf(formation) {
  const o = formation && formation.offsets;
  if (!Array.isArray(o)) return null;
  return PRESET_KEYS.get(posKey(o)) ?? null;
}
export const isPresetFormation = (formation) => presetIdOf(formation) !== null;

const GUARDS = new Set(['guardFort', 'guardAlly']);

// 試合はじめの解決後の優先（号令なし）。'auto' は陣形で決まる
const startStance = (army, slot) => {
  const s = (Array.isArray(army.stances) && army.stances[slot]) || 'auto';
  return s === 'auto' ? autoStance(army.formation, slot) : s;
};

// 型ごとの条件の数：{ kenjou, mouko, kongou, jiu, takanome }
export function formationTypeCounts(army) {
  const roles = army.slots;
  const count = (role) => roles.filter((r) => r === role).length;
  let guards = 0;
  for (let i = 0; i < roles.length; i++) if (GUARDS.has(startStance(army, i))) guards++;
  return { kenjou: guards, mouko: count('melee'), kongou: count('balance'), jiu: count('healer'), takanome: count('ranged') };
}

// 型の条件に数える鬼の slot（試合はじめの優先・役職で。開戦の演出がつなぐ鬼）
export function formationTypeSlots(army, type) {
  const role = { mouko: 'melee', kongou: 'balance', jiu: 'healer', takanome: 'ranged' }[type];
  return army.slots.map((_, i) => i).filter((i) => (type === 'kenjou' ? GUARDS.has(startStance(army, i)) : army.slots[i] === role));
}

// いまの軍で選べる型の id（決まった陣形なら []）。並びは FORMATION_TYPE_IDS の順
export function qualifyingFormationTypes(army) {
  if (isPresetFormation(army.formation)) return [];
  const c = formationTypeCounts(army);
  return FORMATION_TYPE_IDS.filter((id) => c[id] >= R.minCount);
}

// あと1体でそろう型の id（決まった陣形なら []）
export function nearFormationTypes(army) {
  if (isPresetFormation(army.formation)) return [];
  const c = formationTypeCounts(army);
  return FORMATION_TYPE_IDS.filter((id) => c[id] === R.minCount - 1);
}

// 検証済みの軍の型（なし・省略は null）
export const formationTypeOf = (army) => (army && typeof army.formationType === 'string' ? army.formationType : null);

// 試合開始時（spawn のあと）：砦の体力と弓の射程。両軍とも自軍から見た同じ決め方なので点対称
export function initFormationType(battle, team) {
  const type = formationTypeOf(battle.armies[team]);
  if (type === 'kenjou') {
    const hp = battle.forts[team].hp * R.kenjou.fortHpMul;
    battle.forts[team] = { hp, maxHp: hp };
  }
  if (type === 'takanome') {
    for (const u of battle.units) {
      if (u.team === team && u.role === 'ranged' && !u.isStrategist) u.range += R.takanome.rangeAdd;
    }
  }
}

const PER_TICK = {
  mouko: ['atk', R.mouko.atkMul],
  kongou: ['taken', R.kongou.takenMul],
  jiu: ['heal', R.jiu.healMul],
};

// 修正値フェーズ（陣形ボーナスのあと）：この刻みだけの効果（source 'ft:<id>'）を自軍の生きている鬼に付ける
export function applyFormationTypes(battle) {
  for (const team of ['red', 'blue']) {
    const type = formationTypeOf(battle.armies?.[team]);
    if (!type || !Object.hasOwn(PER_TICK, type)) continue;
    const [kind, value] = PER_TICK[type];
    for (const u of battle.units) {
      if (u.team === team && u.alive) addEffect(u, kind, value, battle.tick + 1, `ft:${type}`);
    }
  }
}

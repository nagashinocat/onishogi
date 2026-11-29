// 作戦の中身の操作（画面に依存しない）。どの操作も元の軍を変えず、新しい軍を返す。
// 軍の形は src/sim の Army：{ slots, formation: { name, offsets }, general, strategist, schemes, potions, stances, formationType }
//   formationType … 自分で並べた陣形の型（18章。型の id か null）。並べかえ・役職・優先を変えて条件を満たさなくなったら、ここで null に戻す
//   schemes[i].at … 仕掛ける場所（自軍から見た座標 { dx, dy }）。作戦画面の地図で決めるまではない（出陣できない）
import { validateArmy } from '../../../src/sim/army.js';
import { FORMATION_AREA, FORMATION_PRESETS, presetFormation } from '../../../src/sim/formations.js';
import { detectFormationBonuses } from '../../../src/sim/formationBonuses.js';
import { SCHEMES } from '../../../src/sim/schemes.js';
import { ULTIMATES, ultimateRole } from '../../../src/sim/ultimates.js';
import { snapOffset } from '../../../src/sim/movement.js';
import { autoStance } from '../../../src/sim/stances.js';
import {
  FORMATION_TYPE_NAMES, formationTypeCounts, isPresetFormation, nearFormationTypes, qualifyingFormationTypes,
} from '../../../src/sim/formationTypes.js';
import { ROLES, POTIONS, STANCES, SCHEME_POST } from '../../../src/sim/constants.js';
import { armyErrorText, schemeName, reqKeyName } from './text.js';

export const NAME_MAX = 12;
export const PRESET_IDS = Object.freeze(Object.keys(FORMATION_PRESETS));
export const STANCE_IDS = STANCES; // auto, attack, siege, guardFort, guardAlly
// 仕掛ける場所は 1/4 m の格子にそろえる（指でのタップにはこれで十分。作戦コードも短くなる）
export const PLACE_GRID = 4;

const copyAt = (at) => (at && typeof at === 'object' ? { dx: at.dx, dy: at.dy } : undefined);
const copyScheme = (s) => {
  const out = { id: s.id, slots: [...s.slots] };
  const at = copyAt(s.at);
  if (at) out.at = at;
  return out;
};

const clone = (army) => ({
  slots: [...army.slots],
  formation: { name: army.formation.name, offsets: army.formation.offsets.map((o) => ({ dx: o.dx, dy: o.dy })) },
  general: army.general,
  strategist: army.strategist,
  schemes: army.schemes.map(copyScheme),
  potions: [...army.potions],
  stances: Array.isArray(army.stances) && army.stances.length === 10 ? [...army.stances] : Array(10).fill('auto'),
  formationType: typeof army.formationType === 'string' ? army.formationType : null,
});

// 選んでいる型が、いまの軍で条件を満たさなくなっていたら外す（決まった陣形にしたときも）
function keepType(a) {
  if (a.formationType !== null && !qualifyingFormationTypes(a).includes(a.formationType)) a.formationType = null;
  return a;
}

const isApothecary = (army, i) => army.slots[i] === 'healer' && army.strategist !== i;

// 薬をそろえる：軍師でないヒーラーは薬を持つ（なければ回復）、ほかは null
function fixPotions(a) {
  a.potions = a.slots.map((r, i) => {
    if (!isApothecary(a, i)) return null;
    const p = a.potions[i];
    return typeof p === 'string' && Object.hasOwn(POTIONS, p) ? p : 'heal';
  });
  return a;
}

// 魚鱗：先頭と2列目に近接、3列目にバランス（真ん中が将）、後ろに遠距離とヒーラー
export function newArmy() {
  return fixPotions({
    slots: ['melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'healer', 'healer'],
    formation: presetFormation('gyorin'),
    general: 4,
    strategist: null,
    schemes: [],
    potions: Array(10).fill(null),
    stances: Array(10).fill('auto'),
    formationType: null,
  });
}

// 相手が決まっていないときの CPU の軍：鶴翼で遠距離が多め、軍師つきで火計
export function defaultOpponent() {
  return fixPotions({
    slots: ['ranged', 'ranged', 'ranged', 'balance', 'balance', 'balance', 'melee', 'melee', 'healer', 'healer'],
    formation: presetFormation('kakuyoku'),
    general: 3,
    strategist: 9,
    // 火計は自分の陣の少し前（攻めてくる相手の通り道）に仕掛ける
    schemes: [{ id: 'kakei', slots: [0, 1, 2], at: { dx: 0, dy: 14 } }],
    potions: Array(10).fill(null),
    stances: Array(10).fill('auto'),
    formationType: null,
  });
}

export function setRole(army, slot, role) {
  if (!ROLES.includes(role)) return army;
  const a = clone(army);
  a.slots[slot] = role;
  return keepType(fixPotions(a));
}

// 薬は軍師でないヒーラーだけ
export function setPotion(army, slot, potion) {
  if (!isApothecary(army, slot) || !Object.hasOwn(POTIONS, potion)) return army;
  const a = clone(army);
  a.potions[slot] = potion;
  return a;
}

// 陣形の slot の位置を (dx, dy)（自軍から見た向き、前が +dy）にする。
// 配置エリアの中に収めて 1/256 格子にそろえる。ほかの鬼に近すぎるなら動かさない
export function moveSlot(army, slot, dx, dy) {
  const { maxAbsDx, minDy, maxDy, minGap } = FORMATION_AREA;
  const x = snapOffset(Math.min(maxAbsDx, Math.max(-maxAbsDx, dx)));
  const y = snapOffset(Math.min(maxDy, Math.max(minDy, dy)));
  const offs = army.formation.offsets;
  for (let j = 0; j < offs.length; j++) {
    if (j === slot) continue;
    const ex = offs[j].dx - x;
    const ey = offs[j].dy - y;
    if (ex * ex + ey * ey < minGap * minGap) return army;
  }
  const a = clone(army);
  a.formation.offsets[slot] = { dx: x, dy: y };
  return keepType(a);
}

export function applyPreset(army, presetId) {
  if (!Object.hasOwn(FORMATION_PRESETS, presetId)) return army;
  const a = clone(army);
  a.formation = presetFormation(presetId);
  return keepType(a);
}

// 陣形の名前（12文字まで。空ならエラーとして出る）
export function setFormationName(army, name) {
  const a = clone(army);
  a.formation.name = [...String(name ?? '')].slice(0, NAME_MAX).join('');
  return a;
}

// 将にする。軍師だった鬼なら軍師は外す（ヒーラーの将はエラーとして出る）
export function setGeneral(army, slot) {
  const a = clone(army);
  a.general = slot;
  if (a.strategist === slot) a.strategist = null;
  return fixPotions(a);
}

// 軍師にする（null で外す）。将は軍師にしない。軍師は計略の鬼から外れ、薬を持たない
export function setStrategist(army, slot) {
  if (slot !== null && slot === army.general) return army;
  const a = clone(army);
  a.strategist = slot;
  if (slot !== null) dropSlot(a, slot);
  return fixPotions(a);
}

// すべての計略から slot を外し、鬼がいなくなった計略は消す（空の計略は出陣を止めてしまうため）
function dropSlot(a, slot) {
  for (const s of a.schemes) s.slots = s.slots.filter((i) => i !== slot);
  a.schemes = a.schemes.filter((s) => s.slots.length > 0);
}

// 計略の数え方の鍵：ヒーラーは薬、ほかは役職。軍師は数えない（null）
function slotKey(army, i) {
  if (army.strategist === i) return null;
  return army.slots[i] === 'healer' ? army.potions[i] : army.slots[i];
}

// 計略 id にいま割り振った鬼で、まだ足りない数：{ need: { 鍵: 数 }, any: 数 }
function missingCounts(army, id) {
  const req = SCHEMES[id].req;
  const s = army.schemes.find((x) => x.id === id);
  const cnt = new Map();
  for (const i of s ? s.slots : []) {
    const k = slotKey(army, i);
    if (k !== null) cnt.set(k, (cnt.get(k) || 0) + 1);
  }
  const need = {};
  let extra = 0;
  for (const [k, n] of cnt) {
    const r = k !== 'any' && Object.hasOwn(req, k) ? req[k] : 0;
    extra += Math.max(0, n - r);
  }
  for (const k of Object.keys(req)) {
    if (k === 'any') continue;
    const n = req[k] - Math.min(req[k], cnt.get(k) || 0);
    if (n > 0) need[k] = n;
  }
  return { need, any: Math.max(0, (req.any || 0) - extra) };
}

// まだ足りないもの（日本語。そろっていれば []）
export function schemeMissing(army, id) {
  const { need, any } = missingCounts(army, id);
  const out = Object.entries(need).map(([k, n]) => `${reqKeyName(k)}${n}`);
  if (any > 0) out.push(`${reqKeyName('any')}${any}`);
  return out;
}

// 計略に slot を足す（足りないものに合うときだけ）／外す。計略がまだなければ作る。
// ほかの計略に入っていた鬼は、そちらから移る。軍師は入れない
export function toggleSchemeSlot(army, schemeId, slot) {
  if (!Object.hasOwn(SCHEMES, schemeId) || slot === army.strategist) return army;
  const a = clone(army);
  let s = a.schemes.find((x) => x.id === schemeId);
  if (s && s.slots.includes(slot)) {
    dropSlot(a, slot);
    return a;
  }
  if (!s) {
    s = { id: schemeId, slots: [] }; // 場所は地図で決める
    a.schemes.push(s);
  }
  const { need, any } = missingCounts(a, schemeId);
  const k = slotKey(a, slot);
  if (!(k !== null && (need[k] > 0 || any > 0))) return army;
  dropSlot(a, slot);
  if (!a.schemes.includes(s)) a.schemes.push(s);
  s.slots.push(slot);
  return a;
}

// 動きの優先（'auto' | 'attack' | 'siege' | 'guardFort' | 'guardAlly'）
export function setStance(army, slot, stance) {
  if (!STANCES.includes(stance) || !Number.isInteger(slot) || slot < 0 || slot > 9) return army;
  const a = clone(army);
  a.stances[slot] = stance;
  return keepType(a);
}

// 陣形の型を選ぶ（同じ型・null なら外す）。いまそろっていない型は選べない（軍はそのまま）
export function setFormationType(army, typeId) {
  const cur = typeof army.formationType === 'string' ? army.formationType : null;
  if (typeId === null || typeId === cur) {
    if (cur === null) return army;
    const a = clone(army);
    a.formationType = null;
    return a;
  }
  if (!qualifyingFormationTypes(army).includes(typeId)) return army;
  const a = clone(army);
  a.formationType = typeId;
  return a;
}

// 作戦画面の「陣形の型」の行：{ preset, selected, choices: [{ id, name, count }], near: [{ id, name, count }] }
//   preset … 決まった陣形なら true（型はつかない）。choices … そろっている型。near … あと1体でそろう型
export function formationTypeChoices(army) {
  const preset = isPresetFormation(army.formation);
  const counts = formationTypeCounts(army);
  const item = (id) => ({ id, name: FORMATION_TYPE_NAMES[id], count: counts[id] });
  const selected = typeof army.formationType === 'string' ? army.formationType : null;
  return { preset, selected, choices: qualifyingFormationTypes(army).map(item), near: nearFormationTypes(army).map(item) };
}

// 'auto' の鬼が実際に従う優先（陣形の前半分は 'attack'、後ろ半分は 'guardAlly'。シミュレーションと同じ決め方）
export const autoStanceOf = (army, slot) => autoStance(army.formation, slot);
// slot の鬼の優先：{ stance: 実際に従う優先, auto: 自動かどうか }
export function stanceOf(army, slot) {
  const s = army.stances?.[slot] ?? 'auto';
  return s === 'auto' ? { stance: autoStanceOf(army, slot), auto: true } : { stance: s, auto: false };
}

// 自動の前後の境目（陣形の dy）：後ろ半分のいちばん前と、前半分のいちばん後ろのあいだ
export function autoBoundaryDy(army) {
  const offs = army.formation.offsets;
  let back = -Infinity;
  let front = Infinity;
  offs.forEach((o, i) => {
    if (autoStanceOf(army, i) === 'attack') front = Math.min(front, o.dy);
    else back = Math.max(back, o.dy);
  });
  return (back + front) / 2;
}

// 計略を仕掛ける場所（自軍から見た座標。dx −10..10、dy 0..40）。1/4 m にそろえる
export function setSchemeAt(army, schemeId, dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return army;
  const i = army.schemes.findIndex((s) => s.id === schemeId);
  if (i < 0) return army;
  const snap = (v) => Math.round(v * PLACE_GRID) / PLACE_GRID;
  const at = {
    dx: snap(Math.min(SCHEME_POST.maxAbsDx, Math.max(-SCHEME_POST.maxAbsDx, dx))),
    dy: snap(Math.min(SCHEME_POST.maxDy, Math.max(0, dy))),
  };
  const a = clone(army);
  a.schemes[i].at = { dx: at.dx + 0, dy: at.dy + 0 }; // -0 を 0 に
  return a;
}

export const schemeHasPlace = (army, schemeId) => !!army.schemes.find((s) => s.id === schemeId)?.at;

export function removeScheme(army, schemeId) {
  const a = clone(army);
  a.schemes = a.schemes.filter((s) => s.id !== schemeId);
  return a;
}

// 計略を使える戦場か
export const schemeOnMap = (id, mapId) => !SCHEMES[id].maps || mapId === undefined || SCHEMES[id].maps.includes(mapId);

// いまの編成（軍師を除く鬼）で組める計略の id。mapId があれば、その戦場で使えないものは除く
export function availableSchemes(army, mapId) {
  const have = new Map();
  for (let i = 0; i < army.slots.length; i++) {
    const k = slotKey(army, i);
    if (k !== null) have.set(k, (have.get(k) || 0) + 1);
  }
  const total = [...have.values()].reduce((x, y) => x + y, 0);
  return Object.keys(SCHEMES).filter((id) => {
    if (!schemeOnMap(id, mapId)) return false;
    const req = SCHEMES[id].req;
    let sum = 0;
    for (const k of Object.keys(req)) {
      sum += req[k];
      if (k !== 'any' && (have.get(k) || 0) < req[k]) return false;
    }
    return sum <= total;
  });
}

let warnedBonuses = false;

// 画面に出す中身：{ errors: 日本語[], formationBonuses: { id, name, slots }[], ultimate: { role, id, name } | null }
export function summary(army, mapId) {
  const v = validateArmy(army);
  // 場所のない計略は、どの計略かがわかる文にする
  const errors = v.errors.filter((c) => c !== 'scheme-no-place').map(armyErrorText);
  for (const s of army.schemes) {
    if (Object.hasOwn(SCHEMES, s.id) && !schemeOnMap(s.id, mapId)) {
      errors.push(`${schemeName(s.id)}はこの戦場では使えません`);
    }
    if (!s.at) errors.push(`${schemeName(s.id)}を仕掛ける場所を地図で決めてください`);
  }
  let formationBonuses = [];
  try {
    formationBonuses = detectFormationBonuses(army);
  } catch (e) {
    // 画面は止めずに空で続けるが、原因がわかるように1回だけ出す
    if (!warnedBonuses) console.error('detectFormationBonuses failed:', e);
    warnedBonuses = true;
    formationBonuses = [];
  }
  const role = ultimateRole(army);
  const ultimate = role ? { role, id: ULTIMATES[role].id, name: ULTIMATES[role].name } : null;
  return { errors: [...new Set(errors)], formationBonuses, ultimate };
}

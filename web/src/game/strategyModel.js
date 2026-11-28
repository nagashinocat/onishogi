// 作戦の中身の操作（画面に依存しない）。どの操作も元の軍を変えず、新しい軍を返す。
// 軍の形は src/sim の Army：{ slots, formation: { name, offsets }, general, strategist, schemes, potions }
import { validateArmy } from '../../../src/sim/army.js';
import { FORMATION_AREA, FORMATION_PRESETS, presetFormation } from '../../../src/sim/formations.js';
import { detectFormationBonuses } from '../../../src/sim/formationBonuses.js';
import { SCHEMES } from '../../../src/sim/schemes.js';
import { ULTIMATES, ultimateRole } from '../../../src/sim/ultimates.js';
import { snapOffset } from '../../../src/sim/movement.js';
import { ROLES, POTIONS } from '../../../src/sim/constants.js';
import { armyErrorText, schemeName, reqKeyName } from './text.js';

export const NAME_MAX = 12;
// 仕掛ける計略の場所（at）の仮の既定：戦場のまん中。置き場所を選ぶ画面は計画6の Task 4 で作る
export const DEFAULT_SCHEME_AT = Object.freeze({ dx: 0, dy: 20 });
const atOrDefault = (at) => (at && typeof at === 'object' ? { dx: at.dx, dy: at.dy } : { ...DEFAULT_SCHEME_AT });
export const PRESET_IDS = Object.freeze(Object.keys(FORMATION_PRESETS));

const clone = (army) => ({
  slots: [...army.slots],
  formation: { name: army.formation.name, offsets: army.formation.offsets.map((o) => ({ dx: o.dx, dy: o.dy })) },
  general: army.general,
  strategist: army.strategist,
  schemes: army.schemes.map((s) => ({ id: s.id, slots: [...s.slots], at: atOrDefault(s.at) })),
  potions: [...army.potions],
});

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
  });
}

// 相手が決まっていないときの CPU の軍：鶴翼で遠距離が多め、軍師つきで火計
export function defaultOpponent() {
  return fixPotions({
    slots: ['ranged', 'ranged', 'ranged', 'balance', 'balance', 'balance', 'melee', 'melee', 'healer', 'healer'],
    formation: presetFormation('kakuyoku'),
    general: 3,
    strategist: 9,
    schemes: [{ id: 'kakei', slots: [0, 1, 2], at: { ...DEFAULT_SCHEME_AT } }],
    potions: Array(10).fill(null),
  });
}

export function setRole(army, slot, role) {
  if (!ROLES.includes(role)) return army;
  const a = clone(army);
  a.slots[slot] = role;
  return fixPotions(a);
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
  return a;
}

export function applyPreset(army, presetId) {
  if (!Object.hasOwn(FORMATION_PRESETS, presetId)) return army;
  const a = clone(army);
  a.formation = presetFormation(presetId);
  return a;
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
    s = { id: schemeId, slots: [], at: { ...DEFAULT_SCHEME_AT } };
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
  const errors = v.errors.map(armyErrorText);
  for (const s of army.schemes) {
    if (Object.hasOwn(SCHEMES, s.id) && !schemeOnMap(s.id, mapId)) {
      errors.push(`${schemeName(s.id)}はこの戦場では使えません`);
    }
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

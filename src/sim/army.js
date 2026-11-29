// 軍の形のルール確認。
import { ROLES, POTIONS, STANCES, SCHEME_POST } from './constants.js';
import { FORMATION_AREA } from './formations.js';
import { SCHEMES } from './schemes.js';
import { FORMATION_TYPE_IDS, qualifyingFormationTypes } from './formationTypes.js';

const isSlot = (n) => Number.isInteger(n) && n >= 0 && n < 10;
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

function formationOk(f) {
  const o = f && f.offsets;
  if (!Array.isArray(o) || o.length !== 10) return false;
  const { maxAbsDx, minDy, maxDy, minGap } = FORMATION_AREA;
  for (const p of o) {
    if (!p || !isNum(p.dx) || !isNum(p.dy)) return false;
    if (Math.abs(p.dx) > maxAbsDx || p.dy < minDy || p.dy > maxDy) return false;
  }
  for (let i = 0; i < 10; i++) {
    for (let j = i + 1; j < 10; j++) {
      const dx = o[i].dx - o[j].dx;
      const dy = o[i].dy - o[j].dy;
      if (dx * dx + dy * dy < minGap * minGap) return false;
    }
  }
  return true;
}

// 計略の必要な鬼 req（melee/balance/ranged、heal/poison/bomb、any）と割り振った slot がぴったり合うか。
// ヒーラーは薬の鍵（heal/poison/bomb）で数える。any は名指しの分を引いた余りを吸う
export function slotsMatchReq(req, idx, slots, potions) {
  const counts = new Map();
  for (const i of idx) {
    const role = slots[i];
    const p = Array.isArray(potions) ? potions[i] : null;
    const key = role === 'healer' ? (typeof p === 'string' && Object.hasOwn(POTIONS, p) ? p : null) : role;
    if (key !== null) counts.set(key, (counts.get(key) || 0) + 1);
  }
  let total = 0;
  for (const k of Object.keys(req)) {
    total += req[k];
    if (k !== 'any' && (counts.get(k) || 0) < req[k]) return false;
  }
  return idx.length === total;
}

function schemeOk(s, slots, potions) {
  if (!s || typeof s !== 'object' || !Object.hasOwn(SCHEMES, s.id) || !Array.isArray(s.slots)) return false;
  if (!s.slots.every(isSlot) || new Set(s.slots).size !== s.slots.length) return false;
  return slotsMatchReq(SCHEMES[s.id].req, s.slots, slots, potions);
}

// 仕掛ける場所 at = { dx, dy }（自軍から見た座標）。なければ 'scheme-no-place'、形や範囲が違えば 'scheme-bad-place'
function placeError(at) {
  if (at === undefined || at === null) return 'scheme-no-place';
  if (typeof at !== 'object' || Array.isArray(at) || !isNum(at.dx) || !isNum(at.dy)) return 'scheme-bad-place';
  if (Math.abs(at.dx) > SCHEME_POST.maxAbsDx || at.dy < 0 || at.dy > SCHEME_POST.maxDy) return 'scheme-bad-place';
  return null;
}

// 信用できない入力でも throw しない。軍の形をしていなければ 'not-an-army'
export function validateArmy(army) {
  if (army === null || typeof army !== 'object' || Array.isArray(army)) return { ok: false, errors: ['not-an-army'] };
  try {
    return check(army);
  } catch {
    // getter が投げるなど、ふつうでない入力
    return { ok: false, errors: ['not-an-army'] };
  }
}

function check(army) {
  const errors = [];
  const add = (e) => { if (!errors.includes(e)) errors.push(e); };
  const slots = army.slots;

  if (!Array.isArray(slots) || slots.length !== 10) add('slots-not-10');
  const slotList = Array.isArray(slots) ? slots : [];
  if (slotList.some((r) => !ROLES.includes(r))) add('unknown-role');

  const f = army.formation !== null && typeof army.formation === 'object' ? army.formation : null;
  if (!formationOk(f)) add('bad-formation');
  const nameLen = f && typeof f.name === 'string' ? [...f.name].length : 0;
  if (nameLen < 1 || nameLen > 12) add('bad-formation-name');

  const generalOk = isSlot(army.general);
  const strategistNone = army.strategist === null;
  const strategistOk = isSlot(army.strategist);
  if (!generalOk) add('bad-general');
  if (!strategistNone && !strategistOk) add('bad-strategist');
  if (generalOk && slotList[army.general] === 'healer') add('general-is-healer');
  if (generalOk && strategistOk && army.strategist === army.general) add('general-is-strategist');

  if (!Array.isArray(army.schemes)) add('scheme-requirement');
  const schemes = Array.isArray(army.schemes) ? army.schemes : [];
  const used = new Set();
  const ids = new Set();
  for (const s of schemes) {
    if (!schemeOk(s, slotList, army.potions)) add('scheme-requirement');
    if (s && typeof s === 'object') {
      const place = placeError(s.at);
      if (place) add(place);
    }
    // 1つの計略は1試合に1回：同じ計略を2つ入れられない
    const id = s && typeof s === 'object' ? s.id : undefined;
    if (typeof id === 'string') {
      if (ids.has(id)) add('duplicate-scheme');
      ids.add(id);
    }
    const mine = new Set();
    for (const i of s && typeof s === 'object' && Array.isArray(s.slots) ? s.slots : []) {
      if (mine.has(i)) add('slot-repeated-in-scheme');
      else if (used.has(i)) add('slot-in-two-schemes');
      mine.add(i);
      if (strategistOk && i === army.strategist) add('strategist-in-scheme');
    }
    for (const i of mine) used.add(i);
  }
  if (schemes.length > 0 && strategistNone) add('schemes-without-strategist');

  // 薬：ヒーラー（軍師を除く）の slot だけ薬、ほかは null。毒・火薬は各1体まで
  const potions = army.potions;
  if (!Array.isArray(potions) || potions.length !== 10) {
    add('bad-potions');
  } else {
    let poison = 0;
    let bomb = 0;
    for (let i = 0; i < 10; i++) {
      const p = potions[i];
      const apothecary = slotList[i] === 'healer' && army.strategist !== i;
      if (apothecary ? typeof p !== 'string' || !Object.hasOwn(POTIONS, p) : p !== null) add('bad-potions');
      if (p === 'poison') poison++;
      if (p === 'bomb') bomb++;
    }
    if (poison > 1) add('too-many-poison');
    if (bomb > 1) add('too-many-bomb');
  }

  // 動きの優先：省略（すべて auto）か、10個の既知の値
  if (army.stances !== undefined) {
    const st = army.stances;
    if (!Array.isArray(st) || st.length !== 10 || !st.every((x) => STANCES.includes(x))) add('bad-stances');
  }

  // 陣形の型：省略か null（型なし）、または今の編成でそろっている型。決まった陣形では付かない（18章）
  // （役職・陣形・優先がこわれていれば数えられないので、そのときも型はエラー）
  const ft = army.formationType;
  if (ft !== undefined && ft !== null) {
    const shapeOk = !['slots-not-10', 'unknown-role', 'bad-formation', 'bad-stances'].some((e) => errors.includes(e));
    if (typeof ft !== 'string' || !FORMATION_TYPE_IDS.includes(ft) || !shapeOk || !qualifyingFormationTypes(army).includes(ft)) add('bad-formation-type');
  }

  return { ok: errors.length === 0, errors };
}

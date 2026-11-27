// 軍の形のルール確認。
import { ROLES } from './constants.js';
import { FORMATION_AREA } from './formations.js';
import { SCHEMES } from './schemes.js';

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

function schemeOk(s, slots) {
  if (!s || !Object.hasOwn(SCHEMES, s.id) || !Array.isArray(s.slots)) return false;
  const def = SCHEMES[s.id];
  if (!s.slots.every(isSlot) || new Set(s.slots).size !== s.slots.length) return false;
  const counts = {};
  for (const i of s.slots) counts[slots[i]] = (counts[slots[i]] || 0) + 1;
  const reqRoles = Object.keys(def.req);
  if (Object.keys(counts).length !== reqRoles.length) return false;
  return reqRoles.every((r) => counts[r] === def.req[r]);
}

export function validateArmy(army) {
  const errors = [];
  const add = (e) => { if (!errors.includes(e)) errors.push(e); };
  const slots = army.slots;

  if (!Array.isArray(slots) || slots.length !== 10) add('slots-not-10');
  const slotList = Array.isArray(slots) ? slots : [];
  if (slotList.some((r) => !ROLES.includes(r))) add('unknown-role');

  const f = army.formation;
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

  const schemes = army.schemes || [];
  const used = new Set();
  for (const s of schemes) {
    if (!schemeOk(s, slotList)) add('scheme-requirement');
    for (const i of Array.isArray(s && s.slots) ? s.slots : []) {
      if (used.has(i)) add('slot-in-two-schemes');
      used.add(i);
      if (strategistOk && i === army.strategist) add('strategist-in-scheme');
    }
  }
  if (schemes.length > 0 && strategistNone) add('schemes-without-strategist');

  return { ok: errors.length === 0, errors };
}

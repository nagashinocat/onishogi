// 陣形の「型」（18章）のバランスを測る（計画9 Task 5）。
// 使い方：node tools/formationTypes.mjs <section> [maps=全部]
//   mirror：同じ自作の陣形・編成の軍で「型あり 対 型なし」（赤青の入れ替え、種 1・2、優先は全員自動と前攻め後ろ守り）
//   field：型ありの軍と型なしの軍を、同じ相手の列（自作の陣形・型なし）と戦わせ、勝率の差を見る（OPP_STANCE=siege で相手を全員砦優先に）
//   h2h：2つ以上の型がそろう軍で、型どうしの直接対決（同じ軍で型だけちがう）
//   preset：決まった8つの陣形の軍 対 自作の陣形の軍（そろっている型それぞれ・型なし）
import { pathToFileURL } from 'node:url';
import { runBattle } from '../src/sim/battle.js';
import { presetFormation, FORMATION_PRESETS } from '../src/sim/formations.js';
import { qualifyingFormationTypes, FORMATION_TYPE_IDS } from '../src/sim/formationTypes.js';
import { validateArmy } from '../src/sim/army.js';
import { MAPS } from '../src/sim/maps.js';
import { armyFor, STANCE_SETS, withStances } from './balance.js';

const row = (dy, xs) => xs.map((dx) => ({ dx, dy }));
// 自作の陣形（どれも決まった陣形とちがう位置の集まり）。slot 0 が前
export const SHAPES = {
  yoko: { name: '二列', offsets: [...row(2, [-4, -2, 0, 2, 4]), ...row(-1, [-4, -2, 0, 2, 4])] },
  hako: { name: '三四三', offsets: [...row(3, [-2, 0, 2]), ...row(0.5, [-3, -1, 1, 3]), ...row(-2, [-2, 0, 2])] },
  gyorinX: { name: '魚鱗くずし', offsets: presetFormation('gyorin').offsets.map((o, i) => (i === 9 ? { dx: 2.75, dy: o.dy } : { ...o })) },
};
const c = (melee, balance, ranged, healer) => ({ melee, balance, ranged, healer });
export const TYPE_COMPS = {
  kenjou: [c(3, 3, 2, 2), c(6, 2, 2, 0), c(2, 2, 4, 2), c(2, 5, 1, 2)],
  mouko: [c(5, 2, 2, 1), c(4, 2, 2, 2), c(6, 2, 2, 0)],
  kongou: [c(2, 5, 1, 2), c(2, 4, 2, 2), c(3, 4, 2, 1)],
  jiu: [c(3, 2, 1, 4), c(2, 2, 2, 4), c(4, 1, 1, 4)],
  takanome: [c(2, 2, 4, 2), c(3, 1, 4, 2), c(2, 1, 5, 2)],
};
// 2つ以上の型（堅城の陣のほか）がそろう編成
export const MULTI_COMPS = [c(4, 4, 1, 1), c(1, 1, 4, 4), c(4, 0, 4, 2), c(1, 4, 1, 4), c(0, 4, 4, 2), c(4, 1, 1, 4)];
const FIELD_COMPS = [c(3, 3, 2, 2), c(6, 2, 2, 0), c(2, 2, 4, 2), c(2, 5, 1, 2)];
const lab = (x) => `近${x.melee}バ${x.balance}遠${x.ranged}癒${x.healer}`;

export function customArmy(comp, shapeId, type = null, stanceSet = 'auto') {
  const base = armyFor(comp);
  const slots = base.slots;
  const nonHealer = slots.map((_, i) => i).filter((i) => slots[i] !== 'healer');
  const f = SHAPES[shapeId];
  let army = { ...base, formation: { name: f.name, offsets: f.offsets.map((o) => ({ ...o })) }, general: nonHealer[nonHealer.length - 1] };
  if (stanceSet !== 'auto') army = withStances(army, STANCE_SETS.find((s) => s.id === stanceSet));
  army.formationType = type;
  const v = validateArmy(army);
  if (!v.ok) throw new Error(`${lab(comp)} ${shapeId} ${type}: ${v.errors.join(',')}`);
  return army;
}
export function presetArmy(comp, presetId) {
  const base = armyFor(comp, { formation: presetId, general: 'last' });
  return { ...base, formationType: null };
}

const empty = () => ({ w: 0, l: 0, d: 0 });
const add = (t, winner, me) => { if (winner === 'draw') t.d++; else if (winner === me) t.w++; else t.l++; };
const rate = (t) => (t.w + 0.5 * t.d) / Math.max(1, t.w + t.l + t.d);
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const pts = (x) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}`;

// a と b を赤青入れ替えて戦わせ、a から見た結果を t に足す
function duel(t, a, b, mapId, seeds, perMap) {
  for (const seed of seeds) {
    const r1 = runBattle({ seed, mapId, red: a, blue: b, redOrders: [], blueOrders: [] });
    const r2 = runBattle({ seed, mapId, red: b, blue: a, redOrders: [], blueOrders: [] });
    add(t, r1.winner, 'red'); add(t, r2.winner, 'blue');
    if (perMap) { add(perMap, r1.winner, 'red'); add(perMap, r2.winner, 'blue'); }
  }
}

function mirror(maps, types) {
  for (const type of types) {
    const all = empty();
    const byMap = Object.fromEntries(maps.map((m) => [m, empty()]));
    for (const comp of TYPE_COMPS[type]) for (const shape of Object.keys(SHAPES)) for (const st of ['auto', 'frontBack']) {
      const withT = customArmy(comp, shape, type, st);
      const without = customArmy(comp, shape, null, st);
      for (const m of maps) duel(all, withT, without, m, [1, 2], byMap[m]);
    }
    console.log(`mirror ${type}: ${pct(rate(all))} (${pts(rate(all) - 0.5)}) W${all.w} L${all.l} D${all.d} | ${maps.map((m) => `${m} ${pct(rate(byMap[m]))}`).join(' ')}`);
  }
}

// 相手の優先は OPP_STANCE（省略は全員自動。siege にすると全員砦優先の相手＝堅城の陣が効く相手）
function field(maps, types) {
  const opponents = [];
  const oppStance = process.env.OPP_STANCE || 'auto';
  for (const comp of FIELD_COMPS) for (const shape of ['yoko', 'hako']) opponents.push(customArmy(comp, shape, null, oppStance));
  for (const type of types) {
    const tw = empty(); const tn = empty();
    for (const comp of TYPE_COMPS[type]) for (const shape of ['yoko', 'gyorinX']) {
      const withT = customArmy(comp, shape, type); const without = customArmy(comp, shape, null);
      for (const o of opponents) for (const m of maps) { duel(tw, withT, o, m, [1]); duel(tn, without, o, m, [1]); }
    }
    console.log(`field${oppStance === 'auto' ? '' : `(相手 ${oppStance})`} ${type}: 型あり ${pct(rate(tw))} 型なし ${pct(rate(tn))} 差 ${pts(rate(tw) - rate(tn))} (${tw.w + tw.l + tw.d} 戦ずつ)`);
  }
}

function h2h(maps) {
  // 型ごとの直接対決の通算と、組ごとの結果
  const pair = {};
  const total = Object.fromEntries(FORMATION_TYPE_IDS.map((id) => [id, empty()]));
  const comps = [...MULTI_COMPS, ...Object.entries(TYPE_COMPS).filter(([k]) => k !== 'kenjou').flatMap(([, v]) => v)];
  for (const comp of comps) for (const shape of Object.keys(SHAPES)) {
    const q = qualifyingFormationTypes(customArmy(comp, shape));
    for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) {
      const key = `${q[i]}-${q[j]}`;
      pair[key] ??= empty();
      const t = empty();
      const a = customArmy(comp, shape, q[i]); const b = customArmy(comp, shape, q[j]);
      for (const m of maps) duel(t, a, b, m, [1]);
      for (const k of ['w', 'l', 'd']) pair[key][k] += t[k];
      total[q[i]].w += t.w; total[q[i]].l += t.l; total[q[i]].d += t.d;
      total[q[j]].w += t.l; total[q[j]].l += t.w; total[q[j]].d += t.d;
      console.log(`h2h ${lab(comp)} ${shape}: ${q[i]} 対 ${q[j]} = ${pct(rate(t))}`);
    }
  }
  for (const [k, t] of Object.entries(pair)) console.log(`h2h pair ${k}: ${pct(rate(t))} (${t.w + t.l + t.d} 戦)`);
  for (const [k, t] of Object.entries(total)) console.log(`h2h total ${k}: ${pct(rate(t))} (${t.w + t.l + t.d} 戦)`);
}

function preset(maps) {
  const comps = [c(3, 3, 2, 2), c(5, 2, 2, 1), c(2, 4, 2, 2), c(2, 2, 4, 2), c(3, 2, 1, 4)];
  const presets = Object.keys(FORMATION_PRESETS);
  let bestAll = empty(); let noneAll = empty();
  for (const comp of comps) {
    const pa = presets.map((p) => presetArmy(comp, p));
    for (const shape of ['yoko', 'hako']) {
      const types = [null, ...qualifyingFormationTypes(customArmy(comp, shape))];
      const res = types.map((type) => {
        const t = empty(); const a = customArmy(comp, shape, type);
        for (const p of pa) for (const m of maps) duel(t, a, p, m, [1]);
        return { type, t };
      });
      const withType = res.filter((r) => r.type);
      const best = withType.reduce((x, y) => (rate(y.t) > rate(x.t) ? y : x));
      for (const k of ['w', 'l', 'd']) { bestAll[k] += best.t[k]; noneAll[k] += res[0].t[k]; }
      console.log(`preset ${lab(comp)} ${shape}: ${res.map((r) => `${r.type ?? 'なし'} ${pct(rate(r.t))}`).join(' ')} → 最良 ${best.type}`);
    }
  }
  console.log(`preset total: 自作＋最良の型 ${pct(rate(bestAll))} 自作・型なし ${pct(rate(noneAll))} （相手は決まった陣形8つ、自作側から見た勝率）`);
}

function main() {
const section = process.argv[2];
const maps = process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : Object.keys(MAPS);
const t0 = Date.now();
if (section === 'mirror') mirror(maps, process.argv[4] ? process.argv[4].split(',') : FORMATION_TYPE_IDS);
else if (section === 'field') field(maps, process.argv[4] ? process.argv[4].split(',') : FORMATION_TYPE_IDS);
else if (section === 'h2h') h2h(maps);
else if (section === 'preset') preset(maps);
else { console.log('section: mirror | field | h2h | preset'); process.exit(1); }
console.log(`(${section} ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

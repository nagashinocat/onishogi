import { pathToFileURL } from 'node:url';
import { runBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';
import { autoStance } from '../src/sim/stances.js';
import { MAPS } from '../src/sim/maps.js';

const ROLE_ORDER = ['melee', 'balance', 'ranged', 'healer'];

export function compositions(step) {
  const out = [];
  for (let m = 0; m <= 10; m += step) {
    for (let b = 0; m + b <= 10; b += step) {
      for (let r = 0; m + b + r <= 10; r += step) {
        const h = 10 - m - b - r;
        if (h % step === 0) out.push({ melee: m, balance: b, ranged: r, healer: h });
      }
    }
  }
  return out;
}

// 編成の「型」：将をどの非ヒーラーに置くか（first = 最初の非ヒーラー、last = 最後の非ヒーラー）と陣形。
// 魚鱗では slot 0 が先頭なので first は前、last は後ろ。鶴翼では slot 0 が後ろの中央なので first は後ろ、last は翼の先。
export const DEFAULT_VARIANTS = [
  { id: 'gyorin-first', general: 'first', formation: 'gyorin' },
  { id: 'gyorin-last', general: 'last', formation: 'gyorin' },
  { id: 'kakuyoku-first', general: 'first', formation: 'kakuyoku' },
  { id: 'kakuyoku-last', general: 'last', formation: 'kakuyoku' },
];

export function armyFor(comp, variant = DEFAULT_VARIANTS[0]) {
  const slots = [];
  for (const role of ROLE_ORDER) for (let i = 0; i < comp[role]; i++) slots.push(role);
  const nonHealer = slots.map((r, i) => i).filter((i) => slots[i] !== 'healer');
  return {
    slots,
    formation: presetFormation(variant.formation),
    general: variant.general === 'last' ? nonHealer[nonHealer.length - 1] : nonHealer[0],
    strategist: null,
    schemes: [],
    potions: slots.map((r) => (r === 'healer' ? 'heal' : null)),
  };
}

// 各編成を、自分の全部の型 × 相手の全部の編成・全部の型 × 赤青の入れ替え で測り、まとめた勝率を出す。
// 1つの試合（赤 p 対 青 q）は1回だけ走らせ、両方の行に数える。
export function roundRobin(comps, mapId, seeds, variants = DEFAULT_VARIANTS) {
  const valid = comps.filter((c) => c.melee + c.balance + c.ranged > 0);
  const V = variants.length;
  const players = []; // index = i * V + v
  for (const comp of valid) for (const v of variants) players.push(armyFor(comp, v));
  const P = players.length;
  // tally[p] = { w, l, d }（型ごと）
  const tally = players.map(() => ({ w: 0, l: 0, d: 0 }));
  const count = (p, res, me) => {
    if (res.winner === 'draw') tally[p].d++;
    else if (res.winner === me) tally[p].w++;
    else tally[p].l++;
  };
  for (let p = 0; p < P; p++) {
    for (let q = 0; q < P; q++) {
      for (const seed of seeds) {
        const res = runBattle({ seed, mapId, red: players[p], blue: players[q], redOrders: [], blueOrders: [] });
        count(p, res, 'red');
        count(q, res, 'blue');
      }
    }
  }
  const rate = (t) => (t.w + 0.5 * t.d) / (t.w + t.l + t.d);
  return valid.map((comp, i) => {
    let wins = 0, losses = 0, draws = 0;
    const byVariant = {};
    variants.forEach((v, k) => {
      const t = tally[i * V + k];
      wins += t.w; losses += t.l; draws += t.d;
      byVariant[v.id] = rate(t);
    });
    return { comp, wins, losses, draws, winRate: (wins + 0.5 * draws) / (wins + losses + draws), byVariant };
  });
}

// ---- 動きの優先の総当たり（計画6・7） ----
// 優先の組み合わせ。front / back は 'auto' と同じ分け方（陣形の dy の大きい半分が前）
export const STANCE_SETS = [
  { id: 'auto', name: '全員自動', front: 'auto', back: 'auto' },
  { id: 'frontBack', name: '前攻め後ろ守り', front: 'attack', back: 'guardFort' },
  { id: 'siege', name: '全員砦優先', front: 'siege', back: 'siege' },
  { id: 'guard', name: '全員守り', front: 'guardFort', back: 'guardFort' },
  { id: 'half', name: '半々（前は砦優先・後ろは砦守り）', front: 'siege', back: 'guardFort' },
];
export const STANCE_COMPS = [
  { melee: 3, balance: 3, ranged: 2, healer: 2 },
  { melee: 6, balance: 2, ranged: 2, healer: 0 },
  { melee: 2, balance: 2, ranged: 4, healer: 2 },
  { melee: 2, balance: 5, ranged: 1, healer: 2 },
];
// 陣形と将：魚鱗は将を最後の非ヒーラー（後ろ）、鶴翼は最初の非ヒーラー（後ろの中央）
export const STANCE_VARIANTS = [
  { id: 'gyorin', general: 'last', formation: 'gyorin' },
  { id: 'kakuyoku', general: 'first', formation: 'kakuyoku' },
];

export function withStances(army, set) {
  const stances = army.slots.map((_, i) => (autoStance(army.formation, i) === 'attack' ? set.front : set.back));
  return { ...army, stances };
}

// 優先の組み合わせ × 編成 × 陣形 の全員で総当たり（赤青の入れ替えをふくむ）。
// 返す値：bySet[setId] = { w, l, d }、matrix[a][b] = a が b と戦ったときの { w, l, d }、bySetMap[map][setId]
export function stanceRoundRobin(mapIds, seeds = [1], sets = STANCE_SETS, comps = STANCE_COMPS, variants = STANCE_VARIANTS) {
  const players = [];
  for (const set of sets) for (const comp of comps) for (const v of variants) players.push({ set: set.id, army: withStances(armyFor(comp, v), set) });
  const empty = () => ({ w: 0, l: 0, d: 0 });
  const bySet = Object.fromEntries(sets.map((s) => [s.id, empty()]));
  const matrix = Object.fromEntries(sets.map((a) => [a.id, Object.fromEntries(sets.map((b) => [b.id, empty()]))]));
  const bySetMap = {};
  const add = (t, res, me) => { if (res.winner === 'draw') t.d++; else if (res.winner === me) t.w++; else t.l++; };
  for (const mapId of mapIds) {
    bySetMap[mapId] = Object.fromEntries(sets.map((s) => [s.id, empty()]));
    for (const p of players) {
      for (const q of players) {
        for (const seed of seeds) {
          const res = runBattle({ seed, mapId, red: p.army, blue: q.army, redOrders: [], blueOrders: [] });
          add(bySet[p.set], res, 'red'); add(bySet[q.set], res, 'blue');
          add(bySetMap[mapId][p.set], res, 'red'); add(bySetMap[mapId][q.set], res, 'blue');
          add(matrix[p.set][q.set], res, 'red'); add(matrix[q.set][p.set], res, 'blue');
        }
      }
    }
  }
  return { bySet, matrix, bySetMap };
}
export const rateOf = (t) => (t.w + 0.5 * t.d) / Math.max(1, t.w + t.l + t.d);

function mainStances(mapIds) {
  const t0 = Date.now();
  // SETS=auto,siege,guard で一部の組み合わせだけを測る（調整中の早い確認用）
  const sets = process.env.SETS ? STANCE_SETS.filter((s) => process.env.SETS.split(',').includes(s.id)) : STANCE_SETS;
  const { bySet, matrix, bySetMap } = stanceRoundRobin(mapIds, [1], sets);
  const ids = sets.map((s) => s.id);
  console.log(`stances maps=${mapIds.join(',')} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  console.log(`| 優先 | 全体 | ${mapIds.join(' | ')} |`);
  for (const s of sets) {
    console.log(`| ${s.name} | ${pct(rateOf(bySet[s.id]))} | ${mapIds.map((m) => pct(rateOf(bySetMap[m][s.id]))).join(' | ')} |`);
  }
  console.log('対戦表（行が列に勝つ割合、引き分けは半分）');
  console.log(`| 行＼列 | ${ids.join(' | ')} |`);
  for (const a of ids) console.log(`| ${a} | ${ids.map((b) => `${pct(rateOf(matrix[a][b]))} (D${matrix[a][b].d})`).join(' | ')} |`);
  console.log('JSON ' + JSON.stringify({ bySet, matrix, bySetMap }));
}

const label = (c) => `近${c.melee} バ${c.balance} 遠${c.ranged} 癒${c.healer}`;
const pct = (x) => `${(x * 100).toFixed(1)}%`;

function main() {
  if (process.argv[2] === 'stances') {
    const ms = process.argv.slice(3);
    mainStances(ms.length ? ms : Object.keys(MAPS));
    return;
  }
  const mapId = process.argv[2] ?? 'heigen';
  const step = Number(process.argv[3] ?? 2);
  const t0 = Date.now();
  const rows = roundRobin(compositions(step), mapId, [1]).sort((a, b) => b.winRate - a.winRate);
  console.log(`map=${mapId} step=${step} variants=${DEFAULT_VARIANTS.map((v) => v.id).join(',')} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  console.log(`${'編成'.padEnd(16)} ${'全体'.padStart(6)}  ${DEFAULT_VARIANTS.map((v) => v.id.padStart(14)).join(' ')}`);
  for (const r of rows) {
    const vs = DEFAULT_VARIANTS.map((v) => pct(r.byVariant[v.id]).padStart(14)).join(' ');
    console.log(`${label(r.comp).padEnd(18)} ${pct(r.winRate).padStart(6)}  ${vs}  W${r.wins} L${r.losses} D${r.draws}`);
  }
  const top = rows.filter((r) => r.winRate >= 0.8);
  console.log('--- 勝率80%以上の編成（全型まとめ） ---');
  if (top.length === 0) console.log('なし');
  for (const r of top) console.log(`${label(r.comp)}  ${pct(r.winRate)}`);
  const topV = rows.flatMap((r) => DEFAULT_VARIANTS.filter((v) => r.byVariant[v.id] >= 0.8).map((v) => `${label(r.comp)} [${v.id}] ${pct(r.byVariant[v.id])}`));
  console.log('--- 型ごとで勝率80%以上 ---');
  console.log(topV.length ? topV.join('\n') : 'なし');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

import { pathToFileURL } from 'node:url';
import { runBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';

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

const label = (c) => `近${c.melee} バ${c.balance} 遠${c.ranged} 癒${c.healer}`;
const pct = (x) => `${(x * 100).toFixed(1)}%`;

function main() {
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

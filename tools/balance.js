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

function armyFor(comp) {
  const slots = [];
  for (const role of ROLE_ORDER) for (let i = 0; i < comp[role]; i++) slots.push(role);
  return {
    slots,
    formation: presetFormation('gyorin'),
    general: slots.findIndex((r) => r !== 'healer'),
    strategist: null,
    schemes: [],
  };
}

export function roundRobin(comps, mapId, seeds) {
  const valid = comps.filter((c) => c.melee + c.balance + c.ranged > 0);
  const armies = valid.map(armyFor);
  return valid.map((comp, i) => {
    let wins = 0, losses = 0, draws = 0;
    for (let j = 0; j < valid.length; j++) {
      for (const seed of seeds) {
        const asRed = runBattle({ seed, mapId, red: armies[i], blue: armies[j], redOrders: [], blueOrders: [] });
        const asBlue = runBattle({ seed, mapId, red: armies[j], blue: armies[i], redOrders: [], blueOrders: [] });
        for (const [res, me] of [[asRed, 'red'], [asBlue, 'blue']]) {
          if (res.winner === 'draw') draws++;
          else if (res.winner === me) wins++;
          else losses++;
        }
      }
    }
    return { comp, wins, losses, draws, winRate: (wins + 0.5 * draws) / (wins + losses + draws) };
  });
}

const label = (c) => `近${c.melee} バ${c.balance} 遠${c.ranged} 癒${c.healer}`;

function main() {
  const mapId = process.argv[2] ?? 'heigen';
  const step = Number(process.argv[3] ?? 2);
  const rows = roundRobin(compositions(step), mapId, [1]).sort((a, b) => b.winRate - a.winRate);
  console.log(`map=${mapId} step=${step}`);
  for (const r of rows) {
    console.log(`${label(r.comp).padEnd(18)} ${(r.winRate * 100).toFixed(1).padStart(5)}%  W${r.wins} L${r.losses} D${r.draws}`);
  }
  const top = rows.filter((r) => r.winRate >= 0.8);
  console.log('--- 勝率80%以上の編成 ---');
  if (top.length === 0) console.log('なし');
  for (const r of top) console.log(`${label(r.comp)}  ${(r.winRate * 100).toFixed(1)}%`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

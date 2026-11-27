// ステージの手ごたえ：ふつうの軍 × 動き × 乱数の種 で、プレイヤー（赤）の勝ち負けを数える。
// 使い方：node tools/stages.mjs [seeds=3] [--orders]（--orders は CPU の指示の受け付け結果も出す）
import { STAGES } from '../web/src/game/stages.js';
import { PLAYER_TRIALS } from '../web/src/game/stageTrials.js';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { createCpu } from '../web/src/game/cpu.js';

const seeds = Number(process.argv[2]) || 3;
const showOrders = process.argv.includes('--orders');
const brief = process.argv.includes('--brief');

function run(stage, trial, seed) {
  const battle = createBattle({ seed, mapId: stage.mapId, red: trial.army, blue: stage.enemy });
  const mine = createCpu(trial.orders);
  const cpu = createCpu(stage.script);
  const statuses = [];
  while (!battle.result) {
    const t = battle.tick;
    const { accepted } = stepBattle(battle, { red: mine.ordersAt(t), blue: cpu.ordersAt(t) });
    for (const a of accepted) if (a.team === 'blue') statuses.push(`${t}:${a.order.kind}${a.order.scheme ?? ''}=${a.status}`);
  }
  return { ...battle.result, statuses };
}

for (const stage of STAGES) {
  let w = 0; let n = 0;
  const rows = [];
  for (const trial of PLAYER_TRIALS) {
    const rs = [];
    for (let s = 1; s <= seeds; s++) rs.push(run(stage, trial, s));
    const wins = rs.filter((r) => r.winner === 'red').length;
    w += wins; n += rs.length;
    rows.push(`  ${trial.id.padEnd(18)} ${rs.map((r) => `${r.winner === 'red' ? 'W' : r.winner === 'blue' ? 'L' : 'D'}(${r.reason},${Math.round(r.ticks / 20)}s)`).join(' ')}`);
    if (showOrders) rows.push(`      ${rs[0].statuses.join(' ')}`);
  }
  console.log(`${stage.id} ${stage.name} (${stage.mapId}): red wins ${w}/${n} = ${Math.round((100 * w) / n)}%`);
  if (!brief) console.log(rows.join('\n'));
}

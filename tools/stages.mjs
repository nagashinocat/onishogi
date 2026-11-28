// ステージの手ごたえ：ふつうの軍 × 動き × 乱数の種 で、プレイヤー（赤）の勝ち負けを数える。
// 使い方：node tools/stages.mjs [seeds=3] [--orders] [--brief]（--orders は CPU の指示の受け付け結果も出す）
import { STAGES } from '../web/src/game/stages.js';
import { PLAYER_TRIALS, runStageTrial } from '../web/src/game/stageTrials.js';

const seeds = Number(process.argv[2]) || 3;
const showOrders = process.argv.includes('--orders');
const brief = process.argv.includes('--brief');

function run(stage, trial, seed) {
  const statuses = [];
  const result = runStageTrial(stage, trial, seed, {
    onAccepted: (t, accepted) => {
      for (const a of accepted) if (a.team === 'blue') statuses.push(`${t}:${a.order.kind}${a.order.scheme ?? ''}=${a.status}`);
    },
  });
  return { ...result, statuses };
}

for (const stage of STAGES.filter((s) => !process.env.ONLY || process.env.ONLY.split(",").includes(s.id))) {
  let w = 0; let n = 0;
  const all = [];
  const rows = [];
  for (const trial of PLAYER_TRIALS) {
    const rs = [];
    for (let s = 1; s <= seeds; s++) rs.push(run(stage, trial, s));
    const wins = rs.filter((r) => r.winner === 'red').length;
    w += wins; n += rs.length;
    all.push(...rs);
    rows.push(`  ${trial.id.padEnd(18)} ${rs.map((r) => `${r.winner === 'red' ? 'W' : r.winner === 'blue' ? 'L' : 'D'}(${r.reason},${Math.round(r.ticks / 20)}s)`).join(' ')}`);
    if (showOrders) rows.push(`      ${rs[0].statuses.join(' ')}`);
  }
  const secs = all.map((r) => r.ticks / 20).sort((x, y) => x - y);
  const median = secs[Math.floor(secs.length / 2)];
  console.log(`${stage.id} ${stage.name} (${stage.mapId}): red wins ${w}/${n} = ${Math.round((100 * w) / n)}%, median ${Math.round(median)}s`);
  if (!brief) console.log(rows.join('\n'));
}

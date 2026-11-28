// ステージの手ごたえ：ふつうの軍 × 動き × 乱数の種 で、プレイヤー（赤）の勝ち負けを数える。
// 種ごとに試しと敵の台本を少し変える（stageTrials.js の variedTrial・variedStage：種 1 はそのまま）。
// 使い方：node tools/stages.mjs [seeds=3] [--orders] [--brief] [--gate]（--orders は CPU の指示の受け付け結果も出す）
// --gate：門のあるステージで、青の門が破れた刻みを測る（守りあり＝ステージの敵そのまま、全員砦優先＝プレイヤーの軍を全員砦優先に、守りなし＝青の将のほかを開戦時に取りのぞく）
import { STAGES } from '../web/src/game/stages.js';
import { PLAYER_TRIALS, runStageTrial, variedTrial, variedStage } from '../web/src/game/stageTrials.js';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { createCpu } from '../web/src/game/cpu.js';

const seeds = Number(process.argv[2]) || 3;
const showOrders = process.argv.includes('--orders');
const brief = process.argv.includes('--brief');

function run(stage, trial, seed) {
  const statuses = [];
  const result = runStageTrial(variedStage(stage, seed), variedTrial(trial, seed), seed, {
    onAccepted: (t, accepted) => {
      for (const a of accepted) if (a.team === 'blue') statuses.push(`${t}:${a.order.kind}${a.order.scheme ?? ''}=${a.status}`);
    },
  });
  return { ...result, statuses };
}

// mode：'defended'（敵そのまま）／'undefended'（青の将のほかを取りのぞく）／'siege'（敵そのまま、プレイヤーの軍は全員砦優先）
function gateTrial(stage, baseTrial, seed, mode) {
  const undefended = mode === 'undefended';
  let trial = variedTrial(baseTrial, seed);
  if (mode === 'siege') trial = { ...trial, army: { ...trial.army, stances: trial.army.slots.map(() => 'siege') } };
  stage = variedStage(stage, seed);
  const battle = createBattle({ seed, mapId: stage.mapId, red: trial.army, blue: stage.enemy });
  if (undefended) for (const u of battle.units) if (u.team === 'blue' && !u.isGeneral) { u.alive = false; u.hp = 0; }
  const mine = createCpu(trial.orders);
  const cpu = createCpu(undefended ? [] : stage.script);
  const gate = battle.objects.find((o) => o.kind === 'gate' && o.team === 'blue');
  let broke = null;
  while (!battle.result && broke === null) {
    const tick = battle.tick;
    stepBattle(battle, { red: mine.ordersAt(tick), blue: cpu.ordersAt(tick) });
    if (gate.hp <= 0) broke = tick;
  }
  return broke;
}

if (process.argv.includes('--gate')) {
  for (const stage of STAGES.filter((s) => (s.mapId === 'shiro'))) {
    for (const mode of ['defended', 'siege', 'undefended']) {
      const ts = [];
      for (const trial of PLAYER_TRIALS) for (let s = 1; s <= seeds; s++) ts.push(gateTrial(stage, trial, s, mode));
      const broken = ts.filter((t) => t !== null).sort((a, b) => a - b);
      const sec = (t) => (t / 20).toFixed(1);
      console.log(`${stage.id} gate ${{ defended: '守りあり', siege: '守りあり・全員砦優先', undefended: '守りなし' }[mode]}: 破れた ${broken.length}/${ts.length}` +
        (broken.length ? `, 最短 ${sec(broken[0])}s 中央値 ${sec(broken[Math.floor(broken.length / 2)])}s 最長 ${sec(broken[broken.length - 1])}s` : ''));
    }
  }
  process.exit(0);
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

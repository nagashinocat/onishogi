// ステージの手ごたえ：ふつうの軍 × 動き × 乱数の種 で、プレイヤー（赤）の勝ち負けを数える。
// 種ごとに試しと敵の台本を少し変える（stageTrials.js の variedTrial・variedStage：種 1 はそのまま）。
// 使い方：node tools/stages.mjs [seeds=3] [--orders] [--brief] [--gate] [--skills]（--orders は CPU の指示の受け付け結果も出す）
// --skills：吹っ飛ばし技（回転斬り・盾押し・強射）が1戦に出た回数の平均（赤・青べつ）も出す
// --gate：門のあるステージで、青の門が破れた刻みを測る（守りあり＝ステージの敵そのまま、全員砦優先＝プレイヤーの軍を全員砦優先に、守りなし＝青の将のほかを開戦時に取りのぞく）
import { STAGES } from '../web/src/game/stages.js';
import { PLAYER_TRIALS, runStageTrial, variedTrial, variedStage, gateBreakTick } from '../web/src/game/stageTrials.js';

const seeds = Number(process.argv[2]) || 3;
const showOrders = process.argv.includes('--orders');
const brief = process.argv.includes('--brief');
const showSkills = process.argv.includes('--skills');
const SKILLS = ['spin', 'shove', 'powerShot'];

function run(stage, trial, seed) {
  const statuses = [];
  const fires = { red: {}, blue: {} };
  const result = runStageTrial(variedStage(stage, seed), variedTrial(trial, seed), seed, {
    onAccepted: (t, accepted) => {
      for (const a of accepted) if (a.team === 'blue') statuses.push(`${t}:${a.order.kind}${a.order.scheme ?? ''}=${a.status}`);
    },
    onDone: (battle) => {
      for (const e of battle.events) if (e.type === 'autoSkill') fires[e.team][e.skill] = (fires[e.team][e.skill] ?? 0) + 1;
    },
  });
  return { ...result, statuses, fires };
}

if (process.argv.includes('--gate')) {
  for (const stage of STAGES.filter((s) => (s.mapId === 'shiro'))) {
    for (const mode of ['defended', 'siege', 'undefended']) {
      const ts = [];
      for (const trial of PLAYER_TRIALS) for (let s = 1; s <= seeds; s++) ts.push(gateBreakTick(stage, trial, s, mode));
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
  if (showSkills) {
    const avg = (team, k) => (all.reduce((a, r) => a + (r.fires[team][k] ?? 0), 0) / all.length).toFixed(1);
    console.log(`  技/戦（赤・青） ${SKILLS.map((k) => `${k} ${avg('red', k)}・${avg('blue', k)}`).join('  ')}`);
  }
  if (!brief) console.log(rows.join('\n'));
}

// 開発用：結果の画面をすぐ開く。index.html?view=result&kind=win|lose|sender|challenge
//  win       … ステージ其の一に勝った
//  lose      … 挑戦状（川、ながしの猫の軍）に青で負けた
//  challenge … 挑戦状に青で勝った（Xで共有あり）
//  sender    … 挑戦状づくりの試し合戦（作戦リンク・作戦コード）
// 戦いは画面なしで最後まで進める。望んだ勝ち負けになる組み合わせを順に試す
import { showScreen } from '../router.js';
import { createBattleLoop, displayOrder } from '../game/battleLoop.js';
import { createCpu } from '../game/cpu.js';
import { STAGES } from '../game/stages.js';
import { newArmy, defaultOpponent, applyPreset } from '../game/strategyModel.js';
import { DEMO_MINE } from './battleView.js';

function play({ setup, myTeam, cpuScript, own = [] }) {
  const loop = createBattleLoop({ setup, myTeam, cpu: createCpu(cpuScript) });
  const mine = createCpu(own);
  while (!loop.battle.result) {
    for (const o of mine.ordersAt(loop.battle.tick)) loop.pushOrder(o);
    loop.step();
  }
  return loop;
}

const SENDER_ORDERS = [
  { tick: 0, ...displayOrder('red', 'move', 10, 18) },
  { tick: 30, kind: 'scheme', scheme: 0, ...displayOrder('red', 'scheme', 10, 24) },
  { tick: 240, ...displayOrder('red', 'move', 8, 30) },
  { tick: 460, ...displayOrder('red', 'move', 10, 37) },
];

export function mount(query) {
  const kind = query.get('kind') || 'win';
  const ready = () => { window.__ready = true; };
  const challenge = { army: JSON.parse(JSON.stringify(STAGES[4].enemy)), mapId: 'kawa', name: 'ながしの猫', orders: STAGES[4].script.map((o) => ({ ...o, ...(o.kind === 'ultimate' ? {} : { x: 20 - o.x, y: 40 - o.y }) })) };
  const tries = [];
  if (kind === 'win') {
    const stage = STAGES[0];
    for (let seed = 1; seed < 6; seed++) tries.push({ want: 'red', params: { setup: { seed, mapId: stage.mapId, red: newArmy(), blue: stage.enemy }, myTeam: 'red', cpuScript: stage.script, stage } });
  } else if (kind === 'sender') {
    for (let seed = 1; seed < 6; seed++) tries.push({ want: 'red', own: SENDER_ORDERS, params: { setup: { seed, mapId: 'heigen', red: DEMO_MINE, blue: defaultOpponent() }, myTeam: 'red', cpuScript: [], sender: { name: 'ながしの猫' } } });
  } else {
    const want = kind === 'lose' ? 'red' : 'blue';
    for (const preset of ['gyorin', 'kakuyoku', 'houen', 'hoshi', 'engetsu']) {
      const blue = applyPreset(newArmy(), preset);
      tries.push({ want, params: { setup: { seed: 3, mapId: 'kawa', red: challenge.army, blue }, myTeam: 'blue', cpuScript: challenge.orders, challenge } });
    }
  }
  let shown = null;
  for (const t of tries) {
    const loop = play({ ...t.params, own: t.own });
    shown = { t, loop };
    if (loop.battle.result.winner === t.want) break;
  }
  const { t, loop } = shown;
  showScreen('result', { ...t.params, result: loop.battle.result, battle: loop.battle, recordedOrders: loop.recordedOrders, onReady: ready });
}

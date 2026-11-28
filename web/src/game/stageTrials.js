// ステージの手ごたえを測るための、ふつうのプレイヤーの軍と動き（画面では使わない。テストと tools/stages.mjs 用）。
// プレイヤーは赤。動きの座標は赤のシミュレーションの座標（赤の砦は (10, 2)）。
import { createBattle, stepBattle } from '../../../src/sim/battle.js';
import { newArmy, applyPreset, setRole, setGeneral } from './strategyModel.js';
import { createCpu } from './cpu.js';

// 近接3・バランス3・遠距離2・ヒーラー2、魚鱗（ステージの手ごたえを測る基準の軍。いまの newArmy は隠れた計略がそろわないよう組みかえてあるので、ここでは役職を決めなおす）
const START = newArmy();
const base = ['melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'healer', 'healer']
  .reduce((a, r, i) => setRole(a, i, r), START);

// 弓を増やした軍：近接1体と、バランス1体を遠距離に
const archers = setRole(setRole(base, 0, 'ranged'), 3, 'ranged');
// 近接を増やした軍：バランス2体（将でないもの）と遠距離1体を近接に
const brawlers = setRole(setRole(setRole(base, 3, 'melee'), 5, 'melee'), 6, 'melee');

export const PLAYER_ARMIES = Object.freeze([
  { id: 'default', name: '最初の軍（魚鱗）', army: base },
  { id: 'start', name: 'はじめて開いた作戦画面の軍（魚鱗）', army: START },
  { id: 'kakuyoku', name: '最初の軍（鶴翼）', army: applyPreset(base, 'kakuyoku') },
  { id: 'houen', name: '最初の軍（方円）', army: applyPreset(base, 'houen') },
  { id: 'archers', name: '弓多め（魚鱗）', army: archers },
  { id: 'brawlers', name: '近接多め（鋒矢）', army: setGeneral(applyPreset(brawlers, 'hoshi'), 4) },
]);

export const PLAYER_SCRIPTS = Object.freeze([
  { id: 'none', name: '指示なし', orders: [] },
  // 真ん中の手前で待って、相手が来たところで押し上げる
  { id: 'hold', name: '待ってから攻める', orders: [{ tick: 0, kind: 'move', x: 10, y: 14 }, { tick: 700, kind: 'move', x: 10, y: 38 }] },
  // 左に寄って進み、途中で砦へ
  { id: 'flank', name: '左から攻める', orders: [{ tick: 0, kind: 'move', x: 5, y: 24 }, { tick: 400, kind: 'move', x: 10, y: 38 }] },
]);

export const PLAYER_TRIALS = Object.freeze(PLAYER_ARMIES.flatMap((a) => PLAYER_SCRIPTS.map((s) => ({
  id: `${a.id}/${s.id}`, army: a.army, orders: s.orders, armyId: a.id, scriptId: s.id,
}))));

// プレイヤー（赤）対ステージの敵（青、台本どおり）を最後まで進める。
// onAccepted(tick, accepted) で、刻みごとの指示の受け付け結果を受けとれる
export function runStageTrial(stage, trial, seed = 1, { onAccepted = null } = {}) {
  const battle = createBattle({ seed, mapId: stage.mapId, red: trial.army, blue: stage.enemy });
  const mine = createCpu(trial.orders);
  const cpu = createCpu(stage.script);
  while (!battle.result) {
    const tick = battle.tick;
    const { accepted } = stepBattle(battle, { red: mine.ordersAt(tick), blue: cpu.ordersAt(tick) });
    if (onAccepted) onAccepted(tick, accepted);
  }
  return battle.result;
}

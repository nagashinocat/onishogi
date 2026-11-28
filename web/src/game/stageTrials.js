// ステージの手ごたえを測るための、ふつうのプレイヤーの軍と動き（画面では使わない。テストと tools/stages.mjs 用）。
// プレイヤーは赤。動きの座標は赤のシミュレーションの座標（赤の砦は (10, 2)）。
import { createBattle, stepBattle } from '../../../src/sim/battle.js';
import { newArmy, applyPreset, setRole, setGeneral } from './strategyModel.js';
import { createCpu } from './cpu.js';

const base = newArmy(); // 近接3・バランス3・遠距離2・ヒーラー2、魚鱗

// 弓を増やした軍：近接1体と、バランス1体を遠距離に
const archers = setRole(setRole(base, 0, 'ranged'), 3, 'ranged');
// 近接を増やした軍：バランス2体（将でないもの）と遠距離1体を近接に
const brawlers = setRole(setRole(setRole(base, 3, 'melee'), 5, 'melee'), 6, 'melee');

export const PLAYER_ARMIES = Object.freeze([
  { id: 'default', name: '最初の軍（魚鱗）', army: base },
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
// onAccepted(tick, accepted) で、刻みごとの指示の受け付け結果を受けとれる。onDone(battle) で、終わったあとの battle（出来事など）を受けとれる
export function runStageTrial(stage, trial, seed = 1, { onAccepted = null, onDone = null } = {}) {
  const battle = createBattle({ seed, mapId: stage.mapId, red: trial.army, blue: stage.enemy });
  const mine = createCpu(trial.orders);
  const cpu = createCpu(stage.script);
  while (!battle.result) {
    const tick = battle.tick;
    const { accepted } = stepBattle(battle, { red: mine.ordersAt(tick), blue: cpu.ordersAt(tick) });
    if (onAccepted) onAccepted(tick, accepted);
  }
  if (onDone) onDone(battle);
  return battle.result;
}

// 測るときに種ごとに試しを変える（シミュレーションは種ではほとんど変わらないため）。種 1 はそのまま。
// 種 k：指示の刻みを 30×(k−1) 遅らせ、偶数の種では陣形と移動先を左右に入れかえる（x → 20 − x）
export function variedTrial(trial, seed = 1) {
  const k = Math.max(1, Math.floor(seed));
  if (k === 1) return trial;
  const flip = k % 2 === 0;
  const army = flip
    ? { ...trial.army, formation: { ...trial.army.formation, offsets: trial.army.formation.offsets.map((o) => ({ dx: -o.dx, dy: o.dy })) } }
    : trial.army;
  const orders = trial.orders.map((o) => ({ ...o, tick: o.tick + 30 * (k - 1), ...(flip && o.kind === 'move' ? { x: 20 - o.x } : {}) }));
  return { ...trial, id: `${trial.id}#${k}`, army, orders };
}

// 同じく、種ごとに敵の台本を少し変える：刻み 0 の行のほかを 20×(k−1) 遅らせる（種 1 はそのまま）
export function variedStage(stage, seed = 1) {
  const k = Math.max(1, Math.floor(seed));
  if (k === 1) return stage;
  return { ...stage, script: stage.script.map((o) => (o.tick === 0 ? o : { ...o, tick: o.tick + 20 * (k - 1) })) };
}

// 門のあるステージで、相手（青）の門が破れた刻み（破れなければ null）。種で試しと台本を変える（variedTrial・variedStage）。
// mode：'defended'（敵そのまま）／'siege'（敵そのまま、プレイヤーの軍は全員砦優先）／'undefended'（青の将のほかを開戦時に取りのぞき、台本なし）
export function gateBreakTick(stage, baseTrial, seed = 1, mode = 'defended') {
  let trial = variedTrial(baseTrial, seed);
  if (mode === 'siege') trial = { ...trial, army: { ...trial.army, stances: trial.army.slots.map(() => 'siege') } };
  const st = variedStage(stage, seed);
  const battle = createBattle({ seed, mapId: st.mapId, red: trial.army, blue: st.enemy });
  const undefended = mode === 'undefended';
  if (undefended) for (const u of battle.units) if (u.team === 'blue' && !u.isGeneral) { u.alive = false; u.hp = 0; }
  const mine = createCpu(trial.orders);
  const cpu = createCpu(undefended ? [] : st.script);
  const gate = battle.objects.find((o) => o.kind === 'gate' && o.team === 'blue');
  if (!gate) return null;
  while (!battle.result) {
    const tick = battle.tick;
    stepBattle(battle, { red: mine.ordersAt(tick), blue: cpu.ordersAt(tick) });
    if (gate.hp <= 0) return tick;
  }
  return null;
}

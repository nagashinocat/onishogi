// 戦闘の進行（画面なし）：シミュレーションを1刻みずつ進め、自分の指示と CPU の指示を渡し、
// 受け付けられた自分の指示を記録する。画面に出す操作の状態（残り時間・人数・砦・計略・必殺技）もここで出す。
import { createBattle, stepBattle } from '../../../src/sim/battle.js';
import { MOVE_ORDER_COOLDOWN, TICKS_PER_SEC, TIME_LIMIT_TICKS, FORT_HP, ULTIMATE_RULES } from '../../../src/sim/constants.js';
import { SCHEMES } from '../../../src/sim/schemes.js';
import { ULTIMATES, ultimateRole } from '../../../src/sim/ultimates.js';
import { visibleEnemyIds, eventVisibleTo } from '../../../src/sim/visibility.js';
import { snapOrder, toSim } from './coords.js';

const other = (team) => (team === 'red' ? 'blue' : 'red');

// 場所を選ばずにすぐ使う計略（効果が場所によらない）
export const INSTANT_SCHEMES = Object.freeze(['toki']);

// 表示の座標（自分の砦が下）でのタップを、シミュレーションの指示にする（格子へ丸めてから青は反転）
export function displayOrder(myTeam, kind, x, y, extra = {}) {
  const p = snapOrder(x, y);
  const s = toSim(myTeam, p.x, p.y);
  return { kind, ...extra, x: s.x, y: s.y };
}

// 台本（{ tick, ...order } の配列）から、刻みごとに指示を出す CPU。Task 8 の cpu.js が来るまでの小さな代わり
export function scriptCpu(script = []) {
  const byTick = new Map();
  for (const o of Array.isArray(script) ? script : []) {
    if (!o || !Number.isInteger(o.tick)) continue;
    const { tick, ...order } = o;
    if (!byTick.has(tick)) byTick.set(tick, []);
    byTick.get(tick).push(order);
  }
  return { ordersAt: (tick) => byTick.get(tick) ?? [] };
}

export function createBattleLoop({ setup, myTeam = 'red', cpu = null }) {
  const battle = createBattle(setup);
  const enemy = other(myTeam);
  const recordedOrders = [];
  let queue = [];

  function pushOrder(order) {
    queue.push(order);
  }

  // 1刻み進める。戻り値：
  //   events         … この刻みの出来事（すべて。記録や結果の画面用。描画には使わない）
  //   shown          … 自分の軍に見せてよい出来事（見せない出来事は除き、場所を見せないものは hideCoords: true をつけた写し）
  //   visibleEnemies … いま見えている敵の id（Set）
  //   accepted       … 自分の指示の受け付け結果
  // 見え方は「その刻みの」状態で決まるので、ここで stepBattle の直後に判定する
  function step() {
    if (battle.result) { queue = []; return { events: [], shown: [], visibleEnemies: visibleEnemyIds(battle, myTeam), accepted: [] }; }
    const tick = battle.tick;
    const mine = queue;
    queue = [];
    const theirs = cpu && typeof cpu.ordersAt === 'function' ? cpu.ordersAt(tick) ?? [] : [];
    const from = battle.events.length;
    const { accepted } = stepBattle(battle, { [myTeam]: mine, [enemy]: theirs });
    const own = accepted.filter((a) => a.team === myTeam);
    for (const a of own) if (a.status === 'ok') recordedOrders.push({ tick, ...a.order });
    const events = battle.events.slice(from);
    return { events, shown: visibleEvents(events, myTeam, battle), visibleEnemies: visibleEnemyIds(battle, myTeam), accepted: own };
  }

  return { step, battle, recordedOrders, pushOrder };
}

// team に見せてよい出来事だけ。場所を見せないものは hideCoords: true をつけた写しにする
export function visibleEvents(events, team, battle) {
  const out = [];
  for (const e of events) {
    const v = eventVisibleTo(e, team, battle);
    if (!v.show) continue;
    out.push(v.coords ? e : { ...e, hideCoords: true });
  }
  return out;
}

function schemeState(battle, team, entry, index) {
  const army = battle.armies[team];
  const def = SCHEMES[entry.id];
  const unitAt = (slot) => battle.units.find((u) => u.team === team && u.slot === slot);
  let reason = null;
  if (battle.schemeUsed[team][index]) reason = 'used';
  else if (def.maps && !def.maps.includes(battle.map.id)) reason = 'wrong-map';
  else if (army.strategist === null || !unitAt(army.strategist)?.alive) reason = 'no-strategist';
  else if (entry.slots.some((s) => !unitAt(s)?.alive)) reason = 'unit-lost';
  return {
    index, id: entry.id, name: def.name, enabled: reason === null, reason,
    needsTarget: !INSTANT_SCHEMES.includes(entry.id),
  };
}

// 画面に出す操作の状態。相手の将・ボーナス・ダメージにかかわるものは入れない
export function controlsState(battle, myTeam) {
  const enemy = other(myTeam);
  const alive = (team) => battle.units.reduce((n, u) => n + (u.team === team && u.alive ? 1 : 0), 0);
  const since = battle.tick - battle.teams[myTeam].lastMoveOrderTick;
  const army = battle.armies[myTeam];
  const role = ultimateRole(army);
  let ultimate = null;
  if (role) {
    const n = battle.units.filter((u) => u.team === myTeam && u.alive && u.role === role && !u.isGeneral && !u.isStrategist).length;
    ultimate = { role, name: ULTIMATES[role].name, ready: !battle.ultimateUsed[myTeam] && n >= ULTIMATE_RULES.minCount };
  }
  return {
    timeLeftSec: Math.max(0, Math.ceil((TIME_LIMIT_TICKS - battle.tick) / TICKS_PER_SEC)),
    alive: { mine: alive(myTeam), enemy: alive(enemy) },
    forts: { mine: Math.max(0, battle.forts[myTeam].hp), enemy: Math.max(0, battle.forts[enemy].hp), max: FORT_HP },
    move: { ready: since >= MOVE_ORDER_COOLDOWN, fraction: Math.min(1, since / MOVE_ORDER_COOLDOWN) },
    schemes: army.schemes.map((entry, i) => schemeState(battle, myTeam, entry, i)),
    ultimate,
  };
}

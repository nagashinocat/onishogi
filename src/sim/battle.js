// 戦闘の組み立て・1刻みの進行・勝敗・決定性。

import { FORT_HP, OBJECT_RULES, SIEGE_RADIUS, ROLES, TICKS_PER_SEC, TIME_LIMIT_TICKS } from './constants.js';
import { createRng } from './rng.js';
import { validateArmy } from './army.js';
import { FORTS, FORT_RADIUS, MAPS } from './maps.js';
import { spawnArmy } from './formations.js';
import { applyMoveOrder, currentRouteTarget, desiredPoint, moveToward, separate, trackRouteProgress, quantizePositions, snapPoint } from './movement.js';
import { assaultingFort, chooseTargetFollowing, effectiveRange, resolveAttacks } from './combat.js';
import { resolveApothecaries } from './healing.js';
import { initFormationBonuses } from './formationBonuses.js';
import { recomputeModifiers } from './modifiers.js';
import { applySchemeOrder, tickSchemes } from './schemes.js';
import { applyUltimateOrder, guardPoint, resolveVolleys } from './ultimates.js';
import { blockingEnemyFence, nearestEnemyDecoy } from './objects.js';

const TEAMS = ['red', 'blue'];
const other = (team) => (team === 'red' ? 'blue' : 'red');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// 検証済みの軍から、使う項目だけを深くコピーする（余分な項目や循環参照があっても投げない）
const copyArmy = (a) => ({
  slots: [...a.slots],
  formation: { name: a.formation.name, offsets: a.formation.offsets.map((o) => ({ dx: o.dx, dy: o.dy })) },
  general: a.general,
  strategist: a.strategist,
  potions: [...a.potions],
  schemes: a.schemes.map((s) => ({ id: s.id, slots: [...s.slots] })),
});

const list = (v) => (Array.isArray(v) ? v : []);

export function createBattle(input) {
  const setup = input !== null && typeof input === 'object' ? input : {};
  for (const team of TEAMS) {
    const v = validateArmy(setup[team]);
    if (!v.ok) throw new Error(`invalid-army:${team}:${v.errors[0]}`);
  }
  if (!Object.hasOwn(MAPS, setup.mapId)) throw new Error('invalid-map');
  const armies = { red: copyArmy(setup.red), blue: copyArmy(setup.blue) };
  const units = [...spawnArmy('red', armies.red, 0), ...spawnArmy('blue', armies.blue, 10)];
  return {
    tick: 0,
    map: MAPS[setup.mapId],
    units,
    formationBonuses: {
      red: initFormationBonuses(armies.red),
      blue: initFormationBonuses(armies.blue),
    },
    forts: { red: { hp: FORT_HP }, blue: { hp: FORT_HP } },
    teams: {
      red: { waypoint: { ...FORTS.blue }, lastMoveOrderTick: -Infinity },
      blue: { waypoint: { ...FORTS.red }, lastMoveOrderTick: -Infinity },
    },
    armies,
    schemeUsed: {
      red: armies.red.schemes.map(() => false),
      blue: armies.blue.schemes.map(() => false),
    },
    zones: [],
    objects: [],
    objectSeq: 0,
    zoneSeq: 0,
    pendingSchemes: [],
    maneuvers: [],
    ultimateUsed: { red: false, blue: false },
    pendingVolleys: [],
    guards: { red: null, blue: null },
    firstStrike: null,
    events: [],
    result: null,
    rng: createRng(setup.seed),
  };
}

function applyOrder(battle, team, order) {
  if (order && order.kind === 'ultimate') {
    return ROLES.includes(order.role) ? applyUltimateOrder(battle, team, order) : 'bad-order';
  }
  const ok = order && (order.kind === 'move' || order.kind === 'scheme')
    && Number.isFinite(order.x) && Number.isFinite(order.y);
  if (!ok) return 'bad-order';
  // 戦場の中へ入れて、点対称な 1/256 m 格子へ丸める（赤と青の指示がぴったり鏡写しになるように）
  const p = snapPoint(battle.map, clamp(order.x, 0, battle.map.width), clamp(order.y, 0, battle.map.length));
  const o = { ...order, x: p.x, y: p.y };
  if (o.kind === 'move') return applyMoveOrder(battle.teams[team], o, battle.tick) ? 'ok' : 'cooldown';
  return applySchemeOrder(battle, team, o);
}

function lostReason(battle, team) {
  const mine = battle.units.filter((u) => u.team === team);
  const general = mine.find((u) => u.isGeneral);
  if (general && !general.alive) return 'general';
  if (battle.forts[team].hp <= 0) return 'fort';
  if (mine.every((u) => !u.alive)) return 'annihilation';
  return null;
}

function judge(battle) {
  const red = lostReason(battle, 'red');
  const blue = lostReason(battle, 'blue');
  const ticks = battle.tick + 1;
  if (red && blue) return { winner: 'draw', reason: 'mutual', ticks };
  if (red) return { winner: 'blue', reason: red, ticks };
  if (blue) return { winner: 'red', reason: blue, ticks };
  return null;
}

function judgeTimeout(battle) {
  const sum = (team) => battle.units.reduce((s, u) => (u.alive && u.team === team ? s + u.hp : s), 0);
  const r = sum('red');
  const b = sum('blue');
  const winner = r > b ? 'red' : b > r ? 'blue' : 'draw';
  return { winner, reason: 'timeout', ticks: battle.tick };
}

export function stepBattle(battle, orders) {
  const accepted = [];
  if (battle.result) return { accepted };
  const { map, units, tick } = battle;
  const dt = 1 / TICKS_PER_SEC;

  // 1. 指示
  for (const team of TEAMS) {
    for (const order of list(orders && orders[team])) {
      accepted.push({ team, order, status: applyOrder(battle, team, order) });
    }
  }

  // 一斉射撃（百発万中）は両軍の指示が出そろってから、同時に撃つ
  resolveVolleys(battle);

  // 2. 修正値（将ボーナス → 陣形ボーナス → 効果）
  recomputeModifiers(battle);

  for (const u of units) { u.prevX = u.x; u.prevY = u.y; }

  // 3. 移動（全員同時：移動前の位置から全員の移動先を出して、まとめて当てる）
  const snap = units.map((u) => ({ ...u }));
  const moved = snap.map((me, i) => {
    if (!me.alive) return null;
    const mover = { ...me };
    const detour = currentRouteTarget(units[i]);
    const guard = detour ? null : guardPoint(battle, units[i]);
    // 砦攻めの指示：移動前の位置（snap）で決める
    const assault = !detour && !guard && assaultingFort(battle, me);
    const target = !detour && !assault && me.atk > 0
      ? chooseTargetFollowing(me, snap, map, battle.zones)
      : null;
    const objects = battle.objects;
    if (detour) {
      moveToward(mover, detour, map, dt, tick, 0, objects);
    } else if (me.holdUntil > tick) {
      // 待ち伏せ中：その場で止まる（攻撃は resolveAttacks が届く相手にする）
    } else if (guard) {
      // 近衛兵：将のまわりの持ち場へ（攻撃は届く相手にする）
      moveToward(mover, guard, map, dt, tick, 0, objects);
    } else if (assault) {
      // 砦攻め：敵の砦の射程まで寄る（間に敵の柵があれば、柵の中心へ向かって壊す）
      const fort = FORTS[me.team === 'red' ? 'blue' : 'red'];
      const fence = blockingEnemyFence(objects, me, fort);
      if (fence) moveToward(mover, fence, map, dt, tick, 0, objects);
      else moveToward(mover, fort, map, dt, tick, Math.max(0, me.range * (me.rangeMul ?? 1) + FORT_RADIUS - 0.2), objects);
    } else if (target) {
      // 相手との間に敵の柵があるなら、柵の中心へ向かって（着いたら攻撃して）壊す
      const range = effectiveRange(me, target, map);
      const fence = blockingEnemyFence(objects, me, target);
      const dx = target.x - me.x;
      const dy = target.y - me.y;
      if (fence && Math.sqrt(dx * dx + dy * dy) > range) moveToward(mover, fence, map, dt, tick, 0, objects);
      else moveToward(mover, target, map, dt, tick, range * 0.9, objects);
    } else {
      // 影武者の旗が近くにあれば、そちらへ。向かう先との間に敵の柵があれば、柵の中心へ（固まらないため）
      const decoy = me.atk > 0 ? nearestEnemyDecoy(objects, me) : null; // 旗に釣られるのは戦う鬼だけ
      // 狙う相手がいない戦う鬼は、敵の砦が近ければ陣形のずれに関係なく砦の射程まで寄って攻める
      const enemy = me.team === 'red' ? 'blue' : 'red';
      const fx = FORTS[enemy].x - me.x;
      const fy = FORTS[enemy].y - me.y;
      const besiege = !decoy && me.atk > 0 && battle.forts[enemy].hp > 0
        && Math.sqrt(fx * fx + fy * fy) <= SIEGE_RADIUS;
      const goal = decoy ?? (besiege ? FORTS[enemy] : desiredPoint(me, battle.teams[me.team], battle.armies[me.team].formation, map));
      const stop = decoy ? OBJECT_RULES.decoyStopDist
        : besiege ? Math.max(0, me.range * (me.rangeMul ?? 1) + FORT_RADIUS - 0.2) : 0;
      const fence = blockingEnemyFence(objects, me, goal);
      if (fence) moveToward(mover, fence, map, dt, tick, 0, objects);
      else moveToward(mover, goal, map, dt, tick, stop, objects);
    }
    return mover;
  });
  units.forEach((u, i) => { if (moved[i]) { u.x = moved[i].x; u.y = moved[i].y; } });
  // 押し離す前にも格子へそろえる：移動の浮動小数の誤差（赤 y=1.7e-18、青 y=40 など）で、
  // 「ぴったり重なった」かどうかが赤青で分かれないように
  quantizePositions(units.filter((u) => u.alive), map);
  separate(units, map, battle.objects);
  quantizePositions(units.filter((u) => u.alive), map);
  for (const u of units) if (u.alive) trackRouteProgress(u, tick);

  // 4〜7. 攻撃・薬師・計略とゾーン（回復エリア・火）
  resolveAttacks(battle);
  resolveApothecaries(battle);
  tickSchemes(battle);

  // 8. 勝敗
  battle.result = judge(battle);

  // 9.
  battle.tick++;
  if (!battle.result && battle.tick >= TIME_LIMIT_TICKS) battle.result = judgeTimeout(battle);
  return { accepted };
}

export function runBattle(setup) {
  const battle = createBattle(setup);
  while (!battle.result) {
    const t = battle.tick;
    stepBattle(battle, {
      red: list(setup.redOrders).filter((o) => o && o.tick === t),
      blue: list(setup.blueOrders).filter((o) => o && o.tick === t),
    });
  }
  return battle.result;
}

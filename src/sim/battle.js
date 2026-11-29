// 戦闘の組み立て・1刻みの進行・勝敗・決定性。

import { FORT_HP, ROLES, TICKS_PER_SEC, TIME_LIMIT_TICKS } from './constants.js';
import { createRng } from './rng.js';
import { validateArmy } from './army.js';
import { FORTS, MAPS } from './maps.js';
import { spawnArmy } from './formations.js';
import { applyMoveOrder, currentRouteTarget, moveToward, separate, trackRouteProgress, quantizePositions, snapPoint } from './movement.js';
import { effectiveRange, resolveAttacks } from './combat.js';
import { resolveApothecaries } from './healing.js';
import { initFormationBonuses } from './formationBonuses.js';
import { recomputeModifiers } from './modifiers.js';
import { applySchemeOrder, initSchemePosts, tickSchemes } from './schemes.js';
import { applyUltimateOrder, guardPoint, resolveVolleys } from './ultimates.js';
import { blockingEnemyFence } from './objects.js';
import { applyRallyOrder, attackChoice, stanceMove } from './stances.js';
import { applyFormationSkill, resolveFormationSkills, settleDashes } from './formationSkills.js';
import { routeAround } from './navigation.js';
import { resolveAutoSkills } from './autoSkills.js';
import { placeMapObjects } from './objects.js';
import { initFormationType } from './formationTypes.js';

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
  schemes: a.schemes.map((s) => ({ id: s.id, slots: [...s.slots], at: { dx: s.at.dx, dy: s.at.dy } })),
  stances: Array.isArray(a.stances) ? [...a.stances] : Array(10).fill('auto'),
  formationType: typeof a.formationType === 'string' ? a.formationType : null,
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
  const battle = {
    tick: 0,
    map: MAPS[setup.mapId],
    units,
    formationBonuses: {
      red: initFormationBonuses(armies.red),
      blue: initFormationBonuses(armies.blue),
    },
    forts: { red: { hp: FORT_HP, maxHp: FORT_HP }, blue: { hp: FORT_HP, maxHp: FORT_HP } },
    teams: {
      red: { waypoint: { ...FORTS.blue }, lastMoveOrderTick: -Infinity, rally: null, lastRallyTick: -Infinity },
      blue: { waypoint: { ...FORTS.red }, lastMoveOrderTick: -Infinity, rally: null, lastRallyTick: -Infinity },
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
    // 橋が落ちる・門が壊れるたびに増える（道さがしの作り直し）
    navVersion: 0,
    pendingSchemes: [],
    maneuvers: [],
    ultimateUsed: { red: false, blue: false },
    pendingVolleys: [],
    // 陣形技：使った技（id → true）と、両軍の指示が出そろってから当てる技
    formationSkillUsed: { red: {}, blue: {} },
    pendingFormationSkills: [],
    guards: { red: null, blue: null },
    firstStrike: null,
    events: [],
    result: null,
    rng: createRng(setup.seed),
  };
  // 陣形の型（堅城の陣の砦の体力・鷹の目の陣の射程）
  for (const team of TEAMS) initFormationType(battle, team);
  // 戦場の物（橋・門）を置く。そのあと仕掛ける計略の場所を決め、担当を持ち場へ向かわせる
  placeMapObjects(battle);
  initSchemePosts(battle);
  return battle;
}

function applyOrder(battle, team, order) {
  if (order && order.kind === 'ultimate') {
    return ROLES.includes(order.role) ? applyUltimateOrder(battle, team, order) : 'bad-order';
  }
  if (order && order.kind === 'rally') return applyRallyOrder(battle, team, order);
  if (order && order.kind === 'formationSkill') return applyFormationSkill(battle, team, order);
  if (order && order.kind === 'scheme') {
    // 仕掛ける計略：試合前に決めた場所で発動する（指示の x, y は使わない）
    const place = Number.isInteger(order.scheme) ? battle.schemePlaces[team][order.scheme] : undefined;
    return applySchemeOrder(battle, team, { ...order, x: place?.x, y: place?.y });
  }
  const ok = order && order.kind === 'move' && Number.isFinite(order.x) && Number.isFinite(order.y);
  if (!ok) return 'bad-order';
  // 戦場の中へ入れて、点対称な 1/256 m 格子へ丸める（赤と青の指示がぴったり鏡写しになるように）
  const p = snapPoint(battle.map, clamp(order.x, 0, battle.map.width), clamp(order.y, 0, battle.map.length));
  const o = { ...order, x: p.x, y: p.y };
  return applyMoveOrder(battle.teams[team], o, battle.tick) ? 'ok' : 'cooldown';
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
  // 陣形技も同じく、両軍の分を同じ状態から決めて同時に当てる
  resolveFormationSkills(battle);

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
    const objects = battle.objects;
    // まっすぐ行けなければ回り道（navigation.js）：崖・城壁・深い川・敵の門をよける。敵の門しか道がなければ門へ
    const go = (point, stop) => {
      const way = routeAround(battle, me, point, stop);
      if (way) moveToward(mover, way, map, dt, tick, 0, objects);
      else moveToward(mover, point, map, dt, tick, stop, objects);
    };
    if (detour) {
      go(detour, 0);
    } else if (me.holdUntil > tick) {
      // 待ち伏せ中：その場で止まる（攻撃は resolveAttacks が届く相手にする）
    } else if (me.dash) {
      // 陣形技で駆ける：ふつうの移動で、足を dash.speedMul 倍にして向かう（攻撃は届く相手にする）
      mover.speedMul = (me.speedMul ?? 1) * me.dash.speedMul;
      go(me.dash, me.dash.stop);
    } else if (guard) {
      // 近衛兵：将のまわりの持ち場へ（攻撃は届く相手にする）
      go(guard, 0);
    } else {
      // 動きの優先（stances.js）で、追いかける相手か向かう先を決める。移動前の位置（snap）で決める
      const plan = stanceMove(battle, me, snap);
      if (plan.target) {
        // 相手との間に敵の柵があるなら、柵の中心へ向かって（着いたら攻撃して）壊す
        const target = plan.target;
        const range = effectiveRange(me, target, map);
        const fence = blockingEnemyFence(objects, me, target);
        const dx = target.x - me.x;
        const dy = target.y - me.y;
        if (fence && Math.sqrt(dx * dx + dy * dy) > range) moveToward(mover, fence, map, dt, tick, 0, objects);
        else go(target, range * 0.9);
      } else {
        // 向かう先との間に敵の柵があれば、柵の中心へ（固まらないため）
        const fence = blockingEnemyFence(objects, me, plan.point);
        if (fence) moveToward(mover, fence, map, dt, tick, 0, objects);
        else go(plan.point, plan.stop);
      }
    }
    return mover;
  });
  units.forEach((u, i) => { if (moved[i]) { u.x = moved[i].x; u.y = moved[i].y; } });
  // 押し離す前にも格子へそろえる：移動の浮動小数の誤差（赤 y=1.7e-18、青 y=40 など）で、
  // 「ぴったり重なった」かどうかが赤青で分かれないように
  quantizePositions(units.filter((u) => u.alive), map, battle.objects);
  separate(units, map, battle.objects);
  quantizePositions(units.filter((u) => u.alive), map, battle.objects);
  for (const u of units) if (u.alive) trackRouteProgress(u, tick);
  settleDashes(battle);

  // 4. 吹っ飛ばし技（autoSkills.js）：移動のあと、ふつうの攻撃の前。両軍の分を同じ状態から決め、
  //    ダメージ → 吹っ飛ばし → 踏みこみ → よろけ の順に同時に当てる。出した鬼はこの刻みはふつうの攻撃をしない
  const skilled = resolveAutoSkills(battle);
  // 5〜7. 攻撃・薬師・計略とゾーン（回復エリア・火）
  resolveAttacks(battle, attackChoice, skilled);
  resolveApothecaries(battle);
  tickSchemes(battle);
  // この刻みに倒れた鬼の陣形技の dash は消す（よみがえっても駆けださないように）
  for (const u of units) if (!u.alive) u.dash = null;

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

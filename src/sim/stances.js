// 動きの優先（1体ずつ）と号令。
// 優先ごとに「狙う相手」と「向かう先」を決める。全員、移動前の同じ状態（snap）から決めるので順番に左右されない。
// 決定性のため + - * / と Math.sqrt/floor/min/max/abs だけを使う。

import {
  GUARD_ALLY_RADIUS, GUARD_ALLY_RECENT_TICKS, GUARD_ALLY_WARD_RADIUS, GUARD_FORT_ANSWER_TICKS, GUARD_FORT_FRONT, GUARD_FORT_RADIUS,
  HEALER_FOLLOW_DIST,
  OBJECT_RULES, RALLY_COOLDOWN, RALLY_DURATION, RALLY_STANCES, SIEGE_ENGAGE_RADIUS, SIEGE_RADIUS, UNIT_RADIUS,
} from './constants.js';
import { FORTS, FORT_RADIUS } from './maps.js';
import { formationOffset } from './formations.js';
import { chooseTarget, chooseTargetFollowing, effectiveRange, holdingFire } from './combat.js';
import { desiredPoint, nearestPassableX, snapOffset } from './movement.js';
import { nearestEnemyDecoy } from './objects.js';
import { visibleEnemyIds } from './visibility.js';

const dist = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const enemyOf = (team) => (team === 'red' ? 'blue' : 'red');

// 'auto' の割り振り：陣形の dy の小さい順（同じ dy はスロット番号の小さい順）に並べ、後ろ半分（5体）が guardAlly、前半分が attack。
// 陣形は自軍から見た座標なので、赤と青で同じ結果になる
const autoCache = new WeakMap();
export function autoStance(formation, slot) {
  let table = autoCache.get(formation);
  if (!table) {
    const order = formation.offsets.map((_, i) => i)
      .sort((a, b) => formation.offsets[a].dy - formation.offsets[b].dy || a - b);
    table = Array(order.length);
    order.forEach((s, rank) => { table[s] = rank >= order.length / 2 ? 'attack' : 'guardAlly'; });
    autoCache.set(formation, table);
  }
  return table[slot];
}

// 号令中なら号令の優先、そうでなければ army.stances[slot]（省略は 'auto'）。'auto' は陣形で決める
export function resolveStance(unit, army, teamState, tick) {
  const rally = teamState && teamState.rally;
  if (rally && tick < rally.until) return rally.stance;
  const s = (army && army.stances && army.stances[unit.slot]) || 'auto';
  return s === 'auto' ? autoStance(army.formation, unit.slot) : s;
}

// 号令：teams[team].rally = { stance, until }。待ち時間は号令をかけた刻みから RALLY_COOLDOWN
export function applyRallyOrder(battle, team, order) {
  if (!order || !RALLY_STANCES.includes(order.stance)) return 'bad-order';
  const ts = battle.teams[team];
  if (battle.tick - (ts.lastRallyTick ?? -Infinity) < RALLY_COOLDOWN) return 'cooldown';
  ts.rally = { stance: order.stance, until: battle.tick + RALLY_DURATION };
  ts.lastRallyTick = battle.tick;
  return 'ok';
}

// 試しの battle（テスト）には armies・teams がないことがある。そのときは敵兵優先
export function stanceOf(battle, u) {
  const army = battle.armies && battle.armies[u.team];
  if (!army) return 'attack';
  return resolveStance(u, army, battle.teams && battle.teams[u.team], battle.tick);
}

// その刻みに team から見える敵の id。刻みごとに、はじめて聞かれたときに赤青の両方をいっしょに数える
// （同じ状態から数えるので、どちらの軍が先に聞いても鏡写しのまま）
const seenCache = new WeakMap();
function visibleTo(battle, team) {
  let c = seenCache.get(battle);
  if (!c || c.tick !== battle.tick) {
    c = { tick: battle.tick, red: visibleEnemyIds(battle, 'red'), blue: visibleEnemyIds(battle, 'blue') };
    seenCache.set(battle, c);
  }
  return c[team];
}

// 優先ごとの「追いかけて狙う相手」（戦う鬼だけ）。units は同じ状態（移動前なら snap）
export function stanceTarget(battle, u, units, stance) {
  if (!(u.atk > 0)) return null;
  const { map, zones } = battle;
  if (stance === 'attack') return chooseTargetFollowing(u, units, map, zones);
  const enemies = units.filter((e) => e.alive && e.team !== u.team);
  if (stance === 'siege') {
    return chooseTarget(u, enemies.filter((e) => dist(u, e) <= SIEGE_ENGAGE_RADIUS), map, zones);
  }
  if (stance === 'guardFort') {
    // 砦の近くの敵か、直近に自軍の門・砦を叩いた見えている敵（どこにいても）
    const f = FORTS[u.team];
    const seen = visibleTo(battle, u.team);
    const tick = battle.tick;
    return chooseTarget(u, enemies.filter((e) => dist(e, f) <= GUARD_FORT_RADIUS
      || (tick - e.lastSiegeHitAt <= GUARD_FORT_ANSWER_TICKS && seen.has(e.id))), map, zones, { aggro: Infinity });
  }
  // guardAlly：将か、近く（GUARD_ALLY_WARD_RADIUS 以内）で直近にダメージを受けた味方（自分も含む）の、そばの敵。
  // 追いかけるのはふつうの AGGRO_RADIUS まで（遠くの乱戦へ引っぱられて将のそばを離れないように）
  const tick = battle.tick;
  const wards = units.filter((a) => a.alive && a.team === u.team
    && (a.isGeneral || (tick - a.lastDamagedAt <= GUARD_ALLY_RECENT_TICKS && dist(u, a) <= GUARD_ALLY_WARD_RADIUS)));
  return chooseTarget(u, enemies.filter((e) => wards.some((w) => dist(w, e) <= GUARD_ALLY_RADIUS)), map, zones);
}

// 攻撃の段で使う狙い：{ fortFirst, target }。
// 砦優先は砦に届くなら砦を先に叩く。味方守り・砦守り優先は、守る相手がいなければ届く敵を叩く（追いかけはしない）
// 仕掛ける計略の持ち場（unit.post）にいる鬼は号令にも優先にも従わず、攻撃されたときだけ届く敵に反撃する
export function attackChoice(battle, u, units) {
  if (u.post) {
    if (holdingFire(battle, u)) return { fortFirst: false, target: null, idle: true };
    const inReach = units.filter((e) => e.alive && e.team !== u.team && dist(u, e) <= effectiveRange(u, e, battle.map));
    const target = chooseTarget(u, inReach, battle.map, battle.zones);
    return { fortFirst: false, target, idle: !target };
  }
  const stance = stanceOf(battle, u);
  let target = stanceTarget(battle, u, units, stance);
  // 味方守り・砦守りは、守る相手（範囲の敵）がいなければ、届く敵を叩く（追いかけない。移動は stanceMove のまま）
  if (!target && (stance === 'guardAlly' || stance === 'guardFort')) {
    const inReach = units.filter((e) => e.alive && e.team !== u.team && dist(u, e) <= effectiveRange(u, e, battle.map));
    target = chooseTarget(u, inReach, battle.map, battle.zones);
  }
  return { fortFirst: stance === 'siege', target };
}

// 戦場の中心からのずれ（rx, ry）を格子へ丸め、通れる x へ寄せた点（赤と青でずれが符号反転なら点対称）
function fromCenter(map, rx, ry, team, objects = null) {
  const cx = map.width / 2;
  const cy = map.length / 2;
  const x = cx + snapOffset(clamp(rx, -cx, cx));
  const y = cy + snapOffset(clamp(ry, -cy, cy));
  return { x: nearestPassableX(map, x, y, team, objects), y };
}

// 砦守り：自軍の砦の前（敵のほうへ GUARD_FORT_FRONT m）、横は陣形の dx だけずらす
function fortFront(battle, u) {
  const map = battle.map;
  const f = FORTS[u.team];
  const o = formationOffset(u.team, battle.armies[u.team].formation, u.slot);
  const s = u.team === 'red' ? 1 : -1;
  return fromCenter(map, (f.x - map.width / 2) + o.dx, (f.y - map.length / 2) + s * GUARD_FORT_FRONT, u.team, battle.objects);
}

// 味方守り：将のそば（陣形での将からのずれを保つ）。将自身は陣形の位置（waypoint＋ずれ）へ
function nearGeneral(battle, u, units) {
  const formation = battle.armies[u.team].formation;
  const g = units.find((x) => x.team === u.team && x.isGeneral);
  if (!g || !g.alive || g.id === u.id) return desiredPoint(u, battle.teams[u.team], formation, battle.map, battle.objects);
  const map = battle.map;
  const om = formationOffset(u.team, formation, u.slot);
  const og = formationOffset(u.team, formation, g.slot);
  return fromCenter(map, (g.x - map.width / 2) + (om.dx - og.dx), (g.y - map.length / 2) + (om.dy - og.dy), u.team, battle.objects);
}

// いちばん傷ついた味方（hp/maxHp が小さい順、同じなら id の小さいほう）。自分は除く
function mostWounded(u, units) {
  let best = null;
  for (const a of units) {
    if (!a.alive || a.team !== u.team || a.id === u.id || !(a.hp < a.maxHp)) continue;
    if (best === null || a.hp * best.maxHp < best.hp * a.maxHp || (a.hp * best.maxHp === best.hp * a.maxHp && a.id < best.id)) best = a;
  }
  return best;
}

const fortStop = (u) => Math.max(0, u.range * (u.rangeMul ?? 1) + FORT_RADIUS - 0.2);

// 移動の段で使う向かう先：{ target }（追いかける相手）か { point, stop }
// 砦守り（近接・バランス）：相手が自軍の城壁の向こうにいるなら、追って門から出ずに、門の内側
// （門の内の縁から SIEGE_ENGAGE_RADIUS m 奥、相手に近い横の位置）で待つ。門の中に立つと外の敵に囲まれ、
// 門の外の砦優先の遠距離からも撃たれるため。遠距離は射程まで寄る（門から出てもよい）。
// 城壁（自軍の門）のない戦場や、相手が城壁のこちら側にいるときは null（ふつうに追う）
function insideGateMouth(battle, me, target) {
  const own = (battle.objects ?? []).filter((o) => o.kind === 'gate' && o.team === me.team);
  if (own.length === 0) return null;
  const f = FORTS[me.team];
  let best = null;
  let bestD = Infinity;
  for (const g of own) {
    const s = f.y < g.y ? -1 : 1; // 自軍の側の向き
    if ((target.y - g.y) * s >= 0) continue; // 相手は城壁のこちら側
    const d = dist(g, target);
    if (d < bestD || (d === bestD && g.id < best.g.id)) { best = { g, s }; bestD = d; }
  }
  if (!best) return null;
  const { g, s } = best;
  const map = battle.map;
  const span = g.halfW - UNIT_RADIUS;
  const x = clamp(target.x, g.x - span, g.x + span);
  const y = g.y + s * (g.halfT + SIEGE_ENGAGE_RADIUS);
  return fromCenter(map, x - map.width / 2, y - map.length / 2, me.team, battle.objects);
}

export function stanceMove(battle, me, units) {
  const stance = stanceOf(battle, me);
  const target = stanceTarget(battle, me, units, stance);
  if (target && stance === 'guardFort' && effectiveRange(me, target, battle.map) < SIEGE_ENGAGE_RADIUS) {
    const mouth = insideGateMouth(battle, me, target);
    if (mouth) return { point: mouth, stop: 0 };
  }
  if (target) return { target };
  const { map, objects } = battle;
  const enemy = enemyOf(me.team);
  const formationPoint = () => desiredPoint(me, battle.teams[me.team], battle.armies[me.team].formation, map, objects);
  if (stance === 'siege') {
    if (me.atk > 0 && battle.forts[enemy].hp > 0) return { point: FORTS[enemy], stop: fortStop(me) };
    return { point: formationPoint(), stop: 0 };
  }
  if (stance === 'guardFort') return { point: fortFront(battle, me), stop: 0 };
  if (stance === 'guardAlly') {
    if (me.role === 'healer' && !me.isStrategist && me.potion) {
      const w = mostWounded(me, units);
      if (w) return { point: { x: w.x, y: w.y }, stop: HEALER_FOLLOW_DIST };
    }
    return { point: nearGeneral(battle, me, units), stop: 0 };
  }
  // attack：影武者の旗が近くにあれば、そちらへ（旗に釣られるのは戦う鬼だけ）。
  // 敵の砦が近ければ陣形のずれに関係なく砦の射程まで寄って攻める。それ以外は陣形の位置へ
  const decoy = me.atk > 0 ? nearestEnemyDecoy(objects, me) : null;
  if (decoy) return { point: decoy, stop: OBJECT_RULES.decoyStopDist };
  if (me.atk > 0 && battle.forts[enemy].hp > 0 && dist(me, FORTS[enemy]) <= SIEGE_RADIUS) {
    return { point: FORTS[enemy], stop: fortStop(me) };
  }
  return { point: formationPoint(), stop: 0 };
}

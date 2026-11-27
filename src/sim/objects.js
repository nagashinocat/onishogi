// 地面に置く物：罠（trap）・柵（fence）・影武者の旗（decoy）。
// 柵は x 軸に平行な長方形（x 方向の半幅 halfW、y 方向の半厚 halfT）なので、点対称にしても形が変わらない。
// 距離の計算は中心からのずれで行う（赤青で符号が反転するだけで、ぴったり同じ値になる）。

import { OBJECT_RULES } from './constants.js';
import { hurtUnit } from './combat.js';
import { addEffect } from './modifiers.js';
import { addZone } from './zones.js';

const dist = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

export function placeObject(battle, obj) {
  if (!battle.objects) battle.objects = [];
  battle.objectSeq = (battle.objectSeq ?? 0) + 1;
  const o = { ...obj, id: battle.objectSeq };
  battle.objects.push(o);
  battle.events.push({ tick: battle.tick, type: 'object', action: 'place', kind: o.kind, team: o.team, id: o.id, x: o.x, y: o.y });
  return o;
}

export const fenceContains = (f, x, y) => Math.abs(x - f.x) <= f.halfW && Math.abs(y - f.y) <= f.halfT;

// (fromX, fromY) から (x, y) へ入ろうとして、柵に止められるか。いま中にいる柵は数えない（出るのは自由）
export function fenceBlocks(objects, x, y, fromX, fromY) {
  for (const f of objects) {
    if (f.kind === 'fence' && fenceContains(f, x, y) && !fenceContains(f, fromX, fromY)) return true;
  }
  return false;
}

// 通れない場所か（柵の中）。from を渡すと、from がいる柵は数えない
export function objectBlocks(battle, x, y, fromX = NaN, fromY = NaN) {
  return fenceBlocks(battle.objects ?? [], x, y, fromX, fromY);
}

// 点から柵の長方形までの距離
export function distanceToFence(f, x, y) {
  const dx = Math.max(Math.abs(x - f.x) - f.halfW, 0);
  const dy = Math.max(Math.abs(y - f.y) - f.halfT, 0);
  return Math.sqrt(dx * dx + dy * dy);
}

// 線分 a→b が柵の長方形と交わるか（柵の中心からのずれで計算する）
function segmentHitsFence(f, ax, ay, bx, by) {
  let tmin = 0;
  let tmax = 1;
  const axes = [[ax - f.x, bx - f.x, f.halfW], [ay - f.y, by - f.y, f.halfT]];
  for (const [a, b, h] of axes) {
    const d = b - a;
    if (d === 0) {
      if (a < -h || a > h) return false;
      continue;
    }
    let t1 = (-h - a) / d;
    let t2 = (h - a) / d;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return true;
}

const nearest = (list, key) => {
  let best = null;
  let bestD = Infinity;
  for (const o of list) {
    const d = key(o);
    if (d < bestD) { best = o; bestD = d; } // 同じ近さなら先に置いたほう
  }
  return best;
};

// unit から goal へのまっすぐな道をふさぐ敵の柵のうち、いちばん近いもの（unit がいる柵は除く）
export function blockingEnemyFence(objects, unit, goal) {
  return nearest(
    objects.filter((f) => f.kind === 'fence' && f.team !== unit.team && !fenceContains(f, unit.x, unit.y)
      && segmentHitsFence(f, unit.x, unit.y, goal.x, goal.y)),
    (f) => distanceToFence(f, unit.x, unit.y),
  );
}

// 攻撃できる距離（射程 + 0.5 m）にある敵の柵のうち、いちばん近いもの
export function fenceInReach(objects, unit) {
  const reach = unit.range * (unit.rangeMul ?? 1) + OBJECT_RULES.fenceReachExtra;
  return nearest(
    objects.filter((f) => f.kind === 'fence' && f.team !== unit.team && distanceToFence(f, unit.x, unit.y) <= reach),
    (f) => distanceToFence(f, unit.x, unit.y),
  );
}

// 範囲内の敵の旗のうち、いちばん近いもの
export function nearestEnemyDecoy(objects, unit) {
  return nearest(
    objects.filter((d) => d.kind === 'decoy' && d.team !== unit.team && dist(unit, d) <= d.radius),
    (d) => dist(unit, d),
  );
}

// 1刻みの処理（攻撃・計略のあと）。罠の発動も柵の破壊も、先に全員分の当たりを（いまの状態で）出してからまとめて当てる。
export function tickObjects(battle) {
  const objs = battle.objects;
  if (!objs || objs.length === 0) return;
  const { tick, units, events } = battle;
  const enemiesOf = (team) => units.filter((u) => u.alive && u.team !== team);

  const traps = [];
  const broken = [];
  for (const o of objs) {
    if (o.kind === 'trap') {
      const enemies = enemiesOf(o.team);
      if (enemies.some((u) => dist(u, o) <= o.radius)) {
        traps.push({ o, victims: enemies.filter((u) => dist(u, o) <= o.effectRadius) });
      }
    } else if (o.kind === 'fence' && o.hp <= 0) {
      broken.push({ o, victims: o.explode ? enemiesOf(o.team).filter((u) => dist(u, o) <= o.explode.radius) : [] });
    }
  }

  for (const { o, victims } of traps) {
    events.push({ tick, type: 'object', action: 'trigger', kind: 'trap', team: o.team, id: o.id, x: o.x, y: o.y });
    for (const u of victims) {
      if (!u.alive) continue;
      hurtUnit(battle, u, o.damage * u.takenMul);
      if (u.alive) addEffect(u, 'root', 1, tick + o.rootTicks, o.source);
    }
    if (o.poison) {
      addZone(battle, {
        kind: 'poison', team: o.team, x: o.x, y: o.y, radius: o.effectRadius,
        untilTick: tick + o.poison.durationTicks, dps: o.poison.dps, source: o.source,
      });
    }
  }
  for (const { o, victims } of broken) {
    events.push({ tick, type: 'object', action: 'destroy', kind: 'fence', team: o.team, id: o.id, x: o.x, y: o.y });
    for (const u of victims) if (u.alive) hurtUnit(battle, u, o.explode.damage * u.takenMul);
  }

  const gone = new Set([...traps, ...broken].map((g) => g.o));
  battle.objects = objs.filter((o) => !gone.has(o) && (o.kind !== 'decoy' || o.untilTick > tick));
}

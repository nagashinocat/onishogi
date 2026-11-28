// 陣形技：成り立っている陣形ボーナスごとに、1試合に1回ずつ使える技。
// 指示の段では受け付けて（担当を決めて）積むだけ。両軍の指示が出そろってから resolveFormationSkills で、
// 全員の狙い・効果を同じ（使う前の）状態から決め、まとめて当てる（赤青どちらが先でも同じになるように）。
// 駆ける技は unit.dash を置くだけで、動くのは battle.js のふつうの移動（全員同時・格子に丸める・ぶつかりも同じ）。
// 向き（前・横）は自軍から見た向きで決め、青は反転する。決定性のため + - * / と Math.sqrt/min/max/abs だけを使う。

import { deepFreeze, FORMATION_SKILLS as C, TIME_LIMIT_TICKS } from './constants.js';
import { FORTS, FORT_RADIUS } from './maps.js';
import { ANCHOR_FORWARD } from './formations.js';
import { isActive } from './formationBonuses.js';
import { applyUnitHits, chooseTarget, damage, effectiveRange } from './combat.js';
import { addEffect } from './modifiers.js';
import { knockback, nearestPassableX, snapOffset, snapPoint } from './movement.js';
import { visibleEnemyIds } from './visibility.js';
import { returnToPost } from './schemes.js';

export const FORMATION_SKILL_NAMES = deepFreeze({
  tatemusou: 'シールドバッシュ', phalanx: '亀甲の構え', twoman: '連携攻撃', yarabusuma: '突撃',
  yumishu: '一斉射', teppeki: '守護の薬', ittoppa: '突進', yuugeki: '回りこみ',
  'preset:gyorin': 'くさび突撃', 'preset:kakuyoku': '包みこみ', 'preset:engetsu': '大将の一喝', 'preset:hoshi': '一番乗り',
  'preset:houen': '円陣', 'preset:gankou': '斜め撃ち', 'preset:chouda': '蛇行', 'preset:kouyaku': '連環',
});

const SRC = (id) => `skill:${id}`;
const enemyOf = (team) => (team === 'red' ? 'blue' : 'red');
const forward = (team) => (team === 'red' ? 1 : -1);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};
const byId = (a, b) => a.id - b.id;
const mineOf = (battle, team) => battle.units.filter((u) => u.team === team).sort(byId);
const enemiesOf = (battle, team) => battle.units.filter((u) => u.team !== team && u.alive).sort(byId);
// 加われる鬼：生きていて、仕掛ける計略の持ち場（post）で待っていない（待ち伏せが知られないように）
const joinable = (u) => u && u.alive && !u.post;
const offsetOf = (battle, u) => battle.armies[u.team].formation.offsets[u.slot];

// 成り立っているボーナス（同じ id のもの全部）の slot の鬼
const slotUnits = (battle, team, fbs, pick = (fb) => fb.slots) => {
  const slots = new Set(fbs.flatMap(pick));
  return mineOf(battle, team).filter((u) => slots.has(u.slot) && joinable(u));
};
const allUnits = (who = () => true) => (battle, team) => mineOf(battle, team).filter((u) => joinable(u) && who(u));

// 駆ける先：前へ d m（格子へ丸める）
// 通れない場所（崖・城壁・深い川・敵の門）なら、同じ y の通れる x へ寄せる
const forwardPoint = (battle, u, d) => {
  const map = battle.map;
  const p = snapPoint(map, u.x, clamp(u.y + forward(u.team) * d, 0, map.length));
  return { x: nearestPassableX(map, p.x, p.y, u.team, battle.objects), y: p.y };
};

// 鬼たちの中心：戦場の中心からのずれの平均を格子へ丸めた点（青は赤のちょうど点対称）
export function centerOf(map, units) {
  const cx = map.width / 2;
  const cy = map.length / 2;
  let sx = 0;
  let sy = 0;
  for (const u of units) { sx += u.x - cx; sy += u.y - cy; }
  return { x: cx + snapOffset(sx / units.length), y: cy + snapOffset(sy / units.length) };
}

// 敵の陣の横：自軍から見た向き s（-1 左、+1 右）の側の端から gap m 外、y は見えている敵の平均。
// 見えている敵＝その軍から見える敵（visibleEnemyIds：森・煙・隠れを考える）。見えていなければ、敵の砦の前（陣の中心）の側の端寄り
function flankPoint(battle, team, s, gap) {
  const map = battle.map;
  const cx = map.width / 2;
  const cy = map.length / 2;
  const w = team === 'red' ? s : -s;
  const visible = visibleEnemyIds(battle, team);
  const seen = enemiesOf(battle, team).filter((e) => visible.has(e.id));
  let rx;
  let ry;
  if (seen.length === 0) {
    rx = w * (cx - gap);
    ry = (FORTS[enemyOf(team)].y - cy) - forward(team) * ANCHOR_FORWARD;
  } else {
    let edge = w > 0 ? -Infinity : Infinity;
    let sum = 0;
    for (const e of seen) {
      edge = w > 0 ? Math.max(edge, e.x - cx) : Math.min(edge, e.x - cx);
      sum += e.y - cy;
    }
    rx = edge + w * gap;
    ry = sum / seen.length;
  }
  const x = cx + snapOffset(clamp(rx, -cx, cx));
  const y = cy + snapOffset(clamp(ry, -cy, cy));
  return { x: nearestPassableX(map, x, y, team, battle.objects), y };
}

const dash = (battle, u, p, stop, speedMul, ticks) => ({ unit: u, x: p.x, y: p.y, stop, speedMul, untilTick: battle.tick + ticks });
const timed = (kinds, durationTicks) => (battle, team, units, out) => {
  for (const u of units) for (const [kind, value] of kinds) out.buffs.push([u, kind, value, battle.tick + durationTicks]);
};
const fortStop = (u) => Math.max(0, u.range * (u.rangeMul ?? 1) + FORT_RADIUS - 0.2);
// 陣形の上の先頭（dy の大きい順、同じなら slot の小さい順）。軍師は戦わないので除く
const fighters = (units) => units.filter((u) => !u.isStrategist);

// who(battle, team, fbs) → 加わる鬼（id 昇順）。plan(battle, team, units, out) → out に効果を積む（まだ当てない）
const SKILLS = {
  tatemusou: {
    // 前列のバランス。軍師は戦わないので加えない
    who: (battle, team, fbs) => fighters(slotUnits(battle, team, fbs)),
    plan(battle, team, units, out) {
      const c = C.tatemusou;
      const d = forward(team);
      // 敵ごとに、正面にいるいちばん近い盾（同じなら id の小さいほう）からの1発
      for (const e of enemiesOf(battle, team)) {
        let best = null;
        let bestD = Infinity;
        for (const s of units) {
          const f = (e.y - s.y) * d;
          const l = Math.abs(e.x - s.x);
          if (f < 0 || f > c.reach || l > c.halfWidth) continue;
          const dd = f * f + l * l;
          if (dd < bestD || (dd === bestD && s.id < best.id)) { best = s; bestD = dd; }
        }
        if (!best) continue;
        // 押し出しなので、盾の firstHit（連携攻撃など）は使わない・消さない
        out.hits.push({ from: best, to: e, amount: c.damage * e.takenMul, keepFirstHit: true });
        out.debuffs.push([e, 'root', 1, battle.tick + c.rootTicks]);
        out.knocks.push({ unit: e, dir: d, dist: c.knockbackDist });
      }
      for (const s of units) out.dashes.push(dash(battle, s, forwardPoint(battle, s, c.thrustDist), 0, c.dashSpeedMul, c.dashTicks));
    },
  },
  phalanx: {
    who: (battle, team, fbs) => slotUnits(battle, team, fbs),
    plan: timed([['rangedTaken', C.phalanx.rangedTaken], ['root', 1]], C.phalanx.durationTicks),
  },
  twoman: {
    who: (battle, team, fbs) => slotUnits(battle, team, fbs),
    plan: (battle, team, units, out) => {
      for (const u of units) out.buffs.push([u, 'firstHit', C.twoman.firstHitMul, TIME_LIMIT_TICKS]);
    },
  },
  yarabusuma: {
    who: (battle, team, fbs) => slotUnits(battle, team, fbs),
    plan(battle, team, units, out) {
      const c = C.yarabusuma;
      for (const u of units) {
        out.buffs.push([u, 'firstHit', c.firstHitMul, TIME_LIMIT_TICKS]);
        out.dashes.push(dash(battle, u, forwardPoint(battle, u, c.dashDist), 0, c.dashSpeedMul, c.dashTicks));
      }
    },
  },
  yumishu: {
    who: (battle, team, fbs) => slotUnits(battle, team, fbs),
    plan(battle, team, units, out) {
      const enemies = enemiesOf(battle, team);
      for (const s of units) {
        if (!(s.atk > 0)) continue;
        const inRange = enemies.filter((e) => dist(s, e) <= effectiveRange(s, e, battle.map));
        const to = chooseTarget(s, inRange, battle.map, battle.zones);
        if (to) out.hits.push({ from: s, to, amount: damage(s, to, battle.map) * C.yumishu.volleyMul });
      }
    },
  },
  teppeki: {
    // 加わるのは薬師（slots[0]）だけ
    who: (battle, team, fbs) => slotUnits(battle, team, fbs, (fb) => [fb.slots[0]]),
    plan(battle, team, units, out) {
      const c = C.teppeki;
      for (const a of mineOf(battle, team)) {
        if (!a.alive || a.noHeal || !(a.hp < a.maxHp) || !units.some((h) => dist(h, a) <= c.radius)) continue;
        out.heals.push({ unit: a, amount: c.heal * (a.healMul ?? 1) });
      }
    },
  },
  ittoppa: {
    who: (battle, team, fbs) => slotUnits(battle, team, fbs),
    plan: timed([['speed', C.ittoppa.speed], ['taken', C.ittoppa.taken]], C.ittoppa.durationTicks),
  },
  yuugeki: {
    who: (battle, team, fbs) => slotUnits(battle, team, fbs),
    plan(battle, team, units, out) {
      const c = C.yuugeki;
      for (const u of units) {
        const s = offsetOf(battle, u).dx < 0 ? -1 : 1;
        out.dashes.push(dash(battle, u, flankPoint(battle, team, s, c.flankGap), 0, c.dashSpeedMul, c.dashTicks));
      }
    },
  },
  'preset:gyorin': {
    who: allUnits(),
    plan: timed([['speed', C['preset:gyorin'].speed], ['atk', C['preset:gyorin'].atk]], C['preset:gyorin'].durationTicks),
  },
  'preset:kakuyoku': {
    // 両端：陣形の dx がいちばん小さい鬼といちばん大きい鬼（同じなら slot の小さいほう）
    who(battle, team) {
      const us = fighters(allUnits()(battle, team));
      if (us.length === 0) return [];
      const dx = (u) => offsetOf(battle, u).dx;
      const left = us.reduce((a, u) => (dx(u) < dx(a) || (dx(u) === dx(a) && u.slot < a.slot) ? u : a));
      const right = us.reduce((a, u) => (dx(u) > dx(a) || (dx(u) === dx(a) && u.slot < a.slot) ? u : a));
      return left === right ? [left] : [left, right].sort(byId);
    },
    plan(battle, team, units, out) {
      const c = C['preset:kakuyoku'];
      const dx = (u) => offsetOf(battle, u).dx;
      const isLeft = (u, o) => dx(u) < dx(o) || (dx(u) === dx(o) && u.slot < o.slot);
      units.forEach((u) => {
        // 2体なら左右（dx の小さいほうが左）。1体だけなら dx の符号で
        const o = units.find((v) => v !== u);
        const s = o ? (isLeft(u, o) ? -1 : 1) : (dx(u) < 0 ? -1 : 1);
        out.dashes.push(dash(battle, u, flankPoint(battle, team, s, c.flankGap), 0, c.dashSpeedMul, c.dashTicks));
      });
    },
  },
  'preset:engetsu': {
    // 中心は陣形の中心（加わる鬼＝生きていて持ち場にいない鬼の平均）。将を中心にすると、足止めの輪で将が分かってしまう
    who: allUnits(),
    plan(battle, team, units, out) {
      const c = C['preset:engetsu'];
      const center = centerOf(battle.map, units);
      for (const e of enemiesOf(battle, team)) {
        if (dist(center, e) <= c.radius) out.debuffs.push([e, 'root', 1, battle.tick + c.rootTicks]);
      }
    },
  },
  'preset:hoshi': {
    who(battle, team) {
      const us = fighters(allUnits()(battle, team));
      if (us.length === 0) return [];
      const dy = (u) => offsetOf(battle, u).dy;
      return [us.reduce((a, u) => (dy(u) > dy(a) || (dy(u) === dy(a) && u.slot < a.slot) ? u : a))];
    },
    plan(battle, team, units, out) {
      const c = C['preset:hoshi'];
      const f = FORTS[enemyOf(team)];
      for (const u of units) out.dashes.push(dash(battle, u, { x: f.x, y: f.y }, fortStop(u), c.dashSpeedMul, c.dashTicks));
    },
  },
  'preset:houen': {
    who: allUnits(),
    plan: timed([['taken', C['preset:houen'].taken]], C['preset:houen'].durationTicks),
  },
  'preset:gankou': {
    who: allUnits((u) => u.role === 'ranged' && !u.isStrategist),
    plan: timed([['range', C['preset:gankou'].range]], C['preset:gankou'].durationTicks),
  },
  'preset:chouda': {
    who: allUnits(),
    plan: timed([['speed', C['preset:chouda'].speed]], C['preset:chouda'].durationTicks),
  },
  'preset:kouyaku': {
    who: allUnits(),
    plan: timed([['heal', C['preset:kouyaku'].heal]], C['preset:kouyaku'].durationTicks),
  },
};

// いま使えるか：{ status: 'ok' | 'used' | 'not-active', units }（id は知っている技であること）
function check(battle, team, id) {
  const used = battle.formationSkillUsed?.[team] ?? {};
  if (used[id]) return { status: 'used', units: [] };
  const mine = mineOf(battle, team);
  const active = (battle.formationBonuses?.[team] ?? []).filter((fb) => fb.id === id && isActive(fb, mine));
  if (active.length === 0) return { status: 'not-active', units: [] };
  const units = SKILLS[id].who(battle, team, active);
  return units.length === 0 ? { status: 'not-active', units } : { status: 'ok', units };
}

// 画面用：自軍の陣形ボーナスの技の一覧 [{ skill, name, status: 'ready' | 'used' | 'not-active' }]（陣形ボーナスの順、同じ id は1つ）
export function formationSkillStatus(battle, team) {
  const ids = [...new Set((battle.formationBonuses?.[team] ?? []).map((fb) => fb.id))].filter((id) => Object.hasOwn(SKILLS, id));
  return ids.map((id) => {
    const { status } = check(battle, team, id);
    return { skill: id, name: FORMATION_SKILL_NAMES[id], status: status === 'ok' ? 'ready' : status };
  });
}

// 指示 { kind: 'formationSkill', skill } → 'ok' | 'not-active' | 'used' | 'bad-order'
export function applyFormationSkill(battle, team, order) {
  const id = order && order.skill;
  if (typeof id !== 'string' || !Object.hasOwn(SKILLS, id)) return 'bad-order';
  const { status, units } = check(battle, team, id);
  if (status !== 'ok') return status;
  battle.formationSkillUsed ??= { red: {}, blue: {} };
  battle.formationSkillUsed[team][id] = true;
  battle.pendingFormationSkills ??= [];
  battle.pendingFormationSkills.push({ team, skill: id, unitIds: units.map((u) => u.id) });
  // 鬼の id は載せない（守られた鬼・偃月の中心が将のことがあるので）
  battle.events.push({ tick: battle.tick, type: 'formation-skill', team, skill: id });
  return 'ok';
}

// 積まれた陣形技を、使う前の同じ状態から全部決めて、まとめて当てる：
// ダメージ（同時）→ 自軍への効果 → 敵への効果と吹き飛ばし → 回復 → 駆ける先。
// 自軍への効果を先に全部、敵への効果をあとに全部付けるので、どの鬼でも効果の並びが赤青で同じになる
export function resolveFormationSkills(battle) {
  const queued = battle.pendingFormationSkills ?? [];
  if (queued.length === 0) return;
  battle.pendingFormationSkills = [];
  const plans = queued.map((q) => {
    const out = { skill: q.skill, hits: [], buffs: [], debuffs: [], knocks: [], heals: [], dashes: [] };
    const units = battle.units.filter((u) => q.unitIds.includes(u.id) && u.alive).sort(byId);
    if (units.length > 0) SKILLS[q.skill].plan(battle, q.team, units, out);
    return out;
  });
  applyUnitHits(battle, plans.flatMap((p) => p.hits));
  for (const p of plans) for (const [u, kind, value, until] of p.buffs) if (u.alive) addEffect(u, kind, value, until, SRC(p.skill));
  for (const p of plans) {
    for (const [u, kind, value, until] of p.debuffs) if (u.alive) addEffect(u, kind, value, until, SRC(p.skill));
    // 前へ（自軍から見た向き）吹き飛ばす。壁・柵の手前で止まり、格子へ丸める
    for (const k of p.knocks) if (k.unit.alive) knockback(k.unit, k.unit.x, k.unit.y - k.dir, k.dist, battle.map, battle.objects);
    // 持ち場の鬼は、仕掛けた場所へ歩いて戻る
    for (const k of p.knocks) returnToPost(battle, k.unit);
  }
  for (const p of plans) for (const h of p.heals) if (h.unit.alive) h.unit.hp = Math.min(h.unit.maxHp, h.unit.hp + h.amount);
  for (const p of plans) {
    for (const d of p.dashes) {
      if (d.unit.alive) d.unit.dash = { x: d.x, y: d.y, stop: d.stop, speedMul: d.speedMul, untilTick: d.untilTick };
    }
  }
}

// 移動のあとに呼ぶ：着いた（stop＋dashArriveDist 以内）・時間切れ・倒れた鬼の dash を外す
export function settleDashes(battle) {
  for (const u of battle.units) {
    const d = u.dash;
    if (!d) continue;
    if (!u.alive || battle.tick + 1 >= d.untilTick || dist(u, d) <= d.stop + C.dashArriveDist) u.dash = null;
  }
}

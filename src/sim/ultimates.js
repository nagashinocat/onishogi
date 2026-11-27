// 編成の必殺技：同じ役職が5体以上の編成で、戦闘中に1回だけ使える。
// 決定性のため + - * / と Math.sqrt/floor/min/max だけを使う（円は表の値で置く）。

import { AGGRO_RADIUS, ROLES, TERRAIN_RULES, ULTIMATE_RULES as R } from './constants.js';
import { FORTS, terrainAt } from './maps.js';
import { ANCHOR_FORWARD } from './formations.js';
import { applyKill, canSee, damage } from './combat.js';
import { addEffect } from './modifiers.js';
import { snapOffset } from './movement.js';

// 役職 → 必殺技。number は ULTIMATE_RULES から
export const ULTIMATES = Object.freeze({
  melee: Object.freeze({ id: 'berserker', name: 'バーサーカー' }),
  balance: Object.freeze({ id: 'konoe', name: '近衛兵' }),
  ranged: Object.freeze({ id: 'hyappatsu', name: '百発万中' }),
  healer: Object.freeze({ id: 'tenshi', name: '戦場の天使' }),
});

// 軍（armies[team]）の必殺技の役職。将・軍師を除いて5体以上いる役職。2つあれば ROLES の順で先
export function ultimateRole(army) {
  for (const role of ROLES) {
    let n = 0;
    army.slots.forEach((r, i) => { if (r === role && i !== army.general && i !== army.strategist) n++; });
    if (n >= R.minCount) return role;
  }
  return null;
}

// 生きている、その役職の鬼（軍師は戦わないので除く。将は含む）
const fighters = (battle, team, role) => battle.units
  .filter((x) => x.team === team && x.alive && x.role === role && !x.isStrategist)
  .sort((a, b) => a.id - b.id);

// 円周上の点（単位円を n 等分、角度0から反時計回り）。三角関数を使わないため表で持つ
const RING = [
  null,
  [[1, 0]],
  [[1, 0], [-1, 0]],
  [[1, 0], [-0.5, 0.866025404], [-0.5, -0.866025404]],
  [[1, 0], [0, 1], [-1, 0], [0, -1]],
  [[1, 0], [0.309016994, 0.951056516], [-0.809016994, 0.587785252], [-0.809016994, -0.587785252], [0.309016994, -0.951056516]],
  [[1, 0], [0.5, 0.866025404], [-0.5, 0.866025404], [-1, 0], [-0.5, -0.866025404], [0.5, -0.866025404]],
  [[1, 0], [0.623489802, 0.781831482], [-0.222520934, 0.974927912], [-0.900968868, 0.433883739], [-0.900968868, -0.433883739], [-0.222520934, -0.974927912], [0.623489802, -0.781831482]],
  [[1, 0], [0.707106781, 0.707106781], [0, 1], [-0.707106781, 0.707106781], [-1, 0], [-0.707106781, -0.707106781], [0, -1], [0.707106781, -0.707106781]],
  [[1, 0], [0.766044443, 0.64278761], [0.173648178, 0.984807753], [-0.5, 0.866025404], [-0.939692621, 0.342020143], [-0.939692621, -0.342020143], [-0.5, -0.866025404], [0.173648178, -0.984807753], [0.766044443, -0.64278761]],
  [[1, 0], [0.809016994, 0.587785252], [0.309016994, 0.951056516], [-0.309016994, 0.951056516], [-0.809016994, 0.587785252], [-1, 0], [-0.809016994, -0.587785252], [-0.309016994, -0.951056516], [0.309016994, -0.951056516], [0.809016994, -0.587785252]],
];

// 戦場の中心からのずれ（rx, ry）を 1/256 m の格子へ丸めた点。赤と青でずれが符号反転なら、点もちょうど点対称
const fromCenter = (map, rx, ry) => ({
  x: map.width / 2 + snapOffset(rx),
  y: map.length / 2 + snapOffset(ry),
});

// 近衛兵：将のまわりの円上の、この鬼の持ち場。効いていない・将が倒れている・近衛でないなら null
export function guardPoint(battle, unit) {
  const g = battle.guards && battle.guards[unit.team];
  if (!g || battle.tick >= g.untilTick || !unit.alive || unit.role !== 'balance' || unit.isGeneral || unit.isStrategist) return null;
  const general = battle.units.find((x) => x.team === unit.team && x.isGeneral);
  if (!general || !general.alive) return null;
  const guards = fighters(battle, unit.team, 'balance').filter((x) => !x.isGeneral).sort((a, b) => a.slot - b.slot);
  const k = guards.indexOf(unit);
  if (k < 0 || guards.length > RING.length - 1) return null;
  const [cx, cy] = RING[guards.length][k];
  // 赤の向きで円を決め、青は符号反転（点対称）
  const sign = unit.team === 'red' ? 1 : -1;
  const map = battle.map;
  const p = fromCenter(map,
    (general.x - map.width / 2) + sign * cx * R.konoe.ringRadius,
    (general.y - map.length / 2) + sign * cy * R.konoe.ringRadius);
  return terrainAt(map, p.x, p.y).passable ? p : { x: general.x, y: general.y };
}

// 百発万中：射程×1.5、煙と森を無視した最寄りの相手（同じ近さなら id が小さい）
function volleyTarget(unit, enemies, map) {
  let range = unit.range * (unit.rangeMul ?? 1) * R.hyappatsu.rangeMul;
  if (terrainAt(map, unit.x, unit.y).high) range *= TERRAIN_RULES.highRangeMul;
  range = Math.max(AGGRO_RADIUS, range);
  let best = null;
  let bestD = Infinity;
  for (const e of enemies) {
    const dx = unit.x - e.x;
    const dy = unit.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > range || (e.hiddenRadius != null && d > e.hiddenRadius)) continue;
    if (d < bestD || (d === bestD && e.id < best.id)) { best = e; bestD = d; }
  }
  return best;
}

const SOURCE = (id) => `ultimate:${id}`;

const HANDLERS = {
  melee(battle, team) {
    const c = R.berserker;
    const until = battle.tick + c.durationTicks;
    for (const m of fighters(battle, team, 'melee')) {
      addEffect(m, 'atk', c.atk, until, SOURCE('berserker'));
      addEffect(m, 'speed', c.speed, until, SOURCE('berserker'));
      addEffect(m, 'taken', c.taken, until, SOURCE('berserker'));
    }
    return 'ok';
  },
  balance(battle, team) {
    const until = battle.tick + R.konoe.durationTicks;
    for (const m of fighters(battle, team, 'balance')) addEffect(m, 'taken', R.konoe.taken, until, SOURCE('konoe'));
    battle.guards ??= { red: null, blue: null };
    battle.guards[team] = { untilTick: until };
    return 'ok';
  },
  // 一斉射撃：全員の狙いを先に決めてからまとめて当てる。撃破は通常の攻撃と同じ決まり（いちばん大きい一撃の持ち主、同じなら id が小さいほう）
  ranged(battle, team) {
    const { tick, map, events } = battle;
    const c = R.hyappatsu;
    const enemies = battle.units.filter((x) => x.team !== team && x.alive);
    const shots = []; // { from, to, amount }
    for (const s of fighters(battle, team, 'ranged')) {
      if (!(s.atk > 0)) continue;
      const to = volleyTarget(s, enemies, map);
      if (to) shots.push({ from: s, to, amount: damage(s, to) * c.volleyMul });
    }
    const dealt = new Map(); // to.id -> Map(from.id -> amount)
    for (const sh of shots) {
      events.push({ tick, type: 'attack', from: sh.from.id, to: sh.to.id, amount: sh.amount });
      if (!dealt.has(sh.to.id)) dealt.set(sh.to.id, new Map());
      dealt.get(sh.to.id).set(sh.from.id, sh.amount);
    }
    const killed = [];
    for (const t of enemies) {
      const m = dealt.get(t.id);
      if (!m) continue;
      let total = 0; let killerId = -1; let best = -Infinity;
      for (const [fromId, amount] of m) {
        total += amount;
        if (amount > best || (amount === best && fromId < killerId)) { best = amount; killerId = fromId; }
      }
      t.hp -= total;
      if (t.hp <= 0) {
        t.hp = 0; t.alive = false; t.diedAt = tick;
        killed.push({ t, killer: battle.units.find((x) => x.id === killerId) });
      }
    }
    for (const { t, killer } of killed) {
      events.push({ tick, type: 'kill', from: killer.id, to: t.id });
      applyKill(killer);
    }
    const until = tick + c.durationTicks;
    for (const s of fighters(battle, team, 'ranged')) addEffect(s, 'atk', c.atk, until, SOURCE('hyappatsu'));
    return 'ok';
  },
  healer(battle, team) {
    const dead = battle.units.filter((x) => x.team === team && !x.alive && !x.isGeneral && x.diedAt !== null);
    if (dead.length === 0) return 'no-target';
    const t = dead.reduce((a, x) => (x.diedAt > a.diedAt || (x.diedAt === a.diedAt && x.id < a.id) ? x : a));
    const map = battle.map;
    const healers = fighters(battle, team, 'healer');
    let sx = 0; let sy = 0;
    for (const h of healers) { sx += h.x - map.width / 2; sy += h.y - map.length / 2; }
    let p = fromCenter(map, sx / healers.length, sy / healers.length);
    if (!terrainAt(map, p.x, p.y).passable) {
      p = team === 'red'
        ? { x: FORTS.red.x, y: FORTS.red.y + ANCHOR_FORWARD }
        : { x: map.width - FORTS.red.x, y: map.length - (FORTS.red.y + ANCHOR_FORWARD) };
    }
    t.alive = true;
    t.hp = t.maxHp * R.tenshi.hpRatio;
    t.x = p.x; t.y = p.y; t.prevX = p.x; t.prevY = p.y;
    t.effects = []; t.route = []; t.busyUntil = 0; t.attackReadyAt = battle.tick;
    return 'ok';
  },
};

// 'ok' | 'not-eligible' | 'wrong-role' | 'used' | 'not-enough-alive' | 'no-target'
export function applyUltimateOrder(battle, team, order) {
  battle.ultimateUsed ??= { red: false, blue: false };
  const role = ultimateRole(battle.armies[team]);
  if (role === null) return 'not-eligible';
  if (order.role !== role) return 'wrong-role';
  if (battle.ultimateUsed[team]) return 'used';
  if (fighters(battle, team, role).filter((x) => !x.isGeneral).length < R.minCount) return 'not-enough-alive';
  const status = HANDLERS[role](battle, team);
  if (status !== 'ok') return status;
  battle.ultimateUsed[team] = true;
  battle.events.push({ tick: battle.tick, type: 'ultimate', team, id: ULTIMATES[role].id });
  return 'ok';
}

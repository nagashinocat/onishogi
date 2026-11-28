// 編成の必殺技：同じ役職が5体以上の編成で、戦闘中に1回だけ使える。
// 決定性のため + - * / と Math.sqrt/floor/min/max だけを使う（円は表の値で置く）。

import { ROLES, ULTIMATE_RULES as R } from './constants.js';
import { FORTS, passableFor } from './maps.js';
import { ANCHOR_FORWARD } from './formations.js';
import { applyUnitHits, chooseTarget, damage } from './combat.js';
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

// 必殺技に加わる鬼：仕掛ける計略の持ち場で待っている鬼（unit.post）は、離れるまで加わらない（待ち伏せが知られないように）
const joiners = (battle, team, role) => fighters(battle, team, role).filter((x) => !x.post);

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
  const guards = joiners(battle, unit.team, 'balance').filter((x) => !x.isGeneral).sort((a, b) => a.slot - b.slot);
  const k = guards.indexOf(unit);
  if (k < 0 || guards.length > RING.length - 1) return null;
  const [cx, cy] = RING[guards.length][k];
  // 赤の向きで円を決め、青は符号反転（点対称）
  const sign = unit.team === 'red' ? 1 : -1;
  const map = battle.map;
  const p = fromCenter(map,
    (general.x - map.width / 2) + sign * cx * R.konoe.ringRadius,
    (general.y - map.length / 2) + sign * cy * R.konoe.ringRadius);
  return passableFor(map, battle.objects, p.x, p.y, unit.team) ? p : { x: general.x, y: general.y };
}

// 百発万中の狙い：射程×1.5、煙と森を無視
const VOLLEY_OPTS = { rangeMul: R.hyappatsu.rangeMul, ignoreSmoke: true, ignoreForest: true };

// 命令で積まれた一斉射撃（battle.pendingVolleys）を、両軍の指示が出そろったあとにまとめて撃つ。
// 全員の狙いと威力を同じ（撃つ前の）状態から決め、通常の攻撃と同じ決まりで同時に当てる（攻撃の間隔は進めない）
export function resolveVolleys(battle) {
  const queued = battle.pendingVolleys ?? [];
  if (queued.length === 0) return;
  battle.pendingVolleys = [];
  const hits = [];
  for (const team of ['red', 'blue']) {
    if (!queued.includes(team)) continue;
    const enemies = battle.units.filter((x) => x.team !== team && x.alive);
    for (const s of joiners(battle, team, 'ranged')) {
      if (!(s.atk > 0)) continue;
      const to = chooseTarget(s, enemies, battle.map, [], VOLLEY_OPTS);
      if (to) hits.push({ from: s, to, amount: damage(s, to, battle.map) * R.hyappatsu.volleyMul });
    }
  }
  applyUnitHits(battle, hits);
}

const SOURCE = (id) => `ultimate:${id}`;

const HANDLERS = {
  melee(battle, team) {
    const c = R.berserker;
    const until = battle.tick + c.durationTicks;
    for (const m of joiners(battle, team, 'melee')) {
      addEffect(m, 'atk', c.atk, until, SOURCE('berserker'));
      addEffect(m, 'speed', c.speed, until, SOURCE('berserker'));
      addEffect(m, 'taken', c.taken, until, SOURCE('berserker'));
    }
    return 'ok';
  },
  balance(battle, team) {
    const until = battle.tick + R.konoe.durationTicks;
    for (const m of joiners(battle, team, 'balance')) addEffect(m, 'taken', R.konoe.taken, until, SOURCE('konoe'));
    battle.guards ??= { red: null, blue: null };
    battle.guards[team] = { untilTick: until };
    return 'ok';
  },
  // 一斉射撃は積むだけ。撃つのは両軍の指示が済んだあとの resolveVolleys
  ranged(battle, team) {
    battle.pendingVolleys ??= [];
    battle.pendingVolleys.push(team);
    const until = battle.tick + R.hyappatsu.durationTicks;
    for (const s of joiners(battle, team, 'ranged')) addEffect(s, 'atk', R.hyappatsu.atk, until, SOURCE('hyappatsu'));
    return 'ok';
  },
  healer(battle, team) {
    // 将と軍師はよみがえらせない（軍師が討たれたら、それ以降は計略が使えない）
    const dead = battle.units.filter((x) => x.team === team && !x.alive && !x.isGeneral && !x.isStrategist && x.diedAt !== null);
    if (dead.length === 0) return 'no-target';
    const t = dead.reduce((a, x) => (x.diedAt > a.diedAt || (x.diedAt === a.diedAt && x.id < a.id) ? x : a));
    const map = battle.map;
    const healers = joiners(battle, team, 'healer');
    let sx = 0; let sy = 0;
    for (const h of healers) { sx += h.x - map.width / 2; sy += h.y - map.length / 2; }
    // 加われる薬師がいない（みな持ち場で待っている）ときも、砦の前によみがえる
    let p = healers.length > 0 ? fromCenter(map, sx / healers.length, sy / healers.length) : null;
    if (!p || !passableFor(map, battle.objects, p.x, p.y, team)) {
      p = team === 'red'
        ? { x: FORTS.red.x, y: FORTS.red.y + ANCHOR_FORWARD }
        : { x: map.width - FORTS.red.x, y: map.length - (FORTS.red.y + ANCHOR_FORWARD) };
    }
    t.alive = true;
    t.hp = t.maxHp * R.tenshi.hpRatio;
    t.x = p.x; t.y = p.y; t.prevX = p.x; t.prevY = p.y;
    t.effects = []; t.route = []; t.routeProg = null; t.holdUntil = 0; t.post = null; t.busyUntil = 0; t.attackReadyAt = battle.tick;
    t.hiddenRadius = null; t.firstHitMul = 1;
    // 倒れる前の動きの計略（奇襲・伏兵）は続けない
    battle.maneuvers = (battle.maneuvers ?? []).filter((m) => m.unitId !== t.id);
    return { revived: t.id, x: t.x, y: t.y };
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
  // 処理は 'ok'・失敗の理由（文字列）・出来事に足す項目（オブジェクト、成功）のどれかを返す
  const status = HANDLERS[role](battle, team);
  if (typeof status === 'string' && status !== 'ok') return status;
  battle.ultimateUsed[team] = true;
  battle.events.push({ tick: battle.tick, type: 'ultimate', team, id: ULTIMATES[role].id, ...(typeof status === 'object' ? status : {}) });
  return 'ok';
}

// 狙う相手の選び方・攻撃・相性・成長。

import { AGGRO_RADIUS, COUNTER, COUNTER_MUL, COUNTERED_MUL, GROWTH, OBJECT_RULES, SCHEME_POST, TERRAIN_RULES } from './constants.js';
import { FORTS, FORT_RADIUS, terrainAt } from './maps.js';
import { blockingEnemyFence, distanceToFence, fenceInReach, gateInReach, quantiseHp } from './objects.js';

const dist = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

// 遠距離だけ地形の影響を受ける
// opts（必殺技用）：rangeMul は射程に掛ける倍率、ignoreForest は森の影響を無視する
export function effectiveRange(unit, target, map, opts = {}) {
  const base = unit.range * (unit.rangeMul ?? 1) * (opts.rangeMul ?? 1);
  if (unit.role !== 'ranged') return base;
  let r = base;
  if (terrainAt(map, unit.x, unit.y).high) r *= TERRAIN_RULES.highRangeMul;
  if (!opts.ignoreForest && (terrainAt(map, unit.x, unit.y).forest || terrainAt(map, target.x, target.y).forest)) r *= TERRAIN_RULES.forestRangeMul;
  return r;
}

// 茂みの中の鬼は TERRAIN_RULES.bushSightRange より遠くから見えない（ignoreForest でも消えない。射程は縮まない）
export function canSee(unit, target, map, ignoreForest = false) {
  if (target.hiddenRadius != null && dist(unit, target) > target.hiddenRadius) return false;
  const t = terrainAt(map, target.x, target.y);
  if (t.bush && dist(unit, target) > TERRAIN_RULES.bushSightRange) return false;
  if (!ignoreForest && t.forest) return dist(unit, target) <= TERRAIN_RULES.forestSightRange;
  return true;
}

const inSmoke = (zones, p) => zones.some((z) => {
  if (z.kind !== 'smoke') return false;
  const dx = p.x - z.x;
  const dy = p.y - z.y;
  return Math.sqrt(dx * dx + dy * dy) <= z.radius;
});

// zones を渡すと煙を考える：攻撃する側か相手が煙の中にいると、遠距離は相手を狙えない
// opts = { rangeMul, ignoreSmoke, ignoreForest }：必殺技（百発万中）用。ふだんは渡さない
// opts.aggro：追いかける距離（既定 AGGRO_RADIUS）。動きの優先で、狙える敵をあらかじめ絞ったときに使う
export function chooseTarget(unit, enemies, map, zones = [], opts = {}) {
  const shooterSmoked = !opts.ignoreSmoke && unit.role === 'ranged' && inSmoke(zones, unit);
  let best = null;
  let bestD = Infinity;
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = dist(unit, e);
    if (d > Math.max(opts.aggro ?? AGGRO_RADIUS, effectiveRange(unit, e, map, opts))) continue;
    if (!canSee(unit, e, map, opts.ignoreForest)) continue;
    if (unit.role === 'ranged' && !opts.ignoreSmoke && (shooterSmoked || inSmoke(zones, e))) continue;
    if (d < bestD || (d === bestD && e.id < best.id)) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

// ツーマンセルの2体目（followId を持つ）は、相方が狙っている相手が自分にも見えて射程内ならそれを狙う。全員同じ位置から決めるので順番に左右されない
export function chooseTargetFollowing(unit, allUnits, map, zones = []) {
  const enemies = allUnits.filter((e) => e.alive && e.team !== unit.team);
  const own = chooseTarget(unit, enemies, map, zones);
  if (unit.followId == null) return own;
  const partner = allUnits.find((p) => p.id === unit.followId);
  if (!partner || !partner.alive || !(partner.atk > 0)) return own;
  const theirs = chooseTarget(partner, enemies, map, zones);
  if (!theirs) return own;
  // 自分から見えて（煙・森も同じ決まり）、自分の射程に入っているときだけ追う
  if (!chooseTarget(unit, [theirs], map, zones) || dist(unit, theirs) > effectiveRange(unit, theirs, map)) return own;
  return theirs;
}

// 敵の砦に攻撃が届くか（砦の中心までの距離が 射程＋砦の半径 以内）
export function fortInReach(u, team) {
  return dist(u, FORTS[team]) <= u.range * (u.rangeMul ?? 1) + FORT_RADIUS;
}

// 高いところ（高台・坂）から低いところへの攻撃の倍率。近接とバランスだけ（遠距離は高台の射程 highRangeMul だけで、重ねない）
export function downhillMul(map, attacker, target) {
  if (!map || (attacker.role !== 'melee' && attacker.role !== 'balance')) return 1;
  return terrainAt(map, attacker.x, attacker.y).high && !terrainAt(map, target.x, target.y).high ? TERRAIN_RULES.downhillMeleeMul : 1;
}

// map を渡すと、高いところから低いところへの倍率も掛ける
export function damage(attacker, target, map = null) {
  let mul = 1;
  if (COUNTER[attacker.role] === target.role) mul = COUNTER_MUL;
  else if (COUNTER[target.role] === attacker.role) mul = COUNTERED_MUL;
  let amount = attacker.atk * attacker.atkMul * mul * target.takenMul * (attacker.firstHitMul ?? 1);
  if (attacker.role === 'ranged') amount *= target.rangedTakenMul ?? 1;
  return amount * downhillMul(map, attacker, target);
}

// 計略・ゾーンなど、攻撃以外のダメージ。倒れたら kill（from は null）
export function hurtUnit(battle, u, amount) {
  u.hp -= amount;
  if (amount > 0) u.lastDamagedAt = battle.tick;
  if (u.hp <= 0) {
    u.hp = 0;
    u.alive = false;
    u.diedAt = battle.tick;
    battle.events.push({ tick: battle.tick, type: 'kill', from: null, to: u.id });
  }
}

export function applyKill(killer) {
  if (killer.kills >= GROWTH.maxKills) return;
  killer.kills += 1;
  killer.atk = killer.baseAtk * (1 + GROWTH.perKill * killer.kills);
  const newMax = killer.baseMaxHp * (1 + GROWTH.perKill * killer.kills);
  killer.hp += newMax - killer.maxHp;
  killer.maxHp = newMax;
  killer.scale = 1 + GROWTH.scalePerKill * killer.kills;
}

// 仕掛ける計略の持ち場にいる鬼（unit.post）は、攻撃されてから SCHEME_POST.provokeTicks 刻みのあいだしか戦わない
export const holdingFire = (battle, u) => !!u.post && !(battle.tick - u.lastDamagedAt <= SCHEME_POST.provokeTicks);

// 既定の狙い（敵兵優先）。battle.js は動きの優先（stances.js の attackChoice）を渡す
const defaultChoice = (battle, u, units) => ({ fortFirst: false, target: chooseTargetFollowing(u, units, battle.map, battle.zones) });

// choose(battle, u, units) -> { fortFirst, target }：fortFirst なら砦に届くとき砦を先に叩く
// skip：この刻みは攻撃しない鬼の id（吹っ飛ばし技を出した鬼。autoSkills.js）
export function resolveAttacks(battle, choose = defaultChoice, skip = null) {
  const { tick, map, events } = battle;
  const units = battle.units.slice().sort((a, b) => a.id - b.id);
  const hits = []; // { from, to: Unit }
  const fortHits = []; // { from, team, amount }
  const fenceHits = []; // { from, fence, amount }（敵の門も）
  const objects = battle.objects ?? [];
  const reachable = (u, f) => distanceToFence(f, u.x, u.y) <= u.range * (u.rangeMul ?? 1) + OBJECT_RULES.fenceReachExtra;

  for (const u of units) {
    if (!u.alive || !(u.atk > 0) || u.busyUntil > tick || u.attackReadyAt > tick) continue;
    if (skip && skip.has(u.id)) continue;
    const enemyTeam = u.team === 'red' ? 'blue' : 'red';
    const { fortFirst, target, idle } = choose(battle, u, units);
    // 持ち場で待っている鬼など：この刻みは何も叩かない（砦・柵も）
    if (idle) continue;
    // 砦優先：砦に届くなら、近くに敵の鬼がいても砦を叩く
    if (fortFirst && battle.forts[enemyTeam].hp > 0 && fortInReach(u, enemyTeam)) {
      fortHits.push({ from: u, team: enemyTeam, amount: u.atk * u.atkMul });
      continue;
    }
    if (target) {
      if (dist(u, target) <= effectiveRange(u, target, map)) hits.push({ from: u, to: target });
      else {
        // 相手との間を敵の柵がふさいでいて届かないなら、柵を壊す。でなければ届く敵の門を叩く（門の向こうの相手）
        const f = blockingEnemyFence(objects, u, target);
        const g = f && reachable(u, f) ? f : gateInReach(objects, u);
        if (g) fenceHits.push({ from: u, fence: g, amount: u.atk * u.atkMul });
      }
      continue;
    }
    const fence = fenceInReach(objects, u);
    if (fence) {
      fenceHits.push({ from: u, fence, amount: u.atk * u.atkMul });
      continue;
    }
    if (battle.forts[enemyTeam].hp > 0 && fortInReach(u, enemyTeam)) {
      fortHits.push({ from: u, team: enemyTeam, amount: u.atk * u.atkMul });
      continue;
    }
    // 砦に届かず、敵の門に届くなら門を叩く（砦優先の鬼は、門を壊してから砦へ）
    const gate = gateInReach(objects, u);
    if (gate) fenceHits.push({ from: u, fence: gate, amount: u.atk * u.atkMul });
  }

  // 先に全員分のダメージを出してから、まとめて当てる
  const attackers = new Set();
  for (const f of fortHits) {
    events.push({ tick, type: 'attack', from: f.from.id, to: `fort:${f.team}`, amount: f.amount });
    battle.forts[f.team].hp -= f.amount;
    attackers.add(f.from);
  }
  for (const f of fenceHits) {
    events.push({ tick, type: 'attack', from: f.from.id, to: `object:${f.fence.id}`, amount: f.amount });
    attackers.add(f.from);
  }
  for (const f of fenceHits) { f.fence.hp -= f.amount; quantiseHp(f.fence); } // 門の体力は 1/256 きざみ（柵はそのまま）
  for (const h of hits) attackers.add(h.from);
  for (const a of attackers) {
    a.attackReadyAt = tick + Math.floor(a.attackTicks / (a.attackRateMul ?? 1));
    a.lastDamageDealtAt = tick;
  }
  applyUnitHits(battle, hits);
}

// 鬼への攻撃をまとめて当てる（hits = [{ from, to, amount?, keepFirstHit? }]）。先に全員分のダメージを出してから同時に当て、
// 撃破は与えた一撃がいちばん大きい鬼（同じなら id が小さいほう）の手柄。firstHit の消費・最後に当てた刻み・一番槍もここで扱う。
// 攻撃の間隔（attackReadyAt）は触らない（通常攻撃は呼び出し側が進める）。
export function applyUnitHits(battle, hits) {
  const { tick, events } = battle;
  const units = battle.units.slice().sort((a, b) => a.id - b.id);
  const dealt = new Map(); // target.id -> Map(from.id -> amount)
  for (const h of hits) {
    const amount = h.amount ?? damage(h.from, h.to, battle.map);
    events.push({ tick, type: 'attack', from: h.from.id, to: h.to.id, amount });
    if (!dealt.has(h.to.id)) dealt.set(h.to.id, new Map());
    dealt.get(h.to.id).set(h.from.id, amount);
    h.from.lastDamageDealtAt = tick;
  }
  // 試合で最初にユニットへ当てたのが誰か。同じ刻みに赤と青の両方が当てたら、誰のものでもない（tie）
  if (!battle.firstStrike && hits.length > 0) {
    const reds = hits.filter((h) => h.from.team === 'red');
    const blues = hits.filter((h) => h.from.team === 'blue');
    if (reds.length > 0 && blues.length > 0) battle.firstStrike = { tie: true };
    else {
      const side = reds.length > 0 ? reds : blues;
      // 同じ軍で同時なら、将がいればその将、いなければ id が小さい鬼
      const first = side.find((h) => h.from.isGeneral) ?? side.reduce((a, h) => (h.from.id < a.from.id ? h : a));
      battle.firstStrike = { team: first.from.team, unitId: first.from.id, tick };
    }
  }
  // 最初の一撃を当てたら firstHit は消える（keepFirstHit の当たり＝陣形技のシールドバッシュの押し出しは、一撃に数えない）
  for (const h of hits) {
    if (h.keepFirstHit) continue;
    if (h.from.effects) h.from.effects = h.from.effects.filter((e) => e.kind !== 'firstHit');
    h.from.firstHitMul = 1;
  }

  const byId = new Map(units.map((u) => [u.id, u]));
  const killed = [];
  for (const t of units) {
    const m = dealt.get(t.id);
    if (!m) continue;
    let total = 0;
    let killerId = -1;
    let best = -Infinity;
    for (const [fromId, amount] of m) {
      total += amount;
      if (amount > best || (amount === best && fromId < killerId)) {
        best = amount;
        killerId = fromId;
      }
    }
    t.hp -= total;
    if (total > 0) t.lastDamagedAt = tick;
    // 敵の鬼からの一撃を受けた刻み（盾押しのきっかけ。autoSkills.js）
    if (total > 0 && [...m.keys()].some((fromId) => byId.get(fromId)?.team !== t.team)) t.lastEnemyHitAt = tick;
    if (t.hp <= 0) {
      t.hp = 0;
      t.alive = false;
      t.diedAt = tick;
      killed.push({ t, killer: byId.get(killerId) });
    }
  }
  for (const { t, killer } of killed) {
    events.push({ tick, type: 'kill', from: killer.id, to: t.id });
    applyKill(killer);
  }
}

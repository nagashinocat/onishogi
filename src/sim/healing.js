// 薬師（ヒーラー役職）の薬：回復エリア・毒ゾーン・火薬（回復の継続は zones.js の tickZones）。
// 全員の行動を先に決めてから、まとめて当てる（赤青どちらが先でも結果が変わらないように）。

import { POTIONS } from './constants.js';
import { addZone } from './zones.js';
import { canSee, chooseTarget, holdingFire, hurtUnit } from './combat.js';

const dist = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

function planHeal(battle, healer) {
  const P = POTIONS.heal;
  let best = null;
  for (const u of battle.units) {
    if (!u.alive || u.team !== healer.team || u.hp >= u.maxHp) continue;
    if (dist(healer, u) > P.castRange) continue;
    // hp/maxHp の小さい順（割り算なしで比べる）。同じなら id の小さいほう（units は id 昇順）
    if (best === null || u.hp * best.maxHp < best.hp * u.maxHp) best = u;
  }
  return best && { kind: 'heal', x: best.x, y: best.y };
}

function planPoison(battle, healer) {
  const P = POTIONS.poison;
  const enemies = battle.units.filter((e) => e.alive && e.team !== healer.team);
  let best = null;
  let bestCount = 0;
  for (const c of enemies) {
    if (dist(healer, c) > P.castRange || !canSee(healer, c, battle.map)) continue;
    let count = 0;
    for (const e of enemies) if (dist(c, e) <= P.radius) count++;
    // 同じ数なら id の小さい敵（enemies は id 昇順なので、厳密に大きいときだけ入れ替える）
    if (count > bestCount) {
      best = c;
      bestCount = count;
    }
  }
  return best && { kind: 'poison', x: best.x, y: best.y };
}

function planBomb(battle, healer) {
  const enemies = battle.units.filter((e) => e.alive && e.team !== healer.team);
  const target = chooseTarget(healer, enemies, battle.map, battle.zones);
  if (!target || dist(healer, target) > POTIONS.bomb.castRange) return null;
  return { kind: 'bomb', x: target.x, y: target.y };
}

const PLANNERS = { heal: planHeal, poison: planPoison, bomb: planBomb };

export function resolveApothecaries(battle) {
  const { tick, units } = battle;
  const plans = [];
  for (const healer of units) {
    if (!healer.alive || healer.role !== 'healer' || healer.isStrategist || !healer.potion) continue;
    if (healer.busyUntil > tick || tick < healer.attackReadyAt) continue;
    // 仕掛ける計略の持ち場で待っている薬師は、攻撃されるまで薬を使わない（場所が知られないように）
    if (holdingFire(battle, healer)) continue;
    const plan = PLANNERS[healer.potion](battle, healer);
    if (plan) plans.push({ healer, plan });
  }

  const blasts = [];
  for (const { healer, plan } of plans) {
    const P = POTIONS[plan.kind];
    healer.attackReadyAt = tick + P.cooldownTicks;
    if (plan.kind === 'heal') {
      addZone(battle, {
        kind: 'heal', team: healer.team, x: plan.x, y: plan.y, radius: P.radius, untilTick: tick + P.durationTicks, source: 'healer',
      });
      battle.events.push({ tick, type: 'heal-zone', from: healer.id, x: plan.x, y: plan.y });
    } else if (plan.kind === 'poison') {
      addZone(battle, {
        kind: 'poison', team: healer.team, x: plan.x, y: plan.y, radius: P.radius, untilTick: tick + P.durationTicks, dps: P.dps, source: 'poison',
      });
      battle.events.push({ tick, type: 'potion', from: healer.id, potion: 'poison', x: plan.x, y: plan.y });
    } else {
      blasts.push({ healer, x: plan.x, y: plan.y });
      battle.events.push({ tick, type: 'potion', from: healer.id, potion: 'bomb', x: plan.x, y: plan.y });
    }
  }

  // 爆発は全部決めた後でまとめて当てる（死んだ薬師の爆発も、同じ刻みなら出る）
  const dealt = new Map(); // unit -> 合計ダメージ
  for (const b of blasts) {
    for (const e of units) {
      if (!e.alive || e.team === b.healer.team || dist(b, e) > POTIONS.bomb.radius) continue;
      dealt.set(e, (dealt.get(e) ?? 0) + POTIONS.bomb.damage * e.takenMul);
    }
  }
  for (const [e, amount] of dealt) hurtUnit(battle, e, amount);
}

export const resolveHealers = resolveApothecaries;

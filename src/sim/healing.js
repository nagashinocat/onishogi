// ヒーラーの薬エリア。置く（resolveHealers）と、中の味方を回復する（tickHealZones）。

import { HEAL, TICKS_PER_SEC } from './constants.js';

const dist = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

export function resolveHealers(battle) {
  const { tick, units } = battle;
  for (const healer of units) {
    if (!healer.alive || healer.role !== 'healer' || healer.isStrategist) continue;
    if (healer.busyUntil > tick || tick < healer.attackReadyAt) continue;
    let best = null;
    for (const u of units) {
      if (!u.alive || u.team !== healer.team || u.hp >= u.maxHp) continue;
      if (dist(healer, u) > HEAL.castRange) continue;
      // hp/maxHp の小さい順（割り算なしで比べる）。同じなら id の小さいほう（units は id 昇順）
      if (best === null || u.hp * best.maxHp < best.hp * u.maxHp) best = u;
    }
    if (best === null) continue;
    battle.healZones.push({ team: healer.team, x: best.x, y: best.y, untilTick: tick + HEAL.durationTicks });
    battle.events.push({ tick, type: 'heal-zone', from: healer.id, x: best.x, y: best.y });
    healer.attackReadyAt = tick + HEAL.cooldownTicks;
  }
}

export function tickHealZones(battle) {
  const { tick, units } = battle;
  const amount = HEAL.perSec / TICKS_PER_SEC;
  for (const zone of battle.healZones) {
    for (const u of units) {
      if (!u.alive || u.team !== zone.team) continue;
      if (dist(u, zone) > HEAL.radius) continue;
      u.hp = Math.min(u.maxHp, u.hp + amount);
    }
  }
  battle.healZones = battle.healZones.filter((z) => z.untilTick > tick);
}

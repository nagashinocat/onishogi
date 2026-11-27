// ヒーラーの薬エリアを置く（回復は zones.js の tickZones）。

import { HEAL } from './constants.js';
import { addZone } from './zones.js';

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
    addZone(battle, {
      kind: 'heal', team: healer.team, x: best.x, y: best.y, radius: HEAL.radius, untilTick: tick + HEAL.durationTicks, source: 'healer',
    });
    battle.events.push({ tick, type: 'heal-zone', from: healer.id, x: best.x, y: best.y });
    healer.attackReadyAt = tick + HEAL.cooldownTicks;
  }
}

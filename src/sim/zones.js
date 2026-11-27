// ゾーン（回復エリア・火・毒・煙）。kind: 'heal' | 'fire' | 'poison' | 'smoke'。

import { HEAL, POISON_NOHEAL_TICKS, TICKS_PER_SEC } from './constants.js';
import { hurtUnit } from './combat.js';
import { addEffect } from './modifiers.js';

// ゾーンには id（1, 2, …）を付ける。描画がスナップショットをまたいで同じゾーンを見分けるため
export function addZone(battle, zone) {
  battle.zoneSeq = (battle.zoneSeq ?? 0) + 1;
  const z = { ...zone, id: battle.zoneSeq };
  battle.zones.push(z);
  return z;
}

const within = (u, z) => {
  const dx = u.x - z.x;
  const dy = u.y - z.y;
  return Math.sqrt(dx * dx + dy * dy) <= z.radius;
};

export function inZone(battle, kind, x, y, teamFilter) {
  return battle.zones.some((z) => z.kind === kind && (!teamFilter || z.team === teamFilter) && within({ x, y }, z));
}

export function tickZones(battle) {
  const { tick, units } = battle;
  // 回復 → 継続ダメージの順（計画1と同じ）
  for (const z of battle.zones) {
    if (z.kind !== 'heal') continue;
    const amount = HEAL.perSec / TICKS_PER_SEC;
    for (const u of units) {
      if (!u.alive || u.team !== z.team || u.noHeal || !within(u, z)) continue;
      u.hp = Math.min(u.maxHp, u.hp + amount * (u.healMul ?? 1));
    }
  }
  for (const z of battle.zones) {
    if (z.kind !== 'fire' && z.kind !== 'poison') continue;
    for (const u of units) {
      if (!u.alive || u.team === z.team || !within(u, z)) continue;
      hurtUnit(battle, u, ((z.dps ?? 0) / TICKS_PER_SEC) * u.takenMul);
      if (z.kind === 'poison' && u.alive) addEffect(u, 'noHeal', 1, tick + POISON_NOHEAL_TICKS, z.source);
    }
  }
  battle.zones = battle.zones.filter((z) => z.untilTick > tick);
}

// 計略のデータ表と振る舞い。

import { deepFreeze } from './constants.js';
import { hurtUnit } from './combat.js';
import { addEffect } from './modifiers.js';
import { terrainAt, distanceToWall } from './maps.js';
import { addZone, tickZones } from './zones.js';

// req の鍵：melee/balance/ranged（役職）、heal/poison/bomb（その薬の薬師）、any（どの役職でも）
// maps: 使える戦場（なければどこでも）。地形ボーナスの倍率もこの表に置く
export const SCHEMES = deepFreeze({
  kakei: {
    id: 'kakei', name: '火計', req: { ranged: 3 }, castTicks: 60, radius: 4, durationTicks: 100, dps: 8,
    forestRadiusMul: 1.5,
  },
  rakuseki: {
    id: 'rakuseki', name: '落石', req: { melee: 2 }, castTicks: 60, radius: 3, damage: 60, slowTicks: 60,
    highRadiusMul: 1.5, wallRadiusMul: 1.5, wallNearDist: 3,
  },
});

// 地形で強くなった半径（倍率のうち大きいほう）
function boostedRadius(battle, def, x, y) {
  const t = terrainAt(battle.map, x, y);
  let mul = 1;
  if (t.forest && def.forestRadiusMul) mul = Math.max(mul, def.forestRadiusMul);
  if (t.high && def.highRadiusMul) mul = Math.max(mul, def.highRadiusMul);
  if (def.wallRadiusMul && distanceToWall(battle.map, x, y) <= def.wallNearDist) mul = Math.max(mul, def.wallRadiusMul);
  return def.radius * mul;
}

// 計略の登録表。新しい計略は SCHEMES に行を足し、ここに onCast / onFire を足す。
//   onCast(battle, team, order, casters, def): 受け付けた瞬間（共通の処理のあと）
//   onFire(battle, pending, def): 詠唱が終わって発動する瞬間
export const SCHEME_HANDLERS = {
  kakei: {
    onCast() {},
    onFire(battle, p, def) {
      addZone(battle, {
        kind: 'fire', team: p.team, x: p.x, y: p.y, radius: boostedRadius(battle, def, p.x, p.y),
        untilTick: battle.tick + def.durationTicks, dps: def.dps, source: 'kakei',
      });
    },
  },
  rakuseki: {
    onCast() {},
    onFire(battle, p, def) {
      const radius = boostedRadius(battle, def, p.x, p.y);
      for (const u of battle.units) {
        if (!u.alive || u.team === p.team || !inRadius(u, p.x, p.y, radius)) continue;
        addEffect(u, 'speed', 0.5, battle.tick + def.slowTicks, 'rakuseki');
        hurtUnit(battle, u, def.damage * u.takenMul);
      }
    },
  },
};

const findUnit = (battle, team, slot) => battle.units.find((u) => u.team === team && u.slot === slot);

// defs は試験用に差し替えられる（ふだんは SCHEMES）
export function applySchemeOrder(battle, team, order, defs = SCHEMES) {
  const army = battle.armies[team];
  const entry = Number.isInteger(order.scheme) ? army.schemes[order.scheme] : undefined;
  if (!entry) return 'bad-index';
  if (battle.schemeUsed[team][order.scheme]) return 'used';
  const def = defs[entry.id];
  if (def.maps && !def.maps.includes(battle.map.id)) return 'wrong-map';
  const strategist = army.strategist === null ? undefined : findUnit(battle, team, army.strategist);
  if (!strategist || !strategist.alive) return 'no-strategist';
  const casters = entry.slots.map((s) => findUnit(battle, team, s));
  if (casters.some((u) => !u || !u.alive)) return 'unit-lost';
  battle.schemeUsed[team][order.scheme] = true;
  for (const u of casters) u.busyUntil = battle.tick + def.castTicks;
  battle.pendingSchemes.push({
    team, scheme: order.scheme, id: entry.id, x: order.x, y: order.y, fireTick: battle.tick + def.castTicks,
  });
  battle.events.push({ tick: battle.tick, type: 'scheme-cast', team, id: entry.id, x: order.x, y: order.y });
  SCHEME_HANDLERS[entry.id]?.onCast(battle, team, order, casters, def);
  return 'ok';
}

const inRadius = (u, x, y, r) => {
  const dx = u.x - x;
  const dy = u.y - y;
  return Math.sqrt(dx * dx + dy * dy) <= r;
};

export function tickSchemes(battle) {
  const tick = battle.tick;
  const rest = [];
  for (const p of battle.pendingSchemes) {
    if (p.fireTick > tick) { rest.push(p); continue; }
    const def = SCHEMES[p.id];
    battle.events.push({ tick, type: 'scheme', team: p.team, id: p.id, x: p.x, y: p.y });
    SCHEME_HANDLERS[p.id].onFire(battle, p, def);
  }
  battle.pendingSchemes = rest;
  tickZones(battle);
}

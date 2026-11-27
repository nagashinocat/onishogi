// 計略のデータ表と振る舞い。

import { deepFreeze } from './constants.js';
import { hurtUnit } from './combat.js';
import { addEffect } from './modifiers.js';
import { knockback } from './movement.js';
import { terrainAt, distanceToWall } from './maps.js';
import { addZone, tickZones } from './zones.js';
import { placeObject, tickObjects } from './objects.js';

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
  bakudan: {
    id: 'bakudan', name: '爆弾投擲', req: { ranged: 2, bomb: 1 }, castTicks: 40, radius: 3, damage: 40, knockbackDist: 3,
  },
  enmaku: {
    id: 'enmaku', name: '煙幕', req: { heal: 2 }, castTicks: 40, radius: 4, durationTicks: 160,
  },
  dokuen: {
    id: 'dokuen', name: '毒煙', req: { heal: 2, poison: 1 }, castTicks: 40, radius: 4, durationTicks: 160, dps: 4,
  },
  mahi: {
    id: 'mahi', name: '麻痺毒散布', req: { ranged: 2, poison: 1 }, castTicks: 40, radius: 3.5, rootTicks: 80, durationTicks: 80, dps: 4,
  },
  toki: {
    id: 'toki', name: '鬨の声', req: { balance: 1, heal: 1 }, castTicks: 20, atkMul: 1.3, durationTicks: 200,
  },
  // 地面に置く計略。罠は triggerRadius に敵が入ると、effectRadius の敵に damage と rootTicks。柵は halfW/halfT/hp。
  otoshiana: {
    id: 'otoshiana', name: '落とし穴', req: { balance: 2 }, castTicks: 60,
    triggerRadius: 1.5, effectRadius: 2, damage: 20, rootTicks: 100,
  },
  dokuana: {
    id: 'dokuana', name: '毒落とし穴', req: { balance: 2, poison: 1 }, castTicks: 60,
    triggerRadius: 1.5, effectRadius: 2, damage: 20, rootTicks: 100, poisonDps: 4, poisonTicks: 160,
  },
  sakamogi: {
    id: 'sakamogi', name: '逆茂木', req: { balance: 3 }, castTicks: 60, halfW: 3, halfT: 0.3, hp: 150,
  },
  hazeru: {
    id: 'hazeru', name: '爆ぜる柵', req: { balance: 3, bomb: 1 }, castTicks: 60, halfW: 3, halfT: 0.3, hp: 150,
    explodeRadius: 3, explodeDamage: 40,
  },
  kagemusha: {
    id: 'kagemusha', name: '影武者', req: { any: 1 }, castTicks: 60, durationTicks: 300, chaseRadius: 10,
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
  bakudan: {
    onCast() {},
    onFire(battle, p, def) {
      // 先に当たる敵を全員決め、移動前の位置でまとめてダメージ → 生き残りを吹き飛ばす
      const hit = battle.units.filter((u) => u.alive && u.team !== p.team && inRadius(u, p.x, p.y, def.radius));
      for (const u of hit) hurtUnit(battle, u, def.damage * u.takenMul);
      for (const u of hit) if (u.alive) knockback(u, p.x, p.y, def.knockbackDist, battle.map, battle.objects);
    },
  },
  enmaku: {
    onCast() {},
    onFire(battle, p, def) { addSmoke(battle, p, def, 'enmaku'); },
  },
  dokuen: {
    onCast() {},
    onFire(battle, p, def) {
      addSmoke(battle, p, def, 'dokuen');
      addZone(battle, {
        kind: 'poison', team: p.team, x: p.x, y: p.y, radius: def.radius,
        untilTick: battle.tick + def.durationTicks, dps: def.dps, source: 'dokuen',
      });
    },
  },
  mahi: {
    onCast() {},
    onFire(battle, p, def) {
      for (const u of battle.units) {
        if (!u.alive || u.team === p.team || !inRadius(u, p.x, p.y, def.radius)) continue;
        addEffect(u, 'root', 1, battle.tick + def.rootTicks, 'mahi');
      }
      addZone(battle, {
        kind: 'poison', team: p.team, x: p.x, y: p.y, radius: def.radius,
        untilTick: battle.tick + def.durationTicks, dps: def.dps, source: 'mahi',
      });
    },
  },
  toki: {
    onCast() {},
    onFire(battle, p, def) {
      for (const u of battle.units) {
        if (u.alive && u.team === p.team) addEffect(u, 'atk', def.atkMul, battle.tick + def.durationTicks, 'toki');
      }
    },
  },
  otoshiana: {
    onCast() {},
    onFire(battle, p, def) { placeTrap(battle, p, def, 'otoshiana'); },
  },
  dokuana: {
    onCast() {},
    onFire(battle, p, def) { placeTrap(battle, p, def, 'dokuana'); },
  },
  sakamogi: {
    onCast() {},
    onFire(battle, p, def) { placeFence(battle, p, def, null); },
  },
  hazeru: {
    onCast() {},
    onFire(battle, p, def) { placeFence(battle, p, def, { radius: def.explodeRadius, damage: def.explodeDamage }); },
  },
  kagemusha: {
    onCast() {},
    onFire(battle, p, def) {
      placeObject(battle, { kind: 'decoy', team: p.team, x: p.x, y: p.y, radius: def.chaseRadius, untilTick: battle.tick + def.durationTicks });
    },
  },
};

function placeTrap(battle, p, def, source) {
  placeObject(battle, {
    kind: 'trap', team: p.team, x: p.x, y: p.y, radius: def.triggerRadius, effectRadius: def.effectRadius,
    damage: def.damage, rootTicks: def.rootTicks, source,
    poison: def.poisonDps ? { dps: def.poisonDps, durationTicks: def.poisonTicks } : null,
  });
}

function placeFence(battle, p, def, explode) {
  placeObject(battle, {
    kind: 'fence', team: p.team, x: p.x, y: p.y, halfW: def.halfW, halfT: def.halfT, hp: def.hp, explode,
  });
}

function addSmoke(battle, p, def, source) {
  addZone(battle, {
    kind: 'smoke', team: p.team, x: p.x, y: p.y, radius: def.radius,
    untilTick: battle.tick + def.durationTicks, source,
  });
}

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
  tickObjects(battle);
}

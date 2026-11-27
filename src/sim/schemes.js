// 計略のデータ表と振る舞い。

import { TICKS_PER_SEC, deepFreeze } from './constants.js';

export const SCHEMES = deepFreeze({
  kakei: { id: 'kakei', name: '火計', req: { ranged: 3 }, castTicks: 60, radius: 4, durationTicks: 100, dps: 8 },
  rakuseki: { id: 'rakuseki', name: '落石', req: { melee: 2 }, castTicks: 60, radius: 3, damage: 60, slowTicks: 60 },
});

const findUnit = (battle, team, slot) => battle.units.find((u) => u.team === team && u.slot === slot);

export function applySchemeOrder(battle, team, order) {
  const army = battle.armies[team];
  const entry = Number.isInteger(order.scheme) ? army.schemes[order.scheme] : undefined;
  if (!entry) return 'bad-index';
  if (battle.schemeUsed[team][order.scheme]) return 'used';
  const strategist = army.strategist === null ? undefined : findUnit(battle, team, army.strategist);
  if (!strategist || !strategist.alive) return 'no-strategist';
  const casters = entry.slots.map((s) => findUnit(battle, team, s));
  if (casters.some((u) => !u || !u.alive)) return 'unit-lost';
  const def = SCHEMES[entry.id];
  battle.schemeUsed[team][order.scheme] = true;
  for (const u of casters) u.busyUntil = battle.tick + def.castTicks;
  battle.pendingSchemes.push({
    team, scheme: order.scheme, id: entry.id, x: order.x, y: order.y, fireTick: battle.tick + def.castTicks,
  });
  battle.events.push({ tick: battle.tick, type: 'scheme-cast', team, id: entry.id, x: order.x, y: order.y });
  return 'ok';
}

const inRadius = (u, x, y, r) => {
  const dx = u.x - x;
  const dy = u.y - y;
  return Math.sqrt(dx * dx + dy * dy) <= r;
};

function hurt(battle, u, amount) {
  u.hp -= amount;
  if (u.hp <= 0) {
    u.hp = 0;
    u.alive = false;
    battle.events.push({ tick: battle.tick, type: 'kill', from: null, to: u.id });
  }
}

export function tickSchemes(battle) {
  const tick = battle.tick;
  const rest = [];
  for (const p of battle.pendingSchemes) {
    if (p.fireTick > tick) { rest.push(p); continue; }
    const def = SCHEMES[p.id];
    battle.events.push({ tick, type: 'scheme', team: p.team, id: p.id, x: p.x, y: p.y });
    if (p.id === 'kakei') {
      battle.fireZones.push({ team: p.team, x: p.x, y: p.y, untilTick: tick + def.durationTicks });
    } else if (p.id === 'rakuseki') {
      for (const u of battle.units) {
        if (!u.alive || u.team === p.team || !inRadius(u, p.x, p.y, def.radius)) continue;
        u.slowUntil = tick + def.slowTicks;
        hurt(battle, u, def.damage * u.takenMul);
      }
    }
  }
  battle.pendingSchemes = rest;
  for (const z of battle.fireZones) {
    const def = SCHEMES.kakei;
    for (const u of battle.units) {
      if (!u.alive || u.team === z.team || !inRadius(u, z.x, z.y, def.radius)) continue;
      hurt(battle, u, (def.dps / TICKS_PER_SEC) * u.takenMul);
    }
  }
  battle.fireZones = battle.fireZones.filter((z) => z.untilTick > tick);
}

// 計略のデータ表と振る舞い。

import { deepFreeze, MANEUVER_ARRIVE_DIST, SCHEME_POST, TIME_LIMIT_TICKS } from './constants.js';
import { hurtUnit } from './combat.js';
import { addEffect } from './modifiers.js';
import { knockback, nearestPassableX, snapPoint } from './movement.js';
import { terrainAt, distanceToWall, inRiver, FORTS, nearestPoint, objectContains, passableFor } from './maps.js';
import { addZone, tickZones } from './zones.js';
import { damageBridges, placeObject, tickObjects } from './objects.js';

// req の鍵：melee/balance/ranged（役職）、heal/poison/bomb（その薬の薬師）、any（どの役職でも）
// maps: 使える戦場（なければどこでも）。地形ボーナスの倍率もこの表に置く
// secret: 敵には場所を見せない計略（visibility.js の eventVisibleTo が名前だけにする）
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
    id: 'otoshiana', name: '落とし穴', req: { balance: 2 }, castTicks: 60, secret: true,
    triggerRadius: 1.5, effectRadius: 2, damage: 20, rootTicks: 100,
  },
  dokuana: {
    id: 'dokuana', name: '毒落とし穴', req: { balance: 2, poison: 1 }, castTicks: 60, secret: true,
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
  // 動きの計略。奇襲：端を回って敵の砦の endOffset 手前へ（途中は hidden）。伏兵：指示の点で待ち伏せ
  // 奇襲の道は waypointStep m ごとの点で、どの点もその y で端にいちばん近い通れる x（谷道では壁の内側を通る）
  kishuu: {
    id: 'kishuu', name: '奇襲', req: { melee: 2 }, castTicks: 20, secret: true, hiddenRadius: 3, atkMul: 1.5, atkTicks: 200,
    edgeLeftX: 1, edgeRightX: 19, edgeSplitX: 10, endOffset: 4, waypointStep: 4,
  },
  fukuhei: {
    id: 'fukuhei', name: '伏兵', req: { melee: 2 }, castTicks: 20, secret: true, hiddenRadius: 2, forestHiddenRadius: 1,
    holdTicks: 600, firstHitMul: 2,
  },
  mizuzeme: {
    id: 'mizuzeme', name: '水攻め', req: { melee: 3 }, castTicks: 80, maps: ['kawa'], damage: 40, rootTicks: 40, pushDist: 4,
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
      damageBridges(battle, p.x, p.y, radius, def.damage);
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
      damageBridges(battle, p.x, p.y, def.radius, def.damage);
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
  kishuu: {
    onCast() {},
    onFire(battle, p, def) {
      // 指示の x が分かれ目より小さい側の端へ。青は鏡写し（分かれ目ちょうどなら赤は右端、青は左端）
      const left = p.team === 'red' ? p.x < def.edgeSplitX : p.x > def.edgeSplitX;
      const edgeX = (p.team === 'red') === left ? def.edgeLeftX : def.edgeRightX;
      const endY = p.team === 'red' ? FORTS.blue.y - def.endOffset : FORTS.red.y + def.endOffset;
      for (const u of casters(battle, p)) {
        u.route = kishuuRoute(battle.map, p.team, edgeX, u.y, endY, def.waypointStep, battle.objects);
        startManeuver(battle, 'kishuu', u, u.route.at(-1));
      }
    },
  },
  fukuhei: {
    onCast() {},
    onFire(battle, p) {
      for (const u of casters(battle, p)) {
        const end = { x: p.x, y: p.y };
        u.route = [end];
        startManeuver(battle, 'fukuhei', u, end);
      }
    },
  },
  mizuzeme: {
    onCast() {},
    onFire(battle, p, def) {
      // 川の中の敵すべてに同時にダメージと足止め → 生き残りを、赤は +x、青は −x へ押し流す
      const hit = battle.units.filter((u) => u.alive && u.team !== p.team && inRiver(battle.map, u.x, u.y));
      for (const u of hit) {
        addEffect(u, 'root', 1, battle.tick + def.rootTicks, 'mizuzeme');
        hurtUnit(battle, u, def.damage * u.takenMul);
      }
      for (const u of hit) {
        if (!u.alive) continue;
        const dir = p.team === 'red' ? 1 : -1;
        knockback(u, u.x - dir, u.y, def.pushDist, battle.map, battle.objects);
      }
    },
  },
};

// 奇襲の道：いまの y → step m ごとの y → endY。どの点も、その y で edgeX にいちばん近い通れる x。
// y の刻みは赤の向きで step の倍数（青は戦場の長さから引く）なので、赤と青でぴったり点対称になる
// objects を渡すと、橋の上は通れる・敵の門は通れないとして寄せる。途中の点で、その y に立てる x がない（城壁と敵の門の線など）なら、
// その点は飛ばす（そこは道さがしが通る）。最後の点（行き先）は残す
export function kishuuRoute(map, team, edgeX, y0, endY, step, objects = null) {
  const red = team === 'red';
  const frame = (y) => (red ? y : map.length - y);
  const ys = [y0];
  for (let fy = (Math.floor(frame(y0) / step) + 1) * step; fy < frame(endY); fy += step) ys.push(red ? fy : map.length - fy);
  ys.push(endY);
  const pts = ys.map((y) => ({ x: nearestPassableX(map, edgeX, y, team, objects), y }));
  return pts.filter((p, i) => i === pts.length - 1 || passableFor(map, objects, p.x, p.y, team));
}

// ---- 仕掛ける計略：試合前に決めた場所（schemes[i].at）----

// at = { dx, dy }（自軍から見た座標）から、戦場の点。赤の向きで (10+dx, dy) を格子へ丸め、通れなければ
// SCHEME_POST.searchStep m 格子のいちばん近い通れる点へ寄せる（同じ近さなら y、つぎに x の小さいほう）。
// 青は、赤の答えの点対称（戦場は点対称なので、それも通れる点）。こうして赤と青がぴったり鏡写しになる
export function schemePlace(map, team, at) {
  const p = redPlace(map, at);
  return team === 'red' ? p : { x: map.width - p.x, y: map.length - p.y };
}

function redPlace(map, at) {
  const p = snapPoint(map, map.width / 2 + at.dx, at.dy);
  // 赤の向きで探す：通れない地形（崖・城壁・深い川。橋は落ちることがあるので数えない）と、敵（青）の門の中はさける
  const gates = (map.objects ?? []).filter((o) => o.kind === 'gate' && o.team !== 'red');
  const ok = (x, y) => terrainAt(map, x, y).passable && !gates.some((g) => objectContains(g, x, y));
  return nearestPoint(map, 'red', p.x, p.y, SCHEME_POST.searchStep, ok);
}

// 開戦時：計略ごとの場所を battle.schemePlaces[team][i] に置き、担当の鬼に持ち場（unit.post）を与える。
// 担当は道（route）で場所へ向かい、着いたら（または道が尽きたら）待つ。holdUntil は試合の終わりまで。
// 待つ・向かうあいだは動きの優先にも号令にも従わない（battle.js の移動は route → holdUntil の順に見る）
export function initSchemePosts(battle) {
  battle.schemePlaces = { red: [], blue: [] };
  for (const team of ['red', 'blue']) {
    battle.armies[team].schemes.forEach((entry, i) => {
      const place = schemePlace(battle.map, team, entry.at);
      battle.schemePlaces[team].push(place);
      // この戦場では使えない計略（水攻めなど）の担当は、持ち場へ行かない
      if (!allowedOnMap(battle, entry.id)) return;
      for (const slot of entry.slots) {
        const u = findUnit(battle, team, slot);
        if (!u) continue;
        u.route = kishuuRoute(battle.map, team, place.x, u.y, place.y, SCHEME_POST.routeStep, battle.objects);
        u.route[u.route.length - 1] = { x: place.x, y: place.y };
        u.routeProg = null;
        u.holdUntil = TIME_LIMIT_TICKS;
        u.post = { scheme: i };
        // 向かうあいだも隠れる（着いてから消えると、消えた所が置き場所だと分かってしまう）。開戦の刻みから
        hidePosted(u, 0);
      }
    });
  }
}

// 持ち場の鬼が吹っ飛ばされたら（吹っ飛ばし技・陣形技）、仕掛けた場所へ歩いて戻る。
// 道（route）の先頭を場所にするだけ：battle.js の移動は route を先に見る（回り道は navigation.js）。隠れるのは tickPosts のまま。
// 場所（battle.schemePlaces）は変わらない。持ち場のない鬼には何もしない
export function returnToPost(battle, u) {
  if (!u.post || !u.alive) return;
  const place = battle.schemePlaces?.[u.team]?.[u.post.scheme];
  if (!place) return;
  u.route = [{ x: place.x, y: place.y }];
  u.routeProg = null;
}

// 持ち場を離れる（計略の発動のとき）
function leavePost(u) {
  u.post = null;
  u.route = [];
  u.routeProg = null;
  u.holdUntil = 0;
  u.effects = u.effects.filter((e) => !(e.kind === 'hidden' && e.source === 'post'));
}

const allowedOnMap = (battle, id) => !SCHEMES[id].maps || SCHEMES[id].maps.includes(battle.map.id);

// もう発動できない計略（未使用のまま、軍師か担当のだれかが倒れた）の担当は、持ち場を離れてふつうに戦う。
// 先に両軍の分を全部決めてから離す（どちらの軍を先に見ても同じ）
function releaseDeadPosts(battle) {
  const release = [];
  for (const team of ['red', 'blue']) {
    const army = battle.armies[team];
    army.schemes.forEach((entry, i) => {
      if (battle.schemeUsed[team][i]) return;
      const strategist = army.strategist === null ? undefined : findUnit(battle, team, army.strategist);
      const members = entry.slots.map((s) => findUnit(battle, team, s));
      const lost = !strategist || !strategist.alive || members.some((u) => !u || !u.alive);
      if (!lost) return;
      for (const u of members) if (u && u.alive && u.post && u.post.scheme === i) release.push(u);
    });
  }
  for (const u of release) leavePost(u);
}

// 持ち場の鬼（向かっている途中も、着いて待っているあいだも）は隠れる（伏兵と同じ見つかりにくさ）。
// 解くのは leavePost（発動・発動できなくなった）だけ
function hidePosted(u, tick) {
  addEffect(u, 'hidden', SCHEME_POST.hiddenRadius, tick + 2, 'post');
  // 開戦の刻み（まだ recomputeModifiers が走っていない）でも見えないように、いまの値にも入れる
  u.hiddenRadius = u.hiddenRadius === null || u.hiddenRadius === undefined
    ? SCHEME_POST.hiddenRadius : Math.min(u.hiddenRadius, SCHEME_POST.hiddenRadius);
}

function tickPosts(battle) {
  for (const u of battle.units) {
    if (!u.alive || !u.post) continue;
    addEffect(u, 'hidden', SCHEME_POST.hiddenRadius, battle.tick + 2, 'post');
  }
}

// 動きの計略の進行：battle.maneuvers = [{ id, unitId, end, startTick, phase: 'move'|'hold' }]
// 最後の点の MANEUVER_ARRIVE_DIST 以内に着いたら「着いた」（奇襲は atk、伏兵は待ち伏せ）。
// 着く前に道がなくなったら（たどり着けずに点が飛ばされた）、何も得ずに終わる
const casters = (battle, p) => {
  const slots = battle.armies[p.team].schemes[p.scheme].slots;
  return slots.map((s) => findUnit(battle, p.team, s)).filter((u) => u && u.alive);
};

function startManeuver(battle, id, unit, end) {
  if (!battle.maneuvers) battle.maneuvers = [];
  battle.maneuvers.push({ id, unitId: unit.id, end, startTick: battle.tick, phase: 'move' });
}

function tickManeuvers(battle) {
  if (!battle.maneuvers) return;
  const tick = battle.tick;
  const rest = [];
  for (const m of battle.maneuvers) {
    const u = battle.units.find((x) => x.id === m.unitId);
    if (!u || !u.alive) continue;
    const def = SCHEMES[m.id];
    if (m.phase === 'move') {
      const dx = m.end.x - u.x;
      const dy = m.end.y - u.y;
      const arrived = Math.sqrt(dx * dx + dy * dy) <= MANEUVER_ARRIVE_DIST;
      if (!arrived) {
        if (u.route.length > 0) {
          if (m.id === 'kishuu') addEffect(u, 'hidden', def.hiddenRadius, tick + 2, 'kishuu');
          rest.push(m);
        } else {
          u.effects = u.effects.filter((e) => !(e.kind === 'hidden' && e.source === m.id));
        }
        continue;
      }
      u.route = [];
      u.routeProg = null;
      if (m.id === 'kishuu') {
        addEffect(u, 'atk', def.atkMul, tick + def.atkTicks, 'kishuu');
        continue;
      }
      m.phase = 'hold';
      m.holdStart = tick;
      u.holdUntil = tick + def.holdTicks;
      addEffect(u, 'firstHit', def.firstHitMul, TIME_LIMIT_TICKS, 'fukuhei');
    }
    // 待ち伏せ：最初の攻撃か時間切れまで、隠れてその場にいる
    if (u.lastDamageDealtAt > m.holdStart || tick >= u.holdUntil) {
      u.holdUntil = 0;
      u.effects = u.effects.filter((e) => !(e.kind === 'hidden' && e.source === 'fukuhei'));
      continue;
    }
    const r = terrainAt(battle.map, u.x, u.y).forest ? def.forestHiddenRadius : def.hiddenRadius;
    addEffect(u, 'hidden', r, tick + 2, 'fukuhei');
    rest.push(m);
  }
  battle.maneuvers = rest;
}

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
    // 担当は持ち場を離れる（着いていなくても）。そのあと計略ごとの振る舞い（奇襲・伏兵はここから動く）
    for (const u of casters(battle, p)) if (u.post) leavePost(u);
    battle.events.push({ tick, type: 'scheme', team: p.team, id: p.id, x: p.x, y: p.y });
    SCHEME_HANDLERS[p.id].onFire(battle, p, def);
  }
  battle.pendingSchemes = rest;
  tickManeuvers(battle);
  tickPosts(battle);
  tickZones(battle);
  tickObjects(battle);
  // 倒れた鬼（攻撃・薬・ゾーン・罠）が出そろってから
  if (battle.schemePlaces) releaseDeadPosts(battle);
}

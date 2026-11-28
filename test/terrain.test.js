// 地形のしくみ（計画7 Task 2）：深い川・浅瀬・橋・坂・茂み・城壁と門、道さがし、6つの戦場の点対称
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, FORTS, FORT_RADIUS, terrainAt, passableFor, inRiver, distanceToWall } from '../src/sim/maps.js';
import { ROLE_STATS, TERRAIN_RULES, TICKS_PER_SEC } from '../src/sim/constants.js';
import { canSee, damage, downhillMul, resolveAttacks } from '../src/sim/combat.js';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { presetFormation, FORMATION_AREA, ANCHOR_FORWARD } from '../src/sim/formations.js';
import { knockback, moveToward, nearestPassableX } from '../src/sim/movement.js';
import { SCHEMES, SCHEME_HANDLERS, schemePlace } from '../src/sim/schemes.js';
import { tickObjects } from '../src/sim/objects.js';
import { routeAround, reachable } from '../src/sim/navigation.js';
import { visibleEnemyIds } from '../src/sim/visibility.js';
import { addZone } from '../src/sim/zones.js';
import { withPotions } from './helpers.js';

const DT = 1 / TICKS_PER_SEC;
const W = 20;
const L = 40;
const army = (slots, over = {}) => withPotions({
  slots, formation: presetFormation('gyorin'), general: 0, strategist: null, schemes: [], ...over,
});
const mixed = () => army(['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance']);
const battleOn = (mapId, red = mixed(), blue = mixed()) => createBattle({ seed: 5, mapId, red, blue });
const unitAt = (b, team, slot, x, y) => {
  const u = b.units.find((v) => v.team === team && v.slot === slot);
  u.x = x; u.y = y; u.prevX = x; u.prevY = y;
  return u;
};
const mk = (role, team, x, y, over = {}) => ({
  id: over.id ?? 0, team, role, x, y, alive: true, hp: ROLE_STATS[role].hp, maxHp: ROLE_STATS[role].hp,
  atk: ROLE_STATS[role].atk, range: ROLE_STATS[role].range, speed: ROLE_STATS[role].speed, atkMul: 1, takenMul: 1,
  hiddenRadius: null, busyUntil: 0, rooted: false, ...over,
});

// ---- 6つの戦場と点対称 ----

test('戦場は6つ：今までの5つ＋城攻め（shiro）', () => {
  assert.deepEqual(Object.keys(MAPS), ['heigen', 'tanimichi', 'takadai', 'mori', 'kawa', 'shiro']);
  assert.equal(MAPS.shiro.name, '城攻め');
  for (const m of Object.values(MAPS)) { assert.equal(m.width, W); assert.equal(m.length, L); }
});

test('どの戦場も、地形の格子（1/8 m ごと）と戦場の物がぴったり点対称', () => {
  const keys = ['passable', 'speedMul', 'high', 'forest', 'bush', 'deep', 'shallow', 'slope'];
  for (const m of Object.values(MAPS)) {
    for (let i = 0; i <= W * 8; i++) {
      for (let j = 0; j <= L * 8; j++) {
        const a = terrainAt(m, i / 8, j / 8);
        const b = terrainAt(m, W - i / 8, L - j / 8);
        for (const k of keys) assert.equal(a[k], b[k], `${m.id} (${i / 8},${j / 8}) ${k}`);
      }
    }
    for (const z of m.zones) {
      assert.ok(m.zones.some((w) => w.type === z.type && w.x0 === W - z.x1 && w.y0 === L - z.y1 && w.x1 === W - z.x0 && w.y1 === L - z.y0
        && w.speedMul === z.speedMul), `${m.id} zone ${JSON.stringify(z)}`);
    }
    const other = { red: 'blue', blue: 'red' };
    for (const o of m.objects) {
      const mirror = m.objects.filter((p) => p.kind === o.kind && p.x === W - o.x && p.y === L - o.y && p.halfW === o.halfW && p.halfT === o.halfT
        && (o.team === undefined ? p.team === undefined : p.team === other[o.team]));
      assert.equal(mirror.length, 1, `${m.id} object ${JSON.stringify(o)}`);
    }
  }
});

test('どの戦場でも、開戦の並び（陣形の範囲）・砦・よみがえりの点は通れる', () => {
  const { maxAbsDx, minDy, maxDy } = FORMATION_AREA;
  for (const m of Object.values(MAPS)) {
    const objects = createBattle({ seed: 1, mapId: m.id, red: mixed(), blue: mixed() }).objects;
    for (let dx = -maxAbsDx; dx <= maxAbsDx; dx += 0.25) {
      for (let dy = minDy; dy <= maxDy; dy += 0.25) {
        const x = FORTS.red.x + dx;
        const y = FORTS.red.y + ANCHOR_FORWARD + dy;
        assert.ok(passableFor(m, objects, x, y, 'red'), `${m.id} red (${x},${y})`);
        assert.ok(passableFor(m, objects, W - x, L - y, 'blue'), `${m.id} blue`);
      }
    }
    for (const team of ['red', 'blue']) {
      const f = FORTS[team];
      for (let a = -FORT_RADIUS; a <= FORT_RADIUS; a += 0.5) {
        for (let c = -FORT_RADIUS; c <= FORT_RADIUS; c += 0.5) assert.ok(terrainAt(m, f.x + a, f.y + c).passable, `${m.id} fort`);
      }
    }
  }
});

test('どの戦場でも、両軍とも（門を壊せば）敵の砦までたどり着ける', () => {
  for (const m of Object.values(MAPS)) {
    const b = battleOn(m.id);
    const from = { x: 10, y: 8 };
    if (m.id === 'shiro') {
      assert.equal(reachable(b, 'red', from, FORTS.blue), false, 'shiro: the blue gate blocks');
      assert.equal(reachable(b, 'red', from, { x: 10, y: 20 }), true);
    } else {
      assert.equal(reachable(b, 'red', from, FORTS.blue), true, m.id);
      assert.equal(reachable(b, 'blue', { x: 10, y: 32 }, FORTS.red), true, m.id);
    }
  }
});

// ---- 地形ごと ----

test('深い川・城壁・崖は通れない。浅瀬は通れて遅い（今の川と同じ 0.5）', () => {
  const k = MAPS.kawa;
  assert.equal(terrainAt(k, 2, 20).passable, false);
  assert.equal(terrainAt(k, 2, 20).deep, true);
  assert.equal(terrainAt(k, 10, 20).passable, true);
  assert.equal(terrainAt(k, 10, 20).speedMul, 0.5);
  assert.equal(terrainAt(k, 10, 20).shallow, true);
  assert.equal(inRiver(k, 10, 20), true);
  assert.equal(inRiver(k, 2, 20), false);
  assert.equal(inRiver(k, 10, 25), false);
  const s = MAPS.shiro;
  assert.equal(terrainAt(s, 3, 13).passable, false); // 城壁
  assert.equal(terrainAt(s, 5, 15).passable, false); // 堀
  assert.equal(terrainAt(s, 1, 15).passable, true); // 堀の端は地面
  assert.equal(terrainAt(MAPS.tanimichi, 3, 20).passable, false);
  assert.equal(terrainAt(MAPS.tanimichi, 10, 20).passable, true);
  // 城壁は壁（仁王立ち・落石の壁ぎわ）
  assert.equal(distanceToWall(s, 3, 15), 1.5);
});

test('浅瀬では足が半分になる', () => {
  const b = battleOn('kawa');
  const u = { ...mk('melee', 'red', 10, 19), speedMul: 1 };
  moveToward(u, { x: 10, y: 30 }, b.map, DT, 0, 0, b.objects);
  assert.ok(Math.abs(u.y - (19 + ROLE_STATS.melee.speed * 0.5 * DT)) < 1e-12);
  const v = { ...mk('melee', 'red', 4, 19), speedMul: 1 };
  moveToward(v, { x: 4, y: 30 }, b.map, DT, 0, 0, b.objects);
  assert.ok(Math.abs(v.y - (19 + ROLE_STATS.melee.speed * DT)) < 1e-12, 'bridge is full speed');
});

test('橋：深い川の上でも、落ちていない橋の上は通れる', () => {
  const b = battleOn('kawa');
  assert.equal(passableFor(b.map, b.objects, 4, 20, 'red'), true);
  assert.equal(passableFor(b.map, b.objects, 16, 20, 'blue'), true);
  assert.equal(passableFor(b.map, b.objects, 6, 20, 'red'), false);
  assert.equal(passableFor(b.map, null, 4, 20, 'red'), false);
  const bridges = b.objects.filter((o) => o.kind === 'bridge');
  assert.equal(bridges.length, 2);
  for (const o of bridges) { assert.equal(o.hp, TERRAIN_RULES.bridgeHp); assert.equal(o.maxHp, TERRAIN_RULES.bridgeHp); }
});

test('坂は高台と同じ扱い（通れる）。高いところから低いところへの攻撃は近接・バランスだけ ×1.2', () => {
  const m = MAPS.takadai;
  assert.deepEqual([terrainAt(m, 4, 11).high, terrainAt(m, 4, 11).slope, terrainAt(m, 4, 11).passable], [true, true, true]);
  assert.equal(terrainAt(m, 4, 15).high, true);
  assert.equal(TERRAIN_RULES.downhillMeleeMul, 1.2);
  const up = mk('melee', 'red', 4, 11); // 坂の上
  const low = mk('melee', 'blue', 4, 9.5);
  const top = mk('melee', 'blue', 4, 13); // 高台の上
  assert.equal(downhillMul(m, up, low), 1.2);
  assert.equal(downhillMul(m, low, up), 1);
  assert.equal(downhillMul(m, up, top), 1);
  assert.equal(damage(up, low, m), ROLE_STATS.melee.atk * 1.2);
  assert.equal(damage(up, low), ROLE_STATS.melee.atk);
  // バランスも ×1.2。遠距離は高台の射程だけで、ダメージの倍率は重ねない
  const shield = mk('balance', 'red', 4, 11);
  assert.equal(downhillMul(m, shield, low), 1.2);
  const archer = mk('ranged', 'red', 4, 15);
  assert.equal(downhillMul(m, archer, low), 1);
  assert.equal(damage(archer, low, m), ROLE_STATS.ranged.atk * 1.5);
});

test('坂の上からの近接攻撃は、戦闘でも ×1.2 で当たる', () => {
  const b = battleOn('takadai', army(Array(10).fill('melee')), army(Array(10).fill('melee')));
  b.formationBonuses = { red: [], blue: [] };
  for (const u of b.units) { u.x = u.team === 'red' ? 1 + u.slot * 0.5 : 19 - u.slot * 0.5; u.y = u.team === 'red' ? 5 : 35; u.busyUntil = 1e9; }
  const a = unitAt(b, 'red', 3, 4, 10.75); a.busyUntil = 0; // 坂
  const t = unitAt(b, 'blue', 3, 4, 10); // 低いところ（坂の下）
  const hp = t.hp;
  resolveAttacks(b);
  assert.ok(Math.abs(hp - t.hp - ROLE_STATS.melee.atk * 1.2) < 1e-9, `${hp - t.hp}`);
});

test('茂み：中の鬼は 2m より遠くの敵から見えない（射程は縮まない）', () => {
  const m = MAPS.heigen;
  assert.equal(terrainAt(m, 2, 14).bush, true);
  const hid = mk('melee', 'blue', 2, 14);
  assert.equal(canSee(mk('ranged', 'red', 2, 11), hid, m), false);
  assert.equal(canSee(mk('ranged', 'red', 2, 12), hid, m), true);
  assert.equal(canSee(mk('ranged', 'red', 2, 11), hid, m, true), false, 'ignoreForest does not reveal bushes');
  const b = battleOn('heigen');
  for (const u of b.units) { u.x = u.team === 'red' ? 10 : 10; u.y = u.team === 'red' ? 5 : 35; }
  unitAt(b, 'blue', 4, 2, 14);
  const viewer = unitAt(b, 'red', 4, 2, 11);
  assert.equal(visibleEnemyIds(b, 'red').has(b.units.find((u) => u.team === 'blue' && u.slot === 4).id), false);
  viewer.y = 12.5;
  assert.equal(visibleEnemyIds(b, 'red').has(b.units.find((u) => u.team === 'blue' && u.slot === 4).id), true);
});

// ---- 橋が落ちる ----

const bridgeAt = (b, x) => b.objects.find((o) => o.kind === 'bridge' && o.x === x);

test('橋：爆弾投擲・落石のダメージで体力が減り、0 で落ちる。落ちたら深い川（通れない）', () => {
  const b = battleOn('kawa');
  const br = bridgeAt(b, 4);
  SCHEME_HANDLERS.bakudan.onFire(b, { team: 'red', x: 4, y: 22, scheme: 0 }, SCHEMES.bakudan);
  assert.equal(br.hp, TERRAIN_RULES.bridgeHp - SCHEMES.bakudan.damage);
  assert.equal(bridgeAt(b, 16).hp, TERRAIN_RULES.bridgeHp);
  SCHEME_HANDLERS.rakuseki.onFire(b, { team: 'blue', x: 4, y: 17, scheme: 0 }, SCHEMES.rakuseki);
  assert.equal(br.hp, TERRAIN_RULES.bridgeHp - SCHEMES.bakudan.damage - SCHEMES.rakuseki.damage);
  // 橋の上にいた鬼は、その軍の向きでいちばん近い岸へ
  const rider = unitAt(b, 'red', 4, 4, 20.5);
  const v0 = b.navVersion;
  tickObjects(b);
  assert.equal(bridgeAt(b, 4), undefined);
  assert.equal(b.navVersion, v0 + 1);
  assert.ok(b.events.some((e) => e.type === 'object' && e.action === 'destroy' && e.kind === 'bridge' && e.id === br.id));
  assert.equal(passableFor(b.map, b.objects, 4, 20, 'red'), false);
  assert.equal(passableFor(b.map, b.objects, rider.x, rider.y, 'red'), true);
  assert.deepEqual([rider.x, rider.y], [4, 21.5 + 1 / 32]);
  // 爆弾が当たらないほど遠い橋は無事
  assert.equal(bridgeAt(b, 16).hp, TERRAIN_RULES.bridgeHp);
});

test('橋：火計の火がかかっていると、1刻みに dps/20 ずつ減って落ちる', () => {
  const b = battleOn('kawa');
  const br = bridgeAt(b, 16);
  addZone(b, { kind: 'fire', team: 'red', x: 16, y: 23, radius: 4, untilTick: 1e9, dps: SCHEMES.kakei.dps, source: 'kakei' });
  tickObjects(b);
  // 体力は 1/256 きざみで切り捨て
  assert.equal(br.hp, Math.floor((TERRAIN_RULES.bridgeHp - SCHEMES.kakei.dps / TICKS_PER_SEC) * 256) / 256);
  const ticks = Math.ceil(TERRAIN_RULES.bridgeHp / (SCHEMES.kakei.dps / TICKS_PER_SEC)) + 2;
  for (let i = 0; i < ticks && bridgeAt(b, 16); i++) tickObjects(b);
  assert.equal(bridgeAt(b, 16), undefined);
});

// 落石（60）＋火計まる1回（8 dps × 5 秒 = 40）で、ちょうど 100 の橋が落ちる（体力は 1/256 きざみで持つので、小数のごみが残らない）。
// 赤が青の橋を、青が赤の橋を同じように焼く：落ちる刻みも体力も鏡写し
test('橋：落石＋火計まる1回で、体力 100 の橋が落ちる（体力は 1/256 きざみ、赤青は鏡写し）', () => {
  const run = (team) => {
    const b = battleOn('shiro');
    const y = team === 'red' ? 24.75 : 15.25;
    const br = b.objects.find((o) => o.kind === 'bridge' && o.y === y);
    SCHEME_HANDLERS.rakuseki.onFire(b, { team, x: 10, y, scheme: 0 }, SCHEMES.rakuseki);
    SCHEME_HANDLERS.kakei.onFire(b, { team, x: 10, y, scheme: 1 }, SCHEMES.kakei);
    const hps = [br.hp];
    let fellAt = null;
    for (let i = 0; i < SCHEMES.kakei.durationTicks && fellAt === null; i++) {
      tickObjects(b);
      if (!b.objects.includes(br)) fellAt = i; else hps.push(br.hp);
    }
    for (const hp of hps) assert.equal(hp * 256, Math.floor(hp * 256), `${team}: hp ${hp} is on the 1/256 grid`);
    return { fellAt, hps, destroyed: b.events.some((e) => e.type === 'object' && e.action === 'destroy' && e.id === br.id) };
  };
  const red = run('red');
  const blue = run('blue');
  assert.notEqual(red.fellAt, null, 'the bridge falls');
  assert.ok(red.destroyed);
  assert.deepEqual(blue, red);
});

test('門：叩かれた体力も 1/256 きざみ', () => {
  const b = battleOn('shiro');
  const gate = gateOf(b, 'blue');
  gate.hp -= 0.1;
  tickObjects(b);
  assert.equal(gate.hp * 256, Math.floor(gate.hp * 256));
  assert.ok(gate.hp < TERRAIN_RULES.gateHp);
});

test('橋が落ちると、道さがしは残りの橋か浅瀬を通る', () => {
  const b = battleOn('kawa');
  const u = mk('melee', 'red', 4, 15, { id: 99 });
  const w1 = routeAround(b, u, { x: 4, y: 25 });
  assert.equal(w1, null, 'straight over the bridge');
  bridgeAt(b, 4).hp = 0;
  tickObjects(b);
  const w2 = routeAround(b, u, { x: 4, y: 25 });
  assert.ok(w2 && w2.x > 4, `detour toward the ford: ${JSON.stringify(w2)}`);
});

// ---- 門 ----

const gateOf = (b, team) => b.objects.find((o) => o.kind === 'gate' && o.team === team);

test('門：持ち主の軍は通れる。敵は（壊れるまで）通れない。両軍に見える物で、体力つき', () => {
  const b = battleOn('shiro');
  const g = gateOf(b, 'blue');
  assert.equal(g.hp, TERRAIN_RULES.gateHp);
  assert.equal(passableFor(b.map, b.objects, 10, 27, 'blue'), true);
  assert.equal(passableFor(b.map, b.objects, 10, 27, 'red'), false);
  assert.equal(passableFor(b.map, b.objects, 10, 13, 'red'), true);
  assert.equal(passableFor(b.map, b.objects, 10, 13, 'blue'), false);
  g.hp = 0;
  assert.equal(passableFor(b.map, b.objects, 10, 27, 'red'), true);
});

test('門：敵は叩いて壊す（柵と同じく、届けば攻撃）。壊れたら消えて、だれでも通れる', () => {
  const b = battleOn('shiro', army(Array(10).fill('melee')), army(Array(10).fill('melee')));
  for (const u of b.units) u.busyUntil = 1e9;
  const a = unitAt(b, 'red', 1, 10, 26.0);
  a.busyUntil = 0;
  const g = gateOf(b, 'blue');
  resolveAttacks(b);
  assert.equal(g.hp, TERRAIN_RULES.gateHp - ROLE_STATS.melee.atk);
  assert.ok(b.events.some((e) => e.type === 'attack' && e.from === a.id && e.to === `object:${g.id}`));
  // 自分の門は叩かない
  const own = unitAt(b, 'red', 2, 10, 12);
  own.busyUntil = 0;
  a.busyUntil = 1e9;
  resolveAttacks(b);
  assert.equal(gateOf(b, 'red').hp, TERRAIN_RULES.gateHp);
  g.hp = 0;
  const v0 = b.navVersion;
  tickObjects(b);
  assert.equal(gateOf(b, 'blue'), undefined);
  assert.equal(b.navVersion, v0 + 1);
  assert.ok(b.events.some((e) => e.type === 'object' && e.action === 'destroy' && e.kind === 'gate' && e.team === 'blue'));
  assert.equal(reachable(b, 'red', { x: 10, y: 8 }, FORTS.blue), true);
});

test('城攻め：砦優先の鬼は、敵の門を壊してから中に入り、砦を叩く（赤青ぴったり鏡写し）', () => {
  const siege = army(Array(10).fill('melee'), { stances: Array(10).fill('siege') });
  const b = battleOn('shiro', siege, siege);
  // 両軍とも、敵の門の前の橋と岸に並べる（すれ違って戦わないように、まん中を空ける）
  for (const u of b.units) {
    const rx = 8.5 + (u.slot % 5) * 0.75;
    const ry = 22.5 + Math.floor(u.slot / 5) * 1.5;
    if (u.team === 'red') { u.x = rx; u.y = ry; } else { u.x = W - rx; u.y = L - ry; }
    u.prevX = u.x; u.prevY = u.y;
  }
  let gateBroken = -1;
  let fortHit = -1;
  let inside = false;
  while (!b.result && b.tick < 3000) {
    stepBattle(b, {});
    for (const e of b.events) {
      if (e.tick !== b.tick - 1) continue;
      if (e.type === 'object' && e.action === 'destroy' && e.kind === 'gate' && e.team === 'blue' && gateBroken < 0) gateBroken = e.tick;
      if (e.type === 'attack' && e.to === 'fort:blue' && fortHit < 0) fortHit = e.tick;
    }
    if (b.units.some((u) => u.team === 'red' && u.alive && u.y > 27.5)) inside = true;
    for (const r of b.units.filter((u) => u.team === 'red')) {
      const m = b.units.find((u) => u.team === 'blue' && u.slot === r.slot);
      assert.equal(m.x, W - r.x, `t${b.tick} x`);
      assert.equal(m.y, L - r.y, `t${b.tick} y`);
      assert.equal(m.hp, r.hp, `t${b.tick} hp`);
    }
    assert.equal(b.forts.red.hp, b.forts.blue.hp);
    if (fortHit >= 0 && inside) break;
  }
  assert.ok(gateBroken >= 0, 'the blue gate was broken');
  assert.ok(fortHit > gateBroken, `fort hit (${fortHit}) after the gate fell (${gateBroken})`);
  assert.ok(inside, 'red got inside the blue walls');
});

// ---- 道さがし ----

test('道さがし：深い川の向こうへは、橋か浅瀬を通ってたどり着く（青は鏡写し）', () => {
  const b = battleOn('kawa');
  const r = mk('melee', 'red', 1, 15, { id: 1, speedMul: 1 });
  const bl = mk('melee', 'blue', W - 1, L - 15, { id: 2, speedMul: 1 });
  const goalR = { x: 1, y: 25 };
  const goalB = { x: W - 1, y: L - 25 };
  for (let t = 0; t < 400; t++) {
    for (const [u, g] of [[r, goalR], [bl, goalB]]) {
      const way = routeAround(b, u, g);
      moveToward(u, way ?? g, b.map, DT, t, 0, b.objects);
    }
    assert.ok(Math.abs(bl.x - (W - r.x)) < 1e-9 && Math.abs(bl.y - (L - r.y)) < 1e-9, `t${t}`);
  }
  assert.ok(Math.abs(r.x - goalR.x) < 0.01 && Math.abs(r.y - goalR.y) < 0.01, `arrived: ${r.x},${r.y}`);
});

test('道さがし：高台の崖は回りこみ、坂から上る', () => {
  const b = battleOn('takadai');
  const u = mk('melee', 'red', 10, 15, { id: 1, speedMul: 1 });
  const goal = { x: 4, y: 15 };
  for (let t = 0; t < 600; t++) moveToward(u, routeAround(b, u, goal) ?? goal, b.map, DT, t, 0, b.objects);
  assert.ok(Math.abs(u.x - 4) < 0.01 && Math.abs(u.y - 15) < 0.01, `on the plateau: ${u.x},${u.y}`);
});

test('道さがし：まっすぐ行けるときは null（ふつうの移動）', () => {
  const b = battleOn('heigen');
  assert.equal(routeAround(b, mk('melee', 'red', 10, 5), FORTS.blue), null);
  const k = battleOn('kawa');
  assert.equal(routeAround(k, mk('melee', 'red', 10, 5), FORTS.blue), null, 'through the ford');
});

test('道さがし：敵の門しか道がなければ、門を目ざす', () => {
  const b = battleOn('shiro');
  const w = routeAround(b, mk('melee', 'red', 10, 24), FORTS.blue);
  assert.ok(w && w.gate && w.gate.team === 'blue', JSON.stringify(w));
  const wb = routeAround(b, mk('melee', 'blue', 10, 16), FORTS.red);
  assert.ok(wb && wb.gate && wb.gate.team === 'red');
  // 自分の門は通れる
  assert.equal(routeAround(b, mk('melee', 'red', 10, 8), { x: 10, y: 20 }), null);
});

// ---- 通れない場所の扱い：仕掛ける場所・吹き飛ばし・駆ける先 ----

test('仕掛ける計略の場所：深い川・城壁・敵の門の中なら、いちばん近い通れる点へ寄せる（青は点対称）', () => {
  const k = MAPS.kawa;
  const p = schemePlace(k, 'red', { dx: -8, dy: 20 }); // (2, 20) 深い川
  assert.ok(terrainAt(k, p.x, p.y).passable);
  assert.deepEqual(p, { x: 2, y: 18.5 - 1 / 32 });
  assert.deepEqual(schemePlace(k, 'blue', { dx: -8, dy: 20 }), { x: W - p.x, y: L - p.y });
  const s = MAPS.shiro;
  const g = schemePlace(s, 'red', { dx: 0, dy: 27 }); // 青の門
  assert.ok(Math.abs(g.y - 27) > 0.5 || Math.abs(g.x - 10) > 1.5, JSON.stringify(g));
  assert.ok(terrainAt(s, g.x, g.y).passable);
  assert.deepEqual(schemePlace(s, 'red', { dx: 0, dy: 13 }), { x: 10, y: 13 }, 'own gate is fine');
  const w = schemePlace(s, 'red', { dx: -6, dy: 13 }); // 城壁
  assert.ok(terrainAt(s, w.x, w.y).passable);
});

test('吹き飛ばしは深い川・城壁・敵の門の手前で止まる', () => {
  const k = battleOn('kawa');
  const u = mk('melee', 'blue', 2, 17);
  knockback(u, 2, 16, 4, k.map, k.objects);
  assert.ok(u.y < 18.5 && u.y >= 18, `${u.y}`);
  const s = battleOn('shiro');
  const v = mk('melee', 'red', 10, 25.5);
  knockback(v, 10, 24, 4, s.map, s.objects);
  assert.ok(v.y < 26.5, `stopped before the blue gate: ${v.y}`);
  const own = mk('melee', 'blue', 10, 25.5);
  knockback(own, 10, 24, 2, s.map, s.objects);
  assert.equal(own.y, 27.5, 'own gate is passable');
});

test('駆ける先・回りこみの先：nearestPassableX は objects を渡すと橋を通れる・敵の門を通れないとして寄せる', () => {
  const k = battleOn('kawa');
  assert.equal(nearestPassableX(k.map, 2, 20, 'red'), 8 + 1 / 32, 'without objects the bridge is not counted');
  assert.equal(nearestPassableX(k.map, 2, 20, 'red', k.objects), 3);
  const s = battleOn('shiro');
  assert.equal(nearestPassableX(s.map, 10, 27, 'red', s.objects), 10, 'no passable x on the wall line: unchanged');
  assert.equal(nearestPassableX(s.map, 10, 27, 'blue', s.objects), 10);
  assert.equal(nearestPassableX(s.map, 5, 27, 'blue', s.objects), 8.5 + 1 / 32);
});

// ---- 奇襲・持ち場への道：橋を使い、敵の門の中へは寄せない（赤青は鏡写し） ----
import { kishuuRoute } from '../src/sim/schemes.js';
import { atOf } from './helpers.js';

const mirrorOf = (pts) => pts.map((p) => ({ x: W - p.x, y: L - p.y }));

test('奇襲の道：城攻めでは、城壁と敵の門の線（y=27）に立てない点を置かない。赤青は鏡写し', () => {
  const b = battleOn('shiro');
  for (const y0 of [8, 10.5, 12]) {
    for (const edgeX of [1, 19, 8.5, 10]) {
      const r = kishuuRoute(b.map, 'red', edgeX, y0, 27, 4, b.objects);
      const bl = kishuuRoute(b.map, 'blue', W - edgeX, L - y0, L - 27, 4, b.objects);
      assert.deepEqual(bl, mirrorOf(r));
      r.slice(0, -1).forEach((p) => assert.ok(passableFor(b.map, b.objects, p.x, p.y, 'red'), `${edgeX} ${JSON.stringify(p)}`));
      assert.ok(!r.some((p) => p.y === 27 && Math.abs(p.x - 10) <= 1.5 && p !== r.at(-1)));
    }
  }
  // 以前は y=27 で x=8.53125（青の門の中）に寄せていた（objects なしだとそうなる）
  const r = kishuuRoute(b.map, 'red', 8.5, 22, 31, 1, b.objects);
  assert.ok(kishuuRoute(b.map, 'red', 8.5, 22, 31, 1).some((p) => p.y === 27 && p.x === 8.53125));
  assert.ok(!r.some((p) => p.y === 27), JSON.stringify(r));
  r.slice(0, -1).forEach((p) => assert.ok(passableFor(b.map, b.objects, p.x, p.y, 'red')));
});

test('奇襲の道：川では、端の近くの橋（x 3..5 / 15..17）を通る。赤青は鏡写し', () => {
  const b = battleOn('kawa');
  const r = kishuuRoute(b.map, 'red', 1, 9, 34, 4, b.objects);
  const bl = kishuuRoute(b.map, 'blue', 19, 31, 6, 4, b.objects);
  assert.deepEqual(bl, mirrorOf(r));
  const inRiverBand = r.filter((p) => p.y >= 18.5 && p.y <= 21.5);
  assert.ok(inRiverBand.length > 0);
  for (const p of inRiverBand) assert.equal(p.x, 3, 'on the near bridge, not the ford');
});

test('奇襲・持ち場の道は、戦闘の中でも橋を使い敵の門をさける（川・城攻め、赤青は鏡写し）', () => {
  for (const [mapId, x, y] of [['kawa', 2, 25], ['shiro', 9, 27], ['shiro', 3, 30]]) {
    const a = withPotions({
      slots: ['melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'healer', 'melee'],
      formation: presetFormation('gyorin'), general: 4, strategist: 9,
      schemes: [{ id: 'otoshiana', slots: [4, 5], at: atOf(x, y) }],
    });
    const b = createBattle({ seed: 3, mapId, red: a, blue: a });
    for (const slot of [4, 5]) {
      const r = b.units.find((u) => u.team === 'red' && u.slot === slot);
      const bl = b.units.find((u) => u.team === 'blue' && u.slot === slot);
      assert.deepEqual(bl.route, mirrorOf(r.route), `${mapId} slot ${slot}`);
      r.route.slice(0, -1).forEach((p) => assert.ok(passableFor(b.map, b.objects, p.x, p.y, 'red'), `${mapId} ${JSON.stringify(p)}`));
      if (mapId === 'kawa') {
        for (const p of r.route.filter((q) => q.y >= 18.5 && q.y <= 21.5)) assert.ok(Math.abs(p.x - 4) <= 1, `bridge: ${JSON.stringify(p)}`);
      }
    }
  }
});

test('近衛兵の持ち場・よみがえりの点は、橋と敵の門を考えて通れるかを決める', async () => {
  const { guardPoint } = await import('../src/sim/ultimates.js');
  const b = battleOn('kawa', army(['balance', 'balance', 'balance', 'balance', 'balance', 'melee', 'melee', 'melee', 'melee', 'melee']));
  b.guards = { red: { untilTick: 1e9 }, blue: null };
  const g = b.units.find((u) => u.team === 'red' && u.isGeneral);
  g.x = 4; g.y = 20; // 橋の上
  let onBridge = 0;
  for (const u of b.units.filter((v) => v.team === 'red' && v.role === 'balance' && !v.isGeneral)) {
    const p = guardPoint(b, u);
    if (!p) continue;
    assert.ok(passableFor(b.map, b.objects, p.x, p.y, 'red'), JSON.stringify(p));
    if (p.x !== g.x || p.y !== g.y) onBridge++;
  }
  assert.ok(onBridge > 0, 'ring points on the bridge are used');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_STATS } from '../src/sim/constants.js';
import { MAPS } from '../src/sim/maps.js';
import { SCHEMES, applySchemeOrder, tickSchemes } from '../src/sim/schemes.js';
import { resolveAttacks } from '../src/sim/combat.js';
import { moveToward, knockback, separate } from '../src/sim/movement.js';
import { objectBlocks, placeObject, tickObjects } from '../src/sim/objects.js';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';
import { atOf, withPotions } from './helpers.js';

let nextId = 0;
const mk = (role, team, slot, x, y, o = {}) => {
  const st = ROLE_STATS[role];
  return {
    id: nextId++, team, slot, role, x, y,
    hp: st.hp, maxHp: st.hp, baseMaxHp: st.hp, atk: st.atk, baseAtk: st.atk,
    range: st.range, speed: st.speed, attackTicks: st.attackTicks,
    kills: 0, scale: 1, isGeneral: false, isStrategist: false, alive: true,
    busyUntil: 0, attackReadyAt: 0, lastDamageDealtAt: -Infinity,
    bonuses: [], atkMul: 1, takenMul: 1, speedMul: 1, effects: [], rooted: false, ...o,
  };
};

// 赤の slot 0,1(,2) が計略役、slot 3 が軍師。青は敵
function setup(id, enemies, mapId = 'heigen') {
  nextId = 0;
  const units = [
    mk('balance', 'red', 0, 5, 5), mk('balance', 'red', 1, 6, 5), mk('balance', 'red', 2, 7, 5),
    mk('ranged', 'red', 3, 10, 5, { isStrategist: true, atk: 0, baseAtk: 0 }),
    ...enemies.map(([role, x, y], i) => mk(role, 'blue', i, x, y)),
  ];
  return {
    tick: 0, map: MAPS[mapId], units, events: [],
    forts: { red: { hp: 600 }, blue: { hp: 600 } },
    armies: { red: { schemes: [{ id, slots: SCHEMES[id].req.any ? [0] : [0, 1, 2].slice(0, Object.values(SCHEMES[id].req).reduce((a, b) => a + b, 0)) }], strategist: 3 }, blue: { schemes: [], strategist: null } },
    schemeUsed: { red: [false], blue: [] },
    pendingSchemes: [], zones: [], objects: [],
  };
}
const fire = (b, x, y) => {
  assert.equal(applySchemeOrder(b, 'red', { tick: 0, kind: 'scheme', scheme: 0, x, y }), 'ok');
  b.tick = 60;
  tickSchemes(b);
};
const hpOf = (b, i) => b.units.find((u) => u.team === 'blue' && u.slot === i).hp;

test('SCHEMES：地面に置く計略の表', () => {
  assert.deepEqual(SCHEMES.otoshiana.req, { balance: 2 });
  assert.deepEqual(SCHEMES.dokuana.req, { balance: 2, poison: 1 });
  assert.deepEqual(SCHEMES.sakamogi.req, { balance: 3 });
  assert.deepEqual(SCHEMES.hazeru.req, { balance: 3, bomb: 1 });
  assert.deepEqual(SCHEMES.kagemusha.req, { any: 1 });
  for (const id of ['otoshiana', 'dokuana', 'sakamogi', 'hazeru', 'kagemusha']) assert.equal(SCHEMES[id].castTicks, 60);
});

test('落とし穴：置いた直後は何も起きず、敵が半径1.5に入ると半径2の敵に20ダメージ＋足止め100刻みで消える', () => {
  const b = setup('otoshiana', [['melee', 19, 30], ['melee', 19, 31], ['melee', 19, 32]]);
  fire(b, 10, 20);
  assert.equal(b.objects.length, 1);
  assert.equal(b.objects[0].kind, 'trap');
  assert.deepEqual(b.events.at(-1), { tick: 60, type: 'object', action: 'place', kind: 'trap', team: 'red', id: 1, x: 10, y: 20 });
  // 半径1.5の外（1.8）：まだ発動しない
  b.units[4].x = 10; b.units[4].y = 21.8;
  b.units[5].x = 10; b.units[5].y = 22.1;
  b.tick = 61; tickObjects(b);
  assert.equal(b.objects.length, 1);
  // 1.4m に敵が入る。半径2 の別の敵（1.9m）も巻き込まれ、2.1m の敵は無傷
  b.units[4].y = 21.4;
  b.units[5].y = 21.9;
  b.units[6].y = 22.1;
  b.tick = 62; tickObjects(b);
  assert.equal(b.objects.length, 0);
  assert.equal(hpOf(b, 1), ROLE_STATS.melee.hp - 20);
  assert.equal(hpOf(b, 0), ROLE_STATS.melee.hp - 20); // 踏んだ敵も範囲の中
  const e = b.units[5].effects.find((x) => x.kind === 'root');
  assert.equal(e.untilTick, 62 + 100);
  assert.equal(b.units[6].effects.length, 0);
  assert.deepEqual(b.events.at(-1), { tick: 62, type: 'object', action: 'trigger', kind: 'trap', team: 'red', id: 1, x: 10, y: 20 });
});

test('落とし穴：味方は踏んでも発動しない', () => {
  const b = setup('otoshiana', [['melee', 30, 30]]);
  fire(b, 10, 20);
  b.units[0].x = 10; b.units[0].y = 20;
  b.tick = 61; tickObjects(b);
  assert.equal(b.objects.length, 1);
});

test('毒落とし穴：落とし穴の効果に加えて、毒ゾーン（4/秒・160刻み・noHeal）が残る', () => {
  const b = setup('dokuana', [['melee', 19, 30]]);
  b.armies.red.schemes[0].slots = [0, 1, 2];
  fire(b, 10, 20);
  b.units[4].x = 10; b.units[4].y = 20.5;
  b.tick = 61; tickObjects(b);
  assert.equal(b.objects.length, 0);
  assert.equal(hpOf(b, 0), ROLE_STATS.melee.hp - 20);
  assert.ok(b.units[4].effects.some((x) => x.kind === 'root'));
  const z = b.zones.find((q) => q.kind === 'poison');
  assert.equal(z.dps, 4);
  assert.equal(z.untilTick, 61 + 160);
  assert.equal(z.team, 'red');
});

test('逆茂木：幅6・厚み0.6・体力150の柵。どちらのチームも入れない', () => {
  const b = setup('sakamogi', [['melee', 10, 21]]);
  fire(b, 10, 20);
  const f = b.objects[0];
  assert.equal(f.kind, 'fence');
  assert.equal(f.hp, 150);
  assert.equal(f.halfW, 3);
  assert.equal(f.halfT, 0.3);
  assert.equal(objectBlocks(b, 10, 20), true);
  assert.equal(objectBlocks(b, 13, 20.29), true);
  assert.equal(objectBlocks(b, 13.1, 20), false);
  assert.equal(objectBlocks(b, 10, 20.31), false);
  assert.equal(objectBlocks(b, 10, 20.1, 10, 20.2), false); // 中にいる柵からの移動は止めない
  // 青（敵）も赤（味方）も、柵の手前で止まる
  for (const [team, y0, y1] of [['blue', 21, 19], ['red', 19, 21]]) {
    const u = mk('melee', team, 0, 10, y0);
    for (let t = 0; t < 100; t++) moveToward(u, { x: 10, y: y1 }, b.map, 0.05, 0, 0, b.objects);
    assert.ok(Math.abs(u.y - 20) >= 0.3, `${team} ${u.y}`);
    assert.ok(Math.abs(u.y - y0) < 0.8, `${team} ${u.y}`);
  }
});

test('逆茂木：すでに柵の中にいる鬼は出られる（入るのだけが止められる）。押し離し・吹き飛ばしも柵を越えない', () => {
  const b = setup('sakamogi', []);
  fire(b, 10, 20);
  const inside = mk('melee', 'blue', 0, 10, 20.1);
  for (let t = 0; t < 20; t++) moveToward(inside, { x: 10, y: 30 }, b.map, 0.05, 0, 0, b.objects);
  assert.ok(inside.y > 20.3, `${inside.y}`);
  // 吹き飛ばし：柵の手前で止まる
  const k = mk('melee', 'blue', 1, 10, 21);
  knockback(k, 10, 22, 3, b.map, b.objects);
  assert.ok(k.y >= 20.3, `${k.y}`);
  assert.ok(k.y < 21);
  // 押し離し：柵の向こうへは押し込まれない
  const a = mk('melee', 'blue', 2, 10, 20.35);
  const c = mk('melee', 'blue', 3, 10, 20.6);
  separate([a, c], b.map, b.objects);
  assert.ok(a.y >= 20.3);
});

test('柵の攻撃：相手がいなければ敵の柵を、射程+0.5以内なら攻撃する。体力0で消える', () => {
  const b = setup('sakamogi', [['melee', 10, 21.6], ['melee', 20, 30]]);
  fire(b, 10, 20); // 柵の縁(20.3)から青0は1.3m：射程1.2+0.5以内
  // 赤（計略役）は自分の柵を攻撃しない。赤の軍師と青だけ残す
  b.units = b.units.filter((u) => u.team === 'blue' || u.slot === 3);
  resolveAttacks(b);
  const f = b.objects[0];
  assert.equal(f.hp, 150 - ROLE_STATS.melee.atk);
  assert.equal(b.events.at(-1).to, `object:${f.id}`);
  // 体力0で、tickObjects が消す
  f.hp = 0;
  tickObjects(b);
  assert.equal(b.objects.length, 0);
  assert.deepEqual(b.events.at(-1), { tick: 60, type: 'object', action: 'destroy', kind: 'fence', team: 'red', id: 1, x: 10, y: 20 });
});

test('柵の攻撃：射程の外の柵は攻撃しない', () => {
  const b = setup('sakamogi', [['melee', 10, 23]]);
  fire(b, 10, 20);
  b.units = b.units.filter((u) => u.team === 'blue');
  resolveAttacks(b); // 柵まで2.7m
  assert.equal(b.objects[0].hp, 150);
  assert.equal(b.events.filter((e) => e.type === 'attack').length, 0);
});

test('柵の攻撃：射程内に敵がいれば、隣の柵ではなく敵を攻撃する', () => {
  const b = setup('sakamogi', [['melee', 10, 20.8]]);
  fire(b, 10, 20);
  const foe = b.units[0];
  foe.x = 10; foe.y = 21.5; // 青から0.7m
  b.units = b.units.filter((u) => u === foe || u.team === 'blue');
  resolveAttacks(b);
  assert.equal(b.objects[0].hp, 150);
  const blue = b.units.find((u) => u.team === 'blue');
  const att = b.events.filter((e) => e.type === 'attack' && e.from === blue.id);
  assert.equal(att.length, 1);
  assert.equal(att[0].to, foe.id);
});

test('柵の攻撃：相手が射程の外で、まっすぐな道を柵がふさいでいれば、その柵を攻撃する', () => {
  const b = setup('sakamogi', [['melee', 10, 20.8]]);
  fire(b, 10, 20);
  const foe = b.units[0];
  foe.x = 10; foe.y = 19; // 柵の向こう、1.8m（射程1.2の外）
  b.units = b.units.filter((u) => u === foe || u.team === 'blue');
  resolveAttacks(b);
  const f = b.objects[0];
  assert.equal(f.hp, 150 - ROLE_STATS.melee.atk);
  assert.equal(foe.hp, foe.maxHp);
  assert.deepEqual(b.events.filter((e) => e.type === 'attack').map((e) => e.to), [`object:${f.id}`]);
});

test('影武者：旗に釣られるのは戦う鬼だけ（ヒーラー・軍師は通常の目標のまま）', () => {
  const run = (role, extra) => {
    // 旗に釣られるのは敵兵優先の鬼
    const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: army({ stances: Array(10).fill('attack') }) });
    b.teams.blue.waypoint = { x: 10, y: 40 };
    placeObject(b, { kind: 'decoy', team: 'red', x: 10, y: 24, radius: 10, untilTick: 999 });
    const u = b.units.find((q) => q.team === 'blue' && q.slot === 6);
    u.x = 10; u.y = 31;
    if (role) { u.role = role; }
    Object.assign(u, extra);
    for (let t = 0; t < 40; t++) stepBattle(b, {});
    return u.y;
  };
  assert.ok(run(null, {}) < 30); // 戦う鬼は旗へ
  assert.ok(run('healer', { atk: 0, baseAtk: 0 }) > 31); // 戦わない鬼は旗を無視して離れていく
});

test('爆ぜる柵：壊れたとき半径3の敵に40ダメージ（味方と半径の外は無傷）', () => {
  const b = setup('hazeru', [['melee', 10, 22], ['melee', 10, 24], ['melee', 10, 30]]);
  b.armies.red.schemes[0].slots = [0, 1, 2];
  fire(b, 10, 20);
  assert.equal(b.objects[0].explode.damage, 40);
  b.objects[0].hp = 0;
  b.tick = 61; tickObjects(b);
  assert.equal(b.objects.length, 0);
  assert.equal(hpOf(b, 0), ROLE_STATS.melee.hp - 40);
  assert.equal(hpOf(b, 1), ROLE_STATS.melee.hp);
  assert.equal(hpOf(b, 2), ROLE_STATS.melee.hp);
  assert.equal(b.units[0].hp, ROLE_STATS.balance.hp);
});

test('影武者：旗を300刻み置く。旗から10m以内で相手のいない敵は旗へ向かう', () => {
  const b = setup('kagemusha', []);
  b.units.push(mk('melee', 'blue', 0, 10, 28), mk('melee', 'blue', 1, 10, 36));
  fire(b, 10, 20);
  assert.equal(b.objects[0].kind, 'decoy');
  assert.equal(b.objects[0].untilTick, 60 + 300);
  b.tick = 360; tickObjects(b);
  assert.equal(b.objects.length, 0);
});

test('影武者の旗に向かう（戦闘全体）：旗なしだと離れていく鬼が、旗のある試合では旗へ近づく', () => {
  const run = (withDecoy) => {
    // 旗に釣られるのは敵兵優先の鬼
    const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: army({ stances: Array(10).fill('attack') }) });
    b.teams.blue.waypoint = { x: 10, y: 40 };
    if (withDecoy) placeObject(b, { kind: 'decoy', team: 'red', x: 10, y: 24, radius: 10, untilTick: 999 });
    const u = b.units.find((q) => q.team === 'blue' && q.slot === 6);
    u.x = 10; u.y = 31;
    for (let t = 0; t < 40; t++) stepBattle(b, {});
    return u.y;
  };
  assert.ok(run(false) > 31);
  assert.ok(run(true) < 30);
});

// ---- 戦闘全体 ----
const army = (over = {}) => withPotions({
  slots: ['melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'balance'],
  formation: presetFormation('gyorin'), general: 3, strategist: 9, schemes: [], ...over,
});

test('谷道を逆茂木でふさぐと、敵は柵を壊して3600刻み以内に抜ける', () => {
  const red = army({ schemes: [{ id: 'sakamogi', slots: [3, 4, 5], at: atOf(10, 20) }] });
  const blue = army();
  const b = createBattle({ seed: 3, mapId: 'tanimichi', red, blue });
  let placedAt = null;
  let brokenAt = null;
  let through = null;
  while (!b.result) {
    stepBattle(b, b.tick === 0 ? { red: [{ tick: 0, kind: 'scheme', scheme: 0, x: 10, y: 20 }, { tick: 0, kind: 'move', x: 10, y: 6 }] } : {});
    if (placedAt === null && b.objects.some((o) => o.kind === 'fence')) placedAt = b.tick;
    if (placedAt !== null && brokenAt === null && !b.objects.some((o) => o.kind === 'fence')) brokenAt = b.tick;
    if (through === null && b.units.some((u) => u.team === 'blue' && u.alive && u.y < 19)) through = b.tick;
    // 柵のあるあいだ、柵の中には誰もいない
    for (const f of b.objects) for (const u of b.units) if (u.alive) assert.ok(!(Math.abs(u.x - f.x) <= f.halfW && Math.abs(u.y - f.y) <= f.halfT), `tick ${b.tick} unit ${u.id} in fence`);
  }
  assert.ok(placedAt !== null, 'fence placed');
  assert.ok(brokenAt !== null, 'fence broken');
  assert.ok(through !== null && through < 3600, `through ${through}`);
  // 柵が敵を実際に足止めした：最初に抜けたのは、柵が壊れたあと
  assert.ok(through >= brokenAt, `through ${through} before broken ${brokenAt}`);
});

// ---- 鏡写し ----
test('両チームが点対称に柵・罠・影武者を置いても、毎刻み鏡写し', () => {
  // 同じ役職の枠を使うので、計略は別の枠に割り当てる
  const mixedArmy = withPotions({
    slots: ['balance', 'balance', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'melee', 'ranged'],
    formation: presetFormation('gyorin'), general: 2, strategist: 9,
    schemes: [{ id: 'sakamogi', slots: [3, 4, 5], at: atOf(9.5, 21) }, { id: 'otoshiana', slots: [0, 1], at: atOf(10.5, 17.25) }, { id: 'kagemusha', slots: [8], at: atOf(8, 22) }],
  });
  for (const mapId of ['heigen', 'tanimichi', 'mori']) {
    const b = createBattle({ seed: 5, mapId, red: mixedArmy, blue: mixedArmy });
    const red = [
      { tick: 0, kind: 'scheme', scheme: 0, x: 9.5, y: 21 },
      { tick: 0, kind: 'scheme', scheme: 1, x: 10.5, y: 17.25 },
      { tick: 10, kind: 'scheme', scheme: 2, x: 8, y: 22 },
    ];
    const blue = red.map((o) => ({ ...o, x: 20 - o.x, y: 40 - o.y }));
    let objs = 0;
    while (!b.result) {
      const t = b.tick;
      stepBattle(b, { red: red.filter((o) => o.tick === t), blue: blue.filter((o) => o.tick === t) });
      objs += b.events.filter((e) => e.type === 'object' && e.tick === t).length;
      for (let k = 0; k < 10; k++) {
        const r = b.units[k];
        const bl = b.units[10 + k];
        if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp || bl.alive !== r.alive) assert.fail(`${mapId} tick ${b.tick} slot ${k}`);
      }
      const reds = b.objects.filter((o) => o.team === 'red');
      const blues = b.objects.filter((o) => o.team === 'blue');
      assert.equal(reds.length, blues.length, `${mapId} tick ${b.tick}`);
      reds.forEach((o, i) => {
        assert.equal(blues[i].x, 20 - o.x);
        assert.equal(blues[i].y, 40 - o.y);
        assert.equal(blues[i].hp, o.hp);
      });
    }
    assert.equal(b.result.winner, 'draw', mapId);
    assert.ok(objs >= 6, `${mapId}: objects used (${objs})`);
  }
});

test('爆ぜる柵と落とし穴が同じ刻みに点対称で壊れ・発動しても、毎刻み鏡写し', () => {
  const a = withPotions({
    slots: ['balance', 'balance', 'balance', 'healer', 'melee', 'balance', 'balance', 'melee', 'ranged', 'ranged'],
    formation: presetFormation('gyorin'), general: 4, strategist: 9,
    schemes: [{ id: 'hazeru', slots: [0, 1, 2, 3], at: atOf(10, 19.5) }, { id: 'otoshiana', slots: [5, 6], at: atOf(9, 21) }, { id: 'kagemusha', slots: [7], at: atOf(10, 16) }],
  });
  a.potions[3] = 'bomb';
  for (const mapId of ['heigen', 'tanimichi', 'mori', 'kawa']) {
    const b = createBattle({ seed: 9, mapId, red: a, blue: a });
    const red = [
      { tick: 0, kind: 'scheme', scheme: 0, x: 10, y: 19.5 },
      { tick: 0, kind: 'scheme', scheme: 1, x: 9, y: 21 },
      { tick: 0, kind: 'scheme', scheme: 2, x: 10, y: 16 },
    ];
    const blue = red.map((o) => ({ ...o, x: 20 - o.x, y: 40 - o.y }));
    const seen = {};
    while (!b.result) {
      const t = b.tick;
      stepBattle(b, { red: red.filter((o) => o.tick === t), blue: blue.filter((o) => o.tick === t) });
      for (const e of b.events) if (e.type === 'object' && e.tick === t) seen[e.action + e.kind] = (seen[e.action + e.kind] ?? 0) + 1;
      for (let k = 0; k < 10; k++) {
        const r = b.units[k];
        const bl = b.units[10 + k];
        if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp || bl.alive !== r.alive) assert.fail(`${mapId} tick ${b.tick} slot ${k}`);
      }
    }
    assert.equal(b.result.winner, 'draw', mapId);
    assert.equal(seen.triggertrap % 2, 0, `${mapId} ${JSON.stringify(seen)}`);
    assert.ok(seen.triggertrap >= 2, `${mapId} traps ${JSON.stringify(seen)}`);
    assert.ok(seen.destroyfence >= 2, `${mapId} fences ${JSON.stringify(seen)}`);
  }
});

test('物の出来事（place・trigger・destroy）には物の id が入る', () => {
  const b = { tick: 0, units: [mk('melee', 'blue', 0, 10, 10)], events: [], zones: [], objects: [] };
  const trap = placeObject(b, { kind: 'trap', team: 'red', x: 10, y: 10, radius: 1.5, effectRadius: 2, damage: 1, rootTicks: 1, source: 't', poison: null });
  const fence = placeObject(b, { kind: 'fence', team: 'red', x: 5, y: 30, halfW: 3, halfT: 0.3, hp: 0, explode: null });
  assert.deepEqual(b.events.filter((e) => e.action === 'place').map((e) => e.id), [trap.id, fence.id]);
  tickObjects(b);
  assert.equal(b.events.find((e) => e.action === 'trigger').id, trap.id);
  assert.equal(b.events.find((e) => e.action === 'destroy').id, fence.id);
});

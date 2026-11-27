import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_STATS, BONUS_RULES } from '../src/sim/constants.js';
import { MAPS } from '../src/sim/maps.js';
import { BONUSES, computeBonuses, bonusAtkMul, bonusTakenMul } from '../src/sim/bonuses.js';
import { damage } from '../src/sim/combat.js';

let nextId = 0;
const mk = (role, team, x, y, o = {}) => {
  const st = ROLE_STATS[role];
  return {
    id: nextId++, team, slot: 0, role, x, y,
    hp: st.hp, maxHp: st.hp, baseMaxHp: st.hp, atk: st.atk, baseAtk: st.atk,
    range: st.range, speed: st.speed, attackTicks: st.attackTicks,
    kills: 0, scale: 1, isGeneral: false, isStrategist: false, alive: true,
    busyUntil: 0, attackReadyAt: 0, lastDamageDealtAt: -Infinity, slowUntil: 0,
    bonuses: [], atkMul: 1, takenMul: 1, ...o,
  };
};
const plain = MAPS.heigen;
// 既存の5つだけを見るための補助：遠くの味方4体（背水の陣・陣頭指揮を起こさない）を足して、古い5つの id だけ返す
const OLD = ['kogun', 'ikki', 'yuumou', 'senpuku', 'shikaku'];
const old = (g, allies, ...rest) => {
  const pad = [0, 1, 2, 3].map(() => mk('healer', g.team, 0, g.team === 'red' ? 0 : 40));
  return computeBonuses(g, [...allies, ...pad], ...rest).filter((id) => OLD.includes(id));
};

test('孤軍奮闘：遠距離の将が5m以内に味方なしで発動、味方が来たら消える', () => {
  const g = mk('ranged', 'red', 10, 10, { isGeneral: true });
  const far = mk('melee', 'red', 10, 16);
  assert.deepEqual(old(g, [g, far], [], plain, 0), ['kogun']);
  assert.equal(g.atkMul, 1.2);
  const near = mk('melee', 'red', 10, 15);
  assert.deepEqual(old(g, [g, far, near], [], plain, 1), []);
  assert.equal(g.atkMul, 1);
  const dead = mk('melee', 'red', 10, 11, { alive: false });
  assert.deepEqual(old(g, [g, dead], [], plain, 2), ['kogun']);
});

test('一騎当千：近接の将が孤立しているとき。バランスの将には出ない', () => {
  const g = mk('melee', 'red', 10, 10, { isGeneral: true });
  assert.deepEqual(old(g, [g], [], plain, 0), ['ikki']);
  const b = mk('balance', 'red', 10, 10, { isGeneral: true });
  assert.deepEqual(old(b, [b], [], plain, 0), []);
  const mate = mk('melee', 'red', 10, 14);
  assert.deepEqual(old(g, [g, mate], [], plain, 0), []);
});

test('勇猛果敢で被ダメージ0.8倍', () => {
  const g = mk('balance', 'red', 10, 10, { isGeneral: true });
  const foe = mk('balance', 'blue', 10, 12.5);
  assert.deepEqual(old(g, [g], [foe], plain, 0), ['yuumou']);
  assert.equal(g.takenMul, 0.8);
  assert.equal(bonusTakenMul(g), 0.8);
  const attacker = mk('balance', 'blue', 10, 11);
  assert.equal(damage(attacker, g), ROLE_STATS.balance.atk * 0.8);
  const away = mk('balance', 'blue', 10, 13.5);
  assert.deepEqual(old(g, [g], [away], plain, 1), []);
  assert.equal(g.takenMul, 1);
  const deadFoe = mk('balance', 'blue', 10, 11, { alive: false });
  assert.deepEqual(old(g, [g], [deadFoe], plain, 2), []);
});

test('潜伏：森の中で100刻み以上攻撃していないとき', () => {
  const mori = MAPS.mori;
  const g = mk('balance', 'red', 10, 20, { isGeneral: true, lastDamageDealtAt: 50 });
  assert.deepEqual(old(g, [g], [], mori, 149), []);
  assert.deepEqual(old(g, [g], [], mori, 150), ['senpuku']);
  assert.equal(g.atkMul, 1.5);
  assert.deepEqual(old(g, [g], [], plain, 500), []);
  const fresh = mk('balance', 'red', 10, 20, { isGeneral: true });
  assert.deepEqual(old(fresh, [fresh], [], mori, 0), ['senpuku']);
});

test('刺客：敵陣の奥。赤は y>30、青は y<10', () => {
  const r = mk('balance', 'red', 10, 30.5, { isGeneral: true });
  assert.deepEqual(old(r, [r], [], plain, 0), ['shikaku']);
  r.y = 30;
  assert.deepEqual(old(r, [r], [], plain, 0), []);
  const b = mk('balance', 'blue', 10, 9.5, { isGeneral: true });
  assert.deepEqual(old(b, [b], [], plain, 0), ['shikaku']);
  b.y = 10;
  assert.deepEqual(old(b, [b], [], plain, 0), []);
});

test('重なったら掛け算。死んだ将は空', () => {
  const g = mk('melee', 'red', 10, 30.5, { isGeneral: true });
  assert.deepEqual(old(g, [g], [], plain, 0), ['ikki', 'shikaku']);
  assert.equal(bonusAtkMul(g), 1.2 * 1.2);
  assert.equal(BONUSES.senpuku.atkMul, 1.5);
  g.alive = false;
  assert.deepEqual(old(g, [g], [], plain, 0), []);
  assert.equal(g.atkMul, 1);
  assert.equal(g.takenMul, 1);
});

const has = (g, allies, enemies, map, tick, ctx, id) => computeBonuses(g, allies, enemies, map, tick, ctx).includes(id);

test('潜伏という名前で、id は senpuku', () => {
  assert.equal(BONUSES.senpuku.name, '潜伏');
  assert.equal(BONUSES.senpuku.id, 'senpuku');
  assert.equal(BONUSES.fukuhei, undefined);
});

test('一番槍：最初に当てたのが将なら300刻み atk×1.3', () => {
  const g = mk('balance', 'red', 10, 10, { isGeneral: true });
  const fs = { team: 'red', unitId: g.id, tick: 100 };
  assert.ok(has(g, [g], [], plain, 101, { firstStrike: fs }, 'ichibanyari'));
  assert.equal(g.atkMul, 1.3);
  assert.ok(has(g, [g], [], plain, 400, { firstStrike: fs }, 'ichibanyari'));
  assert.ok(!has(g, [g], [], plain, 401, { firstStrike: fs }, 'ichibanyari'));
  assert.ok(!has(g, [g], [], plain, 101, { firstStrike: { team: 'red', unitId: g.id + 1, tick: 100 } }, 'ichibanyari'));
  assert.ok(!has(g, [g], [], plain, 101, { firstStrike: { tie: true } }, 'ichibanyari'));
  assert.ok(!has(g, [g], [], plain, 101, { firstStrike: null }, 'ichibanyari'));
  assert.ok(!has(g, [g], [], plain, 101, undefined, 'ichibanyari'));
});

test(`陣頭指揮：将が最前なら${BONUS_RULES.commandRadius}m以内の味方（将以外）の atk×commandAtkMul`, () => {
  const g = mk('balance', 'red', 10, 20, { isGeneral: true });
  const near = mk('melee', 'red', 10, 17);
  const far = mk('melee', 'red', 10, 10);
  assert.ok(has(g, [g, near, far], [], plain, 0, undefined, 'jintou'));
  assert.equal(near.atkMul, BONUS_RULES.commandAtkMul);
  assert.equal(far.atkMul, 1);
  assert.equal(g.atkMul, 1);
  // 半径の境界：ちょうど内側（6m 未満）は強化され、外側（6m を超える）は強化されない
  const inside = mk('melee', 'red', 10, 20 - (BONUS_RULES.commandRadius - 0.01));
  const outside = mk('melee', 'red', 10, 20 - (BONUS_RULES.commandRadius + 0.01));
  assert.ok(has(g, [g, inside, outside], [], plain, 0, undefined, 'jintou'));
  assert.equal(inside.atkMul, BONUS_RULES.commandAtkMul);
  assert.equal(outside.atkMul, 1);
  // 将より前に味方がいる
  const ahead = mk('melee', 'red', 10, 21);
  near.atkMul = 1;
  assert.ok(!has(g, [g, near, ahead], [], plain, 0, undefined, 'jintou'));
  assert.equal(near.atkMul, 1);
  // 同じなら将を優先。死んでいる味方は数えない
  ahead.y = 20;
  assert.ok(has(g, [g, near, ahead], [], plain, 0, undefined, 'jintou'));
  const deadAhead = mk('melee', 'red', 10, 25, { alive: false });
  assert.ok(has(g, [g, near, deadAhead], [], plain, 0, undefined, 'jintou'));
});

test('陣頭指揮：青は y 最小が前', () => {
  const g = mk('balance', 'blue', 10, 20, { isGeneral: true });
  const behind = mk('melee', 'blue', 10, 22);
  const ahead = mk('melee', 'blue', 10, 19);
  assert.ok(has(g, [g, behind], [], plain, 0, undefined, 'jintou'));
  assert.ok(!has(g, [g, behind, ahead], [], plain, 0, undefined, 'jintou'));
});

test('獅子奮迅：kills>=3 で attackRate×1.3', () => {
  const g = mk('melee', 'red', 10, 10, { isGeneral: true, kills: 2 });
  assert.ok(!has(g, [g], [], plain, 0, undefined, 'shishi'));
  assert.equal(g.attackRateMul, 1);
  g.kills = 3;
  assert.ok(has(g, [g], [], plain, 0, undefined, 'shishi'));
  assert.equal(g.attackRateMul, 1.3);
});

test('人の和：5m以内に生きた味方5体以上で taken×0.85', () => {
  const g = mk('balance', 'red', 10, 10, { isGeneral: true });
  const mates = [0, 1, 2, 3, 4].map((i) => mk('melee', 'red', 10 + i * 0.5, 12));
  assert.ok(!has(g, [g, ...mates.slice(0, 4)], [], plain, 0, undefined, 'hitonowa'));
  assert.ok(has(g, [g, ...mates], [], plain, 0, undefined, 'hitonowa'));
  assert.equal(g.takenMul, 0.85);
  mates[4].alive = false;
  assert.ok(!has(g, [g, ...mates], [], plain, 0, undefined, 'hitonowa'));
  mates[4].alive = true;
  mates[4].y = 16;
  assert.ok(!has(g, [g, ...mates], [], plain, 0, undefined, 'hitonowa'));
});

test('仁王立ち：バランスの将が壁から3m以内で止まっているとき taken×0.75', () => {
  const tani = MAPS.tanimichi; // 壁 x:0..7, y:14..26
  const g = mk('balance', 'red', 9.5, 20, { isGeneral: true, prevX: 9.5, prevY: 20 });
  const crowd = [0, 1, 2, 3].map(() => mk('healer', 'red', 0, 0)); // 背水の陣を起こさない
  assert.ok(has(g, [g, ...crowd], [], tani, 0, undefined, 'niou'));
  assert.equal(g.takenMul, 0.75);
  g.prevY = 20.05;
  assert.ok(!has(g, [g, ...crowd], [], tani, 0, undefined, 'niou'));
  g.prevY = 20.04;
  assert.ok(has(g, [g, ...crowd], [], tani, 0, undefined, 'niou'));
  g.y = 10; g.prevY = 10;
  assert.ok(!has(g, [g, ...crowd], [], tani, 0, undefined, 'niou'));
  const m = mk('melee', 'red', 9.5, 20, { isGeneral: true, prevX: 9.5, prevY: 20 });
  assert.ok(!has(m, [m], [], tani, 0, undefined, 'niou'));
  const flat = mk('balance', 'red', 9.5, 20, { isGeneral: true, prevX: 9.5, prevY: 20 });
  assert.ok(!has(flat, [flat], [], plain, 0, undefined, 'niou'));
});

test('地の利：遠距離の将が高台の上で range×1.2', () => {
  const taka = MAPS.takadai; // 高台 x:2..8, y:13..17
  const g = mk('ranged', 'red', 5, 15, { isGeneral: true });
  assert.ok(has(g, [g], [], taka, 0, undefined, 'chinori'));
  assert.equal(g.rangeMul, 1.2);
  g.x = 10;
  assert.ok(!has(g, [g], [], taka, 0, undefined, 'chinori'));
  const m = mk('melee', 'red', 5, 15, { isGeneral: true });
  assert.ok(!has(m, [m], [], taka, 0, undefined, 'chinori'));
});

test('窮鼠猫を噛む：hp が maxHp の30%未満で atk×1.4', () => {
  const g = mk('balance', 'red', 10, 10, { isGeneral: true });
  g.hp = g.maxHp * 0.3;
  assert.ok(!has(g, [g], [], plain, 0, undefined, 'kyuso'));
  g.hp = g.maxHp * 0.3 - 0.01;
  assert.ok(has(g, [g], [], plain, 0, undefined, 'kyuso'));
  assert.equal(g.atkMul, 1.4);
});

test('背水の陣：将以外の生きている味方が3体以下で taken×0.8', () => {
  const g = mk('balance', 'red', 10, 10, { isGeneral: true });
  const mates = [0, 1, 2, 3].map((i) => mk('melee', 'red', 10, 30 + i));
  assert.ok(!has(g, [g, ...mates], [], plain, 0, undefined, 'haisui'));
  mates[3].alive = false;
  assert.ok(has(g, [g, ...mates], [], plain, 0, undefined, 'haisui'));
  assert.equal(g.takenMul, 0.8);
});

test('渡河の勇：将が川の中で speed×2', () => {
  const kawa = MAPS.kawa; // 川 y:18.5..21.5
  const g = mk('balance', 'red', 10, 20, { isGeneral: true });
  assert.ok(has(g, [g], [], kawa, 0, undefined, 'toka'));
  assert.equal(g.speedMul, 2);
  g.y = 22;
  assert.ok(!has(g, [g], [], kawa, 0, undefined, 'toka'));
  assert.equal(g.speedMul, 1);
  g.y = 20;
  assert.ok(!has(g, [g], [], plain, 0, undefined, 'toka'));
});

// ---- battle.firstStrike ----
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { resolveAttacks } from '../src/sim/combat.js';
import { presetFormation } from '../src/sim/formations.js';
import { withPotions } from './helpers.js';

const army = () => withPotions({
  slots: ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance'],
  formation: presetFormation('gyorin'), general: 2, strategist: 9, schemes: [],
});

test('firstStrike：最初は null。最初の一撃を当てたのが将なら記録される', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: army() });
  assert.equal(b.firstStrike, null);
  b.units.forEach((u, i) => { u.x = 1 + (i % 10) * 1.5; u.y = i < 10 ? 2 : 38; u.attackReadyAt = 1000; });
  const g = b.units[2];
  const foe = b.units[10];
  g.x = 10; g.y = 20; g.attackReadyAt = 0;
  foe.x = 10; foe.y = 20.5;
  resolveAttacks(b);
  assert.deepEqual(b.firstStrike, { team: 'red', unitId: g.id, tick: 0 });
  b.tick = 5; g.attackReadyAt = 0;
  resolveAttacks(b);
  assert.equal(b.firstStrike.tick, 0);
});

test('firstStrike：同じ刻みに赤と青が当てたら { tie: true }（誰も一番槍にならない）', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: army() });
  b.units.forEach((u, i) => { u.x = 1 + (i % 10) * 1.5; u.y = i < 10 ? 2 : 38; u.attackReadyAt = 1000; });
  const r = b.units[2]; const bl = b.units[12];
  r.x = 10; r.y = 20; bl.x = 10; bl.y = 20.5; r.attackReadyAt = 0; bl.attackReadyAt = 0;
  resolveAttacks(b);
  assert.deepEqual(b.firstStrike, { tie: true });
  assert.ok(!has(r, [r], [], plain, 1, { firstStrike: b.firstStrike }, 'ichibanyari'));
});

test('firstStrike：鏡写しの試合では最初の交戦で必ず tie になる', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: army() });
  while (!b.result && !b.firstStrike) stepBattle(b, {});
  assert.deepEqual(b.firstStrike, { tie: true });
});

test('prevX/prevY：移動の前の位置を毎刻み覚える', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: army(), blue: army() });
  const u = b.units[0];
  assert.equal(u.prevX, u.x);
  const before = { x: u.x, y: u.y };
  stepBattle(b, {});
  assert.deepEqual({ x: u.prevX, y: u.prevY }, before);
});

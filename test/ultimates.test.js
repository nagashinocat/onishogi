import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';
import { ANCHOR_FORWARD } from '../src/sim/formations.js';
import { FORTS } from '../src/sim/maps.js';
import { damage } from '../src/sim/combat.js';
import { recomputeModifiers } from '../src/sim/modifiers.js';
import { ULTIMATES, ultimateRole, applyUltimateOrder, guardPoint } from '../src/sim/ultimates.js';
import { withPotions } from './helpers.js';

// role を7体（slot 0〜6）。将は slot 7（役職が違うもの）、残りは別の役職
const armyOf = (role, over = {}) => {
  const slots = Array(10).fill(role);
  slots[7] = role === 'melee' ? 'balance' : 'melee';
  slots[8] = role === 'ranged' ? 'melee' : 'ranged';
  slots[9] = role === 'healer' ? 'ranged' : 'healer';
  return withPotions({ slots, formation: presetFormation('gyorin'), general: 7, strategist: null, schemes: [], ...over });
};
const mk = (role, mapId = 'heigen', over = {}) => ({ seed: 3, mapId, red: armyOf(role, over), blue: armyOf(role, over) });
const u = (b, team, slot) => b.units.find((x) => x.team === team && x.slot === slot);
const ult = (role) => ({ tick: 0, kind: 'ultimate', role });
const kill = (b, unit, at = 0) => { unit.alive = false; unit.hp = 0; unit.diedAt = at; };

test('ULTIMATES の表と、ultimateRole（将・軍師は数えない）', () => {
  assert.deepEqual(['melee', 'balance', 'ranged', 'healer'].map((r) => [ULTIMATES[r].id, ULTIMATES[r].name]),
    [['berserker', 'バーサーカー'], ['konoe', '近衛兵'], ['hyappatsu', '百発万中'], ['tenshi', '戦場の天使']]);
  assert.equal(ultimateRole(armyOf('melee')), 'melee');
  // 近接5体のうち1体が将 → 4体しか数えない
  const five = armyOf('melee', { slots: ['melee', 'melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'healer', 'healer'], general: 0 });
  assert.equal(ultimateRole(five), null);
  // 軍師も数えない
  const s = armyOf('melee', { slots: ['melee', 'melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'healer', 'healer'], general: 5, strategist: 4 });
  assert.equal(ultimateRole(withPotions(s)), null);
  const ok = withPotions({ ...s, strategist: 6 });
  assert.equal(ultimateRole(ok), 'melee');
});

test('applyUltimateOrder の判定：not-eligible / wrong-role / not-enough-alive / used / ok', () => {
  const b = createBattle({ seed: 1, mapId: 'heigen',
    red: armyOf('melee', { slots: ['melee', 'melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'healer', 'healer'], general: 0 }),
    blue: armyOf('melee') });
  assert.equal(applyUltimateOrder(b, 'red', ult('melee')), 'not-eligible');
  assert.equal(applyUltimateOrder(b, 'blue', ult('ranged')), 'wrong-role');
  for (const s of [0, 1, 2]) kill(b, u(b, 'blue', s)); // 7体のうち4体しか生きていない
  assert.equal(applyUltimateOrder(b, 'blue', ult('melee')), 'not-enough-alive');
  assert.equal(b.ultimateUsed.blue, false);
  u(b, 'blue', 2).alive = true; // 5体
  assert.equal(applyUltimateOrder(b, 'blue', ult('melee')), 'ok');
  assert.equal(b.ultimateUsed.blue, true);
  assert.ok(b.events.some((e) => e.type === 'ultimate' && e.team === 'blue' && e.id === 'berserker'));
  assert.equal(applyUltimateOrder(b, 'blue', ult('melee')), 'used');
  assert.equal(b.ultimateUsed.red, false);
});

test('stepBattle：ultimate 指示の受け付け（不正な role は bad-order）', () => {
  const b = createBattle(mk('melee'));
  assert.deepEqual(b.ultimateUsed, { red: false, blue: false });
  const r = stepBattle(b, { red: [ult('melee'), { tick: 0, kind: 'ultimate', role: 'dragon' }, { tick: 0, kind: 'ultimate' }] });
  assert.deepEqual(r.accepted.map((a) => a.status), ['ok', 'bad-order', 'bad-order']);
  assert.equal(b.ultimateUsed.red, true);
});

test('バーサーカー：近接全員の atk ×1.6・speed ×1.4・taken ×1.3、300刻みで切れる', () => {
  const b = createBattle(mk('melee'));
  recomputeModifiers(b);
  const base = [0, 3, 6].map((s) => { const m = u(b, 'red', s); return [m.atkMul, m.speedMul, m.takenMul]; }); // 陣形ボーナスなど
  const gen = u(b, 'red', 7).atkMul;
  assert.equal(applyUltimateOrder(b, 'red', ult('melee')), 'ok');
  recomputeModifiers(b);
  [0, 3, 6].forEach((s, i) => {
    const m = u(b, 'red', s);
    assert.ok(Math.abs(m.atkMul - base[i][0] * 1.6) < 1e-12);
    assert.ok(Math.abs(m.speedMul - base[i][1] * 1.4) < 1e-12);
    assert.ok(Math.abs(m.takenMul - base[i][2] * 1.3) < 1e-12);
  });
  assert.equal(u(b, 'red', 7).atkMul, gen); // 将はバランス
  b.tick = 299; recomputeModifiers(b);
  assert.ok(Math.abs(u(b, 'red', 0).atkMul - base[0][0] * 1.6) < 1e-12);
  b.tick = 300; recomputeModifiers(b);
  assert.equal(u(b, 'red', 0).atkMul, base[0][0]);
});

test('近衛兵：バランス全員の taken ×0.5、将のまわりの半径1.5の円（等間隔）を目標にする', () => {
  const b = createBattle(mk('balance'));
  const g = u(b, 'red', 7); // melee の将
  assert.equal(applyUltimateOrder(b, 'red', ult('balance')), 'ok');
  recomputeModifiers(b);
  assert.ok(Math.abs(u(b, 'red', 2).takenMul - 0.5) < 1e-12);
  assert.equal(u(b, 'red', 8).takenMul, 1);
  const pts = [0, 1, 2, 3, 4, 5, 6].map((s) => guardPoint(b, u(b, 'red', s)));
  for (const p of pts) {
    const d = Math.sqrt((p.x - g.x) ** 2 + (p.y - g.y) ** 2);
    assert.ok(Math.abs(d - 1.5) < 0.01, `radius ${d}`);
  }
  const gap = (a, c) => Math.sqrt((a.x - c.x) ** 2 + (a.y - c.y) ** 2);
  const chord = gap(pts[0], pts[1]);
  for (let k = 0; k < 7; k++) assert.ok(Math.abs(gap(pts[k], pts[(k + 1) % 7]) - chord) < 0.02);
  // 相手の軍・将・期限切れ・将が倒れたあとは目標なし
  assert.equal(guardPoint(b, u(b, 'blue', 0)), null);
  assert.equal(guardPoint(b, g), null);
  kill(b, g);
  assert.equal(guardPoint(b, u(b, 'red', 0)), null);
  g.alive = true;
  b.tick = 300;
  assert.equal(guardPoint(b, u(b, 'red', 0)), null);
});

test('近衛兵：発動すると、近衛は将のほうへ寄っていく', () => {
  const b = createBattle(mk('balance'));
  const g = u(b, 'red', 7);
  const before = [0, 3, 6].map((s) => { const m = u(b, 'red', s); return Math.hypot(m.x - g.x, m.y - g.y); });
  applyUltimateOrder(b, 'red', ult('balance'));
  for (let i = 0; i < 40; i++) stepBattle(b, {});
  const after = [0, 3, 6].map((s) => { const m = u(b, 'red', s); return Math.hypot(m.x - g.x, m.y - g.y); });
  after.forEach((d, i) => assert.ok(d < 4 && d < before[i] + 1e-9 || d < 2.5, `${before[i]} -> ${d}`));
});

// 弓だけ向かい合わせる。赤 slot 0 は (10,10)、敵の近接 (blue slot 7) は (10,22)＝12m 先
const faceOff = (mapId = 'heigen') => {
  const b = createBattle(mk('ranged', mapId));
  for (const x of b.units) { x.x = x.team === 'red' ? 2 : 18; x.y = x.team === 'red' ? 2 : 38; }
  return b;
};

test('百発万中：射程×1.5まで（煙・森を無視）の相手に ×2 の一斉射撃、あとで atk ×1.3', () => {
  const b = faceOff();
  const shooter = u(b, 'red', 0); shooter.x = 10; shooter.y = 10;
  const foe = u(b, 'blue', 7); foe.x = 10; foe.y = 22; // 12m（通常の射程9を超える）
  const far = u(b, 'blue', 8); far.x = 10; far.y = 30; // 20m：届かない
  b.zones.push({ kind: 'smoke', team: 'blue', x: 10, y: 22, radius: 3, untilTick: 999, source: 't' });
  const expected = damage(shooter, foe) * 2;
  const farHp = far.hp;
  assert.equal(applyUltimateOrder(b, 'red', ult('ranged')), 'ok');
  assert.equal(foe.hp, foe.maxHp - expected);
  assert.equal(far.hp, farHp);
  assert.equal(u(b, 'red', 0).atk, 11);
  recomputeModifiers(b);
  const boosted = shooter.atkMul;
  b.tick = 200; recomputeModifiers(b);
  assert.ok(Math.abs(boosted / shooter.atkMul - 1.3) < 1e-12);
  assert.ok(b.events.some((e) => e.type === 'attack' && e.from === shooter.id && e.to === foe.id));
});

test('百発万中：一斉射撃は同時（撃ち合っていても全員が撃つ）、とどめは通常どおり撃破扱い', () => {
  const b = faceOff();
  const a = u(b, 'red', 0); a.x = 10; a.y = 18;
  const c = u(b, 'blue', 0); c.x = 10; c.y = 22;
  a.hp = 1; c.hp = 1;
  assert.equal(applyUltimateOrder(b, 'red', ult('ranged')), 'ok');
  // 赤だけが撃つ：相手は倒れ、撃破は赤 slot 0 の手柄（kills が増える）
  assert.equal(c.alive, false);
  assert.equal(a.alive, true);
  assert.equal(a.kills, 1);
  assert.ok(b.events.some((e) => e.type === 'kill' && e.from === a.id && e.to === c.id));
  // 複数の弓が同じ相手に当たると、合算で倒す
  const b2 = faceOff();
  const t = u(b2, 'blue', 7); t.x = 10; t.y = 20; t.hp = 30;
  for (const s of [0, 1]) { const r = u(b2, 'red', s); r.x = 10 + s; r.y = 14; }
  applyUltimateOrder(b2, 'red', ult('ranged'));
  assert.equal(t.alive, false);
  assert.equal(u(b2, 'red', 0).kills + u(b2, 'red', 1).kills, 1);
});

test('戦場の天使：いちばん新しく倒れた味方（将を除く）を、ヒーラーの重心で hp 50% でよみがえらせる', () => {
  const b = createBattle(mk('healer'));
  for (const x of b.units) if (x.team === 'red') { x.x = 5; x.y = 8; }
  [[0, 4], [1, 6]].forEach(([s, y]) => { const h = u(b, 'red', s); h.y = y; });
  const v1 = u(b, 'red', 8); const v2 = u(b, 'red', 9); const gen = u(b, 'red', 7);
  kill(b, v1, 10); kill(b, v2, 30); kill(b, gen, 50);
  v2.kills = 2; v2.effects.push({ kind: 'atk', value: 2, untilTick: 999, source: 'x' });
  b.tick = 60;
  assert.equal(applyUltimateOrder(b, 'red', ult('healer')), 'ok');
  assert.equal(v2.alive, true);
  assert.equal(v2.hp, v2.maxHp * 0.5);
  assert.equal(v2.kills, 2);
  assert.deepEqual(v2.effects, []);
  assert.equal(v1.alive, false);
  assert.equal(gen.alive, false);
  assert.equal(v2.x, 5);
  assert.ok(Math.abs(v2.y - (4 + 6 + 8 * 5) / 7) < 1 / 256); // 生きているヒーラー7体（slot 0-6）の重心
});

test('戦場の天使：diedAt が同じなら id の小さいほう', () => {
  const b = createBattle(mk('healer'));
  const v1 = u(b, 'red', 8); const v2 = u(b, 'red', 9);
  kill(b, v1, 10); kill(b, v2, 10);
  assert.equal(applyUltimateOrder(b, 'red', ult('healer')), 'ok');
  assert.equal(v1.alive, true);
  assert.equal(v2.alive, false);
});

test('戦場の天使：相手がいなければ no-target で、使用済みにならない', () => {
  const b = createBattle(mk('healer'));
  kill(b, u(b, 'red', 7), 5); // 将だけ倒れている
  assert.equal(applyUltimateOrder(b, 'red', ult('healer')), 'no-target');
  assert.equal(b.ultimateUsed.red, false);
  kill(b, u(b, 'red', 8), 9);
  assert.equal(applyUltimateOrder(b, 'red', ult('healer')), 'ok');
  assert.equal(b.ultimateUsed.red, true);
});

test('戦場の天使：重心が通れなければ陣の中心（赤は砦の前6m、青は点対称）', () => {
  const rb = createBattle(mk('healer', 'tanimichi'));
  for (const t of ['red', 'blue']) for (let s = 0; s < 7; s++) {
    const h = u(rb, t, s);
    h.x = t === 'red' ? 3 : 17; h.y = t === 'red' ? 20 : 20; // 壁の中
  }
  kill(rb, u(rb, 'red', 8), 3);
  kill(rb, u(rb, 'blue', 8), 3);
  applyUltimateOrder(rb, 'red', ult('healer'));
  applyUltimateOrder(rb, 'blue', ult('healer'));
  assert.deepEqual([u(rb, 'red', 8).x, u(rb, 'red', 8).y], [FORTS.red.x, FORTS.red.y + ANCHOR_FORWARD]);
  assert.deepEqual([u(rb, 'blue', 8).x, u(rb, 'blue', 8).y], [20 - FORTS.red.x, 40 - (FORTS.red.y + ANCHOR_FORWARD)]);
});

// 赤と青が同じ軍・点対称の配置で、同じ刻みに同じ必殺技を使っても鏡写し
const mirrorRun = (role, mapId) => {
  const b = createBattle(mk(role, mapId));
  for (const x of b.units) {
    const s = x.slot;
    const rx = 5 + (s % 5) * 2.2; const ry = 16 + Math.floor(s / 5) * 2.5;
    if (x.team === 'red') { x.x = rx; x.y = ry; } else { x.x = 20 - rx; x.y = 40 - ry; }
    x.prevX = x.x; x.prevY = x.y;
  }
  if (role === 'healer') for (const t of ['red', 'blue']) { kill(b, u(b, t, 8), 0); kill(b, u(b, t, 9), 0); }
  const check = (label) => {
    for (let s = 0; s < 10; s++) {
      const r = u(b, 'red', s); const bl = u(b, 'blue', s);
      assert.equal(bl.x, 20 - r.x, `${label} slot ${s} x`);
      assert.equal(bl.y, 40 - r.y, `${label} slot ${s} y`);
      assert.equal(bl.hp, r.hp, `${label} slot ${s} hp`);
      assert.equal(bl.alive, r.alive, `${label} slot ${s} alive`);
    }
  };
  const o = { tick: 0, kind: 'ultimate', role };
  const first = stepBattle(b, { red: [o], blue: [o] });
  assert.deepEqual(first.accepted.map((a) => a.status), ['ok', 'ok']);
  check('t0');
  for (let t = 1; t < 120 && !b.result; t++) { stepBattle(b, {}); check(`t${t}`); }
  assert.ok(b.events.some((e) => e.type === 'ultimate' && e.team === 'red'));
};
for (const role of ['melee', 'balance', 'ranged', 'healer']) {
  for (const mapId of ['heigen', 'tanimichi', 'mori']) {
    test(`必殺技の鏡写し：${ULTIMATES[role].id}（${mapId}）`, () => mirrorRun(role, mapId));
  }
}

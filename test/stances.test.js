import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';
import { FORTS } from '../src/sim/maps.js';
import { validateArmy } from '../src/sim/army.js';
import { GUARD_ALLY_RADIUS, GUARD_FORT_RADIUS, RALLY_COOLDOWN, RALLY_DURATION, ROLE_STATS, STANCES } from '../src/sim/constants.js';
import { applyRallyOrder, autoStance, resolveStance } from '../src/sim/stances.js';
import { noAutoSkills, withPotions } from './helpers.js';
import { placeObject } from '../src/sim/objects.js';

const base = (over = {}) => withPotions({
  slots: ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance'],
  formation: presetFormation('gyorin'),
  general: 2,
  strategist: null,
  schemes: [],
  ...over,
});
const all = (s) => Array(10).fill(s);
const mk = (red, blue = base()) => createBattle({ seed: 3, mapId: 'heigen', red, blue });
const byId = (b, id) => b.units.find((u) => u.id === id);
const freezeBlue = (b, place) => {
  for (const u of b.units) if (u.team === 'blue') { u.holdUntil = Infinity; u.atk = 0; u.hp = 1e9; u.maxHp = 1e9; place(u); }
};
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

test('STANCES は 5つ', () => {
  assert.deepEqual([...STANCES], ['auto', 'attack', 'siege', 'guardFort', 'guardAlly']);
});

test('validateArmy：stances は省略か、10個の既知の値。違えば bad-stances', () => {
  assert.ok(validateArmy(base()).ok);
  assert.ok(validateArmy(base({ stances: all('siege') })).ok);
  assert.ok(validateArmy(base({ stances: ['auto', 'attack', 'siege', 'guardFort', 'guardAlly', 'auto', 'auto', 'auto', 'auto', 'auto'] })).ok);
  for (const bad of [all('run'), Array(9).fill('auto'), 'auto', null, [...all('auto').slice(0, 9), 3]]) {
    const v = validateArmy(base({ stances: bad }));
    assert.ok(!v.ok && v.errors.includes('bad-stances'), JSON.stringify(bad));
  }
});

test("'auto'：陣形の dy が中央値より前なら attack、それ以外は guardAlly（同じ dy はスロット番号で決まる）", () => {
  const f = { name: 'x', offsets: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ({ dx: i - 4.5, dy: [3, -3, 2, -2, 0, 0, 0, 0, 1, -1][i] })) };
  const got = f.offsets.map((_, i) => autoStance(f, i));
  // 並べると -3(1) -2(3) -1(9) 0(4) 0(5) | 0(6) 0(7) 1(8) 2(2) 3(0)
  assert.deepEqual(got, ['attack', 'guardAlly', 'attack', 'guardAlly', 'guardAlly', 'guardAlly', 'attack', 'attack', 'attack', 'guardAlly']);
  assert.equal(got.filter((s) => s === 'attack').length, 5);
});

test('resolveStance：号令中は号令、そうでなければ各自の設定（省略は auto）', () => {
  const b = mk(base({ stances: ['siege', ...all('auto').slice(1)] }));
  const u0 = byId(b, 0);
  const army = b.armies.red;
  assert.equal(resolveStance(u0, army, b.teams.red, 0), 'siege');
  assert.equal(resolveStance(byId(b, 1), army, b.teams.red, 0), autoStance(army.formation, 1));
  assert.equal(applyRallyOrder(b, 'red', { kind: 'rally', stance: 'guardFort' }), 'ok');
  assert.equal(resolveStance(u0, army, b.teams.red, 0), 'guardFort');
  assert.equal(resolveStance(u0, army, b.teams.red, RALLY_DURATION - 1), 'guardFort');
  assert.equal(resolveStance(u0, army, b.teams.red, RALLY_DURATION), 'siege');
  // 省略した軍
  const b2 = mk(base());
  assert.equal(resolveStance(byId(b2, 0), b2.armies.red, b2.teams.red, 0), autoStance(b2.armies.red.formation, 0));
});

test('号令：期限・待ち時間・bad-order', () => {
  const b = mk(base());
  const r = (stance) => stepBattle(b, { red: [{ kind: 'rally', stance }] }).accepted[0].status;
  assert.equal(r('dance'), 'bad-order');
  assert.equal(r('auto'), 'bad-order');
  const t0 = b.tick;
  assert.equal(r('siege'), 'ok');
  assert.deepEqual(b.teams.red.rally, { stance: 'siege', until: t0 + RALLY_DURATION });
  assert.equal(r('attack'), 'cooldown');
  while (b.tick < t0 + RALLY_COOLDOWN - 1) stepBattle(b, {});
  assert.equal(r('attack'), 'cooldown');
  assert.equal(r('attack'), 'ok');
  assert.deepEqual(b.teams.red.rally, { stance: 'attack', until: t0 + RALLY_COOLDOWN + RALLY_DURATION });
  // 号令は青には効かない
  assert.equal(b.teams.blue.rally, null);
});

// 計画5の暫定ルール（砦を指した移動指示＝砦攻め）を置きかえたもの
const fortWithGuards = (stance) => {
  const b = mk(base({ stances: all(stance) }));
  b.forts.blue.hp = 1e9;
  // 青：砦の前の左右に立つ守り（動かず・攻撃しない・倒れない）。敵兵優先なら狙う距離、砦への道からは 3m より遠い
  freezeBlue(b, (u) => { u.x = u.slot < 5 ? 3.5 : 16.5; u.y = 31 + (u.slot % 5); });
  for (const u of b.units) if (u.team === 'red') { u.x = 9.1 + u.slot * 0.2; u.y = 29; }
  const hit = new Set();
  for (let t = 0; t < 600; t++) {
    b.events = [];
    stepBattle(b, {});
    for (const e of b.events) if (e.type === 'attack' && e.to === 'fort:blue') hit.add(e.from);
  }
  const fighters = b.units.filter((u) => u.team === 'red' && u.atk > 0).map((u) => u.id);
  return { hit, fighters };
};

test('砦優先の鬼は、守りの敵がいても砦を叩く（敵兵優先なら守りの敵へ向かう）', () => {
  const siege = fortWithGuards('siege');
  assert.deepEqual(siege.fighters.filter((id) => !siege.hit.has(id)), [], `砦を攻撃した鬼: ${[...siege.hit]}`);
  const attack = fortWithGuards('attack');
  assert.ok(attack.hit.size < siege.hit.size, `敵兵優先で砦を叩いた鬼: ${[...attack.hit]}`);
});

test('砦優先：砦に届くなら、届く敵の鬼がいても砦を叩く', () => {
  const b = mk(base({ stances: all('siege') }));
  b.forts.blue.hp = 1e9;
  freezeBlue(b, (u) => { u.x = 19; u.y = 20; });
  const m = byId(b, 0);
  m.x = FORTS.blue.x; m.y = FORTS.blue.y - 2;
  const e = byId(b, 10); e.x = m.x + 0.5; e.y = m.y;
  b.events = [];
  stepBattle(b, {});
  const mine = b.events.filter((x) => x.type === 'attack' && x.from === 0);
  assert.deepEqual(mine.map((x) => x.to), ['fort:blue']);
});

test('砦優先：3m より遠い敵は相手にせず、3m 以内の敵は叩く', () => {
  const b = mk(base({ stances: all('siege') }));
  freezeBlue(b, (u) => { u.x = 19; u.y = 20; });
  const m = byId(b, 0);
  m.x = 10; m.y = 20;
  const e = byId(b, 10); e.x = 10; e.y = 21; // 1m、射程内
  b.events = [];
  stepBattle(b, {});
  assert.ok(b.events.some((x) => x.type === 'attack' && x.from === 0 && x.to === 10));
  // 4m 先の敵（敵兵優先なら追いかける距離）は追わず、砦のほうへ進む
  const b2 = mk(base({ stances: all('siege') }));
  freezeBlue(b2, (u) => { u.x = 19; u.y = 20; });
  const m2 = byId(b2, 0); m2.x = 10; m2.y = 20;
  const e2 = byId(b2, 10); e2.x = 6; e2.y = 20;
  stepBattle(b2, {});
  assert.ok(m2.y > 20, `砦へ向かう y=${m2.y}`);
  assert.ok(Math.abs(m2.x - 10) < 0.2, `横へ追わない x=${m2.x}`);
});

test('敵兵優先：敵の鬼がいるときは、砦より先にそちらを狙う', () => {
  const b = mk(base({ stances: all('attack') }));
  b.forts.blue.hp = 1e9;
  freezeBlue(b, (u) => { u.x = 10 + (u.slot - 5) * 0.1; u.y = 36; });
  for (const u of b.units) if (u.team === 'red') { u.x = 10; u.y = 34; }
  b.events = [];
  stepBattle(b, {});
  const mine = b.events.filter((e) => e.type === 'attack' && e.from === 0);
  assert.ok(mine.length > 0);
  assert.ok(mine.every((e) => !String(e.to).startsWith('fort:')), JSON.stringify(mine));
});

test(`砦守り優先：自軍の砦から ${GUARD_FORT_RADIUS}m 以内の敵だけを狙い、いなければ砦の前（4m）へ戻る`, () => {
  const b = mk(base({ stances: all('guardFort') }));
  noAutoSkills(b);
  freezeBlue(b, (u) => { u.x = 19; u.y = 34; });
  const m = byId(b, 0);
  m.x = 10; m.y = FORTS.red.y + GUARD_FORT_RADIUS + 2;
  const far = byId(b, 10); far.x = 10; far.y = m.y + 2.5; // 届かず、砦から GUARD_FORT_RADIUS + 4.5 m（届く敵には撃ち返す：次のテスト）
  b.events = [];
  for (let t = 0; t < 200; t++) stepBattle(b, {});
  assert.ok(!b.events.some((e) => e.type === 'attack' && e.from === 0 && e.to === 10), '砦から遠い敵は追って叩かない');
  assert.ok(Math.abs(m.y - (FORTS.red.y + 4)) < 0.5, `砦の前へ戻る y=${m.y}`);
  // 砦の近くに入った敵は追って叩く
  const near = byId(b, 11); near.x = 13; near.y = FORTS.red.y + GUARD_FORT_RADIUS - 1;
  b.events = [];
  for (let t = 0; t < 60; t++) stepBattle(b, {});
  assert.ok(b.events.some((e) => e.type === 'attack' && e.from === 0 && e.to === 11));
});

test('砦守り優先：守る範囲に敵がいなければ、届く敵には撃ち返す（追いかけない・砦の前から動かない）', () => {
  for (const team of ['red', 'blue']) {
    const enemy = team === 'red' ? 'blue' : 'red';
    const mine = base({ stances: all('guardFort') });
    const b = team === 'red' ? mk(mine) : mk(base(), mine);
    // 相手は全員止めて、遠くへ（攻撃しない）
    for (const u of b.units) if (u.team === enemy) { u.holdUntil = Infinity; u.atk = 0; u.hp = 1e9; u.maxHp = 1e9; u.x = 19; u.y = team === 'red' ? 34 : 6; }
    for (let t = 0; t < 120; t++) stepBattle(b, {}); // 砦の前に落ちつく
    const archer = b.units.find((u) => u.team === team && u.slot === 4); // 遠距離
    const melee = b.units.find((u) => u.team === team && u.slot === 0);
    const s = team === 'red' ? 1 : -1;
    const sieger = b.units.find((u) => u.team === enemy && u.slot === 4);
    sieger.x = archer.x; sieger.y = FORTS[team].y + s * (GUARD_FORT_RADIUS + 0.2); // 砦からは守る範囲の少し外
    assert.ok(dist(sieger, FORTS[team]) > GUARD_FORT_RADIUS);
    assert.ok(dist(sieger, archer) < ROLE_STATS.ranged.range, `射程の中 ${dist(sieger, archer)}`);
    const start = { a: { x: archer.x, y: archer.y }, m: { x: melee.x, y: melee.y } };
    let hits = 0;
    for (let t = 0; t < 80; t++) {
      b.events = [];
      stepBattle(b, {});
      hits += b.events.filter((e) => e.type === 'attack' && e.from === archer.id && e.to === sieger.id).length;
    }
    assert.ok(hits > 0, `${team}: 遠距離の砦守りが撃ち返さない`);
    assert.ok(dist(archer, start.a) < 0.3, `${team}: 遠距離が動いた ${dist(archer, start.a)}`);
    assert.ok(dist(melee, start.m) < 0.3, `${team}: 近接が追いかけた ${dist(melee, start.m)}`);
  }
});

test('味方守り優先：将や傷ついた味方の近く（6m）の敵を、近い敵より先に叩く', () => {
  const b = mk(base({ stances: all('guardAlly') }));
  freezeBlue(b, (u) => { u.x = 19; u.y = 30; });
  const g = byId(b, 2); g.x = 6; g.y = 20; g.holdUntil = Infinity; g.atk = 0;
  const m = byId(b, 0); m.x = 10; m.y = 20;
  const threat = byId(b, 10); threat.x = 6; threat.y = 20 + GUARD_ALLY_RADIUS - 1; // 将の近く、自分から 6.4m
  const bait = byId(b, 11); bait.x = 13; bait.y = 22; // 自分から 3.6m、将から遠い
  let hitThreat = false;
  for (let t = 0; t < 80 && !hitThreat; t++) {
    b.events = [];
    stepBattle(b, {});
    hitThreat = b.events.some((e) => e.type === 'attack' && e.from === 0 && e.to === 10);
    assert.ok(!b.events.some((e) => e.type === 'attack' && e.from === 0 && e.to === 11), '将から遠い敵は追わない');
  }
  assert.ok(hitThreat, '将の近くの敵を叩く');
});

test('味方守り優先：直近 60刻みにダメージを受けた味方の近くの敵も守る相手になる', () => {
  const b = mk(base({ stances: all('guardAlly') }));
  freezeBlue(b, (u) => { u.x = 19; u.y = 30; });
  const g = byId(b, 2); g.x = 3; g.y = 8; g.holdUntil = Infinity; g.atk = 0;
  const ally = byId(b, 1); ally.x = 14; ally.y = 20; ally.holdUntil = Infinity; ally.atk = 0;
  const m = byId(b, 0); m.x = 10; m.y = 20;
  const e = byId(b, 10); e.x = 14; e.y = 22;
  stepBattle(b, {});
  const x0 = m.x;
  assert.ok(x0 < 10.2, 'だれも襲われていなければ将のほうへ');
  ally.lastDamagedAt = b.tick - 1;
  stepBattle(b, {});
  assert.ok(m.x > x0, `襲われた味方のほうへ x=${m.x}`);
});

test('味方守り優先のヒーラーは、傷ついた味方のそばへ寄る', () => {
  const b = mk(base({ stances: all('guardAlly') }));
  freezeBlue(b, (u) => { u.x = 19; u.y = 39; });
  const h = byId(b, 7); h.x = 10; h.y = 10;
  const hurt = byId(b, 4); hurt.x = 16; hurt.y = 14; hurt.hp = hurt.maxHp / 2; hurt.holdUntil = Infinity;
  const d0 = dist(h, hurt);
  for (let t = 0; t < 40; t++) stepBattle(b, {});
  assert.ok(dist(h, hurt) < d0 - 1, `近づく ${d0} → ${dist(h, hurt)}`);
});

test('号令で砦優先に切り替え、期限が来たら各自の設定（砦守り）に戻る', () => {
  const b = mk(base({ stances: all('guardFort') }));
  freezeBlue(b, (u) => { u.x = 19; u.y = 39; });
  const m = byId(b, 0);
  stepBattle(b, { red: [{ kind: 'rally', stance: 'siege' }] });
  for (let t = 1; t < RALLY_DURATION; t++) stepBattle(b, {});
  const yAtEnd = m.y;
  assert.ok(yAtEnd > 15, `号令中は敵の砦へ y=${yAtEnd}`);
  for (let t = 0; t < 300; t++) stepBattle(b, {});
  assert.ok(m.y < yAtEnd - 5, `戻る y=${m.y}`);
});

test('味方守り優先：遠くで傷ついた味方には引っぱられず、将のそばにとどまる', () => {
  const b = mk(base({ stances: all('guardAlly') }));
  freezeBlue(b, (u) => { u.x = 19; u.y = 39; });
  const g = byId(b, 2); g.x = 10; g.y = 10; g.holdUntil = Infinity; g.atk = 0;
  const m = byId(b, 0); m.x = 10; m.y = 12;
  // 戦場の向こう側で攻撃されている味方と、そのそばの敵（自分から 20m 以上）
  const far = byId(b, 1); far.x = 3; far.y = 32; far.holdUntil = Infinity; far.atk = 0;
  const e = byId(b, 10); e.x = 3; e.y = 33;
  for (let t = 0; t < 100; t++) {
    far.lastDamagedAt = b.tick;
    stepBattle(b, {});
    assert.ok(dist(m, g) < 4, `tick ${t}: 将から離れた (${m.x}, ${m.y})`);
  }
});

test("影武者の旗：'auto' の前の鬼（敵兵優先）は釣られ、後ろの鬼（味方守り優先）は釣られない", () => {
  const run = (slot, decoy) => {
    const b = mk(base(), base());
    b.teams.blue.waypoint = { x: 10, y: 40 };
    if (decoy) placeObject(b, { kind: 'decoy', team: 'red', x: 10, y: 24, radius: 10, untilTick: 999 });
    // ほかの青は止めておく（旗に釣られた将に、後ろの鬼がついていくのと区別するため）
    for (const q of b.units) if (q.team === 'blue' && q.slot !== slot) q.holdUntil = Infinity;
    const u = b.units.find((q) => q.team === 'blue' && q.slot === slot);
    u.x = 10; u.y = 31;
    for (let t = 0; t < 40; t++) stepBattle(b, {});
    return { x: u.x, y: u.y };
  };
  // 魚鱗：slot 0 は dy 4（前）、slot 6 は dy -0.5（後ろ）
  assert.equal(autoStance(presetFormation('gyorin'), 0), 'attack');
  assert.equal(autoStance(presetFormation('gyorin'), 6), 'guardAlly');
  assert.ok(run(0, true).y < 30 && run(0, false).y > 31, '前の鬼は旗へ');
  assert.deepEqual(run(6, true), run(6, false), '後ろの鬼の動きは旗があっても同じ');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { presetFormation, FORMATION_PRESETS } from '../src/sim/formations.js';
import { FORMATION_SKILLS, TIME_LIMIT_TICKS } from '../src/sim/constants.js';
import { FORTS, MAPS, terrainAt } from '../src/sim/maps.js';
import { damage } from '../src/sim/combat.js';
import { createRng } from '../src/sim/rng.js';
import { FORMATION_SKILL_NAMES, applyFormationSkill, formationSkillStatus } from '../src/sim/formationSkills.js';
import { atOf, fuzzArmy, fuzzOrders, mirrorOrders, noAutoSkills, withPotions } from './helpers.js';

const FS = FORMATION_SKILLS;
const army = (rows, over = {}) => withPotions({
  slots: rows.map((r) => r[0]),
  formation: { name: 'test', offsets: rows.map((r) => ({ dx: r[1], dy: r[2] })) },
  general: 0, strategist: null, schemes: [], ...over,
});
// 盾無双 [0,1,2]・ツーマンセル・槍衾 [3..6]・遊撃 [7]
const TATE = [
  ['balance', -1, 4], ['balance', 0, 4], ['balance', 1, 4],
  ['melee', -1.5, 2.5], ['melee', -0.5, 2.5], ['melee', 0.5, 2.5], ['melee', 1.5, 2.5],
  ['melee', 6, 0], ['healer', 0, -1], ['ranged', -4, -2],
];
// ファランクス [0,1..4]・鉄壁 [0,1]・弓衆 [5,6,7]
const PHAL = [
  ['healer', 0, 0], ['balance', 0, 1], ['balance', 0, -1], ['balance', 1, 0], ['balance', -1, 0],
  ['ranged', 3, -3], ['ranged', 4, -3], ['ranged', 5, -3], ['melee', -5, 3], ['melee', -6.5, -3.5],
];
// 一点突破 [0,1,2]
const ITTO = [
  ['melee', 0, 3], ['melee', 0, 2], ['melee', 0, 1], ['balance', -4, -3], ['ranged', 4, -3],
  ['healer', -6, -3], ['balance', 6, 3], ['ranged', -6, 3], ['balance', 3, 0], ['ranged', -3, 0],
];
const PRESET_SLOTS = ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'melee', 'balance', 'ranged', 'healer'];
const preset = (id, over = {}) => withPotions({ slots: PRESET_SLOTS, formation: presetFormation(id), general: 0, strategist: null, schemes: [], ...over });

const T = army(TATE, { general: 1 });
const P = army(PHAL, { general: 8 });
const I = army(ITTO, { general: 3 });

const mk = (red, blue = red, mapId = 'heigen') => createBattle({ seed: 1, mapId, red, blue });
const u = (b, team, slot) => b.units.find((x) => x.team === team && x.slot === slot);
const put = (x, px, py) => { x.x = px; x.y = py; x.prevX = px; x.prevY = py; };
const freeze = (x) => { x.holdUntil = Infinity; x.atk = 0; };
const skill = (s) => ({ tick: 0, kind: 'formationSkill', skill: s });
const fx = (x, source) => x.effects.filter((e) => e.source === source);
// 青を遠くの隅で止めておく（戦いに加わらない）
const parkBlue = (b) => b.units.filter((x) => x.team === 'blue').forEach((x, i) => { freeze(x); put(x, 1 + i * 2, 39); });

test('FORMATION_SKILLS：陣形ボーナスの16種すべてに数値と名前', () => {
  const ids = ['tatemusou', 'phalanx', 'twoman', 'yarabusuma', 'yumishu', 'teppeki', 'ittoppa', 'yuugeki',
    ...Object.keys(FORMATION_PRESETS).map((p) => `preset:${p}`)];
  for (const id of ids) {
    assert.ok(FS[id], id);
    assert.equal(typeof FORMATION_SKILL_NAMES[id], 'string', id);
  }
  assert.equal(FORMATION_SKILL_NAMES.tatemusou, 'シールドバッシュ');
  assert.equal(FORMATION_SKILL_NAMES['preset:gyorin'], 'くさび突撃');
  assert.ok(Object.isFrozen(FS.tatemusou));
});

test('指示の受け付け：bad-order / not-active / ok / used（stepBattle 経由）', () => {
  const b = mk(T, P);
  const r = stepBattle(b, {
    red: [{ tick: 0, kind: 'formationSkill' }, skill('dragon'), { tick: 0, kind: 'formationSkill', skill: 3 }, skill('phalanx'), skill('twoman'), skill('twoman')],
    blue: [skill('preset:gyorin'), skill('toString'), skill('phalanx')],
  });
  const st = (team) => r.accepted.filter((a) => a.team === team).map((a) => a.status);
  assert.deepEqual(st('red'), ['bad-order', 'bad-order', 'bad-order', 'not-active', 'ok', 'used']);
  assert.deepEqual(st('blue'), ['not-active', 'bad-order', 'ok']);
  assert.ok(b.events.some((e) => e.type === 'formation-skill' && e.team === 'red' && e.skill === 'twoman'));
  // 出来事には鬼の id を載せない（将が分かってしまうので）
  assert.ok(b.events.filter((e) => e.type === 'formation-skill').every((e) => !('units' in e)));
});

test('陣形がくずれたら not-active（使ったことにならない）。一度使えば、くずれて戻っても used', () => {
  const b = mk(T);
  const shield = u(b, 'red', 0);
  const home = { x: shield.x, y: shield.y };
  put(shield, 1, 20); // 開始時の広がり＋2m を超える
  assert.equal(applyFormationSkill(b, 'red', skill('tatemusou')), 'not-active');
  assert.equal(b.formationSkillUsed.red.tatemusou ?? false, false);
  put(shield, home.x, home.y);
  assert.equal(applyFormationSkill(b, 'red', skill('tatemusou')), 'ok');
  assert.equal(applyFormationSkill(b, 'red', skill('tatemusou')), 'used');
  put(shield, 1, 20);
  assert.equal(applyFormationSkill(b, 'red', skill('tatemusou')), 'used');
  // 型どおりの陣形：生きているのが6体より少ないと not-active
  const c = mk(preset('houen'));
  for (const s of [1, 2, 3, 4, 5]) { u(c, 'red', s).alive = false; u(c, 'red', s).hp = 0; }
  assert.equal(applyFormationSkill(c, 'red', skill('preset:houen')), 'not-active');
  assert.equal(applyFormationSkill(c, 'blue', skill('preset:houen')), 'ok');
});

test('仕掛ける計略の持ち場にいる鬼は陣形技に加わらない。だれも残らなければ not-active', () => {
  const posted = army(TATE, { general: 1, strategist: 8, schemes: [{ id: 'kagemusha', slots: [7], at: atOf(10, 20) }] });
  const b = mk(posted);
  assert.ok(u(b, 'red', 7).post);
  assert.equal(applyFormationSkill(b, 'red', skill('yuugeki')), 'not-active');
  assert.equal(b.formationSkillUsed.red.yuugeki ?? false, false);
  // 一部だけ持ち場：残りの鬼だけが加わる
  const part = army(TATE, { general: 1, strategist: 8, schemes: [{ id: 'kagemusha', slots: [3], at: atOf(10, 20) }] });
  const c = mk(part);
  assert.equal(applyFormationSkill(c, 'red', skill('twoman')), 'ok');
  stepBattle(c, {});
  assert.equal(fx(u(c, 'red', 3), 'skill:twoman').length, 0);
  assert.equal(fx(u(c, 'red', 4), 'skill:twoman').length, 1);
});

test('formationSkillStatus：使える技の一覧（ready / used / not-active）', () => {
  const b = mk(T);
  const list = formationSkillStatus(b, 'red');
  const ids = list.map((x) => x.skill);
  assert.deepEqual(ids, [...new Set(b.formationBonuses.red.map((fb) => fb.id))]);
  assert.ok(list.every((x) => x.status === 'ready' && typeof x.name === 'string'));
  applyFormationSkill(b, 'red', skill('twoman'));
  assert.equal(formationSkillStatus(b, 'red').find((x) => x.skill === 'twoman').status, 'used');
});

test('シールドバッシュ：前列のバランスが2m突き出し、正面3mの敵に小ダメージ・3mの吹き飛ばし・0.5秒の足止め', () => {
  const b = mk(T);
  noAutoSkills(b);
  parkBlue(b);
  const shield = u(b, 'red', 1);
  const front = u(b, 'blue', 9);
  const behind = u(b, 'blue', 8);
  const side = u(b, 'blue', 7);
  put(front, shield.x, shield.y + 2);
  put(behind, shield.x, shield.y - 1.5);
  put(side, shield.x + 4, shield.y + 1);
  const y0 = shield.y;
  const hp0 = front.hp;
  const expect = FS.tatemusou.damage * front.takenMul;
  const r = stepBattle(b, { red: [skill('tatemusou')] });
  assert.equal(r.accepted[0].status, 'ok');
  const hit = b.events.filter((e) => e.type === 'attack' && e.to === front.id && e.tick === 0);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].amount, expect);
  assert.equal(front.hp, hp0 - expect);
  assert.equal(front.y, y0 + 2 + FS.tatemusou.knockbackDist);
  assert.ok(front.rooted);
  assert.equal(fx(front, 'skill:tatemusou').find((e) => e.kind === 'root').untilTick, FS.tatemusou.rootTicks);
  // 後ろ・横の敵には当たらない（後ろの敵は槍衾の近接がふつうに叩くことがある）
  const shields = [0, 1, 2].map((s) => u(b, 'red', s).id);
  assert.ok(!b.events.some((e) => e.type === 'attack' && shields.includes(e.from) && (e.to === behind.id || e.to === side.id)));
  assert.equal(side.hp, side.maxHp);
  assert.equal(behind.rooted, false);
  let most = shield.y - y0;
  for (let t = 1; t < 8; t++) { stepBattle(b, {}); most = Math.max(most, shield.y - y0); }
  // 駆けるのは着く手前（dashArriveDist）まで。ふつうの足なら7刻みで 0.84m
  assert.ok(most >= FS.tatemusou.thrustDist - FS.dashArriveDist, `突き出し ${most}`);
  for (let t = 8; t < FS.tatemusou.rootTicks + 1; t++) stepBattle(b, {});
  assert.equal(front.rooted, false);
});

test('シールドバッシュの吹き飛ばしは壁の手前で止まる（谷道）', () => {
  const b = mk(T, T, 'tanimichi');
  parkBlue(b);
  const shields = [0, 1, 2].map((s) => u(b, 'red', s));
  shields.forEach((s, i) => put(s, 5 + i, 12));
  const e = u(b, 'blue', 9);
  put(e, 6, 13.25);
  stepBattle(b, { red: [skill('tatemusou')] });
  assert.ok(e.y > 13.25 && e.y <= 14, `y ${e.y}`);
  assert.ok(terrainAt(b.map, e.x, e.y).passable);
});

test('亀甲の構え：守られた鬼と囲むバランスは4秒間 遠距離ダメージを受けず、動かない', () => {
  const b = mk(P);
  parkBlue(b);
  const ids = [0, 1, 2, 3, 4];
  const start = ids.map((s) => ({ x: u(b, 'red', s).x, y: u(b, 'red', s).y }));
  const archer = u(b, 'red', 5);
  const ay = archer.y;
  stepBattle(b, { red: [skill('phalanx')] });
  const shooter = { ...u(b, 'blue', 5), atk: 7, atkMul: 1, firstHitMul: 1 };
  for (const s of ids) {
    const x = u(b, 'red', s);
    assert.equal(x.rangedTakenMul, 0, `slot ${s}`);
    assert.ok(x.rooted, `slot ${s}`);
    assert.equal(damage(shooter, x), 0);
  }
  for (let t = 1; t < FS.phalanx.durationTicks; t++) stepBattle(b, {});
  ids.forEach((s, i) => assert.deepEqual([u(b, 'red', s).x, u(b, 'red', s).y], [start[i].x, start[i].y], `slot ${s}`));
  assert.ok(archer.y !== ay, 'ほかの鬼は動く');
  stepBattle(b, {});
  assert.equal(u(b, 'red', 1).rooted, false);
  assert.ok(u(b, 'red', 1).rangedTakenMul > 0);
});

test('連携攻撃：組んだ2体の次の一撃が ×2（当てたら消える）', () => {
  const b = mk(T);
  noAutoSkills(b);
  parkBlue(b);
  stepBattle(b, { red: [skill('twoman')] });
  const pairs = b.formationBonuses.red.filter((fb) => fb.id === 'twoman').flatMap((fb) => fb.slots);
  assert.ok(pairs.length >= 4);
  for (const s of pairs) {
    const e = fx(u(b, 'red', s), 'skill:twoman');
    assert.equal(e.length, 1, `slot ${s}`);
    assert.equal(e[0].kind, 'firstHit');
    assert.equal(e[0].value, FS.twoman.firstHitMul);
  }
  const shield = u(b, 'red', 0);
  assert.equal(shield.firstHitMul, FS.twoman.firstHitMul);
  // 敵を目の前に置いて最初の一撃を当てる
  const e = u(b, 'blue', 9);
  e.hp = 1e6;
  put(e, shield.x, shield.y + 1);
  const expect = damage(shield, e);
  shield.attackReadyAt = 0;
  b.events = [];
  stepBattle(b, {});
  const hit = b.events.find((x) => x.type === 'attack' && x.from === shield.id);
  assert.ok(hit);
  assert.equal(hit.amount, expect);
  assert.equal(fx(shield, 'skill:twoman').length, 0);
});

test('連携攻撃のあとのシールドバッシュは、盾の ×2 を使わない（次のふつうの一撃が ×2）', () => {
  const b = mk(T);
  noAutoSkills(b);
  parkBlue(b);
  stepBattle(b, { red: [skill('twoman')] });
  const shield = u(b, 'red', 0);
  assert.equal(fx(shield, 'skill:twoman').length, 1);
  const e = u(b, 'blue', 9);
  e.hp = 1e6;
  put(e, shield.x - 0.5, shield.y + 2);
  const r = stepBattle(b, { red: [{ tick: 1, kind: 'formationSkill', skill: 'tatemusou' }] });
  assert.equal(r.accepted[0].status, 'ok');
  const bash = b.events.find((x) => x.type === 'attack' && x.from === shield.id && x.to === e.id);
  assert.ok(bash, 'この盾が押し出した');
  assert.equal(bash.amount, FS.tatemusou.damage * e.takenMul);
  assert.equal(fx(shield, 'skill:twoman').length, 1);
  assert.equal(shield.firstHitMul, FS.twoman.firstHitMul);
  // 次のふつうの一撃
  e.effects = [];
  put(e, shield.x, shield.y + 1);
  shield.attackReadyAt = 0;
  b.events = [];
  for (let t = 0; t < 30 && !b.events.some((x) => x.type === 'attack' && x.from === shield.id); t++) {
    const expect = damage({ ...shield, firstHitMul: FS.twoman.firstHitMul }, e);
    stepBattle(b, {});
    const hit = b.events.find((x) => x.type === 'attack' && x.from === shield.id);
    if (hit) assert.equal(hit.amount, expect);
  }
  assert.ok(b.events.some((x) => x.type === 'attack' && x.from === shield.id));
  assert.equal(fx(shield, 'skill:twoman').length, 0);
});

test('突撃：槍衾の近接が前へ4m駆け、最初の一撃 ×2', () => {
  const b = mk(T);
  parkBlue(b);
  const melee = [3, 4, 5, 6].map((s) => u(b, 'red', s));
  const y0 = melee.map((m) => m.y);
  stepBattle(b, { red: [skill('yarabusuma')] });
  for (const m of melee) {
    assert.ok(m.dash, `slot ${m.slot}`);
    assert.equal(m.dash.y, y0[0] + FS.yarabusuma.dashDist);
    assert.equal(fx(m, 'skill:yarabusuma').find((e) => e.kind === 'firstHit').value, FS.yarabusuma.firstHitMul);
  }
  const most = melee.map((m, i) => m.y - y0[i]);
  for (let t = 1; t < 20; t++) { stepBattle(b, {}); melee.forEach((m, i) => { most[i] = Math.max(most[i], m.y - y0[i]); }); }
  // ふつうの足なら20刻みで 2.4m
  most.forEach((d, i) => assert.ok(d >= FS.yarabusuma.dashDist - FS.dashArriveDist, `slot ${melee[i].slot} ${d}`));
  assert.ok(melee.every((m) => !m.dash));
});

test('一斉射：弓衆の弓が、それぞれ射程内の敵にすぐ1発（×1.5）', () => {
  const b = mk(P);
  noAutoSkills(b);
  parkBlue(b);
  const archers = [5, 6, 7].map((s) => u(b, 'red', s));
  for (const a of archers) a.attackReadyAt = 1000;
  const e = u(b, 'blue', 2);
  put(e, 14, 12);
  const far = u(b, 'blue', 3);
  put(far, 14, 30);
  const expect = archers.map((a) => damage(a, e) * FS.yumishu.volleyMul);
  stepBattle(b, { red: [skill('yumishu')] });
  const shots = b.events.filter((x) => x.type === 'attack' && archers.some((a) => a.id === x.from));
  assert.deepEqual(shots.map((x) => [x.from, x.to, x.amount]), archers.map((a, i) => [a.id, e.id, expect[i]]));
  // 攻撃の間隔は進めない
  assert.ok(archers.every((a) => a.attackReadyAt === 1000));
});

test('守護の薬：鉄壁の薬師のまわり4mの味方を大きく回復', () => {
  const b = mk(P);
  parkBlue(b);
  const healer = u(b, 'red', 0);
  healer.attackReadyAt = 1000;
  const near = u(b, 'red', 2);
  const out = u(b, 'red', 5);
  near.hp = 100;
  out.hp = 50;
  assert.ok(Math.hypot(out.x - healer.x, out.y - healer.y) > FS.teppeki.radius);
  stepBattle(b, { red: [skill('teppeki')] });
  assert.equal(near.hp, 100 + FS.teppeki.heal);
  assert.equal(out.hp, 50);
  const full = u(b, 'red', 1);
  assert.equal(full.hp, full.maxHp);
});

test('突進：一点突破の近接が3秒間 足 ×2・被ダメ ×0.8', () => {
  const b = mk(I);
  parkBlue(b);
  stepBattle(b, { red: [skill('ittoppa')] });
  for (const s of [0, 1, 2]) {
    const e = fx(u(b, 'red', s), 'skill:ittoppa');
    assert.deepEqual(e.map((x) => [x.kind, x.value, x.untilTick]).sort(),
      [['speed', FS.ittoppa.speed, FS.ittoppa.durationTicks], ['taken', FS.ittoppa.taken, FS.ittoppa.durationTicks]].sort());
  }
  assert.equal(fx(u(b, 'red', 3), 'skill:ittoppa').length, 0);
});

test('回りこみ：遊撃の近接が、敵の陣の同じ側の端の横へ素早く回りこむ（青は鏡写し）', () => {
  const b = mk(T);
  const blues = b.units.filter((x) => x.team === 'blue');
  const reds = b.units.filter((x) => x.team === 'red');
  const mean = (xs) => xs.reduce((s, x) => s + (x.y - 20), 0) / xs.length + 20;
  stepBattle(b, { red: [skill('yuugeki')], blue: [skill('yuugeki')] });
  const r = u(b, 'red', 7);
  const bl = u(b, 'blue', 7);
  assert.equal(r.dash.x, Math.max(...blues.map((x) => x.prevX)) + FS.yuugeki.flankGap);
  assert.equal(bl.dash.x, Math.min(...reds.map((x) => x.prevX)) - FS.yuugeki.flankGap);
  assert.ok(Math.abs(r.dash.y - mean(blues.map((x) => ({ y: x.prevY })))) <= 1 / 512);
  assert.equal(bl.dash.x, 20 - r.dash.x);
  assert.equal(bl.dash.y, 40 - r.dash.y);
  assert.equal(r.dash.speedMul, FS.yuugeki.dashSpeedMul);
});

test('くさび突撃・円陣・斜め撃ち・蛇行・連環：全員（または弓）に時間つきの効果', () => {
  const cases = [
    ['preset:gyorin', () => true, [['atk', FS['preset:gyorin'].atk], ['speed', FS['preset:gyorin'].speed]]],
    ['preset:houen', () => true, [['taken', FS['preset:houen'].taken]]],
    ['preset:gankou', (x) => x.role === 'ranged', [['range', FS['preset:gankou'].range]]],
    ['preset:chouda', () => true, [['speed', FS['preset:chouda'].speed]]],
    ['preset:kouyaku', () => true, [['heal', FS['preset:kouyaku'].heal]]],
  ];
  for (const [id, who, kinds] of cases) {
    const b = mk(preset(id.slice(7)));
    parkBlue(b);
    assert.equal(stepBattle(b, { red: [skill(id)] }).accepted[0].status, 'ok', id);
    for (const x of b.units.filter((v) => v.team === 'red')) {
      const got = fx(x, `skill:${id}`).map((e) => [e.kind, e.value]).sort();
      assert.deepEqual(got, who(x) ? [...kinds].sort() : [], `${id} slot ${x.slot}`);
      for (const e of fx(x, `skill:${id}`)) assert.equal(e.untilTick, FS[id].durationTicks, id);
    }
  }
});

test('回りこみの行き先は、その軍から見えている敵だけで決める（森の中の見えない敵は使わない）。見えなければ敵の砦の側', () => {
  const b = mk(T, T, 'mori');
  const hidden = u(b, 'blue', 9);
  put(hidden, 19.5, 20); // 森の中、赤のだれからも 4m より遠い
  const seen = b.units.filter((x) => x.team === 'blue' && x !== hidden);
  stepBattle(b, { red: [skill('yuugeki')] });
  const r = u(b, 'red', 7);
  assert.equal(r.dash.x, Math.max(...seen.map((x) => x.prevX)) + FS.yuugeki.flankGap);
  // だれも見えない
  const c = mk(T, T, 'mori');
  c.units.filter((x) => x.team === 'blue').forEach((x, i) => { freeze(x); put(x, 1 + i * 2, 20); });
  stepBattle(c, { red: [skill('yuugeki')] });
  const d = u(c, 'red', 7).dash;
  assert.deepEqual([d.x, d.y], [20 - FS.yuugeki.flankGap, FORTS.blue.y - 6]);
});

test('包みこみ：鶴翼の両端の鬼が敵の側面へ寄る', () => {
  const b = mk(preset('kakuyoku'));
  const blues = b.units.filter((x) => x.team === 'blue');
  stepBattle(b, { red: [skill('preset:kakuyoku')] });
  const left = u(b, 'red', 8); // dx -6
  const right = u(b, 'red', 9); // dx 6
  assert.equal(left.dash.x, Math.min(...blues.map((x) => x.prevX)) - FS['preset:kakuyoku'].flankGap);
  assert.equal(right.dash.x, Math.max(...blues.map((x) => x.prevX)) + FS['preset:kakuyoku'].flankGap);
  assert.ok(b.units.filter((x) => x.team === 'red' && x.slot < 8).every((x) => !x.dash));
});

test('大将の一喝：偃月の陣形の中心（持ち場にいない生きた鬼の平均）のまわりの敵を1秒足止め。将の状態には左右されない', () => {
  const b = mk(preset('engetsu', { general: 7 })); // 将は左の後ろの端（dx -5.5, dy -1.5）
  parkBlue(b);
  const reds = b.units.filter((x) => x.team === 'red');
  const g = u(b, 'red', 7);
  // 将を中心から離す（陣形の広がりの中で）。中心は将以外にも決まる
  const cx = reds.reduce((a, x) => a + (x.x - 10), 0) / reds.length + 10;
  const cy = reds.reduce((a, x) => a + (x.y - 20), 0) / reds.length + 20;
  assert.ok(Math.hypot(g.x - cx, g.y - cy) > 2);
  const near = u(b, 'blue', 1);
  const byGeneral = u(b, 'blue', 2);
  put(near, cx + 1, cy - 1);
  // 将のすぐ前だが、中心からは半径より遠い
  put(byGeneral, g.x, g.y + 1);
  assert.ok(Math.hypot(byGeneral.x - cx, byGeneral.y - cy) > FS['preset:engetsu'].radius);
  stepBattle(b, { red: [skill('preset:engetsu')] });
  assert.ok(near.rooted);
  assert.equal(byGeneral.rooted, false);
  assert.equal(fx(near, 'skill:preset:engetsu')[0].untilTick, FS['preset:engetsu'].rootTicks);
  // 将が倒れていても使える（陣形が成り立っていれば）
  const c = mk(preset('engetsu', { general: 7 }));
  u(c, 'red', 7).alive = false;
  u(c, 'red', 7).hp = 0;
  assert.equal(applyFormationSkill(c, 'red', skill('preset:engetsu')), 'ok');
});

test('一番乗り：鋒矢の先頭の鬼が敵の砦へ駆ける', () => {
  const b = mk(preset('hoshi'));
  parkBlue(b);
  stepBattle(b, { red: [skill('preset:hoshi')] });
  const head = u(b, 'red', 0); // dy 4
  assert.deepEqual([head.dash.x, head.dash.y], [FORTS.blue.x, FORTS.blue.y]);
  assert.equal(head.dash.speedMul, FS['preset:hoshi'].dashSpeedMul);
  assert.ok(b.units.filter((x) => x.team === 'red' && x.slot !== 0).every((x) => !x.dash));
});

// ---- 鏡写し：同じ軍が点対称の位置で、同じ刻みに同じ技を使う ----
const SKILL_ARMIES = [
  [T, ['tatemusou', 'twoman', 'yarabusuma', 'yuugeki']],
  [P, ['phalanx', 'teppeki', 'yumishu', 'twoman']],
  [I, ['ittoppa']],
  ...Object.keys(FORMATION_PRESETS).map((p) => [preset(p), [`preset:${p}`]]),
];
const checkMirror = (b, label) => {
  for (let s = 0; s < 10; s++) {
    const r = u(b, 'red', s);
    const bl = u(b, 'blue', s);
    const eff = (x) => x.effects.map((e) => [e.kind, e.value, e.untilTick, e.source]);
    const muls = (x) => [x.atkMul, x.takenMul, x.speedMul, x.rangeMul, x.healMul, x.rangedTakenMul, x.firstHitMul, x.rooted];
    const got = [bl.x, bl.y, bl.hp, bl.alive, eff(bl), muls(bl), bl.dash ? [bl.dash.x, bl.dash.y, bl.dash.untilTick] : null];
    const want = [20 - r.x, 40 - r.y, r.hp, r.alive, eff(r), muls(r), r.dash ? [20 - r.dash.x, 40 - r.dash.y, r.dash.untilTick] : null];
    assert.deepEqual(got, want, `${label} slot ${s}`);
  }
};
for (const mapId of ['heigen', 'tanimichi', 'kawa']) {
  for (const close of [false, true]) {
    test(`陣形技の鏡写し（${mapId}${close ? '・近づけて' : ''}）`, () => {
      for (const [a, skills] of SKILL_ARMIES) {
        for (const s of skills) {
          const b = mk(a, a, mapId);
          if (close && mapId !== 'tanimichi') {
            // 両軍の前列が 2m ほどに近づくよう、点対称に寄せる
            for (const x of b.units) put(x, x.x, x.team === 'red' ? x.y + 7 : x.y - 7);
          }
          const o = skill(s);
          const first = stepBattle(b, { red: [o, o], blue: [o, o] });
          assert.deepEqual(first.accepted.map((x) => x.status), ['ok', 'used', 'ok', 'used'], `${mapId} ${s}`);
          checkMirror(b, `${mapId} ${s} t0`);
          for (let t = 1; t < 150 && !b.result; t++) { stepBattle(b, {}); checkMirror(b, `${mapId} ${s} t${t}`); }
        }
      }
    });
  }
}

test('鏡写しのファズ：乱数の軍と指示（陣形技を両軍とも乱数で）で、毎刻み点対称・受け付けも同じ', () => {
  let ok = 0;
  const fired = new Set();
  for (const mapId of Object.keys(MAPS)) {
    for (let n = 0; n < 6; n++) {
      const rng = createRng(31000 + n * 7 + mapId.charCodeAt(2));
      // 半分は乱数の軍、半分は亀甲・一斉射・突進なども成り立つ試験用の軍（乱数の陣形ではまれなので）
      const a = n % 2 === 0 ? fuzzArmy(rng) : [T, P, I][(n >> 1) % 3];
      const redOrders = fuzzOrders(rng, a, TIME_LIMIT_TICKS);
      const blueOrders = mirrorOrders(redOrders);
      const b = createBattle({ seed: n, mapId, red: a, blue: a });
      while (!b.result) {
        const t = b.tick;
        const { accepted } = stepBattle(b, { red: redOrders.filter((o) => o.tick === t), blue: blueOrders.filter((o) => o.tick === t) });
        const st = (team) => accepted.filter((x) => x.team === team).map((x) => x.status);
        assert.deepEqual(st('blue'), st('red'), `${mapId} #${n} t${t}`);
        for (const x of accepted) {
          if (x.team === 'red' && x.order.kind === 'formationSkill' && x.status === 'ok') { ok++; fired.add(x.order.skill); }
        }
        checkMirror(b, `${mapId} #${n} t${t}`);
      }
      assert.equal(b.result.winner, 'draw', `${mapId} #${n}`);
    }
  }
  assert.ok(ok >= 10, `受け付けた陣形技 ${ok}`);
  for (const id of ['tatemusou', 'phalanx', 'twoman', 'yarabusuma', 'yumishu', 'teppeki', 'ittoppa', 'yuugeki']) assert.ok(fired.has(id), `ファズで使われた: ${id}`);
});

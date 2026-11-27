import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectFormationBonuses } from '../src/sim/formationBonuses.js';
import { FORMATION_PRESETS, presetFormation } from '../src/sim/formations.js';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { chooseTarget } from '../src/sim/combat.js';
import { MAPS } from '../src/sim/maps.js';
import { FORMATION_BONUS_EFFECTS, BONUS_RULES } from '../src/sim/constants.js';
import { withPotions } from './helpers.js';

// 散らばった無関係の配置（どのボーナスも成立しない）に、指定の slot だけ置きなおす
const FAR = [
  { dx: -4.5, dy: -4 }, { dx: 4.5, dy: -4 }, { dx: -4.5, dy: 4 }, { dx: 4.5, dy: 4 }, { dx: -3, dy: -2 },
  { dx: 3, dy: -2.4 }, { dx: -3, dy: 2.2 }, { dx: 3, dy: 2.8 }, { dx: 0, dy: -3.4 }, { dx: -1.9, dy: -3.9 },
];
const mk = (slots, place = {}, extra = {}) => ({
  slots, general: 0, strategist: null, schemes: [],
  formation: { name: 't', offsets: FAR.map((o, i) => place[i] ?? o) },
  ...extra,
});
const ids = (army) => detectFormationBonuses(army).map((b) => b.id);
const R = 'melee';
const B = 'balance';
const A = 'ranged';
const H = 'healer';
const roles = (...r) => [...r, ...Array(10 - r.length).fill(R)];

test('配置がバラバラなら何も成立しない', () => {
  assert.deepEqual(ids(mk(roles(R, B, A, H, R, B, A, R, B, A))), []);
});

test('盾無双：いちばん前の列にバランス3体以上', () => {
  const place = { 1: { dx: -1, dy: 3.6 }, 2: { dx: 0, dy: 3.8 }, 3: { dx: 1, dy: 3.7 } };
  const slots = roles(R, B, B, B, A, A, A, A, A, A);
  const d = detectFormationBonuses(mk(slots, place)).find((b) => b.id === 'tatemusou');
  assert.deepEqual(d.slots, [1, 2, 3]);
  // 2体だけ／列が前後に離れている
  assert.ok(!ids(mk(roles(R, B, B, A, A, A, A, A, A, A), place)).includes('tatemusou'));
  assert.ok(!ids(mk(slots, { ...place, 3: { dx: 1, dy: 3.4 } })).includes('tatemusou'));
  // 前にバランス以外がいると、その列は前の列ではない
  assert.ok(!ids(mk(slots, { ...place, 0: { dx: 3, dy: 4 } })).includes('tatemusou'));
});

test('ファランクス：将の前後左右にバランス', () => {
  const place = { 0: { dx: 0, dy: 0 }, 1: { dx: 0, dy: 1 }, 2: { dx: 0.3, dy: -1.2 }, 3: { dx: -1, dy: 0.5 }, 4: { dx: 1.5, dy: -0.4 } };
  const slots = roles(R, B, B, B, B, A, A, A, A, A);
  const d = detectFormationBonuses(mk(slots, place)).find((b) => b.id === 'phalanx');
  assert.deepEqual(d.slots, [0, 1, 2, 4, 3]); // 本人、前、後ろ、右、左
  assert.ok(!ids(mk(slots, { ...place, 4: { dx: 1.5, dy: -0.9 } })).includes('phalanx')); // 横ずれ0.7超
  assert.ok(!ids(mk(slots, { ...place, 1: { dx: 0, dy: 0.3 } })).includes('phalanx')); // 近すぎ
  assert.ok(!ids(mk(roles(R, B, B, B, R, A, A, A, A, A), place)).includes('phalanx')); // 方向が足りない
  // ヒーラーが守られる側でもよい
  const hp = { 3: { dx: 0, dy: 0 }, 5: { dx: 0, dy: 1 }, 6: { dx: 0, dy: -1 }, 7: { dx: 1, dy: 0 }, 8: { dx: -1, dy: 0 } };
  const hs = roles(R, A, A, H, A, B, B, B, B, A);
  const army = withPotions(mk(hs, hp));
  assert.deepEqual(detectFormationBonuses(army).find((b) => b.id === 'phalanx').slots, [3, 5, 6, 7, 8]);
});

test('ツーマンセル：ヒーラー以外で同じ役職の2体が隣り合う。1体は1組だけ', () => {
  const place = { 0: { dx: 0, dy: 0 }, 1: { dx: 1.4, dy: 0 }, 2: { dx: 2.8, dy: 0 } };
  const d = detectFormationBonuses(mk(roles(R, R, R, A, A, A, A, A, A, A), place)).filter((b) => b.id === 'twoman');
  assert.deepEqual(d.map((b) => b.slots), [[0, 1]]); // 2は余り
  assert.ok(!ids(mk(roles(R, B, A, A, A, A, A, A, A, A), { 0: place[0], 1: place[1] })).includes('twoman'));
  assert.ok(!ids(withPotions(mk(roles(H, H, R, B, A, B, A, B, A, B), { 0: place[0], 1: place[1] }, { general: 2 }))).includes('twoman'));
  assert.ok(!ids(mk(roles(R, R, A, A, A, A, A, A, A, A), { 0: place[0], 1: { dx: 1.7, dy: 0 } })).includes('twoman'));
});

test('槍衾：近接4体以上が同じ列で隣との間隔が1.6以内', () => {
  const place = { 0: { dx: -2.25, dy: 1 }, 1: { dx: -0.75, dy: 1.1 }, 2: { dx: 0.75, dy: 0.9 }, 3: { dx: 2.25, dy: 1 } };
  const slots = roles(R, R, R, R, A, A, A, A, A, A);
  assert.deepEqual(detectFormationBonuses(mk(slots, place)).find((b) => b.id === 'yarabusuma').slots, [0, 1, 2, 3]);
  assert.ok(!ids(mk(slots, { ...place, 3: { dx: 2.5, dy: 1 } })).includes('yarabusuma')); // 1.7開く
  assert.ok(!ids(mk(slots, { ...place, 3: { dx: 2.25, dy: 1.5 } })).includes('yarabusuma')); // 列が違う
  assert.ok(!ids(mk(roles(R, R, R, B, A, A, A, A, A, A), place)).includes('yarabusuma'));
});

test('弓衆：dy<0 の列に弓3体以上', () => {
  const place = { 4: { dx: -1.5, dy: -2 }, 5: { dx: 0, dy: -2.2 }, 6: { dx: 1.5, dy: -1.9 } };
  const slots = roles(R, R, R, R, A, A, A, B, B, B);
  assert.deepEqual(detectFormationBonuses(mk(slots, place)).find((b) => b.id === 'yumishu').slots, [4, 5, 6]);
  const front = { 4: { dx: -1.5, dy: 2 }, 5: { dx: 0, dy: 2.2 }, 6: { dx: 1.5, dy: 1.9 } };
  assert.ok(!ids(mk(slots, front)).includes('yumishu'));
  assert.ok(!ids(mk(slots, { ...place, 6: { dx: 1.5, dy: -1.5 } })).includes('yumishu'));
});

test('鉄壁：ヒーラーのすぐ前にバランス', () => {
  const slots = roles(R, R, R, H, B, A, A, A, A, A);
  const place = { 3: { dx: 0, dy: 0 }, 4: { dx: 0.3, dy: 1 } };
  assert.deepEqual(detectFormationBonuses(withPotions(mk(slots, place))).find((b) => b.id === 'teppeki').slots, [3, 4]);
  for (const bad of [{ dx: 0.5, dy: 1 }, { dx: 0, dy: 0.4 }, { dx: 0, dy: 2 }, { dx: 0, dy: -1 }]) {
    assert.ok(!ids(withPotions(mk(slots, { ...place, 4: bad }))).includes('teppeki'));
  }
});

test('一点突破：近接3体以上が同じ dx に縦に並び間隔1.6以内', () => {
  const place = { 0: { dx: 1, dy: -1 }, 1: { dx: 1.1, dy: 0.4 }, 2: { dx: 0.9, dy: 1.9 } };
  const slots = roles(R, R, R, A, A, A, A, A, A, A);
  assert.deepEqual(detectFormationBonuses(mk(slots, place)).find((b) => b.id === 'ittoppa').slots, [0, 1, 2]);
  assert.ok(!ids(mk(slots, { ...place, 2: { dx: 0.9, dy: 2.1 } })).includes('ittoppa')); // 間隔1.7
  assert.ok(!ids(mk(slots, { ...place, 2: { dx: 1.5, dy: 1.9 } })).includes('ittoppa')); // dx がずれる
});

test('遊撃：|dx|>=5 の近接で、3m 以内にほかの鬼がいない', () => {
  const slots = roles(R, B, B, B, A, A, A, A, A, A);
  const place = { 0: { dx: 5, dy: 0 } };
  assert.deepEqual(detectFormationBonuses(mk(slots, place)).filter((b) => b.id === 'yuugeki').map((b) => b.slots), [[0]]);
  assert.ok(!ids(mk(slots, { ...place, 1: { dx: 3, dy: 0 } })).includes('yuugeki'));
  assert.ok(!ids(mk(slots, { 0: { dx: 4.9, dy: 0 } })).includes('yuugeki'));
  assert.ok(!ids(mk(roles(B, R, R, R, A, A, A, A, A, A), place)).includes('yuugeki'));
});

test('8つの名前つき陣形は、それぞれ preset:<id> を出す。順番は問わない。1つずらすと切れる', () => {
  const slots = roles(R, B, A, H, R, B, A, R, B, A);
  for (const [id, p] of Object.entries(FORMATION_PRESETS)) {
    const f = presetFormation(id);
    const got = ids(withPotions(mk(slots, {}, { formation: f })));
    assert.ok(got.includes(`preset:${id}`), id);
    const rev = { ...f, offsets: [...f.offsets].reverse() };
    assert.ok(ids(withPotions(mk(slots, {}, { formation: rev }))).includes(`preset:${id}`), `${id} reversed`);
    const moved = { ...f, offsets: f.offsets.map((o, i) => (i === 0 ? { dx: o.dx + 0.25, dy: o.dy } : o)) };
    assert.ok(!ids(withPotions(mk(slots, {}, { formation: moved }))).some((x) => x.startsWith('preset:')), `${id} moved`);
    assert.equal(detectFormationBonuses(withPotions(mk(slots, {}, { formation: f }))).find((b) => b.id === `preset:${id}`).name, `型どおりの${p.name}`);
  }
});

// ---- 戦闘中 ----
const battleOf = (red, blue = red) => createBattle({ red: withPotions(red), blue: withPotions(blue), mapId: 'heigen', seed: 1 });
const unit = (b, team, slot) => b.units.find((u) => u.team === team && u.slot === slot);

test('開始時に判定して battle.formationBonuses に入る。赤と青は同じ', () => {
  const place = { 1: { dx: -1, dy: 3.6 }, 2: { dx: 0, dy: 3.8 }, 3: { dx: 1, dy: 3.7 } };
  const army = mk(roles(R, B, B, B, A, A, A, A, A, A), place);
  const b = battleOf(army);
  assert.ok(b.formationBonuses.red.some((x) => x.id === 'tatemusou'));
  assert.deepEqual(b.formationBonuses.blue, b.formationBonuses.red);
  stepBattle(b, {});
  for (const t of ['red', 'blue']) assert.equal(unit(b, t, 1).takenMul, 0.8);
  assert.equal(unit(b, 'red', 0).takenMul, 1);
});

test('成立中だけ効く：誰かが倒れる／離れすぎると切れる。型どおりは6体以上で続く', () => {
  const place = { 1: { dx: -1, dy: 3.6 }, 2: { dx: 0, dy: 3.8 }, 3: { dx: 1, dy: 3.7 } };
  const b = battleOf(mk(roles(R, B, B, B, A, A, A, A, A, A), place));
  stepBattle(b, {});
  assert.equal(unit(b, 'red', 2).takenMul, 0.8);
  unit(b, 'red', 2).x += 1.9; // 開始時の最大距離2＋2m以内
  stepBattle(b, {});
  assert.equal(unit(b, 'red', 1).takenMul, 0.8);
  unit(b, 'red', 2).x += 3; // 超えた
  stepBattle(b, {});
  assert.equal(unit(b, 'red', 1).takenMul, 1);
  assert.equal(unit(b, 'blue', 1).takenMul, 0.8);
  unit(b, 'blue', 3).alive = false;
  stepBattle(b, {});
  assert.equal(unit(b, 'blue', 1).takenMul, 1);

  const p = battleOf(withPotions(mk(roles(R, B, A, H, R, B, A, R, B, A), {}, { formation: presetFormation('houen') })));
  stepBattle(p, {});
  assert.equal(unit(p, 'red', 5).takenMul, 0.95);
  for (const s of [1, 2, 4, 7]) unit(p, 'red', s).alive = false; // 6体生きている
  stepBattle(p, {});
  assert.equal(unit(p, 'red', 5).takenMul, 0.95);
  unit(p, 'red', 8).alive = false; // 5体
  stepBattle(p, {});
  assert.equal(unit(p, 'red', 6).takenMul, 1);
});

test('各ボーナスの効果の値', () => {
  const eff = (army, slot, field) => {
    const b = battleOf(army);
    stepBattle(b, {});
    return unit(b, 'red', slot)[field];
  };
  const phal = { 0: { dx: 0, dy: 0 }, 1: { dx: 0, dy: 1 }, 2: { dx: 0, dy: -1 }, 3: { dx: 1, dy: 0 }, 4: { dx: -1, dy: 0 } };
  assert.equal(eff(mk(roles(R, B, B, B, B, A, A, A, A, A), phal), 0, 'rangedTakenMul'), 0.2);
  const two = { 0: { dx: -6, dy: 0 }, 1: { dx: -4.8, dy: 0 } };
  const twoArmy = mk(roles(R, R, A, A, A, A, A, A, A, A), two);
  assert.equal(eff(twoArmy, 0, 'atkMul'), 1.1);
  assert.equal(eff(twoArmy, 1, 'atkMul'), 1.1);
  assert.equal(eff(mk(roles(R, R, B, B, A, A, A, A, A, A), { 0: { dx: 5, dy: 0 } }), 0, 'speedMul'), 1.25);
  const yumi = { 4: { dx: -1.5, dy: -2 }, 5: { dx: 0, dy: -2.2 }, 6: { dx: 1.5, dy: -1.9 } };
  assert.equal(eff(mk(roles(R, R, R, R, A, A, A, B, B, B), yumi), 5, 'rangeMul'), 1.15);
  const tep = { 3: { dx: 0, dy: 0 }, 4: { dx: 0.3, dy: 1 } };
  assert.equal(eff(mk(roles(R, R, R, H, B, A, A, A, A, A), tep), 3, 'healMul'), 1.25);
  const spear = { 0: { dx: -2.25, dy: 1 }, 1: { dx: -0.75, dy: 1.1 }, 2: { dx: 0.75, dy: 0.9 }, 3: { dx: 2.25, dy: 1 } };
  assert.equal(eff(mk(roles(R, R, R, R, A, A, A, A, A, A), spear), 1, 'firstHitMul'), 2);
  const col = { 0: { dx: 1, dy: -1 }, 1: { dx: 1.1, dy: 0.4 }, 2: { dx: 0.9, dy: 1.9 } };
  assert.equal(eff(mk(roles(R, R, R, A, A, A, A, A, A, A), col), 1, 'speedMul'), 1.2);
  const f = (id) => mk(roles(R, B, A, H, R, B, A, R, B, A), {}, { formation: presetFormation(id) });
  assert.ok(Math.abs(eff(f('gyorin'), 0, 'atkMul') - FORMATION_BONUS_EFFECTS['preset:gyorin']) < 1e-12); // melee
  assert.ok(Math.abs(eff(f('gyorin'), 1, 'atkMul') - BONUS_RULES.commandAtkMul) < 1e-12); // 陣頭指揮だけ（近接の1.1は掛からない）
  assert.equal(eff(f('kakuyoku'), 2, 'rangeMul'), FORMATION_BONUS_EFFECTS['preset:kakuyoku']);
  {
    const b = battleOf(f('engetsu'));
    stepBattle(b, {});
    assert.equal(unit(b, 'red', 0).effects.find((e) => e.source === 'fb:preset:engetsu').value, 0.9); // 将ボーナスと重なるので効果で確かめる
    assert.ok(!unit(b, 'red', 1).effects.some((e) => e.source === 'fb:preset:engetsu'));
  }
  assert.equal(eff(f('hoshi'), 1, 'speedMul'), FORMATION_BONUS_EFFECTS['preset:hoshi']);
  assert.equal(eff(f('gankou'), 2, 'atkMul'), 1.1);
  assert.equal(eff(f('chouda'), 1, 'takenMul'), 0.9);
  assert.equal(eff(f('kouyaku'), 3, 'healMul'), 1.1);
});

test('槍衾の firstHit は最初の一撃だけ（毎刻み付けなおさない）', () => {
  const spear = { 0: { dx: -2.25, dy: 1 }, 1: { dx: -0.75, dy: 1.1 }, 2: { dx: 0.75, dy: 0.9 }, 3: { dx: 2.25, dy: 1 } };
  const b = battleOf(mk(roles(R, R, R, R, A, A, A, A, A, A), spear));
  const u = unit(b, 'red', 1);
  stepBattle(b, {});
  assert.equal(u.firstHitMul, 2);
  u.lastDamageDealtAt = b.tick; // 一撃当てた
  stepBattle(b, {});
  assert.equal(u.firstHitMul, 1);
});

test('ツーマンセルの2体目は、相方が狙う相手を狙う', () => {
  const two = { 0: { dx: -6, dy: 0 }, 1: { dx: -4.8, dy: 0 } };
  const b = battleOf(mk(roles(R, R, A, A, A, A, A, A, A, A), two));
  const a = unit(b, 'red', 0);
  const c = unit(b, 'red', 1);
  const e1 = unit(b, 'blue', 0);
  const e2 = unit(b, 'blue', 1);
  for (const u of b.units) if (u !== a && u !== c && u !== e1 && u !== e2) u.alive = false;
  a.x = 5; a.y = 10; c.x = 5.8; c.y = 10;
  e1.x = 5.3; e1.y = 10.8; // 相方に近い
  e2.x = 6; e2.y = 10.5; // 2体目に近い
  b.units.forEach((u) => { u.prevX = u.x; u.prevY = u.y; });
  stepBattle(b, {});
  const hits = b.events.filter((e) => e.type === 'attack' && e.from === c.id);
  assert.equal(c.followId, a.id);
  assert.equal(hits[0].to, e1.id); // 自分に近いのは e2 だが、相方の相手 e1 を狙う
  // 相方に相手がいなければ自分で選ぶ（相方の弓だけ煙の中で、狙える相手が本当にいない）
  const b2 = battleOf(mk(roles(A, A, A, A, A, A, A, A, A, A), two));
  const [a2, c2, f1, f2] = [unit(b2, 'red', 0), unit(b2, 'red', 1), unit(b2, 'blue', 0), unit(b2, 'blue', 1)];
  for (const u of b2.units) if (![a2, c2, f1, f2].includes(u)) u.alive = false;
  a2.x = 5; a2.y = 10; c2.x = 8; c2.y = 10; f1.x = 15; f1.y = 30; f2.x = 9; f2.y = 10;
  b2.zones.push({ kind: 'smoke', team: 'red', x: 5, y: 10, radius: 0.5, untilTick: 1e9, source: 'test' });
  b2.units.forEach((u) => { u.prevX = u.x; u.prevY = u.y; });
  const enemiesOf = (u) => b2.units.filter((e) => e.alive && e.team !== u.team);
  assert.equal(chooseTarget(a2, enemiesOf(a2), b2.map, b2.zones), null); // 相方の相手は本当にいない
  assert.equal(chooseTarget(c2, enemiesOf(c2), b2.map, b2.zones), f2);
  stepBattle(b2, {});
  assert.equal(c2.followId, a2.id);
  assert.equal(b2.events.find((e) => e.type === 'attack' && e.from === c2.id).to, f2.id);
});

test('ツーマンセル：相方の相手が自分の射程の外なら、射程内の自分の相手を狙う', () => {
  const two = { 0: { dx: -6, dy: 0 }, 1: { dx: -4.8, dy: 0 } };
  const b = battleOf(mk(roles(R, R, A, A, A, A, A, A, A, A), two));
  const [a, c, e1, e2] = [unit(b, 'red', 0), unit(b, 'red', 1), unit(b, 'blue', 0), unit(b, 'blue', 1)];
  for (const u of b.units) if (![a, c, e1, e2].includes(u)) u.alive = false;
  a.x = 5; a.y = 10; e1.x = 5; e1.y = 10.9; // 相方の相手 e1
  c.x = 6.9; c.y = 10; e2.x = 6.9; e2.y = 10.8; // c から e1 は射程外、e2 は射程内
  b.units.forEach((u) => { u.prevX = u.x; u.prevY = u.y; });
  const enemies = b.units.filter((u) => u.team === 'blue');
  assert.equal(chooseTarget(a, enemies, b.map, b.zones), e1);
  stepBattle(b, {});
  assert.equal(c.followId, a.id);
  const hit = b.events.find((e) => e.type === 'attack' && e.from === c.id);
  assert.equal(hit.to, e2.id);
});

test('ファランクス：4方向は別々のバランス。斜めの1体は2方向に数えない', () => {
  const slots = roles(R, B, B, B, B, A, A, A, A, A);
  const base = { 0: { dx: 0, dy: 0 }, 1: { dx: 0, dy: -1 }, 2: { dx: -1, dy: 0 } };
  // 斜め (0.6,0.6) は前にも右にも当てはまるが、1体は1方向だけ
  assert.ok(!ids(mk(slots, { ...base, 3: { dx: 0.6, dy: 0.6 }, 4: { dx: 4, dy: 4 } })).includes('phalanx'));
  // 先に見つけた方を前に当てると右が空く並び：前=slot4 / 右=slot3 の割り当てなら成立
  const d = detectFormationBonuses(mk(slots, { ...base, 3: { dx: 0.6, dy: 0.6 }, 4: { dx: 0, dy: 1 } })).find((b) => b.id === 'phalanx');
  assert.deepEqual(d.slots, [0, 4, 1, 3, 2]); // 本人、前、後ろ、右、左
});

test('陣形ボーナスの効果の大きさは constants.js の表にある', () => {
  for (const id of ['tatemusou', 'phalanx', 'twoman', 'yarabusuma', 'yumishu', 'teppeki', 'ittoppa', 'yuugeki']) {
    assert.equal(typeof FORMATION_BONUS_EFFECTS[id], 'number', id);
  }
  for (const id of Object.keys(FORMATION_PRESETS)) assert.equal(typeof FORMATION_BONUS_EFFECTS[`preset:${id}`], 'number', id);
});

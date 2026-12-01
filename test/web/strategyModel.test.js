import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newArmy, setRole, setPotion, moveSlot, applyPreset, setGeneral, setStrategist, toggleSchemeSlot,
  removeScheme, setFormationName, availableSchemes, schemeMissing, summary, defaultOpponent,
  setStance, stanceOf, autoBoundaryDy, setSchemeAt, schemeHasPlace, STANCE_IDS,
} from '../../web/src/game/strategyModel.js';
import { validateArmy } from '../../src/sim/army.js';
import { FORMATION_AREA, FORMATION_PRESETS } from '../../src/sim/formations.js';
import { snapOffset } from '../../src/sim/movement.js';

const count = (a, r) => a.slots.filter((x) => x === r).length;

test('newArmy は validateArmy を通る', () => {
  const a = newArmy();
  assert.deepEqual(validateArmy(a), { ok: true, errors: [] });
  assert.equal(count(a, 'melee'), 3);
  assert.equal(count(a, 'balance'), 3);
  assert.equal(count(a, 'ranged'), 2);
  assert.equal(count(a, 'healer'), 2);
  assert.equal(a.formation.name, '魚鱗');
  assert.equal(a.slots[a.general], 'balance');
  assert.equal(a.strategist, null);
  assert.deepEqual(summary(a).errors, []);
});

test('defaultOpponent も validateArmy を通る', () => {
  assert.equal(validateArmy(defaultOpponent()).ok, true);
});

test('毒の薬師を2体にするとエラーになる', () => {
  let a = newArmy();
  const healers = a.slots.map((r, i) => (r === 'healer' ? i : -1)).filter((i) => i >= 0);
  a = setPotion(a, healers[0], 'poison');
  assert.deepEqual(summary(a).errors, []);
  a = setPotion(a, healers[1], 'poison');
  const s = summary(a);
  assert.ok(s.errors.includes('毒は1体までです'), s.errors.join());
});

test('操作は元の軍を変えない', () => {
  const a = newArmy();
  const before = JSON.stringify(a);
  setRole(a, 0, 'healer');
  moveSlot(a, 0, 3, 3);
  applyPreset(a, 'houen');
  setStrategist(a, 0);
  assert.equal(JSON.stringify(a), before);
});

test('applyPreset のあと陣形ボーナスに型どおりの陣形が出る', () => {
  for (const id of Object.keys(FORMATION_PRESETS)) {
    const a = applyPreset(newArmy(), id);
    assert.equal(a.formation.name, FORMATION_PRESETS[id].name);
    const ids = summary(a).formationBonuses.map((b) => b.id);
    assert.ok(ids.includes(`preset:${id}`), `${id}: ${ids.join()}`);
  }
});

test('近接5体（将・軍師を除く）でバーサーカーが出る', () => {
  let a = newArmy();
  assert.equal(summary(a).ultimate, null);
  // 将（バランス）以外の4体を近接に → 近接は 3 + 2 = 5 体
  const others = a.slots.map((r, i) => i).filter((i) => a.slots[i] !== 'melee' && i !== a.general).slice(0, 2);
  for (const i of others) a = setRole(a, i, 'melee');
  assert.equal(count(a, 'melee'), 5);
  assert.deepEqual(summary(a).ultimate, { role: 'melee', id: 'berserker', name: 'バーサーカー' });
  // 近接の1体を軍師にすると4体になって消える
  a = setStrategist(a, a.slots.indexOf('melee'));
  assert.equal(summary(a).ultimate, null);
});

test('将になった近接は数えない', () => {
  let a = newArmy();
  for (const i of [3, 5]) a = setRole(a, i, 'melee'); // 近接5体
  assert.equal(summary(a).ultimate?.name, 'バーサーカー');
  a = setGeneral(a, 0);
  assert.equal(summary(a).ultimate, null);
});

test('moveSlot は配置エリアの外に出さない', () => {
  const { maxAbsDx, minDy, maxDy } = FORMATION_AREA;
  let a = applyPreset(newArmy(), 'kouyaku');
  a = moveSlot(a, 0, -100, -100);
  assert.deepEqual(a.formation.offsets[0], { dx: -maxAbsDx, dy: minDy });
  a = moveSlot(a, 9, 100, 100);
  assert.deepEqual(a.formation.offsets[9], { dx: maxAbsDx, dy: maxDy });
  assert.equal(validateArmy(a).ok, true);
});

test('moveSlot は 1/256 格子にそろえる', () => {
  const a = moveSlot(newArmy(), 0, 0.123456, 3.98765);
  const o = a.formation.offsets[0];
  assert.equal(o.dx, snapOffset(0.123456));
  assert.equal(o.dy, snapOffset(3.98765));
  assert.equal(o.dx * 256, Math.round(o.dx * 256));
  assert.equal(o.dy * 256, Math.round(o.dy * 256));
});

test('moveSlot はほかの鬼に近すぎる場所へは動かさない', () => {
  const a = newArmy();
  const o1 = a.formation.offsets[1];
  const b = moveSlot(a, 0, o1.dx + 0.1, o1.dy);
  assert.deepEqual(b.formation.offsets[0], a.formation.offsets[0]);
  assert.equal(validateArmy(b).ok, true);
});

test('setRole はヒーラーに薬を持たせ、ヒーラーでなくなると外す', () => {
  let a = newArmy();
  a = setRole(a, 0, 'healer');
  assert.equal(a.potions[0], 'heal');
  a = setPotion(a, 0, 'bomb');
  assert.equal(a.potions[0], 'bomb');
  a = setRole(a, 0, 'melee');
  assert.equal(a.potions[0], null);
  assert.equal(validateArmy(a).ok, true);
  // ヒーラーでない鬼に薬は持たせない
  assert.equal(setPotion(a, 0, 'poison').potions[0], null);
});

test('ヒーラーの将はエラー（日本語）', () => {
  const a = setRole(newArmy(), newArmy().general, 'healer');
  assert.ok(summary(a).errors.includes('ヒーラーは将にできません'));
});

test('軍師：将とは別、薬を持たず、将を軍師にすると将は外れない（変えない）', () => {
  let a = newArmy();
  const h = a.slots.indexOf('healer');
  a = setStrategist(a, h);
  assert.equal(a.strategist, h);
  assert.equal(a.potions[h], null);
  assert.equal(validateArmy(a).ok, true);
  a = setStrategist(a, null);
  assert.equal(a.potions[h], 'heal');
  // 将を軍師にはしない
  const b = setStrategist(newArmy(), newArmy().general);
  assert.equal(b.strategist, null);
  // 軍師を将にすると軍師は外れる
  let c = setStrategist(newArmy(), 0);
  c = setGeneral(c, 0);
  assert.equal(c.general, 0);
  assert.equal(c.strategist, null);
});

test('availableSchemes：いまの編成で組める計略だけ', () => {
  let a = setStrategist(newArmy(), 8); // ヒーラー1体を軍師に → 回復の薬師は1体
  const ids = availableSchemes(a, 'heigen');
  assert.ok(ids.includes('rakuseki')); // 近接2
  assert.ok(ids.includes('sakamogi')); // バランス3
  assert.ok(ids.includes('toki')); // バランス1 回復1
  assert.ok(!ids.includes('kakei')); // 遠距離3 はいない
  assert.ok(!ids.includes('enmaku')); // 回復2 はいない
  assert.ok(!ids.includes('mizuzeme')); // 川でしか使えない
  assert.ok(availableSchemes(a, 'kawa').includes('mizuzeme'));
});

test('toggleSchemeSlot：割り振って足りないものを日本語で返し、そろえば通る', () => {
  let a = setStrategist(newArmy(), 8);
  a = toggleSchemeSlot(a, 'toki', 3); // バランス
  assert.deepEqual(a.schemes, [{ id: 'toki', slots: [3]}]);
  assert.deepEqual(schemeMissing(a, 'toki'), ['回復の薬師1']);
  assert.ok(summary(a).errors.includes('計略に必要な鬼がそろっていません'));
  // 足りないものに合わない鬼（近接）は入らない
  assert.deepEqual(toggleSchemeSlot(a, 'toki', 0).schemes[0].slots, [3]);
  // 軍師は入らない
  assert.deepEqual(toggleSchemeSlot(a, 'toki', 8).schemes[0].slots, [3]);
  a = toggleSchemeSlot(a, 'toki', 9);
  assert.deepEqual(schemeMissing(a, 'toki'), []);
  // 鬼がそろっても、場所を決めるまでは出陣できない
  assert.deepEqual(summary(a).errors, ['鬨の声を仕掛ける場所を地図で決めてください']);
  a = setSchemeAt(a, 'toki', 0, 6);
  assert.deepEqual(summary(a).errors, []);
  // もう一度タップで外す
  a = toggleSchemeSlot(a, 'toki', 3);
  assert.deepEqual(a.schemes[0].slots, [9]);
  a = removeScheme(a, 'toki');
  assert.deepEqual(a.schemes, []);
});

test('toggleSchemeSlot：ほかの計略の鬼は移る', () => {
  let a = setStrategist(newArmy(), 8);
  a = toggleSchemeSlot(a, 'rakuseki', 0);
  a = toggleSchemeSlot(a, 'rakuseki', 1);
  a = toggleSchemeSlot(a, 'kishuu', 1);
  assert.deepEqual(a.schemes, [{ id: 'rakuseki', slots: [0]}, { id: 'kishuu', slots: [1]}]);
});

test('計略があって軍師がいないとエラー', () => {
  let a = setStrategist(newArmy(), 8);
  a = toggleSchemeSlot(a, 'rakuseki', 0);
  a = toggleSchemeSlot(a, 'rakuseki', 1);
  a = setStrategist(a, null);
  assert.ok(summary(a).errors.includes('計略を使うには軍師が必要です'));
});

test('水攻めは川以外ではエラー', () => {
  let a = setStrategist(newArmy(), 8);
  for (const s of [0, 1, 2]) a = toggleSchemeSlot(a, 'mizuzeme', s);
  a = setSchemeAt(a, 'mizuzeme', 0, 20);
  assert.deepEqual(summary(a, 'kawa').errors, []);
  assert.ok(summary(a, 'heigen').errors.some((e) => e.includes('水攻め')));
});

test('陣形の名前は12文字まで、空ならエラー', () => {
  assert.equal(setFormationName(newArmy(), 'あいうえおかきくけこさしすせ').formation.name, 'あいうえおかきくけこさし');
  assert.ok(summary(setFormationName(newArmy(), '')).errors.includes('陣形の名前は1〜12文字にしてください'));
});

test('最後の鬼を外すと計略そのものがなくなる（空の計略で出陣が止まらない）', () => {
  let a = setStrategist(newArmy(), 8);
  a = toggleSchemeSlot(a, 'rakuseki', 0);
  a = toggleSchemeSlot(a, 'rakuseki', 0);
  assert.deepEqual(a.schemes, []);
  assert.deepEqual(summary(a).errors, []);
  // ほかの計略へ移って空になったときも消える
  a = toggleSchemeSlot(a, 'rakuseki', 0);
  a = toggleSchemeSlot(a, 'kishuu', 0);
  assert.deepEqual(a.schemes, [{ id: 'kishuu', slots: [0]}]);
});

test('薬で数える計略（爆弾投擲）：火薬の薬師がいるときだけ組めて、回復の薬師は入らない', () => {
  let a = setStrategist(newArmy(), 0); // 近接を軍師に
  assert.ok(!availableSchemes(a, 'heigen').includes('bakudan'));
  a = setPotion(a, 9, 'bomb');
  assert.ok(availableSchemes(a, 'heigen').includes('bakudan'));
  a = toggleSchemeSlot(a, 'bakudan', 6);
  a = toggleSchemeSlot(a, 'bakudan', 8); // 回復の薬師は合わない
  assert.deepEqual(a.schemes[0].slots, [6]);
  assert.deepEqual(schemeMissing(a, 'bakudan'), ['遠距離1', '火薬の薬師1']);
  a = toggleSchemeSlot(a, 'bakudan', 9);
  a = toggleSchemeSlot(a, 'bakudan', 7);
  assert.deepEqual(schemeMissing(a, 'bakudan'), []);
  a = setSchemeAt(a, 'bakudan', 0, 18);
  assert.deepEqual(summary(a).errors, []);
});

test('影武者（any 1）：どの鬼でも1体だけ', () => {
  let a = setStrategist(newArmy(), 8);
  assert.deepEqual(schemeMissing(toggleSchemeSlot(a, 'kagemusha', 9), 'kagemusha'), []);
  a = toggleSchemeSlot(a, 'kagemusha', 4); // 将でもよい
  assert.deepEqual(schemeMissing(a, 'kagemusha'), []);
  a = toggleSchemeSlot(a, 'kagemusha', 2); // 2体目は入らない
  assert.deepEqual(a.schemes, [{ id: 'kagemusha', slots: [4]}]);
  a = setSchemeAt(a, 'kagemusha', 3, 12);
  assert.deepEqual(summary(a).errors, []);
});

test('setStrategist はその鬼を計略から外し、空になった計略は消す', () => {
  let a = setStrategist(newArmy(), 8);
  a = toggleSchemeSlot(a, 'rakuseki', 0);
  a = toggleSchemeSlot(a, 'rakuseki', 1);
  a = toggleSchemeSlot(a, 'kagemusha', 2);
  a = setStrategist(a, 1);
  assert.deepEqual(a.schemes, [{ id: 'rakuseki', slots: [0]}, { id: 'kagemusha', slots: [2]}]);
  a = setStrategist(a, 2);
  assert.deepEqual(a.schemes, [{ id: 'rakuseki', slots: [0]}]);
});

test('計略の鍵の名前は text.js から', async () => {
  const { reqKeyName } = await import('../../web/src/game/text.js');
  assert.equal(reqKeyName('ranged'), '遠距離');
  assert.equal(reqKeyName('bomb'), '火薬の薬師');
  assert.equal(reqKeyName('bomb', { short: true }), '火薬');
  assert.equal(reqKeyName('any'), 'どの鬼でも');
});

test('動きの優先：最初はすべて自動。setStance で1体ずつ変えられ、validateArmy を通る', () => {
  let a = newArmy();
  assert.deepEqual(a.stances, Array(10).fill('auto'));
  assert.deepEqual(STANCE_IDS, ['auto', 'attack', 'siege', 'guardFort', 'guardAlly']);
  a = setStance(a, 2, 'siege');
  a = setStance(a, 8, 'guardAlly');
  assert.equal(a.stances[2], 'siege');
  assert.equal(a.stances[8], 'guardAlly');
  assert.deepEqual(validateArmy(a), { ok: true, errors: [] });
  // 知らない値・範囲外の slot は変えない（同じ軍を返す）
  assert.equal(setStance(a, 1, 'charge'), a);
  assert.equal(setStance(a, 10, 'attack'), a);
  // ほかの操作でも優先は残る
  assert.equal(setRole(a, 2, 'ranged').stances[2], 'siege');
  assert.equal(applyPreset(a, 'houen').stances[8], 'guardAlly');
});

test('自動の優先：陣形の前半分は敵兵優先、後ろ半分は味方守り優先。境目はそのあいだ', () => {
  const a = newArmy(); // 魚鱗
  const front = [];
  const back = [];
  for (let i = 0; i < 10; i++) {
    const s = stanceOf(a, i);
    assert.equal(s.auto, true);
    (s.stance === 'attack' ? front : back).push(i);
  }
  assert.equal(front.length, 5);
  assert.equal(back.length, 5);
  const dy = autoBoundaryDy(a);
  for (const i of front) assert.ok(a.formation.offsets[i].dy >= dy, `front ${i}`);
  for (const i of back) assert.ok(a.formation.offsets[i].dy <= dy, `back ${i}`);
  // 決めた優先は auto: false
  assert.deepEqual(stanceOf(setStance(a, front[0], 'guardFort'), front[0]), { stance: 'guardFort', auto: false });
});

test('計略の場所：地図で決めるまでは場所がなく、決めると 1/4 m にそろって戦場の中に収まる', () => {
  let a = setStrategist(newArmy(), 8);
  a = toggleSchemeSlot(a, 'rakuseki', 0);
  a = toggleSchemeSlot(a, 'rakuseki', 1);
  assert.equal(schemeHasPlace(a, 'rakuseki'), false);
  assert.ok(!validateArmy(a).ok);
  a = setSchemeAt(a, 'rakuseki', 3.13, 22.4);
  assert.deepEqual(a.schemes[0].at, { dx: 3.25, dy: 22.5 });
  assert.equal(schemeHasPlace(a, 'rakuseki'), true);
  assert.deepEqual(validateArmy(a), { ok: true, errors: [] });
  assert.deepEqual(setSchemeAt(a, 'rakuseki', -30, 99).schemes[0].at, { dx: -10, dy: 40 });
  assert.deepEqual(setSchemeAt(a, 'rakuseki', 0.01, -5).schemes[0].at, { dx: 0, dy: 0 });
  // 入っていない計略・数でない値は変えない
  assert.equal(setSchemeAt(a, 'kakei', 0, 10), a);
  assert.equal(setSchemeAt(a, 'rakuseki', NaN, 10), a);
  // 鬼を出し入れしても場所は残る
  a = toggleSchemeSlot(a, 'rakuseki', 1);
  a = toggleSchemeSlot(a, 'rakuseki', 1);
  assert.deepEqual(a.schemes[0].at, { dx: 3.25, dy: 22.5 });
});

test('相手が決まっていないときの CPU の軍は、計略の場所も決まっている', () => {
  const o = defaultOpponent();
  assert.deepEqual(validateArmy(o), { ok: true, errors: [] });
  assert.ok(o.schemes.every((s) => s.at));
});

// ---- 陣形の型（18章） ----
test('陣形の型：決まった陣形では選べない。鬼を動かすと自分の陣形になり、そろっている型を選べる', async () => {
  const { setFormationType, formationTypeChoices } = await import('../../web/src/game/strategyModel.js');
  const a = newArmy(); // 魚鱗
  assert.equal(a.formationType, null);
  const t0 = formationTypeChoices(a);
  assert.equal(t0.preset, true);
  assert.deepEqual(t0.choices, []);
  assert.deepEqual(t0.near, []);
  assert.equal(setFormationType(a, 'kenjou'), a); // 選べない（軍はそのまま）
  const b = moveSlot(a, 0, -6, 3.5);
  const t1 = formationTypeChoices(b);
  assert.equal(t1.preset, false);
  // 自動でうしろの5体が味方守り → 堅城の陣。近接3・バランス3 は「あと1体」
  assert.deepEqual(t1.choices.map((c) => c.id), ['kenjou']);
  assert.deepEqual(t1.near.map((c) => c.id), ['mouko', 'kongou']);
  assert.equal(t1.choices[0].name, '堅城の陣');
  const c = setFormationType(b, 'kenjou');
  assert.equal(c.formationType, 'kenjou');
  assert.equal(validateArmy(c).ok, true);
  assert.equal(formationTypeChoices(c).selected, 'kenjou');
  // もう一度で外す
  assert.equal(setFormationType(c, 'kenjou').formationType, null);
  assert.equal(setFormationType(c, null).formationType, null);
  // そろっていない型は選べない
  assert.equal(setFormationType(b, 'mouko'), b);
});

test('陣形の型：2つそろえば、どちらか1つをプレイヤーが選ぶ', async () => {
  const { setFormationType, formationTypeChoices } = await import('../../web/src/game/strategyModel.js');
  let a = moveSlot(newArmy(), 0, -6, 3.5);
  a = setRole(a, 6, 'balance'); // バランス4
  a = setRole(a, 7, 'melee'); // 近接4
  for (let i = 0; i < 10; i++) a = setStance(a, i, 'attack'); // 守りは0
  assert.deepEqual(formationTypeChoices(a).choices.map((c) => c.id), ['mouko', 'kongou']);
  const m = setFormationType(a, 'mouko');
  assert.equal(m.formationType, 'mouko');
  const k = setFormationType(m, 'kongou'); // 選びなおし
  assert.equal(k.formationType, 'kongou');
  assert.equal(validateArmy(m).ok && validateArmy(k).ok, true);
});

test('陣形の型：条件を満たさなくなったら外れる（役職・優先・決まった陣形）', async () => {
  const { setFormationType } = await import('../../web/src/game/strategyModel.js');
  let a = moveSlot(newArmy(), 0, -6, 3.5);
  a = setRole(a, 6, 'balance');
  a = setFormationType(a, 'kongou');
  assert.equal(a.formationType, 'kongou');
  assert.equal(setRole(a, 6, 'ranged').formationType, null);
  assert.equal(applyPreset(a, 'houen').formationType, null);
  assert.equal(moveSlot(a, 1, -6, -3.5).formationType, 'kongou'); // 自分の陣形のまま
  // 堅城の陣：守りの優先が4体より少なくなると外れる
  let g = setFormationType(moveSlot(newArmy(), 0, -6, 3.5), 'kenjou');
  assert.equal(g.formationType, 'kenjou');
  g = setStance(g, 6, 'attack');
  assert.equal(g.formationType, 'kenjou'); // 守り4
  g = setStance(g, 7, 'siege');
  assert.equal(g.formationType, null); // 守り3
  // 決まった陣形に戻すと、validateArmy は型なしで通る
  assert.equal(validateArmy(applyPreset(a, 'gyorin')).ok, true);
});

// 名前・着せかえは slot 番号につく。並べかえや役職変更で slot 番号がずれないこと
test('moveSlot・applyPreset は slot ごとの役職を動かさない（名前の付く先が変わらない）', () => {
  const a = newArmy();
  const moved = moveSlot(a, 3, 2, 8);
  assert.deepEqual(moved.slots, a.slots);
  assert.equal(moved.general, a.general);
  for (const id of Object.keys(FORMATION_PRESETS)) {
    const p = applyPreset(a, id);
    assert.deepEqual(p.slots, a.slots, id);
    assert.equal(p.general, a.general, id);
    assert.equal(p.slots.length, 10);
  }
});

test('setRole は指定した slot の役職だけを変える', () => {
  const a = newArmy();
  const b = setRole(a, 0, 'ranged');
  assert.equal(b.slots[0], 'ranged');
  assert.deepEqual(b.slots.slice(1), a.slots.slice(1));
  assert.equal(b.slots.length, 10);
});

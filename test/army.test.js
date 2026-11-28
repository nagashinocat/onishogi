import test from 'node:test';
import assert from 'node:assert/strict';
import { withPotions } from './helpers.js';
import { validateArmy } from '../src/sim/army.js';
import { presetFormation } from '../src/sim/formations.js';
import { ROLES, ROLE_STATS, STRATEGIST_STATS, COUNTER, COUNTER_MUL, COUNTERED_MUL, TICKS_PER_SEC, TIME_LIMIT_TICKS, MOVE_ORDER_COOLDOWN, AGGRO_RADIUS, FORT_HP, UNIT_RADIUS, GROWTH } from '../src/sim/constants.js';

const ok = withPotions({ slots: Array(10).fill('melee'), formation: presetFormation('gyorin'), general: 0, strategist: null, schemes: [] });
test('正しい軍は ok', () => assert.deepEqual(validateArmy(ok), { ok: true, errors: [] }));
test('9体は不可', () => assert.ok(validateArmy({ ...ok, slots: Array(9).fill('melee') }).errors.includes('slots-not-10')));
test('未知の役職は不可', () => assert.ok(validateArmy({ ...ok, slots: ['cat', ...Array(9).fill('melee')] }).errors.includes('unknown-role')));
test('ヒーラーの将は不可', () => {
  const a = { ...ok, slots: ['healer', ...Array(9).fill('melee')] };
  assert.ok(validateArmy(a).errors.includes('general-is-healer'));
});
test('将と軍師が同じ鬼は不可', () => assert.ok(validateArmy({ ...ok, strategist: 0 }).errors.includes('general-is-strategist')));
test('火計は弓ちょうど3人', () => {
  const s = ['ranged','ranged','ranged','ranged', ...Array(6).fill('melee')];
  const base = { ...ok, slots: s, general: 4, strategist: 5 };
  assert.ok(validateArmy({ ...base, schemes: [{ id: 'kakei', slots: [0,1,2], at: { dx: 0, dy: 20 } }] }).ok);
  assert.ok(validateArmy({ ...base, schemes: [{ id: 'kakei', slots: [0,1], at: { dx: 0, dy: 20 } }] }).errors.includes('scheme-requirement'));
  assert.ok(validateArmy({ ...base, schemes: [{ id: 'kakei', slots: [0,1,6], at: { dx: 0, dy: 20 } }] }).errors.includes('scheme-requirement'));
  assert.ok(validateArmy({ ...base, schemes: [{ id: 'nazo', slots: [0,1,2], at: { dx: 0, dy: 20 } }] }).errors.includes('scheme-requirement'));
});
test('1体が2つの計略に入るのは不可', () => {
  const s = [...Array(4).fill('melee'), ...Array(6).fill('balance')];
  const a = { ...ok, slots: s, general: 4, strategist: 5,
    schemes: [{ id: 'rakuseki', slots: [0,1], at: { dx: 0, dy: 20 } }, { id: 'rakuseki', slots: [1,2], at: { dx: 0, dy: 20 } }] };
  assert.ok(validateArmy(a).errors.includes('slot-in-two-schemes'));
});
test('軍師は計略に入れない', () => {
  const s = [...Array(4).fill('melee'), ...Array(6).fill('balance')];
  const a = { ...ok, slots: s, general: 4, strategist: 0, schemes: [{ id: 'rakuseki', slots: [0,1], at: { dx: 0, dy: 20 } }] };
  assert.ok(validateArmy(a).errors.includes('strategist-in-scheme'));
});
test('自作陣形：配置エリアの外や重なりは不可、名前は1〜12文字', () => {
  const f = presetFormation('gyorin');
  assert.ok(validateArmy({ ...ok, formation: { ...f, offsets: f.offsets.map((o, i) => i ? o : { dx: 9, dy: 0 }) } }).errors.includes('bad-formation'));
  assert.ok(validateArmy({ ...ok, formation: { ...f, offsets: f.offsets.map((o, i) => i === 1 ? f.offsets[0] : o) } }).errors.includes('bad-formation'));
  assert.ok(validateArmy({ ...ok, formation: { ...f, name: '' } }).errors.includes('bad-formation-name'));
  assert.ok(validateArmy({ ...ok, formation: { ...f, name: 'あ'.repeat(13) } }).errors.includes('bad-formation-name'));
  assert.ok(validateArmy({ ...ok, formation: { name: '猫の陣', offsets: f.offsets } }).ok);
});
test('軍師なしで計略は不可', () => {
  const a = { ...ok, schemes: [{ id: 'rakuseki', slots: [1,2], at: { dx: 0, dy: 20 } }] };
  assert.ok(validateArmy(a).errors.includes('schemes-without-strategist'));
});
test('presetFormation は深いコピー', () => {
  const f = presetFormation('gyorin');
  f.offsets[0].dx = 99;
  assert.notEqual(presetFormation('gyorin').offsets[0].dx, 99);
  assert.equal(presetFormation('gyorin').name, '魚鱗');
});
test('数値表', () => {
  assert.deepEqual(ROLES, ['melee','balance','ranged','healer']);
  assert.deepEqual(ROLE_STATS.ranged, { hp: ROLE_STATS.ranged.hp, atk: ROLE_STATS.ranged.atk, range: 9, speed: 1.6, attackTicks: 24 });
  assert.deepEqual(STRATEGIST_STATS, { hp: STRATEGIST_STATS.hp, atk: 0, range: 0, speed: 1.6, attackTicks: 0 });
  assert.deepEqual(COUNTER, { melee: 'balance', balance: 'ranged', ranged: 'melee' });
  assert.deepEqual([COUNTER_MUL, COUNTERED_MUL, TICKS_PER_SEC, TIME_LIMIT_TICKS, MOVE_ORDER_COOLDOWN, AGGRO_RADIUS, FORT_HP, UNIT_RADIUS], [1.5, 0.67, 20, 3600, 200, 8, 600, 0.4]);
  assert.deepEqual(GROWTH, { perKill: 0.1, scalePerKill: 0.08, maxKills: 5 });
});
test('将の番号が範囲外・非整数・未指定は bad-general', () => {
  for (const g of [-1, 10, 99, 1.5, undefined, null, '0']) {
    assert.ok(validateArmy({ ...ok, general: g }).errors.includes('bad-general'), String(g));
  }
});
test('軍師の番号が不正なら bad-strategist（null は軍師なし）', () => {
  for (const s of [99, -1, 1.5, undefined]) {
    assert.ok(validateArmy({ ...ok, strategist: s }).errors.includes('bad-strategist'), String(s));
  }
  assert.ok(!validateArmy({ ...ok, strategist: null }).errors.includes('bad-strategist'));
});
test('プロトタイプ名の計略idは throw せず scheme-requirement', () => {
  const base = { ...ok, strategist: 5 };
  for (const id of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
    const r = validateArmy({ ...base, schemes: [{ id, slots: [0, 1], at: { dx: 0, dy: 20 } }] });
    assert.ok(r.errors.includes('scheme-requirement'), id);
  }
});

test('軍でない入力は throw せず not-an-army', () => {
  for (const a of [null, undefined, 0, 'army', [], true]) {
    let r;
    assert.doesNotThrow(() => { r = validateArmy(a); }, String(a));
    assert.deepEqual(r, { ok: false, errors: ['not-an-army'] }, String(a));
  }
});

test('形の崩れた軍は throw せず既存のコードを返す', () => {
  const cases = [
    [{ ...ok, schemes: {} }, 'scheme-requirement'],
    [{ ...ok, schemes: 'kakei' }, 'scheme-requirement'],
    [{ ...ok, schemes: undefined }, 'scheme-requirement'],
    [{ ...ok, strategist: 5, schemes: [null] }, 'scheme-requirement'],
    [{ ...ok, strategist: 5, schemes: [{ id: 'rakuseki', slots: 'ab' }] }, 'scheme-requirement'],
    [{ ...ok, slots: 'meleemelee' }, 'slots-not-10'],
    [{ ...ok, slots: { length: 10 } }, 'slots-not-10'],
    [{ ...ok, formation: undefined }, 'bad-formation'],
    [{ ...ok, formation: 'gyorin' }, 'bad-formation'],
    [{ ...ok, formation: { name: '猫', offsets: {} } }, 'bad-formation'],
    [{ ...ok, formation: { name: '猫', offsets: Array(10).fill(null) } }, 'bad-formation'],
    [{}, 'slots-not-10'],
  ];
  for (const [a, code] of cases) {
    let r;
    assert.doesNotThrow(() => { r = validateArmy(a); }, code);
    assert.equal(r.ok, false, code);
    assert.ok(r.errors.includes(code), `${code}: ${r.errors}`);
  }
});

test('同じ計略の中で同じ鬼を2回使うのは slot-repeated-in-scheme', () => {
  const s = [...Array(4).fill('melee'), ...Array(6).fill('balance')];
  const a = { ...ok, slots: s, general: 4, strategist: 5, schemes: [{ id: 'rakuseki', slots: [0, 0], at: { dx: 0, dy: 20 } }] };
  const r = validateArmy(a);
  assert.ok(r.errors.includes('slot-repeated-in-scheme'), String(r.errors));
  assert.ok(!r.errors.includes('slot-in-two-schemes'), String(r.errors));
});

const healers = (n) => [...Array(10 - n).fill('melee'), ...Array(n).fill('healer')];
const potionsFor = (list) => list.map((r) => (r === 'healer' ? 'heal' : null));

test('毒の薬師2体は too-many-poison、火薬2体は too-many-bomb', () => {
  const slots = healers(3);
  const base = { ...ok, slots, potions: potionsFor(slots) };
  assert.deepEqual(validateArmy(base), { ok: true, errors: [] });
  const two = (name) => ({ ...base, potions: base.potions.map((p, i) => (i >= 7 && i < 9 ? name : p)) });
  assert.ok(validateArmy(two('poison')).errors.includes('too-many-poison'));
  assert.ok(validateArmy(two('bomb')).errors.includes('too-many-bomb'));
  const one = { ...base, potions: base.potions.map((p, i) => (i === 7 ? 'poison' : i === 8 ? 'bomb' : p)) };
  assert.deepEqual(validateArmy(one), { ok: true, errors: [] });
});

test('ヒーラー以外に薬があると bad-potions', () => {
  assert.ok(validateArmy({ ...ok, potions: ['heal', ...Array(9).fill(null)] }).errors.includes('bad-potions'));
});

test('ヒーラーの slot に薬がない・知らない薬は bad-potions', () => {
  const slots = healers(2);
  const base = { ...ok, slots, potions: potionsFor(slots) };
  assert.ok(validateArmy({ ...base, potions: base.potions.map((p, i) => (i === 8 ? null : p)) }).errors.includes('bad-potions'));
  assert.ok(validateArmy({ ...base, potions: base.potions.map((p, i) => (i === 8 ? 'cat' : p)) }).errors.includes('bad-potions'));
  assert.ok(validateArmy({ ...base, potions: base.potions.map((p, i) => (i === 8 ? 'toString' : p)) }).errors.includes('bad-potions'));
});

test('軍師のヒーラーは薬が null でなければならない', () => {
  const slots = healers(2);
  const base = { ...ok, slots, strategist: 9, potions: slots.map((r, i) => (r === 'healer' && i !== 9 ? 'heal' : null)) };
  assert.deepEqual(validateArmy(base), { ok: true, errors: [] });
  assert.ok(validateArmy({ ...base, potions: potionsFor(slots) }).errors.includes('bad-potions'));
});

test('potions がない軍・10個でない軍は bad-potions（投げない）', () => {
  const { potions, ...none } = ok;
  assert.deepEqual(validateArmy(none).errors, ['bad-potions']);
  assert.ok(validateArmy({ ...ok, potions: Array(9).fill(null) }).errors.includes('bad-potions'));
  assert.ok(validateArmy({ ...ok, potions: 'x' }).errors.includes('bad-potions'));
});

test('slotsMatchReq：薬つきの必要条件とany', async () => {
  const { slotsMatchReq } = await import('../src/sim/army.js');
  const slots = ['ranged', 'ranged', 'healer', 'healer', 'melee', 'balance'];
  const potions = [null, null, 'bomb', 'heal', null, null];
  const req = { ranged: 2, bomb: 1 };
  assert.ok(slotsMatchReq(req, [0, 1, 2], slots, potions));
  assert.ok(!slotsMatchReq(req, [0, 1, 3], slots, potions)); // 回復の薬師では満たせない
  assert.ok(!slotsMatchReq(req, [0, 1, 4], slots, potions));
  assert.ok(!slotsMatchReq(req, [0, 1, 2, 3], slots, potions)); // 余り
  assert.ok(!slotsMatchReq({ healer: 1 }, [2], slots, potions)); // 'healer' 鍵は無い
  for (const i of [0, 2, 3, 4, 5]) assert.ok(slotsMatchReq({ any: 1 }, [i], slots, potions));
  assert.ok(!slotsMatchReq({ any: 1 }, [0, 1], slots, potions));
  assert.ok(slotsMatchReq({ ranged: 1, any: 2 }, [0, 3, 5], slots, potions));
  assert.ok(!slotsMatchReq({ ranged: 1, any: 2 }, [2, 3, 5], slots, potions)); // ranged が足りない
  assert.ok(!slotsMatchReq({ ranged: 2 }, [0, 1, 4], slots, potions)); // 余りは any でしか吸えない
  assert.ok(!slotsMatchReq({ heal: 1 }, [2], slots, ['bomb', 'bomb', 'bomb'])); // 薬の値が不正でも安全
  assert.ok(!slotsMatchReq({ melee: 1 }, [2], slots, ['x', 'x', 'melee']));
});

test('同じ計略を2つ入れるのは不可（duplicate-scheme）', () => {
  const a = { ...ok, general: 4, strategist: 9, schemes: [{ id: 'rakuseki', slots: [0, 1], at: { dx: 0, dy: 20 } }, { id: 'rakuseki', slots: [2, 3], at: { dx: 0, dy: 20 } }] };
  const r = validateArmy(a);
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors, ['duplicate-scheme']);
  assert.ok(validateArmy({ ...a, schemes: [{ id: 'rakuseki', slots: [0, 1], at: { dx: 0, dy: 20 } }, { id: 'kishuu', slots: [2, 3], at: { dx: 0, dy: 20 } }] }).ok);
});

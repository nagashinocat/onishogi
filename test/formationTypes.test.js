import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FORMATION_TYPE_IDS, FORMATION_TYPE_NAMES, formationTypeCounts, isPresetFormation, nearFormationTypes, presetIdOf, qualifyingFormationTypes,
} from '../src/sim/formationTypes.js';
import { FORMATION_PRESETS, presetFormation } from '../src/sim/formations.js';
import { validateArmy } from '../src/sim/army.js';
import { createBattle, runBattle, stepBattle } from '../src/sim/battle.js';
import { FORMATION_TYPE_RULES, FORT_HP, ROLE_STATS, STRATEGIST_STATS } from '../src/sim/constants.js';
import { withPotions } from './helpers.js';

const M = 'melee';
const B = 'balance';
const R = 'ranged';
const H = 'healer';

// 自分で並べた陣形：前の列（dy 2）に slot 0〜4、うしろの列（dy −2）に slot 5〜9。自動の優先ではうしろの5体が味方守り
const CUSTOM = Object.freeze({
  name: '自作',
  offsets: [-2, -1, 0, 1, 2].map((dx) => ({ dx, dy: 2 })).concat([-2, -1, 0, 1, 2].map((dx) => ({ dx, dy: -2 }))),
});
const custom = () => ({ name: CUSTOM.name, offsets: CUSTOM.offsets.map((o) => ({ ...o })) });
const mk = (slots, extra = {}) => withPotions({ slots, formation: custom(), general: 0, strategist: null, schemes: [], ...extra });
const attackAll = Array(10).fill('attack');

test('型は5つ、名前つき', () => {
  assert.deepEqual(FORMATION_TYPE_IDS, ['kenjou', 'mouko', 'kongou', 'jiu', 'takanome']);
  assert.deepEqual(Object.values(FORMATION_TYPE_NAMES), ['堅城の陣', '猛攻の陣', '金剛の陣', '慈雨の陣', '鷹の目の陣']);
});

test('決まった陣形の見分け：位置の集まりが同じなら決まった陣形（鬼の入れ替えも）、1体でも動かせば自分で並べた陣形', () => {
  for (const id of Object.keys(FORMATION_PRESETS)) {
    const f = presetFormation(id);
    assert.equal(presetIdOf(f), id);
    const swapped = { name: f.name, offsets: [...f.offsets].reverse() };
    assert.equal(presetIdOf(swapped), id);
    const moved = { name: f.name, offsets: f.offsets.map((o, i) => (i === 0 ? { dx: o.dx + 0.25, dy: o.dy } : o)) };
    assert.equal(presetIdOf(moved), null);
  }
  assert.equal(isPresetFormation(custom()), false);
  assert.equal(presetIdOf(null), null);
});

test('数え方：将・軍師もふくむ10体。条件は4体以上', () => {
  const army = mk([M, M, M, M, B, B, B, R, R, H], { general: 0, strategist: 9 });
  assert.deepEqual(formationTypeCounts({ ...army, stances: attackAll }), { kenjou: 0, mouko: 4, kongou: 3, jiu: 1, takanome: 2 });
  assert.deepEqual(qualifyingFormationTypes({ ...army, stances: attackAll }), ['mouko']);
  assert.deepEqual(nearFormationTypes({ ...army, stances: attackAll }), ['kongou']);
  // 将（slot 0 の近接）を数えなければ3体でそろわないはず
  const three = mk([M, M, M, B, B, B, B, R, R, H], { general: 0, stances: attackAll });
  assert.deepEqual(qualifyingFormationTypes(three), ['kongou']);
  assert.deepEqual(nearFormationTypes(three), ['mouko']);
});

test('堅城の陣は解決後の優先で数える：自動でうしろ（味方守り）になった鬼も入る', () => {
  const slots = [M, M, M, R, R, B, B, B, H, H];
  // すべて自動：うしろの5体（slot 5〜9）が味方守り → 5
  assert.equal(formationTypeCounts(mk(slots)).kenjou, 5);
  assert.ok(qualifyingFormationTypes(mk(slots)).includes('kenjou'));
  // うしろを全員「敵兵」にすると0。前の3体を砦守りにすると3（あと1体）
  const st = [...attackAll];
  st[0] = 'guardFort'; st[1] = 'guardFort'; st[2] = 'guardAlly';
  assert.equal(formationTypeCounts(mk(slots, { stances: st })).kenjou, 3);
  assert.ok(nearFormationTypes(mk(slots, { stances: st })).includes('kenjou'));
  // うしろの1体を自動にもどすと、自動の味方守りで4
  st[9] = 'auto';
  assert.equal(formationTypeCounts(mk(slots, { stances: st })).kenjou, 4);
  assert.ok(qualifyingFormationTypes(mk(slots, { stances: st })).includes('kenjou'));
  // 前の列の鬼を自動にしても敵兵（前半分）なので数えない
  const front = [...attackAll];
  front[0] = 'auto'; front[1] = 'auto'; front[2] = 'auto'; front[3] = 'auto';
  assert.equal(formationTypeCounts(mk(slots, { stances: front })).kenjou, 0);
});

test('validateArmy：型は null・省略・そろっている型だけ。2つそろえばどちらを選んでもよい', () => {
  const two = mk([B, B, B, B, R, R, R, R, M, H], { stances: attackAll });
  assert.deepEqual(qualifyingFormationTypes(two), ['kongou', 'takanome']);
  assert.equal(validateArmy(two).ok, true);
  assert.equal(validateArmy({ ...two, formationType: null }).ok, true);
  assert.equal(validateArmy({ ...two, formationType: 'kongou' }).ok, true);
  assert.equal(validateArmy({ ...two, formationType: 'takanome' }).ok, true);
  for (const bad of ['mouko', 'jiu', 'kenjou', 'dragon', 3, {}, '']) {
    assert.deepEqual(validateArmy({ ...two, formationType: bad }).errors, ['bad-formation-type'], String(bad));
  }
});

test('validateArmy：決まった陣形では型を選べない', () => {
  const slots = [B, B, B, B, B, R, R, R, R, H];
  for (const id of Object.keys(FORMATION_PRESETS)) {
    const army = withPotions({ slots, formation: presetFormation(id), general: 0, strategist: null, schemes: [] });
    assert.equal(validateArmy(army).ok, true);
    assert.deepEqual(qualifyingFormationTypes(army), []);
    assert.deepEqual(nearFormationTypes(army), []);
    assert.deepEqual(validateArmy({ ...army, formationType: 'kongou' }).errors, ['bad-formation-type'], id);
  }
});

test('validateArmy：役職がこわれていれば型もエラー（投げない）', () => {
  const army = { ...mk([B, B, B, B, R, R, R, R, M, H], { stances: attackAll }), formationType: 'kongou' };
  const r = validateArmy({ ...army, slots: [...army.slots.slice(0, 9), 'ninja'] });
  assert.ok(r.errors.includes('bad-formation-type'));
  assert.equal(validateArmy({ ...army, formation: null }).errors.includes('bad-formation-type'), true);
});

// 同じ軍で、型あり（赤）と型なし（青）を1刻み進めて比べる
function pair(slots, type, extra = {}) {
  const army = mk(slots, extra);
  const b = createBattle({ seed: 1, mapId: 'heigen', red: { ...army, formationType: type }, blue: army });
  stepBattle(b, {});
  const red = b.units.filter((u) => u.team === 'red');
  const blue = b.units.filter((u) => u.team === 'blue');
  return { b, red, blue };
}

test('堅城の陣：自軍の砦の体力 ×fortHpMul（上限も）', () => {
  const army = mk([M, M, M, R, R, B, B, B, H, H]);
  const b = createBattle({ seed: 1, mapId: 'heigen', red: { ...army, formationType: 'kenjou' }, blue: army });
  assert.equal(b.forts.red.hp, FORT_HP * FORMATION_TYPE_RULES.kenjou.fortHpMul);
  assert.equal(b.forts.red.maxHp, FORT_HP * FORMATION_TYPE_RULES.kenjou.fortHpMul);
  assert.ok(FORMATION_TYPE_RULES.kenjou.fortHpMul > 1);
  assert.deepEqual(b.forts.blue, { hp: FORT_HP, maxHp: FORT_HP });
});

test('猛攻の陣：自軍の鬼みんなの攻撃 ×atkMul', () => {
  const { red, blue } = pair([M, M, M, M, B, B, R, R, H, H], 'mouko', { stances: attackAll });
  for (let i = 0; i < 10; i++) {
    assert.ok(Math.abs(red[i].atkMul / blue[i].atkMul - FORMATION_TYPE_RULES.mouko.atkMul) < 1e-12, `slot ${i}`);
    assert.ok(red[i].effects.some((e) => e.source === 'ft:mouko' && e.kind === 'atk'));
  }
});

test('猛攻の陣：与えるダメージが atkMul 倍になる', () => {
  // 近接どうしを近くに置いて殴り合わせ、青が受けた最初のダメージを比べる
  const attacker = mk([M, M, M, M, M, M, M, M, M, M], { stances: attackAll });
  const run = (type) => {
    const b = createBattle({ seed: 3, mapId: 'heigen', red: { ...attacker, formationType: type }, blue: attacker });
    for (let t = 0; t < 2000; t++) {
      stepBattle(b, {});
      const hit = b.events.find((e) => e.type === 'attack' && b.units[e.from].team === 'red');
      if (hit) return hit.amount;
    }
    return null;
  };
  const plain = run(null);
  const strong = run('mouko');
  assert.ok(plain > 0);
  assert.ok(Math.abs(strong / plain - FORMATION_TYPE_RULES.mouko.atkMul) < 1e-9, `${strong} / ${plain}`);
});

test('金剛の陣：自軍の鬼みんなの受けるダメージ ×takenMul', () => {
  const { red, blue } = pair([B, B, B, B, M, M, R, R, H, H], 'kongou', { stances: attackAll });
  for (let i = 0; i < 10; i++) assert.ok(Math.abs(red[i].takenMul / blue[i].takenMul - FORMATION_TYPE_RULES.kongou.takenMul) < 1e-12, `slot ${i}`);
});

test('慈雨の陣：自軍の鬼みんなの受ける回復 ×healMul', () => {
  const { red, blue } = pair([H, H, H, H, M, M, R, R, B, B], 'jiu', { general: 4, stances: attackAll });
  for (let i = 0; i < 10; i++) assert.ok(Math.abs(red[i].healMul / blue[i].healMul - FORMATION_TYPE_RULES.jiu.healMul) < 1e-12, `slot ${i}`);
});

test('鷹の目の陣：弓（軍師でない遠距離）の射程 +rangeAdd m。ほかの鬼と軍師は変わらない', () => {
  const army = mk([R, R, R, R, M, M, B, B, H, H], { strategist: 3, stances: attackAll });
  const b = createBattle({ seed: 1, mapId: 'heigen', red: { ...army, formationType: 'takanome' }, blue: army });
  for (let i = 0; i < 10; i++) {
    const r = b.units[i];
    const bl = b.units[10 + i];
    if (r.role === 'ranged' && !r.isStrategist) assert.equal(r.range, ROLE_STATS.ranged.range + FORMATION_TYPE_RULES.takanome.rangeAdd);
    else assert.equal(r.range, bl.range, `slot ${i}`);
  }
  assert.equal(b.units[3].range, STRATEGIST_STATS.range);
});

test('型なし・省略は今までどおり（効果がつかない）', () => {
  const army = mk([B, B, B, B, R, R, R, R, M, H], { stances: attackAll });
  const a = runBattle({ seed: 2, mapId: 'heigen', red: army, blue: army });
  const b = runBattle({ seed: 2, mapId: 'heigen', red: { ...army, formationType: null }, blue: { ...army, formationType: null } });
  assert.deepEqual(a, b);
  const bt = createBattle({ seed: 1, mapId: 'heigen', red: army, blue: army });
  stepBattle(bt, {});
  assert.ok(bt.units.every((u) => u.effects.every((e) => !String(e.source).startsWith('ft:'))));
});

test('鏡写し：両軍が同じ型なら点対称で引き分け（型ごと）', () => {
  const armies = {
    kenjou: mk([M, M, M, R, R, B, B, B, H, H]),
    mouko: mk([M, M, M, M, B, B, R, R, H, H]),
    kongou: mk([B, B, B, B, M, M, R, R, H, H]),
    jiu: mk([H, H, H, H, M, M, R, R, B, B], { general: 4 }),
    takanome: mk([R, R, R, R, M, M, B, B, H, H]),
  };
  for (const [type, army] of Object.entries(armies)) {
    const a = { ...army, formationType: type };
    assert.equal(validateArmy(a).ok, true, type);
    const b = createBattle({ seed: 5, mapId: 'heigen', red: a, blue: a });
    while (!b.result) {
      stepBattle(b, {});
      for (let k = 0; k < 10; k++) {
        const r = b.units[k];
        const bl = b.units[10 + k];
        if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp) assert.fail(`${type} tick ${b.tick} slot ${k}`);
      }
      assert.equal(b.forts.red.hp, b.forts.blue.hp);
    }
    assert.equal(b.result.winner, 'draw', type);
  }
});

test('createBattle は型の決まりに合わない軍を受けつけない', () => {
  const army = withPotions({ slots: [B, B, B, B, B, R, R, R, R, H], formation: presetFormation('gyorin'), general: 0, strategist: null, schemes: [] });
  assert.throws(() => createBattle({ seed: 1, mapId: 'heigen', red: { ...army, formationType: 'kongou' }, blue: army }), /bad-formation-type/);
});

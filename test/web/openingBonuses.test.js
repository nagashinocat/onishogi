import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openingBonuses, bonusLinks, OPENING_COLORS, knownSnapshot, limitOpeningCards } from '../../web/src/game/openingBonuses.js';
import { createBattle, stepBattle } from '../../src/sim/battle.js';
import { presetFormation } from '../../src/sim/formations.js';
import { CARD_CATALOG } from '../../web/src/game/discovery.js';

// 盾無双・ツーマンセル×3・弓衆・鉄壁が成立し、将(4)に人の輪がつく軍
const SLOTS = ['balance', 'balance', 'balance', 'melee', 'melee', 'ranged', 'ranged', 'ranged', 'healer', 'healer'];
const OFFSETS = [
  { dx: -1.5, dy: 2 }, { dx: 0, dy: 2 }, { dx: 1.5, dy: 2 }, { dx: -3, dy: 1 }, { dx: -1.6, dy: 0.6 },
  { dx: -1.5, dy: -2 }, { dx: 0, dy: -2 }, { dx: 1.5, dy: -2 }, { dx: 0, dy: 0.8 }, { dx: 3, dy: 0 },
];
const RICH = {
  slots: SLOTS, formation: { name: 'x', offsets: OFFSETS }, general: 4, strategist: 9, schemes: [],
  potions: SLOTS.map((r, i) => (r === 'healer' && i !== 9 ? 'heal' : null)),
};
const MELEE_SLOTS = ['melee', 'melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'healer', 'healer'];
const PLAIN = {
  slots: MELEE_SLOTS, formation: presetFormation('gyorin'), general: 5, strategist: 9, schemes: [],
  potions: MELEE_SLOTS.map((r, i) => (r === 'healer' && i !== 9 ? 'heal' : null)),
};

const started = (red, blue) => {
  const b = createBattle({ seed: 3, mapId: 'heigen', red, blue });
  stepBattle(b, []);
  return b;
};
const all = () => true;
const ids = (items) => items.map((i) => `${i.kind}:${i.id}`);

test('自軍のボーナスだけ：陣形ボーナスは id ごとに1枚、将ボーナスは最後', () => {
  const b = started(RICH, PLAIN);
  const items = openingBonuses({ battle: b, myTeam: 'red', known: all });
  assert.deepEqual(ids(items), [
    'formationBonus:tatemusou', 'formationBonus:twoman', 'formationBonus:yumishu', 'formationBonus:teppeki', 'generalBonus:hitonowa',
  ]);
  const twoman = items.find((i) => i.id === 'twoman');
  assert.equal(twoman.groups.length, 3);
  assert.equal(twoman.name, 'ツーマンセル');
  assert.ok(items.every((i) => i.groups.every((g) => g.unitIds.every((id) => b.units.find((u) => u.id === id).team === 'red'))));
  // 相手（青）の陣形ボーナスは出さない
  const blueView = openingBonuses({ battle: b, myTeam: 'blue', known: all });
  assert.ok(!ids(blueView).includes('formationBonus:tatemusou'));
  assert.ok(ids(blueView).includes('formationBonus:preset:gyorin'));
  assert.ok(blueView.every((i) => i.groups.every((g) => g.unitIds.every((id) => b.units.find((u) => u.id === id).team === 'blue'))));
});

test('見つけていないボーナスは出さない', () => {
  const b = started(RICH, PLAIN);
  const known = (kind, id) => !(kind === 'formationBonus' && id === 'yumishu') && !(kind === 'generalBonus');
  assert.deepEqual(ids(openingBonuses({ battle: b, myTeam: 'red', known })), [
    'formationBonus:tatemusou', 'formationBonus:twoman', 'formationBonus:teppeki',
  ]);
});

test('鉄壁・ファランクスは守られる鬼(slots[0])が中心。将ボーナスは将ひとり', () => {
  const b = started(RICH, PLAIN);
  const items = openingBonuses({ battle: b, myTeam: 'red', known: all });
  const healer = b.units.find((u) => u.team === 'red' && u.slot === 8);
  const tp = items.find((i) => i.id === 'teppeki');
  assert.equal(tp.groups[0].holderId, healer.id);
  assert.equal(items.find((i) => i.id === 'tatemusou').groups[0].holderId, null);
  const g = b.units.find((u) => u.team === 'red' && u.isGeneral);
  assert.deepEqual(items.find((i) => i.kind === 'generalBonus').groups, [{ unitIds: [g.id], holderId: g.id }]);
  for (const i of items) assert.match(i.color, /^#[0-9a-f]{6}$/);
});

test('赤と青で同じ軍なら同じボーナス（鏡写し）', () => {
  const b = started(RICH, RICH);
  assert.deepEqual(ids(openingBonuses({ battle: b, myTeam: 'red', known: all })), ids(openingBonuses({ battle: b, myTeam: 'blue', known: all })));
});

test('倒れた鬼・成立していないボーナスは出さない', () => {
  const b = started(RICH, PLAIN);
  for (const u of b.units) if (u.team === 'red' && u.slot === 8) u.alive = false; // 鉄壁のヒーラー
  b.tick += 5; // 効果の期限切れ（成立中なら毎刻みつけなおされる）
  const items = openingBonuses({ battle: b, myTeam: 'red', known: all });
  assert.ok(!ids(items).includes('formationBonus:teppeki'));
  assert.ok(!ids(items).includes('formationBonus:tatemusou'));
});

test('つなぐ線：中心があれば中心から、なければ近い順の木（n-1本）', () => {
  const pts = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }];
  assert.deepEqual(bonusLinks(pts, 1), [[1, 0], [1, 2], [1, 3]]);
  const tree = bonusLinks(pts, -1);
  assert.equal(tree.length, 3);
  const len = tree.reduce((s, [a, b]) => s + Math.abs(pts[a].x - pts[b].x), 0);
  assert.equal(len, 5); // 0-2-3-1 の最短
  assert.deepEqual(bonusLinks([{ x: 0, y: 0 }], -1), []);
});

test('色の表：陣形ボーナスすべてと将ボーナスにある', () => {
  for (const c of CARD_CATALOG.filter((x) => x.kind === 'formationBonus')) {
    assert.match(OPENING_COLORS[c.id.startsWith('preset:') ? 'preset' : c.id.startsWith('type:') ? 'type' : c.id], /^#[0-9a-f]{6}$/, c.id);
  }
  assert.match(OPENING_COLORS.general, /^#[0-9a-f]{6}$/);
});

test('knownSnapshot：作った時点の記録を覚える（あとで見つけても変わらない）', () => {
  let found = new Set(['formationBonus:tatemusou']);
  const snap = knownSnapshot((k, id) => found.has(`${k}:${id}`));
  found = new Set(['formationBonus:tatemusou', 'formationBonus:yumishu']);
  assert.equal(snap('formationBonus', 'tatemusou'), true);
  assert.equal(snap('formationBonus', 'yumishu'), false);
});

test('7枚以上でも将ボーナスは落とさない（先頭に残し、陣形ボーナスだけ削る）', () => {
  const fb = (id) => ({ kind: 'formationBonus', id });
  const items = [fb('a'), fb('b'), fb('c'), fb('d'), fb('e'), fb('f'), { kind: 'generalBonus', id: 'hitonowa' }, { kind: 'generalBonus', id: 'jintou' }];
  const out = limitOpeningCards(items, 6);
  assert.equal(out.length, 6);
  assert.deepEqual(out.map((i) => i.id), ['hitonowa', 'jintou', 'a', 'b', 'c', 'd']);
  assert.deepEqual(limitOpeningCards([fb('a')], 6).map((i) => i.id), ['a']);
  assert.deepEqual(limitOpeningCards([], 6), []);
});

test('陣形の型：自軍の型は陣形ボーナスの先頭に1枚（数えた鬼をつなぐ）。相手の型は出さない', () => {
  // RICH は自分で並べた陣形。自動の優先でうしろの5体が味方守り → 鉄壁の陣を選べる
  const red = { ...RICH, formationType: 'tekiheki' };
  const blue = { ...RICH, formationType: 'tekiheki' };
  const b = started(red, blue);
  const items = openingBonuses({ battle: b, myTeam: 'red', known: all });
  assert.equal(ids(items)[0], 'formationBonus:type:tekiheki');
  assert.equal(items[0].name, '鉄壁の陣');
  assert.equal(items[0].color, OPENING_COLORS.type);
  const unitIds = items[0].groups[0].unitIds;
  assert.equal(unitIds.length, 5);
  assert.ok(unitIds.every((id) => b.units[id].team === 'red'));
  // 青から見ても、出るのは青の型だけ（赤の鬼は入らない）
  const blueView = openingBonuses({ battle: b, myTeam: 'blue', known: all });
  assert.ok(blueView.filter((i) => i.id.startsWith('type:')).every((i) => i.groups[0].unitIds.every((id) => b.units[id].team === 'blue')));
  // 青が型なしなら、青から見て型の札はない（赤の型は見えない）
  const b2 = started(red, RICH);
  assert.ok(!ids(openingBonuses({ battle: b2, myTeam: 'blue', known: all })).some((k) => k.includes('type:')));
  // 型なしなら出さない
  assert.ok(!ids(openingBonuses({ battle: started(RICH, RICH), myTeam: 'red', known: all })).some((k) => k.includes('type:')));
});

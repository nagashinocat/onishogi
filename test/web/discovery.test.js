import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_CATALOG, CARD_KINDS, cardOf, isKnown, discover, unlockedSchemes, loadDiscovered, saveDiscovered,
  discoveriesFromTick, discoveriesFromStageClear, strategySchemeCards, activeFormationBonusIds, knownCount,
  useDiscoveryStorage, STAGE_REWARDS, isStageReward,
} from '../../web/src/game/discovery.js';
import { readFileSync } from 'node:fs';
import { createMemoryStorage } from '../../web/src/game/clears.js';
import { SCHEMES } from '../../src/sim/schemes.js';
import { BONUSES } from '../../src/sim/bonuses.js';
import { FORMATION_BONUS_NAMES } from '../../src/sim/formationBonuses.js';
import { FORMATION_PRESETS } from '../../src/sim/formations.js';
import { ULTIMATES } from '../../src/sim/ultimates.js';
import { STAGES } from '../../web/src/game/stages.js';
import { newArmy, setStrategist, setRole } from '../../web/src/game/strategyModel.js';
import { createBattle, stepBattle } from '../../src/sim/battle.js';
import { presetFormation } from '../../src/sim/formations.js';
import { cardArtSvg, cardIconSvg } from '../../web/src/ui/cardArt.js';

let storage;
beforeEach(() => {
  storage = createMemoryStorage();
  useDiscoveryStorage(storage);
});

const BASIC = {
  scheme: ['kakei', 'rakuseki', 'toki', 'enmaku', 'otoshiana'],
  generalBonus: ['kogun', 'ikki', 'yuumou', 'jintou', 'hitonowa'],
};

test('カードの一覧は、計略・将ボーナス・陣形ボーナス・必殺技・名前つき陣形をすべてふくむ', () => {
  const ids = (kind) => CARD_CATALOG.filter((c) => c.kind === kind).map((c) => c.id).sort();
  assert.deepEqual(ids('scheme'), Object.keys(SCHEMES).sort());
  assert.deepEqual(ids('generalBonus'), Object.keys(BONUSES).sort());
  const presets = Object.keys(FORMATION_PRESETS);
  assert.deepEqual(ids('formationBonus'), [...Object.keys(FORMATION_BONUS_NAMES), ...presets.map((p) => `preset:${p}`)].sort());
  assert.deepEqual(ids('ultimate'), Object.values(ULTIMATES).map((u) => u.id).sort());
  assert.deepEqual(ids('formation'), presets.sort());
  assert.equal(CARD_CATALOG.length, 15 + 14 + 16 + 4 + 8);
  assert.deepEqual(CARD_KINDS, ['scheme', 'generalBonus', 'formationBonus', 'ultimate', 'formation']);
  for (const c of CARD_CATALOG) {
    assert.ok(c.name && c.text && c.condition, `${c.kind}:${c.id} に名前・効果・条件`);
    if (!c.basic) assert.ok(c.hint && c.hint.length >= 6, `${c.kind}:${c.id} にヒント`);
    if (!c.basic) assert.ok(!c.hint.includes(c.name), `${c.id} のヒントに名前を書かない`);
    assert.match(cardArtSvg(c), /^<svg[\s\S]*<\/svg>$/);
  }
  assert.equal(cardOf('scheme', 'kakei').name, '火計');
  assert.equal(cardOf('generalBonus', 'senpuku').name, '潜伏');
  assert.match(cardIconSvg('scheme', 'otoshiana'), /^<svg/);
});

test('基本のカードは最初から見える', () => {
  for (const [kind, ids] of Object.entries(BASIC)) for (const id of ids) assert.equal(isKnown(kind, id), true, `${kind}:${id}`);
  for (const id of ['tatemusou', 'twoman', ...Object.keys(FORMATION_PRESETS).map((p) => `preset:${p}`)]) assert.equal(isKnown('formationBonus', id), true, id);
  for (const u of Object.values(ULTIMATES)) assert.equal(isKnown('ultimate', u.id), true);
  for (const id of Object.keys(FORMATION_PRESETS)) assert.equal(isKnown('formation', id), true);
  for (const id of ['kishuu', 'fukuhei', 'sakamogi', 'mizuzeme', 'bakudan']) assert.equal(isKnown('scheme', id), false, id);
  for (const id of ['senpuku', 'shikaku', 'kyuso']) assert.equal(isKnown('generalBonus', id), false, id);
  for (const id of ['phalanx', 'yarabusuma']) assert.equal(isKnown('formationBonus', id), false, id);
  assert.deepEqual(unlockedSchemes().sort(), [...BASIC.scheme].sort());
  assert.deepEqual(knownCount(), { known: 5 + 5 + 10 + 4 + 8, total: CARD_CATALOG.length });
});

test('隠れた計略は作戦画面で選べない', () => {
  // 近接3・バランス3・弓2・ヒーラー2、軍師はヒーラー（落石・奇襲・伏兵がそろう）
  let army = newArmy();
  army = setStrategist(army, 9);
  const cards = strategySchemeCards(army, 'heigen');
  assert.equal(cards.length, Object.keys(SCHEMES).length);
  const byId = Object.fromEntries(cards.map((c) => [c.id, c]));
  assert.equal(byId.kishuu.known, false);
  assert.equal(byId.kishuu.usable, false);
  assert.equal(byId.rakuseki.known, true);
  assert.equal(byId.rakuseki.usable, true);
  // 見つけたあとは選べる
  discover('scheme', 'kishuu');
  assert.equal(strategySchemeCards(army, 'heigen').find((c) => c.id === 'kishuu').usable, true);
  // 軍師がいないと、見つけていても選べない
  assert.equal(strategySchemeCards(newArmy(), 'heigen').find((c) => c.id === 'rakuseki').usable, false);
});

const fakeBattle = (bonuses, team = 'red') => ({ tick: 5, units: [{ id: 1, team, isGeneral: true, alive: true, bonuses, effects: [] }] });

test('自軍の将ボーナスの初発動で見つかる、2回目は新発見にならない', () => {
  const first = discoveriesFromTick({ events: [], battle: fakeBattle(['kyuso', 'yuumou']), myTeam: 'red' });
  assert.deepEqual(first.map((c) => `${c.kind}:${c.id}`), ['generalBonus:kyuso']); // 勇猛果敢は基本
  assert.equal(isKnown('generalBonus', 'kyuso'), true);
  const again = discoveriesFromTick({ events: [], battle: fakeBattle(['kyuso']), myTeam: 'red' });
  assert.deepEqual(again, []);
  // 敵の将のボーナスでは見つからない
  const enemy = discoveriesFromTick({ events: [], battle: fakeBattle(['shikaku'], 'blue'), myTeam: 'red' });
  assert.deepEqual(enemy, []);
  assert.equal(isKnown('generalBonus', 'shikaku'), false);
});

test('自軍の陣形ボーナスの初成立で見つかる（敵のものでは見つからない）', () => {
  const r = discoveriesFromTick({ events: [], battle: { tick: 1, units: [] }, myTeam: 'red', formationBonusesActive: ['yarabusuma', 'twoman'] });
  assert.deepEqual(r.map((c) => c.id), ['yarabusuma']);
  assert.deepEqual(discoveriesFromTick({ events: [], battle: { tick: 1, units: [] }, myTeam: 'red', formationBonusesActive: ['yarabusuma'] }), []);
});

test('本物の戦いで、自軍の陣形ボーナスが成立中と読める', () => {
  const army = (formation) => ({
    slots: ['melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'ranged'],
    formation: presetFormation(formation), general: 4, strategist: null, schemes: [], potions: Array(10).fill(null),
  });
  const battle = createBattle({ seed: 3, mapId: 'heigen', red: army('gyorin'), blue: army('kakuyoku') });
  stepBattle(battle, {});
  const red = activeFormationBonusIds(battle, 'red');
  assert.ok(red.includes('preset:gyorin'), red.join(','));
  assert.ok(!red.includes('preset:kakuyoku'));
  const found = discoveriesFromTick({ events: battle.events, battle, myTeam: 'red' });
  assert.ok(Array.isArray(found));
});

test('敵の計略を見たら覚える（名前だけの出来事でも）', () => {
  const events = [
    { tick: 3, type: 'scheme-cast', team: 'blue', id: 'fukuhei', hideCoords: true },
    { tick: 3, type: 'scheme', team: 'blue', id: 'fukuhei', hideCoords: true },
    { tick: 3, type: 'scheme-cast', team: 'red', id: 'kishuu' }, // 自分の計略では覚えない（そもそも使えない）
  ];
  const r = discoveriesFromTick({ events, battle: { tick: 3, units: [] }, myTeam: 'red' });
  assert.deepEqual(r.map((c) => `${c.kind}:${c.id}`), ['scheme:fukuhei']);
  assert.ok(unlockedSchemes().includes('fukuhei'));
  assert.ok(!unlockedSchemes().includes('kishuu'));
});

test('ステージをクリアすると、そのステージの敵の計略を覚える', () => {
  const s4 = STAGES.find((s) => s.id === 's4');
  const r = discoveriesFromStageClear(s4);
  assert.deepEqual(r.map((c) => c.id).sort(), ['dokuana', 'fukuhei', 'kishuu']); // 火計は基本、毒落とし穴はほうび
  assert.ok(isStageReward(s4, cardOf('scheme', 'dokuana')));
  assert.ok(!isStageReward(s4, cardOf('scheme', 'fukuhei')));
  assert.deepEqual(discoveriesFromStageClear(s4), []); // 2回目のクリアでは何ももらえない
  assert.deepEqual(discoveriesFromStageClear(STAGES[0]).map((c) => c.id), ['kagemusha']); // 計略を使わないステージでもほうび
  assert.deepEqual(discoveriesFromStageClear(null), []);
});

test('見つけた記録は保存して読みなおせる', () => {
  discover('scheme', 'sakamogi');
  assert.match(storage.getItem('oni-gassen.discovered'), /scheme:sakamogi/);
  useDiscoveryStorage(storage); // 読みなおし
  loadDiscovered();
  assert.equal(isKnown('scheme', 'sakamogi'), true);
  assert.equal(discover('scheme', 'sakamogi'), false);
  assert.equal(discover('scheme', 'no-such-scheme'), false);
  // 壊れた中身は無視する
  storage.setItem('oni-gassen.discovered', '{oops');
  useDiscoveryStorage(storage);
  assert.equal(isKnown('scheme', 'sakamogi'), false);
});

test('保存できなくても例外を出さない（その場だけ覚える）', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.doesNotThrow(() => useDiscoveryStorage(broken));
  assert.doesNotThrow(() => loadDiscovered());
  assert.equal(discover('scheme', 'mizuzeme'), true);
  assert.equal(isKnown('scheme', 'mizuzeme'), true);
  assert.doesNotThrow(() => saveDiscovered());
  assert.doesNotThrow(() => useDiscoveryStorage(null));
  assert.equal(discover('generalBonus', 'toka'), true);
});

test('カードの絵は役職を変えても壊れない、アイコンは小さい', () => {
  let army = setRole(newArmy(), 0, 'healer');
  assert.ok(strategySchemeCards(army, 'kawa').length > 0);
  for (const c of CARD_CATALOG) assert.ok(cardIconSvg(c.kind, c.id).length < 4000, c.id);
});

test('隠れたカードはどれも見つけられる', () => {
  // 隠れた計略：どこかのステージの敵が使う（見る・クリアで覚える）か、ステージのほうび
  const used = new Set(STAGES.flatMap((st) => st.enemy.schemes.map((s) => s.id)));
  const rewards = new Set(Object.values(STAGE_REWARDS));
  assert.deepEqual(Object.keys(STAGE_REWARDS).sort(), STAGES.map((s) => s.id).sort());
  for (const c of CARD_CATALOG.filter((x) => x.kind === 'scheme' && !x.basic)) {
    assert.ok(used.has(c.id) || rewards.has(c.id), `計略 ${c.name} を覚える方法がない`);
  }
  for (const id of rewards) assert.ok(!cardOf('scheme', id).basic, `ほうび ${id} は隠れた計略`);
  // 隠れたボーナス：条件を満たせば発動する（シミュレーションが判定している）
  const bonusSrc = readFileSync(new URL('../../src/sim/bonuses.js', import.meta.url), 'utf8');
  const fbSrc = readFileSync(new URL('../../src/sim/formationBonuses.js', import.meta.url), 'utf8');
  for (const c of CARD_CATALOG.filter((x) => !x.basic)) {
    if (c.kind === 'generalBonus') assert.ok(bonusSrc.includes(`ids.push('${c.id}')`), `将ボーナス ${c.name} の判定がない`);
    else if (c.kind === 'formationBonus') assert.ok(fbSrc.includes(`add('${c.id}'`), `陣形ボーナス ${c.name} の判定がない`);
    else assert.equal(c.kind, 'scheme', `${c.kind}:${c.id} は隠れない種類`);
  }
});

test('ほうびの計略は1回目のクリアで覚える（全部のステージ）', () => {
  for (const st of STAGES) {
    assert.ok(discoveriesFromStageClear(st).some((c) => c.id === STAGE_REWARDS[st.id]), st.id);
    assert.ok(unlockedSchemes().includes(STAGE_REWARDS[st.id]));
  }
  assert.equal(unlockedSchemes().length, 15); // 5つ全部クリアで計略はすべて使える
});

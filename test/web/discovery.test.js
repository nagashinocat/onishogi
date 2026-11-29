import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_CATALOG, CARD_KINDS, cardOf, isKnown, discover, unlockedSchemes, loadDiscovered, saveDiscovered,
  discoveriesFromTick, discoveriesFromStageClear, strategySchemeCards, activeFormationBonusIds, knownCount, discoveriesFromArmy,
  useDiscoveryStorage, STAGE_REWARDS, isStageReward, withoutLockedSchemes, challengeArmyForSending,
} from '../../web/src/game/discovery.js';
import { validateArmy } from '../../src/sim/army.js';
import { encodeChallenge, decodeChallenge } from '../../web/src/game/share.js';
import { readFileSync } from 'node:fs';
import { createMemoryStorage } from '../../web/src/game/clears.js';
import { SCHEMES } from '../../src/sim/schemes.js';
import { BONUSES } from '../../src/sim/bonuses.js';
import { FORMATION_BONUS_NAMES } from '../../src/sim/formationBonuses.js';
import { FORMATION_PRESETS } from '../../src/sim/formations.js';
import { ULTIMATES } from '../../src/sim/ultimates.js';
import { STAGES } from '../../web/src/game/stages.js';
import { newArmy, setStrategist, setRole, setPotion } from '../../web/src/game/strategyModel.js';
import { createBattle, stepBattle } from '../../src/sim/battle.js';
import { presetFormation } from '../../src/sim/formations.js';
import { cardArtSvg, cardIconSvg } from '../../web/src/ui/cardArt.js';

let storage;
beforeEach(() => {
  storage = createMemoryStorage();
  useDiscoveryStorage(storage);
});

const BASIC = {
  scheme: ['kakei', 'rakuseki', 'toki', 'enmaku', 'otoshiana', 'sakamogi', 'kishuu', 'fukuhei', 'mizuzeme', 'kagemusha'],
  generalBonus: ['kogun', 'ikki', 'yuumou', 'jintou', 'hitonowa'],
};

const bombArmy = () => setStrategist(setPotion(newArmy(), 8, 'bomb'), 9);

test('カードの一覧は、計略・将ボーナス・陣形ボーナス・必殺技・名前つき陣形をすべてふくむ', () => {
  const ids = (kind) => CARD_CATALOG.filter((c) => c.kind === kind).map((c) => c.id).sort();
  assert.deepEqual(ids('scheme'), Object.keys(SCHEMES).sort());
  assert.deepEqual(ids('generalBonus'), Object.keys(BONUSES).sort());
  const presets = Object.keys(FORMATION_PRESETS);
  const types = ['tekiheki', 'mouko', 'kongou', 'jiu', 'takanome'].map((t) => `type:${t}`);
  assert.deepEqual(ids('formationBonus'), [...Object.keys(FORMATION_BONUS_NAMES), ...presets.map((p) => `preset:${p}`), ...types].sort());
  assert.deepEqual(ids('ultimate'), Object.values(ULTIMATES).map((u) => u.id).sort());
  assert.deepEqual(ids('formation'), presets.sort());
  assert.equal(CARD_CATALOG.length, 15 + 14 + 16 + 5 + 4 + 8 + 3);
  assert.deepEqual(CARD_KINDS, ['scheme', 'generalBonus', 'formationBonus', 'ultimate', 'formation', 'autoSkill']);
  assert.deepEqual(ids('autoSkill'), ['powerShot', 'shove', 'spin']);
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

test('吹っ飛ばし技のカード3枚：最初から見える、名前・擬音・数字は決まりから、絵がある', async () => {
  const { AUTO_SKILLS } = await import('../../src/sim/constants.js');
  const { AUTO_SKILL_NAMES } = await import('../../src/sim/autoSkills.js');
  for (const [id, word] of [['spin', 'ブンッ！'], ['shove', 'ドンッ！'], ['powerShot', 'ドーン！']]) {
    const c = cardOf('autoSkill', id);
    assert.ok(c && c.basic && isKnown('autoSkill', id), id);
    assert.equal(c.name, AUTO_SKILL_NAMES[id]);
    assert.ok(c.text.includes(word) && c.text.includes('自動'), c.text);
    assert.ok(c.text.includes(`${AUTO_SKILLS[id].knockbackDist}m`) && c.text.includes(`${AUTO_SKILLS[id].cooldownTicks / 20}秒に1回`), c.text);
    assert.ok(!cardArtSvg(c).includes('font-size="16"'), `${id} has its own art (not the ? placeholder)`);
  }
});

test('基本のカードは最初から見える', () => {
  for (const [kind, ids] of Object.entries(BASIC)) for (const id of ids) assert.equal(isKnown(kind, id), true, `${kind}:${id}`);
  for (const id of ['tatemusou', 'twoman', ...Object.keys(FORMATION_PRESETS).map((p) => `preset:${p}`)]) assert.equal(isKnown('formationBonus', id), true, id);
  // 陣形の型の5枚もはじめから見える
  for (const t of ['tekiheki', 'mouko', 'kongou', 'jiu', 'takanome']) assert.equal(isKnown('formationBonus', `type:${t}`), true, t);
  for (const u of Object.values(ULTIMATES)) assert.equal(isKnown('ultimate', u.id), true);
  for (const id of Object.keys(FORMATION_PRESETS)) assert.equal(isKnown('formation', id), true);
  for (const id of ['bakudan', 'dokuen', 'mahi', 'dokuana', 'hazeru']) assert.equal(isKnown('scheme', id), false, id); // 隠れた計略は薬の組み合わせの5つだけ
  for (const id of ['senpuku', 'shikaku', 'kyuso']) assert.equal(isKnown('generalBonus', id), false, id);
  for (const id of ['phalanx', 'yarabusuma']) assert.equal(isKnown('formationBonus', id), false, id);
  assert.deepEqual(unlockedSchemes().sort(), [...BASIC.scheme].sort());
  assert.deepEqual(knownCount(), { known: 10 + 5 + 10 + 5 + 4 + 8 + 3, total: CARD_CATALOG.length });
});

test('隠れた計略は作戦画面で選べない', () => {
  // 近接3・バランス3・弓2・ヒーラー2（片方は火薬）、軍師はヒーラー（落石・爆弾投擲がそろう）
  const army = bombArmy();
  const cards = strategySchemeCards(army, 'heigen');
  assert.equal(cards.length, Object.keys(SCHEMES).length);
  const byId = Object.fromEntries(cards.map((c) => [c.id, c]));
  assert.equal(byId.bakudan.known, false);
  assert.equal(byId.bakudan.usable, false);
  assert.equal(byId.rakuseki.known, true);
  assert.equal(byId.rakuseki.usable, true);
  // 見つけたあとは選べる
  discover('scheme', 'bakudan');
  assert.equal(strategySchemeCards(army, 'heigen').find((c) => c.id === 'bakudan').usable, true);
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

// 槍衾（近接4体が横一列）と弓衆（うしろの列に弓3体）がそろう軍。将はまん中のバランス
const LINE_ARMY = {
  slots: ['melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'ranged'],
  formation: {
    name: '横陣',
    offsets: [
      { dx: -2.25, dy: 2 }, { dx: -0.75, dy: 2 }, { dx: 0.75, dy: 2 }, { dx: 2.25, dy: 2 },
      { dx: -3, dy: 0 }, { dx: 0, dy: 0 }, { dx: 3, dy: 0 },
      { dx: -3, dy: -3 }, { dx: 0, dy: -3 }, { dx: 3, dy: -3 },
    ],
  },
  general: 5, strategist: null, schemes: [], potions: Array(10).fill(null),
};
const OTHER = {
  slots: ['melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'ranged'],
  formation: presetFormation('houen'), general: 4, strategist: null, schemes: [], potions: Array(10).fill(null),
}; // 方円：隠れた陣形ボーナスは成立しない（型どおりの方円だけ）

for (const myTeam of ['red', 'blue']) {
  test(`本物の戦いで、自軍（${myTeam}）の隠れた陣形ボーナスが初成立で見つかる`, () => {
    assert.equal(validateArmy(LINE_ARMY).ok, true, JSON.stringify(validateArmy(LINE_ARMY).errors));
    const enemy = myTeam === 'red' ? 'blue' : 'red';
    const battle = createBattle({ seed: 3, mapId: 'heigen', [myTeam]: LINE_ARMY, [enemy]: OTHER });
    stepBattle(battle, {});
    const active = activeFormationBonusIds(battle, myTeam);
    assert.ok(active.includes('yarabusuma') && active.includes('yumishu'), active.join(','));
    const found = discoveriesFromTick({ events: battle.events, battle, myTeam });
    const fb = found.filter((c) => c.kind === 'formationBonus').map((c) => c.id).sort();
    assert.deepEqual(fb, ['yarabusuma', 'yumishu']); // ツーマンセル（基本）や相手の陣形のものは入らない
    assert.ok(isKnown('formationBonus', 'yarabusuma'));
    stepBattle(battle, {});
    assert.deepEqual(discoveriesFromTick({ events: [], battle, myTeam }).filter((c) => c.kind === 'formationBonus'), []);
  });
}

test('相手の陣形ボーナスでは見つからない', () => {
  const battle = createBattle({ seed: 3, mapId: 'heigen', red: OTHER, blue: LINE_ARMY });
  stepBattle(battle, {});
  assert.ok(activeFormationBonusIds(battle, 'blue').includes('yarabusuma'));
  assert.deepEqual(activeFormationBonusIds(battle, 'red'), ['preset:houen']);
  const found = discoveriesFromTick({ events: [], battle, myTeam: 'red' });
  assert.ok(!found.some((c) => c.id === 'yarabusuma' || c.id === 'yumishu'));
  assert.equal(isKnown('formationBonus', 'yarabusuma'), false);
});

test('見つけていない計略は作戦の軍から外す（前の記録の軍）', () => {
  let army = bombArmy();
  army = { ...army, schemes: [{ id: 'bakudan', slots: [6, 7, 8], at: { dx: 0, dy: 18 } }, { id: 'otoshiana', slots: [3, 4], at: { dx: -2, dy: 15 } }] };
  const r = withoutLockedSchemes(army);
  assert.deepEqual(r.army.schemes.map((s) => s.id), ['otoshiana']);
  assert.deepEqual(r.removed, ['爆弾投擲']);
  assert.equal(validateArmy(r.army).ok, true);
  assert.equal(withoutLockedSchemes(r.army).army, r.army); // 何も外さなければ同じ軍
  discover('scheme', 'bakudan');
  assert.deepEqual(withoutLockedSchemes(army).removed, []);
});

test('挑戦状を作るとき、見つけていない計略と、その指示は入らない', () => {
  let army = bombArmy();
  army = { ...army, schemes: [{ id: 'bakudan', slots: [6, 7, 8], at: { dx: 0, dy: 18 } }, { id: 'otoshiana', slots: [3, 4], at: { dx: -2, dy: 15 } }] };
  const orders = [
    { tick: 0, kind: 'move', x: 10, y: 18 },
    { tick: 10, kind: 'scheme', scheme: 0 },
    { tick: 20, kind: 'scheme', scheme: 1 },
  ];
  const sent = challengeArmyForSending(army, orders);
  assert.deepEqual(sent.army.schemes.map((s) => s.id), ['otoshiana']);
  assert.deepEqual(sent.orders, [orders[0], { ...orders[2], scheme: 0 }]);
  const d = decodeChallenge(encodeChallenge({ army: sent.army, mapId: 'heigen', orders: sent.orders, name: 'テスト' }));
  assert.ok(d.ok);
  assert.ok(d.challenge.army.schemes.every((s) => isKnown('scheme', s.id)));
  // 全部見つけていれば、そのまま
  const same = challengeArmyForSending({ ...army, schemes: [army.schemes[1]] }, orders.slice(0, 2));
  assert.equal(same.orders.length, 2);
});

test('ヒントは条件をそのまま書かない（役職の言葉と、場所・並びの言葉をいっしょに使わない）', () => {
  const ROLE = ['弓', '近接', '盾', '薬', '金棒', 'バランス', 'ヒーラー', '毒', '火薬', '将'];
  const PLACE = ['森', '高台', '高い', '列', '並', '川', '谷', '岩', 'うしろ', '後ろ', '前', '端'];
  for (const c of CARD_CATALOG.filter((x) => !x.basic)) {
    const role = ROLE.filter((w) => c.hint.includes(w));
    const place = PLACE.filter((w) => c.hint.includes(w));
    assert.ok(!(role.length && place.length), `${c.name}: ${c.hint}（${role}＋${place}）`);
    assert.ok(!/[0-9０-９]/.test(c.hint), `${c.name} のヒントに数`);
  }
});

test('百発万中と戦場の天使のカードは、シミュレーションどおりに書く', () => {
  assert.ok(!cardOf('ultimate', 'hyappatsu').text.includes('必中'));
  assert.match(cardOf('ultimate', 'hyappatsu').text, /射程1\.5倍/);
  assert.match(cardOf('ultimate', 'tenshi').text, /最後に倒れた/);
  assert.match(cardOf('ultimate', 'tenshi').text, /将と軍師はよみがえらない/);
});

test('保存するとき、別のタブで見つけた記録を消さない', () => {
  discover('scheme', 'bakudan');
  // 別のタブが書いた記録
  const other = JSON.parse(storage.getItem('oni-gassen.discovered'));
  storage.setItem('oni-gassen.discovered', JSON.stringify([...other, 'scheme:dokuen']));
  discover('scheme', 'mahi');
  const saved = JSON.parse(storage.getItem('oni-gassen.discovered'));
  assert.ok(saved.includes('scheme:dokuen') && saved.includes('scheme:bakudan') && saved.includes('scheme:mahi'));
});

test('敵の計略を見たら覚える（名前だけの出来事でも）', () => {
  const events = [
    { tick: 3, type: 'scheme-cast', team: 'blue', id: 'hazeru', hideCoords: true },
    { tick: 3, type: 'scheme', team: 'blue', id: 'hazeru', hideCoords: true },
    { tick: 3, type: 'scheme-cast', team: 'red', id: 'bakudan' }, // 自分の計略では覚えない（そもそも使えない）
  ];
  const r = discoveriesFromTick({ events, battle: { tick: 3, units: [] }, myTeam: 'red' });
  assert.deepEqual(r.map((c) => `${c.kind}:${c.id}`), ['scheme:hazeru']);
  assert.ok(unlockedSchemes().includes('hazeru'));
  assert.ok(!unlockedSchemes().includes('bakudan'));
});

test('ステージをクリアすると、そのステージの敵の計略を覚える', () => {
  const s4 = STAGES.find((s) => s.id === 's4');
  const r = discoveriesFromStageClear(s4);
  assert.deepEqual(r.map((c) => c.id).sort(), ['dokuana']); // 伏兵・奇襲・火計は基本、毒落とし穴はほうび
  assert.ok(isStageReward(s4, cardOf('scheme', 'dokuana')));
  assert.ok(!isStageReward(s4, cardOf('scheme', 'kishuu')));
  assert.deepEqual(discoveriesFromStageClear(s4), []); // 2回目のクリアでは何ももらえない
  assert.deepEqual(discoveriesFromStageClear(STAGES[0]).map((c) => c.id), ['dokuen']); // 計略を使わないステージでもほうび
  assert.deepEqual(discoveriesFromStageClear(null), []);
});

test('見つけた記録は保存して読みなおせる', () => {
  discover('scheme', 'hazeru');
  assert.match(storage.getItem('oni-gassen.discovered'), /scheme:hazeru/);
  useDiscoveryStorage(storage); // 読みなおし
  loadDiscovered();
  assert.equal(isKnown('scheme', 'hazeru'), true);
  assert.equal(discover('scheme', 'hazeru'), false);
  assert.equal(discover('scheme', 'no-such-scheme'), false);
  // 壊れた中身は無視する
  storage.setItem('oni-gassen.discovered', '{oops');
  useDiscoveryStorage(storage);
  assert.equal(isKnown('scheme', 'hazeru'), false);
});

test('保存できなくても例外を出さない（その場だけ覚える）', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.doesNotThrow(() => useDiscoveryStorage(broken));
  assert.doesNotThrow(() => loadDiscovered());
  assert.equal(discover('scheme', 'dokuana'), true);
  assert.equal(isKnown('scheme', 'dokuana'), true);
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
  // 其の一〜五はほうびがある（其の六・城攻めのころには、隠れた計略はもうすべて覚えている）
  assert.deepEqual(Object.keys(STAGE_REWARDS).sort(), STAGES.slice(0, 5).map((s) => s.id).sort());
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
  for (const st of STAGES.filter((x) => Object.hasOwn(STAGE_REWARDS, x.id))) {
    assert.ok(discoveriesFromStageClear(st).some((c) => c.id === STAGE_REWARDS[st.id]), st.id);
    assert.ok(unlockedSchemes().includes(STAGE_REWARDS[st.id]));
  }
  assert.equal(unlockedSchemes().length, 15); // 5つ全部クリアで計略はすべて使える
});

test('組み合わせで見つける：爆弾の薬師1と弓2で爆弾投擲', () => {
  let army = newArmy(); // 弓2・ヒーラー2（どちらも回復）
  assert.ok(!discoveriesFromArmy(army).some((c) => c.id === 'bakudan'));
  assert.equal(isKnown('scheme', 'bakudan'), false);
  army = setPotion(army, 8, 'bomb');
  const found = discoveriesFromArmy(army);
  assert.ok(found.some((c) => c.id === 'bakudan')); // 爆弾の薬師がいれば、バランス3の爆ぜる柵もそろう
  assert.equal(isKnown('scheme', 'bakudan'), true);
});

test('軍師がいなくても見つかる（使うには軍師が必要）', () => {
  const army = setPotion(newArmy(), 8, 'bomb');
  assert.equal(army.strategist, null);
  discoveriesFromArmy(army);
  const card = strategySchemeCards(army, 'tanimichi').find((c) => c.id === 'bakudan');
  assert.equal(card.known, true);
  assert.equal(card.usable, false);
  const withStr = strategySchemeCards(setStrategist(army, 0), 'tanimichi').find((c) => c.id === 'bakudan');
  assert.equal(withStr.usable, true);
});

test('一度見つけたら二度目は新発見にならない', () => {
  const army = setPotion(newArmy(), 8, 'bomb');
  assert.equal(discoveriesFromArmy(army).length >= 1, true);
  assert.deepEqual(discoveriesFromArmy(army), []);
  assert.deepEqual(discoveriesFromArmy(army), []);
});

test('軍師にした鬼は数えない（毒煙：回復2＋毒1）', () => {
  // ヒーラー3体（回復2・毒1）：そろう
  let army = setRole(newArmy(), 5, 'healer'); // 近接3・バランス2・弓2・ヒーラー3 のどれかに…
  army = setRole(army, 5, 'healer');
  army = setPotion(army, 9, 'poison');
  assert.equal(army.slots.filter((r) => r === 'healer').length, 3);
  // 毒の薬師を軍師にすると、数えない（反対に軍師にしなければ数える）
  const withStr = setStrategist(army, 9);
  assert.ok(!discoveriesFromArmy(withStr).some((c) => c.id === 'dokuen'));
  assert.equal(isKnown('scheme', 'dokuen'), false);
  assert.ok(discoveriesFromArmy(army).some((c) => c.id === 'dokuen'));
  assert.equal(isKnown('scheme', 'dokuen'), true);
});

test('回復1・毒1のヒーラー2体では毒煙はそろわない', () => {
  const a = setPotion(newArmy(), 9, 'poison');
  assert.ok(!discoveriesFromArmy(a).some((c) => c.id === 'dokuen'));
});

test('役職だけで組める計略は最初から見えていて、作戦画面で新発見にならない', () => {
  for (const id of ['sakamogi', 'kishuu', 'fukuhei', 'mizuzeme', 'kagemusha']) assert.equal(isKnown('scheme', id), true, id);
  assert.deepEqual(discoveriesFromArmy(newArmy()), []); // 火薬も毒もない軍：隠れた計略はそろわない
  // 隠れた計略はどれも薬の鬼が要る
  for (const c of CARD_CATALOG.filter((x) => x.kind === 'scheme' && !x.basic)) {
    assert.ok(Object.keys(SCHEMES[c.id].req).some((k) => ['bomb', 'poison'].includes(k)), c.id);
  }
});

test('組み合わせで見つかる計略は、図鑑の数に反映される', () => {
  const before = knownCount('scheme').known;
  discoveriesFromArmy(setPotion(newArmy(), 8, 'bomb'));
  assert.ok(unlockedSchemes().includes('bakudan'));
  assert.ok(knownCount('scheme').known > before);
});

test('図鑑：陣形ボーナスのカードは、その陣形技（名前と効果）を持つ', async () => {
  const { CARD_CATALOG } = await import('../../web/src/game/discovery.js');
  const { FORMATION_SKILL_NAMES } = await import('../../src/sim/formationSkills.js');
  // 陣形の型（type:）には陣形技がない
  const fb = CARD_CATALOG.filter((c) => c.kind === 'formationBonus' && !c.id.startsWith('type:'));
  assert.deepEqual(fb.map((c) => c.id).sort(), Object.keys(FORMATION_SKILL_NAMES).sort());
  for (const c of CARD_CATALOG.filter((x) => x.id.startsWith('type:'))) assert.equal(c.skill, null, c.id);
  for (const c of fb) {
    assert.equal(c.skill.name, FORMATION_SKILL_NAMES[c.id]);
    assert.ok(c.skill.text.length > 0, c.id);
  }
  // ほかの種類のカードには陣形技はない
  assert.ok(CARD_CATALOG.filter((c) => c.kind !== 'formationBonus').every((c) => !('skill' in c)));
});

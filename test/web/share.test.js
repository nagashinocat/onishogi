import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeChallenge, decodeChallenge, challengeLink, payloadFromText, MAP_CODES, SCHEME_CODES, NAME_MAX,
} from '../../web/src/game/share.js';
import { newArmy, defaultOpponent, setStrategist, toggleSchemeSlot, moveSlot, setStance, setSchemeAt } from '../../web/src/game/strategyModel.js';
import { STAGES } from '../../web/src/game/stages.js';
import { snapOrder } from '../../web/src/game/coords.js';
import { MAPS } from '../../src/sim/maps.js';
import { SCHEMES } from '../../src/sim/schemes.js';
import { ultimateRole } from '../../src/sim/ultimates.js';

const ALPHABET = /^[A-Za-z0-9]+$/;

// 計画5までの作戦コード（版 1）。読まずに「古い作戦コードです」
const V1_CODE = '1NyvMS23R4fGVoXDkESBvW0AJYJhkyaS81iVEJ2CWQULCMnajUTwP0g06ZNBvxQYtc6rtBYxOa97O';

// 計画6〜8の作戦コード（版 2）：自分で並べた陣形（バランス4・弓4）。陣形の型の欄がなく、型なしとして読む
const V2_CODE = '2lfKNbLCUCABq8yQrLDDNV70ea4jhg6tE0FyOYA6fuz23QwGrDdLFI101KVgxvyPcVAzLBHrsV3IG2kKswRtEar908A';

// 計略2つ・軍師・必殺技（近接5体）のある軍
function richArmy() {
  const a = JSON.parse(JSON.stringify(STAGES[4].enemy)); // 川：水攻め・毒煙・バーサーカー
  a.stances = ['attack', 'siege', 'guardFort', 'guardAlly', 'auto', 'attack', 'guardAlly', 'guardAlly', 'auto', 'guardFort'];
  a.schemes[0].at = { dx: -3.25, dy: 21.5 };
  a.schemes[1].at = { dx: 10, dy: 0.00390625 };
  return a;
}

function typical() {
  let army = newArmy();
  army = moveSlot(army, 0, -1.25, 3.5);
  return {
    army,
    mapId: 'mori',
    name: 'ながしの猫',
    orders: [
      { tick: 0, kind: 'move', x: 10, y: 22 },
      { tick: 200, kind: 'move', x: 4.5, y: 26.25 },
      { tick: 420, kind: 'move', x: 15.75, y: 30 },
      { tick: 640, kind: 'move', x: 10, y: 36.5 },
      { tick: 900, kind: 'move', x: 12.00390625, y: 37 },
      { tick: 1200, kind: 'move', x: 10, y: 38 },
      { tick: 1500, kind: 'move', x: 9, y: 37.5 },
      { tick: 1800, kind: 'move', x: 10, y: 38.5 },
    ],
  };
}

const allKinds = () => ({
  army: richArmy(),
  mapId: 'kawa',
  name: 'Oni_鬼 😈',
  orders: [
    { tick: 0, kind: 'move', x: 0, y: 0 },
    { tick: 20, kind: 'scheme', scheme: 0 },
    { tick: 60, kind: 'scheme', scheme: 1 },
    { tick: 100, kind: 'rally', stance: 'siege' },
    { tick: 120, kind: 'formationSkill', skill: 'preset:gyorin' },
    { tick: 130, kind: 'formationSkill', skill: 'tatemusou' },
    { tick: 160, kind: 'ultimate', role: ultimateRole(richArmy()) },
    { tick: 900, kind: 'rally', stance: 'guardAlly' },
    { tick: 200, kind: 'move', x: 20, y: 40 },
    { tick: 3599, kind: 'move', x: 7.00390625, y: 39.99609375 },
  ],
});

test('符号の表は陣形技をすべて覆う', async () => {
  const { SKILL_CODES } = await import('../../web/src/game/share.js');
  const { FORMATION_SKILL_NAMES } = await import('../../src/sim/formationSkills.js');
  assert.deepEqual([...SKILL_CODES].sort(), Object.keys(FORMATION_SKILL_NAMES).sort());
});

test('符号の表は計略と戦場をすべて覆う', () => {
  assert.deepEqual([...SCHEME_CODES].sort(), Object.keys(SCHEMES).sort());
  // 戦場の表のどれもが符号を持つ（符号の表には、これから足す戦場が先に入っていてもよい）
  for (const id of Object.keys(MAPS)) assert.ok(MAP_CODES.includes(id), id);
  assert.ok(MAP_CODES.length <= 8); // 3ビット
});

test('encode して decode すると元に戻る（指示の種類すべて）', () => {
  for (const c of [typical(), allKinds(), { army: defaultOpponent(), mapId: 'heigen', name: '', orders: [] }]) {
    const s = encodeChallenge(c);
    const d = decodeChallenge(s);
    assert.equal(d.ok, true, d.error);
    assert.deepEqual(d.challenge, c);
  }
});

test('動きの優先と計略の場所も戻る（版 2）', () => {
  let army = setStrategist(newArmy(), 9);
  army = setStance(setStance(army, 0, 'siege'), 6, 'guardFort');
  army = toggleSchemeSlot(toggleSchemeSlot(army, 'rakuseki', 0), 'rakuseki', 1);
  army = setSchemeAt(army, 'rakuseki', -4.75, 31.25);
  const d = decodeChallenge(encodeChallenge({ army, mapId: 'takadai', name: '', orders: [] }));
  assert.equal(d.ok, true, d.error);
  assert.deepEqual(d.challenge.army.stances, army.stances);
  assert.deepEqual(d.challenge.army.schemes, [{ id: 'rakuseki', slots: [0, 1], at: { dx: -4.75, dy: 31.25 } }]);
  // 場所のない計略は作れない（自分のデータの誤り）
  const noPlace = toggleSchemeSlot(toggleSchemeSlot(setStrategist(newArmy(), 9), 'rakuseki', 0), 'rakuseki', 1);
  assert.throws(() => encodeChallenge({ army: noPlace, mapId: 'heigen', orders: [] }));
});

test('陣形の型も戻る（版 3）。選べる型ならどれでも', async () => {
  const { setFormationType, setRole } = await import('../../web/src/game/strategyModel.js');
  const { FORMATION_TYPE_CODES } = await import('../../web/src/game/share.js');
  const { FORMATION_TYPE_IDS } = await import('../../src/sim/formationTypes.js');
  assert.deepEqual([...FORMATION_TYPE_CODES].sort(), [...FORMATION_TYPE_IDS].sort());
  assert.ok(FORMATION_TYPE_CODES.length <= 7); // 3ビット（0 はなし）
  // 自分で並べた陣形：バランス4・弓4（と、自動のうしろの守り5体）
  let army = moveSlot(newArmy(), 0, -6, 3.5);
  for (const [i, r] of [[0, 'balance'], [1, 'balance'], [2, 'ranged'], [3, 'balance'], [6, 'ranged'], [7, 'ranged'], [8, 'ranged']]) army = setRole(army, i, r);
  for (const t of ['kongou', 'takanome', 'kenjou', null]) {
    const a = setFormationType(army, t);
    assert.equal(a.formationType, t);
    const c = { army: a, mapId: 'heigen', name: '型', orders: [] };
    const d = decodeChallenge(encodeChallenge(c));
    assert.equal(d.ok, true, d.error);
    assert.deepEqual(d.challenge, c);
  }
});

test('計画6〜8の作戦コード（版 2）も読める：陣形の型はなし', () => {
  const d = decodeChallenge(V2_CODE);
  assert.equal(d.ok, true, d.error);
  assert.equal(d.challenge.army.formationType, null);
  assert.equal(d.challenge.name, 'v2');
  assert.deepEqual(d.challenge.army.slots.slice(0, 4), ['balance', 'balance', 'balance', 'balance']);
  assert.deepEqual(d.challenge.orders, [{ tick: 0, kind: 'move', x: 10, y: 20 }]);
  // 作りなおすと版 3 になり、また読める
  const again = decodeChallenge(encodeChallenge(d.challenge));
  assert.deepEqual(again, d);
  assert.notEqual(encodeChallenge(d.challenge)[0], V2_CODE[0]);
});

test('版 3 で、決まった陣形に型をつけた軍は読まない', () => {
  // 決まった陣形（魚鱗）で型をつけた軍は作れても、読むと 'bad-army'
  const preset = { ...newArmy(), formationType: 'mouko' };
  assert.deepEqual(decodeChallenge(encodeChallenge({ army: preset, mapId: 'heigen', orders: [] })), { ok: false, error: 'bad-army' });
});

test('計画5までの作戦コード（版 1）は「古い作戦コードです」で、読みこまない', async () => {
  const { decodeErrorText, OLD_CODE_TEXT, BROKEN_LINK_TEXT } = await import('../../web/src/game/share.js');
  const d = decodeChallenge(V1_CODE);
  assert.deepEqual(d, { ok: false, error: 'old-version' });
  assert.equal(OLD_CODE_TEXT, '古い作戦コードです');
  assert.equal(BROKEN_LINK_TEXT, '果たし状のリンクが壊れています');
  assert.equal(decodeErrorText(d.error, BROKEN_LINK_TEXT), '古い作戦コードです');
  assert.equal(decodeErrorText('checksum', BROKEN_LINK_TEXT), '果たし状のリンクが壊れています');
});

test('5つのステージの軍と台本も戻る', () => {
  for (const st of STAGES) {
    const c = { army: JSON.parse(JSON.stringify(st.enemy)), mapId: st.mapId, name: st.name.slice(0, NAME_MAX), orders: st.script.map((o) => ({ ...o })) };
    const d = decodeChallenge(encodeChallenge(c));
    assert.equal(d.ok, true, `${st.id} ${d.error}`);
    // 移動の座標は 1/256 m の格子に丸まる（シミュレーションも同じ丸めをする）
    const snapped = c.orders.map((o) => (o.kind === 'move' ? { ...o, ...snapOrder(o.x, o.y) } : o));
    assert.deepEqual(d.challenge.orders, snapped);
    assert.deepEqual(d.challenge.army, c.army);
  }
});

test('作戦コードは英数字だけ。典型的な果たし状の長さ', () => {
  for (const c of [typical(), allKinds()]) {
    const s = encodeChallenge(c);
    assert.match(s, ALPHABET);
  }
  const s = encodeChallenge(typical());
  assert.ok(s.length < 1500);
  // 長い試合（移動18回・計略・必殺技）でも短い
  const long = allKinds();
  for (let t = 220; t < 3600; t += 200) long.orders.push({ tick: t, kind: 'move', x: (t % 20), y: 20 + (t % 17) });
  const l = encodeChallenge(long);
  assert.ok(l.length < 1500);
});

test('リンクは #c- のあとに作戦コード。貼られた文章からコードを取り出せる', () => {
  const s = encodeChallenge(typical());
  const link = challengeLink('https://example.com/oni/index.html?x=1#old', s);
  assert.equal(link, `https://example.com/oni/index.html?x=1#c-${s}`);
  assert.match(link.split('#')[1], /^[A-Za-z0-9-]+$/);
  assert.equal(payloadFromText(link), s);
  assert.equal(payloadFromText(`  ${s}\n`), s);
  assert.equal(payloadFromText(`#c-${s}`), s);
  assert.equal(payloadFromText(`この軍に勝てるか？ ${link} #鬼将鬼`), s);
  assert.equal(payloadFromText(''), '');
  assert.equal(payloadFromText(null), '');
});

test('1文字壊したコード・空・巨大な文字列・型ちがいは ok:false で、例外を投げない', () => {
  const s = encodeChallenge(allKinds());
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  for (let i = 0; i < s.length; i++) {
    for (const k of [1, 17, 40]) {
      const c = chars[(chars.indexOf(s[i]) + k) % 62];
      const bad = s.slice(0, i) + c + s.slice(i + 1);
      const d = decodeChallenge(bad);
      assert.equal(d.ok, false, `pos ${i}`);
      assert.equal(typeof d.error, 'string');
    }
  }
  const cases = ['', 'c', s.slice(0, -1), `${s}0`, s.slice(1), `${s}_`, `${s.slice(0, 5)}-${s.slice(5)}`, 'z'.repeat(1e6), '0'.repeat(3000), null, undefined, 42, {}, []];
  for (const c of cases) {
    const d = decodeChallenge(c);
    assert.equal(d.ok, false);
    assert.equal(typeof d.error, 'string');
  }
});

test('範囲外の tick・知らない計略番号・軍のルール違反は弾く', () => {
  const base = allKinds();
  const bad = (patch) => decodeChallenge(encodeChallenge(patch(JSON.parse(JSON.stringify(base)))));
  assert.equal(bad((c) => { c.orders.push({ tick: 3600, kind: 'move', x: 1, y: 1 }); return c; }).ok, false);
  assert.equal(bad((c) => { c.orders.push({ tick: 4095, kind: 'move', x: 1, y: 1 }); return c; }).error, 'bad-order');
  assert.equal(bad((c) => { c.orders.push({ tick: 5, kind: 'scheme', scheme: 2 }); return c; }).error, 'bad-order');
  assert.equal(bad((c) => { c.army.schemes[0].at.dy = 0; c.army.schemes[0].at.dx = 10; return c; }).ok, true);
  assert.throws(() => encodeChallenge({ ...typical(), orders: [{ tick: 1, kind: 'rally', stance: 'auto' }] }));
  assert.throws(() => encodeChallenge({ ...typical(), orders: [{ tick: 1, kind: 'formationSkill', skill: 'nope' }] }));
  assert.equal(bad((c) => { c.army.general = 9; c.army.slots[9] = 'healer'; return c; }).error, 'bad-army');
  // 作るときにも、そもそも表せない値は投げる（自分のデータの誤り）
  assert.throws(() => encodeChallenge({ ...typical(), mapId: 'nowhere' }));
  assert.throws(() => encodeChallenge({ ...typical(), orders: [{ tick: -1, kind: 'move', x: 1, y: 1 }] }));
  assert.throws(() => encodeChallenge({ ...typical(), orders: [{ tick: 1, kind: 'fly', x: 1, y: 1 }] }));
  assert.throws(() => encodeChallenge({ ...typical(), orders: [{ tick: 1, kind: 'move', x: NaN, y: 1 }] }));
});

test('座標は戦場の中へ入れて 1/256 m に丸める。名前は12文字まで', () => {
  const c = typical();
  c.orders = [{ tick: 3, kind: 'move', x: -2, y: 41.3 }, { tick: 4, kind: 'move', x: 3.3333, y: 5 }];
  c.name = 'あいうえおかきくけこさしすせそ';
  const d = decodeChallenge(encodeChallenge(c));
  assert.equal(d.ok, true);
  assert.deepEqual(d.challenge.orders[0], { tick: 3, kind: 'move', x: 0, y: 40 });
  assert.equal(d.challenge.orders[1].x, Math.round(3.3333 * 256) / 256);
  assert.equal(d.challenge.name, 'あいうえおかきくけこさし');
});

test('軍師なし・計略なしの軍も戻る。ルールに合わない軍は bad-army', () => {
  const a = setStrategist(newArmy(), null);
  assert.deepEqual(decodeChallenge(encodeChallenge({ army: a, mapId: 'takadai', name: 'x', orders: [] })).challenge.army, a);
  // 計略の鬼がそろっていない（割り振り途中）軍は、読みこみで弾く
  const half = toggleSchemeSlot(defaultOpponent(), 'kakei', 0);
  assert.equal(decodeChallenge(encodeChallenge({ army: half, mapId: 'takadai', name: 'x', orders: [] })).error, 'bad-army');
});

test('送る側の試し合戦の記録を、受け取る側の戦いで赤の CPU として再生できる', async () => {
  const { createBattleLoop, displayOrder } = await import('../../web/src/game/battleLoop.js');
  const { createCpu } = await import('../../web/src/game/cpu.js');
  const army = STAGES[4].enemy;
  const mapId = 'kawa';
  // 送る側：赤で、既定の相手と試しに戦う
  const sender = createBattleLoop({ setup: { seed: 7, mapId, red: army, blue: defaultOpponent() }, myTeam: 'red', cpu: createCpu([]) });
  const plan = new Map([
    [0, displayOrder('red', 'move', 10, 16)],
    [20, { kind: 'scheme', scheme: 0 }],
    [40, { kind: 'scheme', scheme: 1 }],
    [60, { kind: 'rally', stance: 'attack' }],
    [160, { kind: 'ultimate', role: ultimateRole(army) }],
    [220, displayOrder('red', 'move', 6.1, 30.2)],
  ]);
  while (!sender.battle.result && sender.battle.tick < 600) {
    const o = plan.get(sender.battle.tick);
    if (o) sender.pushOrder(o);
    sender.step();
  }
  assert.ok(sender.recordedOrders.length >= 3);
  const d = decodeChallenge(encodeChallenge({ army, mapId, orders: sender.recordedOrders, name: '猫' }));
  assert.equal(d.ok, true, d.error);
  assert.deepEqual(d.challenge.orders, sender.recordedOrders);
  const kinds = sender.recordedOrders.map((o) => o.kind);
  assert.ok(kinds.includes('move') && kinds.includes('scheme') && kinds.includes('ultimate') && kinds.includes('rally'), kinds.join(','));
  // 受け取る側：赤は記録の指示を CPU として再生する。青が試し合戦の相手と同じ軍（指示なし）なら、
  // 赤の指示はそれぞれ記録と同じ刻みに出て、すべて受け付けられる（'ok'）
  const { createBattle, stepBattle } = await import('../../src/sim/battle.js');
  const cpu = createCpu(d.challenge.orders);
  const battle = createBattle({ seed: 7, mapId, red: d.challenge.army, blue: defaultOpponent() });
  const applied = [];
  while (!battle.result && battle.tick < 600) {
    const tick = battle.tick;
    const { accepted } = stepBattle(battle, { red: cpu.ordersAt(tick), blue: [] });
    for (const a of accepted) if (a.team === 'red') applied.push({ tick, ...a.order, status: a.status });
  }
  assert.deepEqual(applied, sender.recordedOrders.map((o) => ({ ...o, status: 'ok' })));
  // ちがう青の軍でも、赤の指示は記録と同じ刻み・同じ中身で出る（試合が終わるまで）
  const cpu2 = createCpu(d.challenge.orders);
  const b2 = createBattle({ seed: 7, mapId, red: d.challenge.army, blue: newArmy() });
  const issued = [];
  while (!b2.result) {
    const tick = b2.tick;
    const { accepted } = stepBattle(b2, { red: cpu2.ordersAt(tick), blue: [] });
    for (const a of accepted) if (a.team === 'red') issued.push({ tick, ...a.order });
  }
  assert.ok(issued.length >= 4);
  assert.deepEqual(issued, sender.recordedOrders.slice(0, issued.length));
});

test('Xで共有の URL と文面', async () => {
  const { tweetUrl, challengeTweet, senderTweet } = await import('../../web/src/game/share.js');
  const text = challengeTweet('win', 'ながしの猫', 'バランスの鬼');
  assert.equal(text, 'ながしの猫の果たし状を受けて立ち、勝った！ 将はバランスの鬼だった #鬼将鬼');
  assert.equal(challengeTweet('lose', '', '近接の鬼'), '名無しの鬼の果たし状に敗れた…… 将は近接の鬼だった #鬼将鬼');
  assert.equal(challengeTweet('draw', '猫', '弓の鬼'), '猫の果たし状を受けて立ち、引き分けた。 将は弓の鬼だった #鬼将鬼');
  const u = new URL(tweetUrl(text, 'https://e.com/#c-abc'));
  assert.equal(u.origin + u.pathname, 'https://twitter.com/intent/tweet');
  assert.equal(u.searchParams.get('text'), text);
  assert.equal(u.searchParams.get('url'), 'https://e.com/#c-abc');
  assert.equal(senderTweet('猫'), '猫から果たし状が届きました！ 受けて立つか？ #鬼将鬼');
  assert.equal(senderTweet(''), '名無しの鬼から果たし状が届きました！ 受けて立つか？ #鬼将鬼');
});

test('名前から見えない文字・向きを変える文字を除く', async () => {
  const { sanitizeName } = await import('../../web/src/game/share.js');
  assert.equal(sanitizeName('猫\u202Eabc\u200B\u2066x\uFEFF\u0007'), '猫abcx');
  assert.equal(sanitizeName('  \u200F  '), '');
  // 書き出しも同じ規則：向きを変える文字は名前に残らない
  const d = decodeChallenge(encodeChallenge({ army: newArmy(), mapId: 'heigen', name: 'a\u202Eb', orders: [] }));
  assert.equal(d.challenge.name, 'ab');
});

test('共有の URL の前半は設定（なければ今のページの # より前）', async () => {
  const { SHARE_BASE_URL, shareBaseUrl } = await import('../../web/src/config.js');
  assert.equal(typeof SHARE_BASE_URL, 'string');
  assert.equal(typeof shareBaseUrl(), 'string');
  assert.ok(challengeLink(shareBaseUrl(), 'Q1').startsWith(shareBaseUrl()));
  assert.ok(challengeLink(shareBaseUrl(), 'Q1').endsWith('#c-Q1'));
  assert.equal(challengeLink('https://claude.ai/x/abc', 'Q1'), 'https://claude.ai/x/abc#c-Q1');
});

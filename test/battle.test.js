import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createBattle, stepBattle, runBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';
import { MAPS, FORTS } from '../src/sim/maps.js';
import { withPotions } from './helpers.js';

const mixed = (over = {}) => withPotions({
  slots: ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance'],
  formation: presetFormation('gyorin'),
  general: 2,
  strategist: 9,
  schemes: [{ id: 'kakei', slots: [4, 5, 6] }, { id: 'rakuseki', slots: [0, 1] }],
  ...over,
});
const mk = (over = {}) => ({ seed: 7, mapId: 'heigen', red: mixed(), blue: mixed(), redOrders: [], blueOrders: [], ...over });
const byId = (b, id) => b.units.find((u) => u.id === id);

// 将 slot2 は balance、残りヒーラー(slot 9 は軍師なので外す)
const healerArmy = () => mixed({
  slots: ['healer', 'healer', 'balance', 'healer', 'healer', 'healer', 'healer', 'healer', 'healer', 'healer'],
  strategist: null,
  schemes: [],
});

test('同じ setup は何度走らせても同じ結果、同じ最終状態', () => {
  const S = mk();
  const a = createBattle(S), b = createBattle(S);
  while (!a.result) stepBattle(a, {});
  while (!b.result) stepBattle(b, {});
  assert.deepEqual(a.result, b.result);
  assert.deepEqual(a.units.map((u) => [u.x, u.y, u.hp]), b.units.map((u) => [u.x, u.y, u.hp]));
});

test('全員ヒーラー同士は時間切れの引き分け', () => {
  const S = mk({ red: healerArmy(), blue: healerArmy() });
  const b = createBattle(S);
  byId(b, 2).atk = 0;
  byId(b, 12).atk = 0;
  while (!b.result) stepBattle(b, {});
  assert.deepEqual(b.result, { winner: 'draw', reason: 'timeout', ticks: 3600 });
});

test('将が討たれたら負け', () => {
  const b = createBattle(mk());
  const g = byId(b, 12);
  g.hp = 1; g.x = 5; g.y = 20;
  const m = byId(b, 0);
  m.x = 5; m.y = 20.5;
  stepBattle(b, {});
  assert.deepEqual(b.result, { winner: 'red', reason: 'general', ticks: 1 });
});

test('砦が壊れたら負け', () => {
  const b = createBattle(mk());
  for (const u of b.units) if (u.team === 'blue') { u.x = 19; u.y = 20; }
  const m = byId(b, 0);
  m.x = FORTS.blue.x; m.y = FORTS.blue.y - 1;
  b.forts.blue.hp = 1;
  stepBattle(b, {});
  assert.deepEqual(b.result, { winner: 'red', reason: 'fort', ticks: 1 });
});

test('同じ刻みで両方の将が倒れたら引き分け', () => {
  const b = createBattle(mk({
    red: mixed({ slots: ['melee', 'melee', 'melee', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance'] }),
    blue: mixed({ slots: ['melee', 'melee', 'melee', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance'] }),
  }));
  const r = byId(b, 2), bl = byId(b, 12);
  r.hp = 1; bl.hp = 1;
  r.x = 5; r.y = 20; bl.x = 5; bl.y = 20.5;
  stepBattle(b, {});
  assert.deepEqual(b.result, { winner: 'draw', reason: 'mutual', ticks: 1 });
});

test('ルール違反の軍は invalid-army を投げる', () => {
  const bad = mixed({ slots: ['healer', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance'], general: 0, schemes: [{ id: 'kakei', slots: [4, 5, 6] }] });
  assert.throws(() => createBattle(mk({ red: bad })), /invalid-army:red:general-is-healer/);
  assert.throws(() => createBattle(mk({ mapId: 'nowhere' })), /invalid-map/);
});

test('Math.random や Math.sin を src/sim で使っていない', () => {
  const dir = new URL('../src/sim/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(src, /Math\.(random|sin|cos|tan|atan2|hypot|pow|exp|log)\b|Date\b/, f);
  }
});

for (const mapId of Object.keys(MAPS)) {
  test(`${mapId}: 既定の戦闘は3600刻み以内に決着し、再現できる`, () => {
    const S = mk({ mapId });
    const r1 = runBattle(S);
    const r2 = runBattle(S);
    assert.ok(r1 && r1.ticks <= 3600);
    assert.ok(['red', 'blue', 'draw'].includes(r1.winner));
    assert.deepEqual(r1, r2);
  });
}

test('計略の指示は accepted に状態が返る', () => {
  const b = createBattle(mk());
  const order = { tick: 0, kind: 'scheme', scheme: 0, x: 10, y: 20 };
  const { accepted } = stepBattle(b, { red: [order, { ...order }] });
  assert.deepEqual(accepted.map((a) => [a.team, a.status]), [['red', 'ok'], ['red', 'used']]);
  assert.equal(accepted[0].order, order);
});

test('NaN の移動指示は bad-order', () => {
  const b = createBattle(mk());
  const { accepted } = stepBattle(b, { blue: [{ tick: 0, kind: 'move', x: NaN, y: 5 }] });
  assert.equal(accepted[0].status, 'bad-order');
});

for (const mapId of Object.keys(MAPS)) {
  test(`${mapId}: 同じ軍どうしは毎刻み点対称で、結果は引き分け`, () => {
    const b = createBattle(mk({ mapId }));
    const check = () => {
      for (let k = 0; k < 10; k++) {
        const r = byId(b, k), bl = byId(b, 10 + k);
        assert.deepEqual([bl.x, bl.y, bl.hp, bl.alive], [20 - r.x, 40 - r.y, r.hp, r.alive], `tick ${b.tick} slot ${k}`);
      }
    };
    check();
    while (!b.result) { stepBattle(b, {}); check(); }
    assert.equal(b.result.winner, 'draw');
  });
}

test('壊れた setup でも invalid-army / invalid-map 以外は投げない', () => {
  const good = mixed();
  const cases = [
    [null, /^invalid-army:red:not-an-army$/],
    [undefined, /^invalid-army:red:not-an-army$/],
    [{ seed: 1, mapId: 'heigen' }, /^invalid-army:red:not-an-army$/],
    [{ seed: 1, mapId: 'heigen', red: good }, /^invalid-army:blue:not-an-army$/],
    [{ seed: 1, mapId: 'heigen', red: null, blue: good }, /^invalid-army:red:not-an-army$/],
    [{ seed: 1, mapId: 'heigen', red: good, blue: { ...good, schemes: {} } }, /^invalid-army:blue:scheme-requirement$/],
    [{ seed: 1, mapId: 'heigen', red: { ...good, formation: null }, blue: good }, /^invalid-army:red:bad-formation$/],
    [{ seed: 1, mapId: 'toString', red: good, blue: good }, /^invalid-map$/],
  ];
  for (const [s, re] of cases) {
    assert.throws(() => createBattle(s), (e) => e instanceof Error && !(e instanceof TypeError) && re.test(e.message), String(re));
  }
});

test('指示リストが配列でなくても stepBattle / runBattle は投げない', () => {
  const b = createBattle(mk());
  assert.doesNotThrow(() => stepBattle(b, { red: 'x', blue: { 0: 1 } }));
  assert.doesNotThrow(() => stepBattle(b, null));
  assert.doesNotThrow(() => runBattle(mk({ redOrders: 'x', blueOrders: 5 })));
});

// ---- 点対称の公平さ：ランダム（シード付き）の軍・指示・壁ぎわ ----
import { createRng } from '../src/sim/rng.js';
import { FORMATION_PRESETS } from '../src/sim/formations.js';

const ROLE_LIST = ['melee', 'balance', 'ranged', 'healer'];
const mirrorOrders = (os) => os.map((o) => ({ ...o, x: 20 - o.x, y: 40 - o.y }));

function randomArmy(rng, formationId) {
  const slots = Array.from({ length: 10 }, () => ROLE_LIST[rng.int(4)]);
  if (slots.every((r) => r === 'healer')) slots[rng.int(10)] = 'melee';
  const nonHealer = slots.map((r, i) => i).filter((i) => slots[i] !== 'healer');
  const general = nonHealer[rng.int(nonHealer.length)];
  const others = slots.map((r, i) => i).filter((i) => i !== general);
  const strategist = rng.int(3) === 0 ? null : others[rng.int(others.length)];
  const schemes = [];
  if (strategist !== null) {
    const free = (role) => slots.map((r, i) => i).filter((i) => slots[i] === role && i !== strategist);
    const r = free('ranged');
    if (r.length >= 3) schemes.push({ id: 'kakei', slots: r.slice(0, 3) });
    const m = free('melee');
    if (m.length >= 2) schemes.push({ id: 'rakuseki', slots: m.slice(0, 2) });
  }
  return withPotions({ slots, formation: presetFormation(formationId), general, strategist, schemes });
}

// 座標は 1/4 m 刻み（20 - x がぴったり出る）。壁ぎわ・戦場の端も混ぜる
const EDGE_X = [0, 0.25, 6.75, 7, 7.25, 12.75, 13, 13.25, 19.75, 20];
function randomOrders(rng, army) {
  const coord = () => (rng.int(2) === 0 ? EDGE_X[rng.int(EDGE_X.length)] : rng.int(81) / 4);
  const orders = [];
  let t = rng.int(30);
  for (let i = 0; i < 4; i++) {
    orders.push({ tick: t, kind: 'move', x: coord(), y: rng.int(161) / 4 });
    t += 200 + rng.int(250);
  }
  army.schemes.forEach((s, i) => {
    orders.push({ tick: 100 + rng.int(500), kind: 'scheme', scheme: i, x: coord(), y: 12 + rng.int(65) / 4 });
  });
  return orders.sort((a, b) => a.tick - b.tick);
}

const forms = ['houen', 'chouda', 'kakuyoku', 'gyorin', 'hoshi', 'gankou', 'kouyaku', 'engetsu'];
for (const mapId of Object.keys(MAPS)) {
  test(`${mapId}: ランダムな同じ軍＋点対称の指示は毎刻み点対称で引き分け`, () => {
    const rng = createRng(1000 + mapId.length * 17 + mapId.charCodeAt(0));
    for (let n = 0; n < 24; n++) {
      const army = randomArmy(rng, forms[n % forms.length]);
      const redOrders = randomOrders(rng, army);
      const blueOrders = mirrorOrders(redOrders);
      const b = createBattle({ seed: 1, mapId, red: army, blue: army });
      const tag = () => `${mapId} #${n} ${army.formation.name} ${JSON.stringify(army.slots)} g${army.general} tick ${b.tick}`;
      while (!b.result) {
        const t = b.tick;
        stepBattle(b, { red: redOrders.filter((o) => o.tick === t), blue: blueOrders.filter((o) => o.tick === t) });
        for (let k = 0; k < 10; k++) {
          const r = byId(b, k), bl = byId(b, 10 + k);
          if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp || bl.alive !== r.alive) {
            assert.fail(`${tag()} slot ${k}: red ${[r.x, r.y, r.hp]} blue ${[bl.x, bl.y, bl.hp]}`);
          }
        }
      }
      assert.equal(b.result.winner, 'draw', `${tag()} ${JSON.stringify(b.result)}`);
    }
  });
}

test('色を入れ替えても結果は入れ替わるだけ（全戦場・ランダムな組）', () => {
  const rng = createRng(4242);
  const flip = { red: 'blue', blue: 'red', draw: 'draw' };
  for (const mapId of Object.keys(MAPS)) {
    for (let n = 0; n < 16; n++) {
      const A = randomArmy(rng, forms[rng.int(forms.length)]);
      const B = randomArmy(rng, forms[rng.int(forms.length)]);
      const oA = randomOrders(rng, A);
      const oB = mirrorOrders(randomOrders(rng, B));
      const r1 = runBattle({ seed: 1, mapId, red: A, blue: B, redOrders: oA, blueOrders: oB });
      const r2 = runBattle({ seed: 1, mapId, red: B, blue: A, redOrders: mirrorOrders(oB), blueOrders: mirrorOrders(oA) });
      assert.deepEqual(r2, { ...r1, winner: flip[r1.winner] }, `${mapId} #${n}`);
    }
  }
});

test('毒・火薬・回復の薬師が混ざっても毎刻み点対称で引き分け', () => {
  const slots = ['melee', 'melee', 'balance', 'ranged', 'ranged', 'healer', 'healer', 'healer', 'melee', 'balance'];
  const army = { slots, formation: presetFormation('gyorin'), general: 2, strategist: null, schemes: [],
    potions: [null, null, null, null, null, 'poison', 'bomb', 'heal', null, null] };
  for (const mapId of Object.keys(MAPS)) {
    const b = createBattle({ seed: 1, mapId, red: army, blue: army });
    let potions = 0;
    while (!b.result) {
      stepBattle(b, {});
      potions += b.events.filter((e) => e.type === 'potion' && e.tick === b.tick - 1).length;
      for (let k = 0; k < 10; k++) {
        const r = byId(b, k), bl = byId(b, 10 + k);
        if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp || bl.alive !== r.alive) assert.fail(`${mapId} tick ${b.tick} slot ${k}`);
      }
    }
    assert.equal(b.result.winner, 'draw', mapId);
    assert.ok(potions > 0, `${mapId}: 薬が使われた`);
  }
});

// ---- 鏡写しの公平さ：新しいルール（薬・15の計略・将ボーナス・陣形ボーナス・必殺技）をすべて乱数で混ぜる ----
import { fuzzArmy, fuzzOrders, mirrorOrders as mirrorAll } from './helpers.js';
import { TIME_LIMIT_TICKS as TIME_LIMIT } from '../src/sim/constants.js';

// 種は各戦場 30 個（0〜29）と、崩れが見つかった組（regressions）。
//   heigen 275（rng 9000 を 555 にした組）：移動の誤差で赤 y=1.7e-18・青 y=40 になり、「ぴったり重なり」の判定が分かれた（刻み127）
const FUZZ_CASES = (mapId) => [
  ...Array.from({ length: 30 }, (_, s) => ({ s, rngSeed: 9000 + s * 31 + mapId.charCodeAt(0) })),
  ...(mapId === 'heigen' ? [{ s: 275, rngSeed: 555 + 275 * 31 + 'h'.charCodeAt(0) }] : []),
];

for (const mapId of Object.keys(MAPS)) {
  test(`${mapId}: 薬・計略・陣形・将・必殺技を乱数で選んだ同じ軍＋点対称の指示は毎刻み点対称で引き分け`, () => {
    for (const { s, rngSeed } of FUZZ_CASES(mapId)) {
      const rng = createRng(rngSeed);
      const army = fuzzArmy(rng, { prefer: mapId === 'kawa' ? ['mizuzeme'] : [] });
      const redOrders = fuzzOrders(rng, army, TIME_LIMIT);
      const blueOrders = mirrorAll(redOrders);
      const b = createBattle({ seed: s, mapId, red: army, blue: army });
      while (!b.result) {
        const t = b.tick;
        const { accepted } = stepBattle(b, { red: redOrders.filter((o) => o.tick === t), blue: blueOrders.filter((o) => o.tick === t) });
        const st = (team) => accepted.filter((a) => a.team === team).map((a) => a.status);
        assert.deepEqual(st('blue'), st('red'), `${mapId} seed ${s} tick ${t} statuses`);
        for (let k = 0; k < 10; k++) {
          const r = byId(b, k), bl = byId(b, 10 + k);
          if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp || bl.alive !== r.alive || bl.effects.length !== r.effects.length) {
            assert.fail(`${mapId} seed ${s} tick ${t} slot ${k}: red ${[r.x, r.y, r.hp, r.alive, r.effects.length]} blue ${[bl.x, bl.y, bl.hp, bl.alive, bl.effects.length]} ${JSON.stringify(army)}`);
          }
        }
        assert.equal(b.forts.red.hp, b.forts.blue.hp, `${mapId} seed ${s} tick ${t} forts`);
        assert.equal(b.zones.length % 2, 0, `${mapId} seed ${s} tick ${t} zones`);
        assert.equal(b.objects.length % 2, 0, `${mapId} seed ${s} tick ${t} objects`);
      }
      assert.equal(b.result.winner, 'draw', `${mapId} seed ${s} ${JSON.stringify(b.result)}`);
    }
  });
}

test('色の入れ替え：新しいルールを混ぜた A（赤）対 B（青）と B（赤）対 A（青）で、勝者だけが入れ替わる', () => {
  const flip = { red: 'blue', blue: 'red', draw: 'draw' };
  let decided = 0;
  for (const mapId of Object.keys(MAPS)) {
    for (let n = 0; n < 8; n++) {
      const rng = createRng(77000 + n * 13 + mapId.charCodeAt(1));
      const A = fuzzArmy(rng);
      const B = fuzzArmy(rng);
      const oA = fuzzOrders(rng, A, TIME_LIMIT);
      const oB = mirrorAll(fuzzOrders(rng, B, TIME_LIMIT));
      const r1 = runBattle({ seed: n, mapId, red: A, blue: B, redOrders: oA, blueOrders: oB });
      const r2 = runBattle({ seed: n, mapId, red: B, blue: A, redOrders: mirrorAll(oB), blueOrders: mirrorAll(oA) });
      assert.deepEqual(r2, { ...r1, winner: flip[r1.winner] }, `${mapId} #${n}`);
      if (r1.winner !== 'draw') decided++;
    }
  }
  assert.ok(decided > 0, '勝ち負けのつく組がある');
});

test('runBattle は必殺技の指示も通す', () => {
  const army = withPotions({
    slots: ['melee', 'melee', 'melee', 'melee', 'melee', 'melee', 'balance', 'ranged', 'healer', 'balance'],
    formation: presetFormation('gyorin'), general: 6, strategist: null, schemes: [],
  });
  const S = { seed: 1, mapId: 'heigen', red: army, blue: army, redOrders: [{ tick: 5, kind: 'ultimate', role: 'melee' }], blueOrders: [] };
  const withUlt = runBattle(S);
  const without = runBattle({ ...S, redOrders: [] });
  assert.equal(without.winner, 'draw');
  assert.notDeepEqual(withUlt, without);
});

// ---- 砦攻め：狙う相手がいない戦う鬼は、陣形のずれに関係なく砦を攻める ----

test('砦の前に陣形で並んだ近接・バランス・遠距離が、全員いずれ砦を攻撃する', () => {
  // 横にも後ろにも広い陣形（ずれが砦の射程より大きい）
  const offsets = [-7, -5.5, -4, -2.5, 2.5, 4, 5.5, 7, -1, 1].map((dx, i) => ({ dx, dy: i % 2 === 0 ? -4 : -2.5 }));
  const wide = mixed({ formation: { name: 'wide', offsets } });
  const b = createBattle(mk({ seed: 3, red: wide }));
  b.forts.blue.hp = 1e9;
  for (const u of b.units) {
    if (u.team === 'blue') { u.x = 10; u.y = 2; u.holdUntil = Infinity; u.atk = 0; }
    else u.y = 30;
  }
  const hit = new Set();
  for (let t = 0; t < 600; t++) {
    b.events = [];
    stepBattle(b, {});
    for (const e of b.events) if (e.type === 'attack' && e.to === 'fort:blue') hit.add(e.from);
  }
  const fighters = b.units.filter((u) => u.team === 'red' && u.atk > 0).map((u) => u.id);
  const missing = fighters.filter((id) => !hit.has(id));
  assert.deepEqual(missing, [], `砦を攻撃しなかった鬼: ${missing}`);
});

test('敵の鬼がいるときは、砦より先にそちらを狙う', () => {
  const b = createBattle(mk({ seed: 3 }));
  b.forts.blue.hp = 1e9;
  for (const u of b.units) {
    if (u.team === 'blue') { u.holdUntil = Infinity; u.atk = 0; u.hp = 1e9; u.x = 10 + (u.slot - 5) * 0.1; u.y = 36; }
    else { u.x = 10; u.y = 34; }
  }
  const m = byId(b, 0);
  b.events = [];
  stepBattle(b, {});
  const mine = b.events.filter((e) => e.type === 'attack' && e.from === 0);
  assert.ok(mine.length > 0);
  assert.ok(mine.every((e) => !String(e.to).startsWith('fort:')), JSON.stringify(mine));
  assert.ok(m);
});

// ---- 砦を指した移動指示（砦攻め）：敵の砦の近くでは、守りの鬼がいても砦を攻める ----
// 再現（Task 1, plan 5）：ステージ1で敵の砦を何度タップしても、砦の前（8〜10m）に立つ敵（将）とだけ戦い、砦は1度も攻撃されなかった

test('敵の砦を指した移動指示：砦の前に守りの鬼がいても、近くまで来た戦う鬼は砦を攻撃する', () => {
  const b = createBattle(mk({ seed: 3 }));
  b.forts.blue.hp = 1e9;
  for (const u of b.units) {
    // 青：砦の前に横一列で立ち、動かず・攻撃しない・倒れない
    if (u.team === 'blue') { u.x = 5 + u.slot; u.y = 33; u.holdUntil = Infinity; u.atk = 0; u.hp = 1e9; }
    else u.y = 30;
  }
  const hit = new Set();
  for (let t = 0; t < 600; t++) {
    b.events = [];
    stepBattle(b, t === 0 ? { red: [{ kind: 'move', x: FORTS.blue.x, y: FORTS.blue.y }] } : {});
    for (const e of b.events) if (e.type === 'attack' && e.to === 'fort:blue') hit.add(e.from);
  }
  const fighters = b.units.filter((u) => u.team === 'red' && u.atk > 0).map((u) => u.id);
  assert.ok(hit.size >= fighters.length - 2, `砦を攻撃した鬼: ${[...hit]} / ${fighters}`);
});

test('砦を指していない移動指示では、これまでどおり敵の鬼を先に狙う', () => {
  const b = createBattle(mk({ seed: 3 }));
  b.forts.blue.hp = 1e9;
  for (const u of b.units) {
    if (u.team === 'blue') { u.holdUntil = Infinity; u.atk = 0; u.hp = 1e9; u.x = 10 + (u.slot - 5) * 0.1; u.y = 36; }
    else { u.x = 10; u.y = 34; }
  }
  b.events = [];
  stepBattle(b, { red: [{ kind: 'move', x: 10, y: 30 }] });
  const mine = b.events.filter((e) => e.type === 'attack' && e.from === 0);
  assert.ok(mine.length > 0);
  assert.ok(mine.every((e) => !String(e.to).startsWith('fort:')), JSON.stringify(mine));
});

test('砦攻めの指示を両軍が鏡写しに出しても、毎刻み点対称で引き分け', () => {
  for (const mapId of Object.keys(MAPS)) {
    for (let s = 0; s < 4; s++) {
      const rng = createRng(4200 + s * 17 + mapId.charCodeAt(0));
      const army = fuzzArmy(rng, { prefer: mapId === 'kawa' ? ['mizuzeme'] : [] });
      const redOrders = [0, 400, 800, 1200, 1600].map((tick) => ({ tick, kind: 'move', x: FORTS.blue.x, y: FORTS.blue.y }));
      const blueOrders = mirrorAll(redOrders);
      const b = createBattle({ seed: s, mapId, red: army, blue: army });
      while (!b.result) {
        const t = b.tick;
        stepBattle(b, { red: redOrders.filter((o) => o.tick === t), blue: blueOrders.filter((o) => o.tick === t) });
        for (let k = 0; k < 10; k++) {
          const r = byId(b, k), bl = byId(b, 10 + k);
          if (bl.x !== 20 - r.x || bl.y !== 40 - r.y || bl.hp !== r.hp || bl.alive !== r.alive) {
            assert.fail(`${mapId} seed ${s} tick ${t} slot ${k}: red ${[r.x, r.y, r.hp, r.alive]} blue ${[bl.x, bl.y, bl.hp, bl.alive]}`);
          }
        }
        assert.equal(b.forts.red.hp, b.forts.blue.hp, `${mapId} seed ${s} tick ${t} forts`);
      }
      assert.equal(b.result.winner, 'draw', `${mapId} seed ${s} ${JSON.stringify(b.result)}`);
    }
  }
});

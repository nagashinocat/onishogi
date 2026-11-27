# 鬼の集団戦略ゲーム：戦闘シミュレーション本体 実装計画（計画1/5）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 画面なしで動く、決定的な（同じ入力なら必ず同じ結果になる）戦闘シミュレーションを作る。鬼20体・地形・陣形・将ボーナス・ヒーラー・計略・勝敗判定をすべて含め、編成ごとの勝率を調べる道具も作る。

**Architecture:** 純粋な JavaScript（ES modules）で、DOM と Three.js には一切依存しない。`createBattle(setup)` で戦闘を作り、`stepBattle(battle, orders)` で1刻み（1/20秒）ずつ進める。`runBattle(setup)` は、記録された指示を最後まで再生して結果を返す。表示（計画3）はこの状態を読むだけにする。

**Tech Stack:** Node 22、`node:test`（依存パッケージなし）

**Spec:** `docs/superpowers/specs/2026-11-27-oni-senryaku-design.md`

**全体の分割（このあとの計画）:** 2. 3Dモデルの軽量化・骨入れ・モーション / 3. Three.js による戦闘画面 / 4. 作戦画面とステージ / 5. 共有リンク対戦とXへの共有。計画2〜5は、この計画が終わってから1つずつ書く。

## Global Constraints

- 1チームは10体。役職は `melee`（近接）・`balance`（バランス）・`ranged`（遠距離）・`healer`（ヒーラー）の4つで、役職ごとの数は自由（0〜10）
- 将は1体だけ。ヒーラーは将にできない。将は相手に見えない（シミュレーションは知っているが、表示用の状態に `isGeneral` を出すのは自軍側だけ。これは計画3で守る）
- 軍師は0体か1体。戦闘では役に立たない（攻撃力0）。将と軍師は別の鬼にする。軍師が討たれたら、それ以降は計略が使えない
- 計略は、決まった役職の人数を割り振ると使える。弓3人で「火計」、近接2人で「落石」
- 勝敗：砦を壊す／全滅させる／将を討つ。時間切れのときは、残った体力の合計で決める
- 敵を倒した鬼は少し大きくなり、強くなる
- 相性：近接はバランスに強く、バランスは遠距離に強く、遠距離は近接に強い。回復は味方だけ
- 赤と青は見た目だけの違いで、強さは同じ
- **決定性**：シミュレーションのコードで使ってよい数学は `+ - * /`、`Math.sqrt`、`Math.floor`、`Math.min`、`Math.max`、`Math.abs` だけ。`Math.random`・`Math.sin`・`Math.cos`・`Math.atan2`・`Math.hypot`・`Math.pow`・`Date` は使わない。乱数は `createRng(seed)` からだけ取る。ユニットの処理順はいつも `id` の昇順にする

## Review Focus

1. **全員ヒーラー同士**のように、どちらも攻撃できない編成：止まらずに時間切れ（3600刻み）まで進み、`draw` で終わる（Task 9 でテストする）
2. **ルール違反の軍**（ヒーラーの将、将と軍師が同じ鬼、計略の人数や役職が合わない、1体が2つの計略に入っている、10体ではない）：`validateArmy` で弾かれ、`createBattle` は例外を投げる（Task 2）
3. **移動指示の連打**：待ち時間のあいだの指示は捨てられ（ためこまない）、`stepBattle` の戻り値でそれがわかる（Task 5）
4. **使えない計略の指示**（軍師が死んでいる、割り振った鬼が1体でも死んでいる、すでに使った）：何も起きず、戻り値でそれがわかる（Task 8）
5. **谷道の壁の外側から始まる鬼**：壁に引っかかったまま止まらず、時間内に谷を抜けて敵の陣地まで進める（Task 5）

---

## ファイル構成

```
package.json                  "type": "module", "test": "node --test"
src/sim/rng.js                シード付き乱数
src/sim/constants.js          役職の能力値・相性・時間などの数値（調整はここだけで行う）
src/sim/army.js               軍の形とルールの確認
src/sim/maps.js               5つの戦場と地形の問い合わせ
src/sim/formations.js         名前つき陣形8つ・自作陣形の確認・初期配置
src/sim/movement.js           移動・移動指示・壁の回避
src/sim/combat.js             狙う相手の選び方・攻撃・相性・成長
src/sim/healing.js            ヒーラーの薬エリア
src/sim/bonuses.js            将の名前つきボーナス
src/sim/schemes.js            計略
src/sim/battle.js             createBattle / stepBattle / runBattle / 勝敗判定
tools/balance.js              編成どうしの総当たり勝率表
test/*.test.js
```

## 共通の型（すべてのタスクが使う）

```js
// Role: 'melee' | 'balance' | 'ranged' | 'healer'
// Team: 'red' | 'blue'   赤は y が小さい側（下）、青は y が大きい側（上）
// Army = {
//   slots: Role[10],            // 陣形の何番の位置にどの役職を置くか（立ち位置）
//   formation: { name: string, offsets: Array<{dx, dy}> /* 10個、slots と同じ順 */ },
//               // 陣形は自由に作れる。名前つき陣形 FORMATION_PRESETS はその出発点で、CPU も使う
//   general: number,            // slots の番号
//   strategist: number | null,  // slots の番号、軍師なしなら null
//   schemes: [{ id: SchemeId, slots: number[] }]
// }
// Order = { tick: number, kind: 'move', x: number, y: number }
//       | { tick: number, kind: 'scheme', scheme: number /* army.schemes の番号 */, x: number, y: number }
// Setup = { seed: number, mapId: MapId, red: Army, blue: Army,
//           redOrders: Order[], blueOrders: Order[] }
// Unit = { id, team, slot, role, x, y, hp, maxHp, atk, kills, scale,
//          isGeneral, isStrategist, alive, busyUntil, attackReadyAt,
//          lastDamageDealtAt, slowUntil, bonuses: BonusId[] }
// Result = { winner: 'red' | 'blue' | 'draw',
//            reason: 'fort' | 'annihilation' | 'general' | 'timeout' | 'mutual', ticks: number }
```

---

### Task 1: プロジェクトの準備とシード付き乱数

**Files:**
- Create: `package.json`, `src/sim/rng.js`, `.gitignore`（`node_modules`）
- Test: `test/rng.test.js`

**Interfaces:**
- Produces: `createRng(seed: number) -> { next(): number /* [0,1) */, int(n: number): number /* 0..n-1 */ }`

- [ ] **Step 1:** `git init`、`package.json` を作る（`"type": "module"`、`"scripts": {"test": "node --test"}`）
- [ ] **Step 2: 失敗するテストを書く**

```js
test('同じシードなら同じ並び', () => {
  const a = createRng(42), b = createRng(42);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
});
test('違うシードなら違う並び', () => {
  assert.notEqual(createRng(1).next(), createRng(2).next());
});
test('next は 0以上1未満、int(6) は 0..5', () => {
  const r = createRng(7);
  for (let i = 0; i < 1000; i++) {
    const v = r.next(); assert.ok(v >= 0 && v < 1);
    const k = r.int(6); assert.ok(Number.isInteger(k) && k >= 0 && k < 6);
  }
});
```

- [ ] **Step 3:** `npm test` で失敗を確認する
- [ ] **Step 4:** mulberry32 で実装する（32ビット整数演算と `Math.imul`、`>>> 0` を使う。`Math.imul` も使ってよい関数に加える）
- [ ] **Step 5:** `npm test` が PASS になることを確認する
- [ ] **Step 6:** コミット `feat: seeded rng`

### Task 2: 数値表と軍のルール確認

**Files:**
- Create: `src/sim/constants.js`, `src/sim/army.js`
- Test: `test/army.test.js`

**Interfaces:**
- Produces:
  - `ROLES = ['melee','balance','ranged','healer']`
  - `ROLE_STATS[role] = { hp, atk, range, speed, attackTicks }`
  - `STRATEGIST_STATS`
  - `COUNTER = { melee: 'balance', balance: 'ranged', ranged: 'melee' }`（左が右に強い）
  - `COUNTER_MUL = 1.5`、`COUNTERED_MUL = 0.67`
  - `TICKS_PER_SEC = 20`、`TIME_LIMIT_TICKS = 3600`、`MOVE_ORDER_COOLDOWN = 200`
  - `AGGRO_RADIUS = 8`、`FORT_HP = 600`、`UNIT_RADIUS = 0.4`
  - `GROWTH = { perKill: 0.1, scalePerKill: 0.08, maxKills: 5 }`
  - `validateArmy(army: Army) -> { ok: boolean, errors: string[] }`
- 最初の数値（Global Constraints の「調整はここだけ」）：

| role | hp | atk | range | speed(m/s) | attackTicks |
|---|---|---|---|---|---|
| melee | 120 | 18 | 1.2 | 2.0 | 20 |
| balance | 150 | 12 | 1.2 | 1.6 | 20 |
| ranged | 80 | 10 | 9 | 1.6 | 24 |
| healer | 70 | 0 | 0 | 1.6 | 0 |
| 軍師 STRATEGIST_STATS | 70 | 0 | 0 | 1.6 | 0 |

- `validateArmy` のエラーコード：`'slots-not-10'`、`'unknown-role'`、`'bad-formation'`（ずれが10個でない・配置エリア外・2体が0.8mより近い）、`'bad-formation-name'`（空、または12文字を超える）、`'general-is-healer'`、`'general-is-strategist'`、`'scheme-requirement'`（人数・役職が SCHEMES の要件と一致しない）、`'slot-in-two-schemes'`、`'strategist-in-scheme'`、`'schemes-without-strategist'`。陣形と計略の一覧は Task 4・Task 8 のものを import する。それまでのあいだは、仮の一覧を置いて先に進めてよい

- [ ] **Step 1: 失敗するテストを書く**（Review Focus 2）

```js
const ok = { slots: Array(10).fill('melee'), formation: presetFormation('gyorin'), general: 0, strategist: null, schemes: [] };
test('正しい軍は ok', () => assert.deepEqual(validateArmy(ok), { ok: true, errors: [] }));
test('9体は不可', () => assert.ok(validateArmy({ ...ok, slots: Array(9).fill('melee') }).errors.includes('slots-not-10')));
test('ヒーラーの将は不可', () => {
  const a = { ...ok, slots: ['healer', ...Array(9).fill('melee')] };
  assert.ok(validateArmy(a).errors.includes('general-is-healer'));
});
test('将と軍師が同じ鬼は不可', () => assert.ok(validateArmy({ ...ok, strategist: 0 }).errors.includes('general-is-strategist')));
test('火計は弓ちょうど3人', () => {
  const s = ['ranged','ranged','ranged','ranged', ...Array(6).fill('melee')];
  const base = { ...ok, slots: s, general: 4, strategist: 5 };
  assert.ok(validateArmy({ ...base, schemes: [{ id: 'kakei', slots: [0,1,2] }] }).ok);
  assert.ok(validateArmy({ ...base, schemes: [{ id: 'kakei', slots: [0,1] }] }).errors.includes('scheme-requirement'));
  assert.ok(validateArmy({ ...base, schemes: [{ id: 'kakei', slots: [0,1,6] }] }).errors.includes('scheme-requirement'));
});
test('1体が2つの計略に入るのは不可', () => {
  const s = [...Array(4).fill('melee'), ...Array(6).fill('balance')];
  const a = { ...ok, slots: s, general: 4, strategist: 5,
    schemes: [{ id: 'rakuseki', slots: [0,1] }, { id: 'rakuseki', slots: [1,2] }] };
  assert.ok(validateArmy(a).errors.includes('slot-in-two-schemes'));
});
test('自作陣形：配置エリアの外や重なりは不可、名前は1〜12文字', () => {
  const f = presetFormation('gyorin');
  assert.ok(validateArmy({ ...ok, formation: { ...f, offsets: f.offsets.map((o, i) => i ? o : { dx: 9, dy: 0 }) } }).errors.includes('bad-formation'));
  assert.ok(validateArmy({ ...ok, formation: { ...f, offsets: f.offsets.map((o, i) => i === 1 ? f.offsets[0] : o) } }).errors.includes('bad-formation'));
  assert.ok(validateArmy({ ...ok, formation: { ...f, name: '' } }).errors.includes('bad-formation-name'));
  assert.ok(validateArmy({ ...ok, formation: { name: '猫の陣', offsets: f.offsets } }).ok);
});
test('軍師なしで計略は不可', () => {
  const a = { ...ok, schemes: [{ id: 'rakuseki', slots: [1,2] }] };
  assert.ok(validateArmy(a).errors.includes('schemes-without-strategist'));
});
```

- [ ] **Step 2:** 失敗を確認する
- [ ] **Step 3:** `constants.js` と `validateArmy` を実装する
- [ ] **Step 4:** PASS を確認する
- [ ] **Step 5:** コミット `feat: army rules and stat table`

### Task 3: 5つの戦場と地形の問い合わせ

**Files:**
- Create: `src/sim/maps.js`
- Test: `test/maps.test.js`

**Interfaces:**
- Produces:
  - `MAPS[mapId] = { id, name, width: 20, length: 40, zones: [{ type, x0, y0, x1, y1 }] }`
  - `MapId = 'heigen' | 'tanimichi' | 'takadai' | 'mori' | 'kawa'`
  - `FORTS = { red: { x: 10, y: 2 }, blue: { x: 10, y: 38 } }`（砦の半径は 1.5）
  - `terrainAt(map, x, y) -> { passable: boolean, speedMul: number, high: boolean, forest: boolean }`
- 戦場（座標の単位はメートル。どの戦場も中心 (10,20) について点対称にして、赤と青で公平にする）：
  - `heigen` 平原：地形なし
  - `tanimichi` 谷道：`wall` を (0,14)-(7,26) と (13,14)-(20,26) に置き、幅6の谷を作る
  - `takadai` 高台：`high` を (2,13)-(8,17) と (12,23)-(18,27) に置く
  - `mori` 森：`forest` を (0,14)-(20,26) に置く
  - `kawa` 川：`river` を (0,18.5)-(20,21.5) に置く。`speedMul` は 0.5
  - 戦場の外は `passable: false`

- [ ] **Step 1: 失敗するテストを書く**

```js
test('谷道の壁は通れない、谷の中は通れる', () => {
  assert.equal(terrainAt(MAPS.tanimichi, 3, 20).passable, false);
  assert.equal(terrainAt(MAPS.tanimichi, 10, 20).passable, true);
});
test('川は速さ半分', () => assert.equal(terrainAt(MAPS.kawa, 10, 20).speedMul, 0.5));
test('戦場の外は通れない', () => assert.equal(terrainAt(MAPS.heigen, -1, 5).passable, false));
test('どの戦場も点対称', () => {
  for (const m of Object.values(MAPS)) for (const z of m.zones)
    assert.ok(m.zones.some(w => w.type === z.type && w.x0 === 20 - z.x1 && w.y0 === 40 - z.y1 && w.x1 === 20 - z.x0 && w.y1 === 40 - z.y0), `${m.id}`);
});
```

- [ ] **Step 2:** 失敗を確認する
- [ ] **Step 3:** 実装する
- [ ] **Step 4:** PASS を確認する
- [ ] **Step 5:** コミット `feat: five battlefields`

### Task 4: 名前つき陣形・自作陣形・初期配置（ユニットの生成）

**Files:**
- Create: `src/sim/formations.js`
- Test: `test/formations.test.js`

**Interfaces:**
- Consumes: `ROLE_STATS`、`STRATEGIST_STATS`、`FORTS`
- Produces:
  - `FORMATION_AREA = { maxAbsDx: 7, minDy: -4, maxDy: 4, minGap: 0.8 }`：自作陣形を置ける範囲（Task 2 の確認もこれを使う）
  - `FORMATION_PRESETS[id] = { id, name, offsets: [{ dx, dy }] x10 }`。`dy` が正なら前（敵の側）
  - `PresetId = 'gyorin'(魚鱗) | 'kakuyoku'(鶴翼) | 'engetsu'(偃月) | 'hoshi'(鋒矢) | 'houen'(方円) | 'gankou'(雁行) | 'chouda'(長蛇) | 'kouyaku'(衡軛)`
  - `presetFormation(id) -> { name, offsets }`：名前つき陣形のコピーを返す（書き換えても元は変わらない）
  - `formationOffset(team, formation, slot) -> { dx, dy }`：青は dx・dy の符号を反転して返す
  - `ANCHOR_FORWARD = 6`：陣の中心は「自軍の砦から前へ 6m」
  - `spawnArmy(team, army, firstId) -> Unit[]`：位置は陣の中心＋ずれ。能力値は役職から取る（軍師だけ STRATEGIST_STATS を使う）。`isGeneral`・`isStrategist` を立て、`scale = 1`
- 8つの名前つき陣形の形はおまかせ（名前の由来の形に似せる）。ただし、どれも `FORMATION_AREA` の中に収め、2体の間隔は `minGap` 以上にする

- [ ] **Step 1: 失敗するテストを書く**

```js
test('名前つき陣形は8つ、どれも validateArmy を通る形', () => {
  assert.equal(Object.keys(FORMATION_PRESETS).length, 8);
  for (const f of Object.values(FORMATION_PRESETS)) {
    assert.equal(f.offsets.length, 10);
    assert.equal(new Set(f.offsets.map(o => `${o.dx},${o.dy}`)).size, 10);
    for (const o of f.offsets) assert.ok(Math.abs(o.dx) <= 7 && Math.abs(o.dy) <= 4);
  }
});
test('青は赤の点対称の位置に出る', () => {
  const army = { slots: Array(10).fill('balance'), formation: presetFormation('kakuyoku'), general: 0, strategist: null, schemes: [] };
  const r = spawnArmy('red', army, 0), b = spawnArmy('blue', army, 10);
  r.forEach((u, i) => { assert.equal(b[i].x, 20 - u.x); assert.equal(b[i].y, 40 - u.y); });
});
test('軍師は攻撃力0、将の印が立つ', () => {
  const army = { slots: Array(10).fill('melee'), formation: presetFormation('gyorin'), general: 2, strategist: 3, schemes: [] };
  const u = spawnArmy('red', army, 0);
  assert.equal(u[3].atk, 0); assert.ok(u[3].isStrategist); assert.ok(u[2].isGeneral);
});
```

- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: formations and spawning`

### Task 5: 移動・移動指示・壁の回避

**Files:**
- Create: `src/sim/movement.js`
- Test: `test/movement.test.js`

**Interfaces:**
- Consumes: `terrainAt`、`formationOffset`、`MOVE_ORDER_COOLDOWN`、`AGGRO_RADIUS`、`UNIT_RADIUS`
- Produces:
  - `TeamState = { waypoint: {x, y}, lastMoveOrderTick: number /* 最初は -Infinity */ }`。最初の `waypoint` は敵の砦
  - `applyMoveOrder(teamState, order, tick) -> boolean`：待ち時間のあいだなら `false` を返し、何もしない（ためこまない）
  - `desiredPoint(unit, teamState, formation, map) -> {x, y}`：waypoint＋陣形のずれ。その点が壁の中なら、同じ y で通れるいちばん近い x へずらす
  - `moveToward(unit, target, map, dt)`：速さ = `speed * terrainAt.speedMul`（`slowUntil` が今より先なら ×0.5）。まず斜めにそのまま進み、壁にぶつかるなら y だけ、それもだめなら x だけ動かす
  - `separate(units)`：生きている鬼どうしが `UNIT_RADIUS * scale` の和より近いとき、id の昇順に押し離す（押したあとの位置が壁の中なら押さない）
- 移動先の決め方は Task 6 の `chooseTarget` を使う。敵が `AGGRO_RADIUS` 以内にいる戦闘役職（近接・バランス・遠距離）は、敵へ向かって射程内で止まる。それ以外の鬼（ヒーラー・軍師、敵がいない戦闘役職）は `desiredPoint` へ向かう。`busyUntil` が今より先なら動かない

- [ ] **Step 1: 失敗するテストを書く**

```js
test('移動指示は待ち時間中は捨てられる', () => {
  const ts = { waypoint: { x: 10, y: 38 }, lastMoveOrderTick: -Infinity };
  assert.equal(applyMoveOrder(ts, { tick: 0, kind: 'move', x: 5, y: 20 }, 0), true);
  assert.equal(applyMoveOrder(ts, { tick: 199, kind: 'move', x: 15, y: 20 }, 199), false);
  assert.deepEqual(ts.waypoint, { x: 5, y: 20 });
  assert.equal(applyMoveOrder(ts, { tick: 200, kind: 'move', x: 15, y: 20 }, 200), true);
});
test('川では遅い', () => { /* 同じ時間で、平原では川の2倍進む */ });
test('谷道：壁の外から始まった鬼も時間内に谷を抜ける', () => {
  // 赤の鬼を (2, 8) に置き、waypoint (10, 38)、陣形のずれ (0,0) として 1200刻み（60秒）動かす
  // 期待：y > 27（谷を抜けている）、壁の中に一度も入らない
});
```

- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: movement and orders`

### Task 6: 攻撃・相性・地形の効果・成長

**Files:**
- Create: `src/sim/combat.js`
- Test: `test/combat.test.js`

**Interfaces:**
- Consumes: `COUNTER`、`COUNTER_MUL`、`COUNTERED_MUL`、`GROWTH`、`terrainAt`、`FORTS`、`FORT_HP`
- Produces:
  - `effectiveRange(unit, target, map) -> number`：遠距離だけ地形の影響を受ける。自分が `high` の上なら ×1.4、自分か相手が `forest` の中なら ×0.6
  - `canSee(unit, target, map) -> boolean`：相手が `forest` の中にいるときは、4m 以内でないと見えない
  - `chooseTarget(unit, enemies, map) -> Unit | null`：`AGGRO_RADIUS` 以内で見える敵のうちいちばん近いもの。距離が同じなら id の小さいほう
  - `damage(attacker, target) -> number`：`atk × 将ボーナスの攻撃倍率 × 相性倍率 × 相手の被ダメージ倍率`。相性倍率は、自分が強いなら 1.5、相手が強いなら 0.67、それ以外は 1
  - `resolveAttacks(battle)`：`attackReadyAt <= tick` で射程内に狙う相手がいる戦闘役職が攻撃する。そのあと `attackReadyAt = tick + attackTicks`、`lastDamageDealtAt = tick` にする。敵の鬼が近くにいなくて敵の砦が `range + 1.5` 以内なら、砦を攻撃する（砦に相性はない）
  - `applyKill(killer)`：`kills < maxKills` なら kills を1増やし、`atk` と `maxHp` を元の値の ×(1 + 0.1 × kills) にする。maxHp が増えた分は hp にも足す。`scale = 1 + 0.08 × kills`
  - hp が 0 以下になったら `alive = false`。とどめを刺した鬼に `applyKill` を呼ぶ
  - 攻撃はすべて同じ刻みの中で同時に計算する（先に全員分のダメージを出してから、まとめて当てる）。こうすると処理の順番で結果が変わらない
- 攻撃の見た目のために、`battle.events.push({ tick, type: 'attack', from, to, amount })` と `{ type: 'kill', from, to }` を出す（計画3が使う）

- [ ] **Step 1: 失敗するテストを書く**

```js
test('近接はバランスに1.5倍、バランスから近接へは0.67倍', () => {
  const m = mk('melee'), b = mk('balance');
  assert.equal(damage(m, b), 18 * 1.5);
  assert.equal(damage(b, m), 12 * 0.67);
});
test('高台の弓は射程1.4倍、森では0.6倍', () => {
  assert.equal(effectiveRange(mk('ranged', 5, 15), mk('melee', 5, 5), MAPS.takadai), 9 * 1.4);
  assert.equal(effectiveRange(mk('ranged', 10, 20), mk('melee', 10, 10), MAPS.mori), 9 * 0.6);
});
test('森の中の敵は4mより遠いと見えない', () => {
  assert.equal(canSee(mk('ranged', 10, 9), mk('melee', 10, 15), MAPS.mori), false);
});
test('敵を倒すと大きく強くなり、5体で頭打ち', () => {
  const u = mk('melee');
  for (let i = 0; i < 7; i++) applyKill(u);
  assert.equal(u.kills, 5); assert.ok(Math.abs(u.atk - 18 * 1.5) < 1e-9); assert.ok(Math.abs(u.scale - 1.4) < 1e-9);
});
test('同時に殴り合って両方倒れる（処理の順番に左右されない）', () => { /* hp 1 の鬼どうし → 両方 alive=false */ });
```
（`mk(role, x=0, y=0)` は、テストファイルの中で ROLE_STATS から Unit を作る小さな関数）

- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: combat, counters, growth`

### Task 7: ヒーラーの薬エリア

**Files:**
- Create: `src/sim/healing.js`
- Test: `test/healing.test.js`

**Interfaces:**
- Produces:
  - `HEAL = { castRange: 6, radius: 3, perSec: 6, durationTicks: 80, cooldownTicks: 120 }`（`constants.js` に置く）
  - `HealZone = { team, x, y, untilTick }`、置かれたエリアは `battle.healZones` に入る
  - `resolveHealers(battle)`：待ち時間が明けたヒーラーは、`castRange` 以内で体力の割合がいちばん低い味方（ただし満タンでない鬼）の足元にエリアを置く。割合が同じなら id の小さいほう。置いたら `{ type: 'heal-zone' }` のイベントを出す
  - `tickHealZones(battle)`：エリアの中にいる**同じチーム**の生きている鬼の hp を `perSec / 20` ずつ回復する（maxHp が上限）。期限が過ぎたエリアは消す

- [ ] **Step 1: 失敗するテストを書く**：「傷ついた味方の足元に置く」「範囲内の敵は回復しない」「maxHp を超えない」「80刻みで消える」「満タンの味方しかいなければ置かない」
- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: healer zones`

### Task 8: 将のボーナスと計略

**Files:**
- Create: `src/sim/bonuses.js`, `src/sim/schemes.js`
- Test: `test/bonuses.test.js`, `test/schemes.test.js`

**Interfaces:**
- Produces (bonuses):
  - `BONUSES[id] = { id, name, atkMul, takenMul }`
  - `computeBonuses(general, allies, enemies, map, tick) -> BonusId[]`：毎刻み計算しなおし、`general.bonuses` に入れる
    - `kogun` 孤軍奮闘：遠距離の将で、味方が5m以内にいない。atk ×1.2
    - `ikki` 一騎当千：近接の将で、味方が5m以内にいない。atk ×1.2
    - `yuumou` 勇猛果敢：バランスの将で、敵が3m以内にいる。被ダメージ ×0.8
    - `fukuhei` 伏兵：森の中にいて、100刻み以上攻撃していない。atk ×1.5
    - `shikaku` 刺客：敵の陣地の奥にいる（赤なら y > 30、青なら y < 10）。atk ×1.2
  - `bonusAtkMul(unit)`、`bonusTakenMul(unit)`：重なったときは掛け算する
- Produces (schemes):
  - `SCHEMES[id] = { id, name, req: { [role]: count }, castTicks, ... }`
    - `kakei` 火計：`req { ranged: 3 }`。`castTicks 60` のあと、半径4の火のエリアが100刻み続き、中の**敵**に毎秒8ダメージ
    - `rakuseki` 落石：`req { melee: 2 }`。`castTicks 60` のあと、半径3の敵に一度に60ダメージ。さらに60刻みのあいだ遅くする（`slowUntil`）
  - `applySchemeOrder(battle, team, order) -> 'ok' | 'no-strategist' | 'unit-lost' | 'used' | 'bad-index'`：ok なら、割り振った鬼の `busyUntil = tick + castTicks` にし、`battle.pendingSchemes` に効果を予約する
  - `tickSchemes(battle)`：予約された効果が発動する時刻になったら当て、`{ type: 'scheme', id, x, y }` のイベントを出す。火計のエリアは `battle.fireZones` に入れる
  - 火計と落石のダメージで鬼が倒れても、`applyKill` は呼ばない（計略で倒しても成長しない）

- [ ] **Step 1: 失敗するテストを書く**（Review Focus 4）

```js
test('孤軍奮闘：遠距離の将が5m以内に味方なしで発動、味方が来たら消える', ...);
test('勇猛果敢で被ダメージ0.8倍', ...);
test('計略：軍師が死んでいたら no-strategist', ...);
test('計略：割り振った弓が1体死んでいたら unit-lost', ...);
test('計略：2回目は used', ...);
test('火計：60刻み後に発動し、味方は燃えない', ...);
test('計略中の鬼は busyUntil まで動かず攻撃しない', ...);
```

- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: general bonuses and schemes`

### Task 9: 戦闘の組み立て・勝敗・決定性

**Files:**
- Create: `src/sim/battle.js`
- Test: `test/battle.test.js`

**Interfaces:**
- Consumes: ここまでのすべて
- Produces:
  - `createBattle(setup: Setup) -> Battle`：両軍に `validateArmy` をかけ、だめなら `Error('invalid-army:<team>:<code>')` を投げる。赤の id は 0..9、青は 10..19
  - `Battle = { tick, map, units, forts: { red: {hp}, blue: {hp} }, teams: { red: TeamState, blue: TeamState }, healZones, fireZones, pendingSchemes, events, result: Result | null, rng }`
  - `stepBattle(battle, orders: { red?: Order[], blue?: Order[] }) -> { accepted: Array<{ team, order, status }> }`：決着がついていたら何もしない
  - 1刻みの順番（この順番は変えない）：
    1. 指示を当てる
    2. 将ボーナスを計算する
    3. 移動して押し離す
    4. 攻撃する
    5. ヒーラーの処理
    6. 回復エリアと火のエリアを進める
    7. 計略を発動する
    8. 勝敗を判定する
    9. `tick++`
  - 勝敗：将が討たれた → `general`。砦の hp が 0 以下 → `fort`。全員倒れた → `annihilation`。同じ刻みで両チームとも負けの条件を満たした → `draw` / `mutual`。`TIME_LIMIT_TICKS` に達した → 生きている鬼の hp 合計が多いほうが勝ち（`timeout`）、同じなら `draw`
  - `runBattle(setup) -> Result`：`redOrders`・`blueOrders` をそれぞれの `tick` のときに渡しながら、決着がつくまで進める
  - `events` は刻みごとに空にせず、ためていく。表示側が読んだら自分で空にする

- [ ] **Step 1: 失敗するテストを書く**

```js
test('同じ setup は何度走らせても同じ結果、同じ最終状態', () => {
  const a = createBattle(S), b = createBattle(S);
  while (!a.result) stepBattle(a, {}); while (!b.result) stepBattle(b, {});
  assert.deepEqual(a.result, b.result);
  assert.deepEqual(a.units.map(u => [u.x, u.y, u.hp]), b.units.map(u => [u.x, u.y, u.hp]));
});
test('全員ヒーラー同士は時間切れの引き分け', () => {
  // 将は1体だけバランスにして、残りの9体をヒーラーにする（両軍とも同じ形）
  const r = runBattle(allHealerSetup);
  assert.deepEqual(r, { winner: 'draw', reason: 'timeout', ticks: 3600 });
});
test('将が討たれたら負け', ...);   // 青の将の hp を 1 にして、赤の近接を隣に置く
test('砦が壊れたら負け', ...);
test('同じ刻みで両方の将が倒れたら引き分け', ...);
test('ルール違反の軍は invalid-army を投げる', () => assert.throws(() => createBattle(badSetup), /invalid-army:red:general-is-healer/));
test('Math.random や Math.sin を src/sim で使っていない', () => {
  // src/sim/*.js を読み、/Math\.(random|sin|cos|tan|atan2|hypot|pow|exp|log)\b|Date\b/ が見つからないことを確かめる
});
```

- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: battle loop and victory`

### Task 10: 編成どうしの総当たり勝率表

**Files:**
- Create: `tools/balance.js`
- Test: `test/balance.test.js`

**Interfaces:**
- Consumes: `runBattle`
- Produces:
  - `compositions(step: number) -> Array<{ melee, balance, ranged, healer }>`：合計10になる組み合わせを、各役職 `step` 刻み（step=2 なら 0,2,4…）で並べたもの
  - `roundRobin(comps, mapId, seeds: number[]) -> Array<{ comp, wins, losses, draws, winRate }>`：すべての組み合わせ同士を、赤と青を入れ替えて両方戦わせる。陣形は `presetFormation('gyorin')`、将はヒーラー以外の先頭の鬼、指示はなし
  - コマンド：`node tools/balance.js [mapId] [step]` で、勝率の高い順に表を出す。最後に「勝率80%以上の編成」の一覧を出す（一択の編成が生まれていないかの確認用）

- [ ] **Step 1: 失敗するテストを書く**：「`compositions(5)` は10通りで、どれも合計10」「`roundRobin` の勝ち＋負け＋引き分けの合計は、全組み合わせで同じ」
- [ ] **Step 2〜4:** 失敗の確認 → 実装 → PASS の確認
- [ ] **Step 5:** `node tools/balance.js heigen 2` と `node tools/balance.js tanimichi 2` を実行して、結果を `docs/balance-notes.md` に貼る。勝率80%以上の編成が出たら、`constants.js` の数値を調整して表を出しなおす。この調整は最大3回までにして、それでも残った偏りはメモに書いて次の計画に回す
- [ ] **Step 6:** コミット `feat: balance round-robin tool`

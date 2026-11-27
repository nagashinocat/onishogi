# 鬼の集団戦略ゲーム：ルール追加 実装計画（計画2）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 計画1の戦闘シミュレーションに、設計書13章（薬師の薬・15の計略・将ボーナス14種・陣形ボーナス・編成の必殺技）を足す。決定性と赤青の鏡写しの公平さは保つ。

**Architecture:** 能力の倍率を1か所にまとめる「修正値フェーズ」を新設する。毎刻み、将ボーナス・陣形ボーナス・時間つき効果から、各ユニットの倍率（攻撃・被ダメ・速さ・射程・攻撃間隔・回復量・遠距離被ダメ）と状態（足止め・隠れ・回復不可）を計算しなおす。攻撃・移動・回復は、その値を読むだけにする。計略はデータ表＋処理関数の登録表にする。地面に置くもの（落とし穴・柵・偽の旗）は `battle.objects` に入れる。

**Tech Stack:** Node 22、`node:test`、依存なし（計画1と同じ）

**Spec:** `docs/superpowers/specs/2026-11-27-oni-senryaku-design.md`（特に13章）。計画1：`docs/superpowers/plans/2026-11-27-battle-sim-core.md`

## Global Constraints

- 決定性：シミュレーション（`src/sim`）で使ってよい数学は `+ - * /`、`Math.sqrt`、`Math.floor`、`Math.min`、`Math.max`、`Math.abs`、`Math.imul` だけ。乱数は `createRng` だけ。ユニットの処理は id の昇順
- **鏡写しの公平さ**：同じ軍どうし・点対称の指示（青は (20−x, 40−y)）なら、毎刻み、青の slot k が赤の slot k のちょうど (20−x, 40−y) にいて、体力も同じ。新しく作るものはすべて同時処理（先に全員分を計算してから当てる）にする。方向を持つもの（水攻めで押し流す向き・柵の向きなど）は、チームで鏡写しにする。座標は既存の `snapPoint`（1/256 m 格子）にそろえる
- 将はヒーラーにできない。軍師は戦闘で役に立たない（攻撃しない・回復しない・薬を撒かない）
- 毒の薬師と火薬（爆弾）の薬師は、それぞれ1チームに1体まで。回復の薬師は何体でもよい
- 計略は軍師が生きていて、割り振った鬼が全員生きているときだけ使える。1つの計略は1試合に1回
- 必殺技：同じ役職が5体以上（将・軍師は数えない）の編成で使える。戦闘中にボタンで発動し、1試合に1回。発動できるのは、その役職の鬼（将・軍師を除く）が5体以上生きているときだけ。軍師はいらない
- 将ボーナスの「伏兵」は「潜伏」（id `senpuku`）に改名する。計略の「伏兵」は id `fukuhei`
- 調整する数値は、すべて `constants.js` に置く
- 計画1の公開関数の形は変えない。足すのはよい

## Review Focus

1. **新しい指示の鏡写し**（必殺技・全15計略・薬師の自動行動）：点対称に与えても、毎刻み鏡写しのまま引き分けになる（Task 10 のファズテスト）
2. **柵で道がふさがる**（谷道に逆茂木）：鬼が柵の前で止まり続けず、柵を叩いて壊して進む。時間切れまで固まらない（Task 5）
3. **戦場の天使で、よみがえらせる相手がいない**：不発扱いで、使用済みにならない（Task 9）
4. **水攻めを川のない戦場で使う**：`wrong-map` を返し、使用済みにならない（Task 3・6）
5. **編成の作り方が古い軍**（`potions` がない）：計画1の軍の形でも、壊れずに検証エラーを返す。CPU用やテスト用の軍を作る関数が `potions` を埋めて渡す（Task 2）

---

## 共通の型の追加（計画1の型に足す）

```js
// Army に追加:
//   potions: Array<'heal' | 'poison' | 'bomb' | null>   // 10個。ヒーラーの slot だけ薬、それ以外と軍師は null
// Order に追加:
//   { tick, kind: 'ultimate', role: Role }
// Unit に追加（spawnArmy が初期化する）:
//   potion: 'heal'|'poison'|'bomb'|null, effects: Effect[],
//   speedMul: 1, rangeMul: 1, attackRateMul: 1, healMul: 1, rangedTakenMul: 1,
//   rooted: false, hiddenRadius: null /* 数値なら、その距離より遠い敵からは見えない */, noHeal: false,
//   route: Array<{x, y}> /* 先頭へ向かう寄り道。空なら通常 */, firstHitMul: 1, diedAt: null
// Effect = { kind: 'atk'|'taken'|'speed'|'range'|'attackRate'|'heal'|'rangedTaken'|'root'|'noHeal'|'hidden'|'firstHit',
//            value: number, untilTick: number, source: string }
// Battle に追加:
//   zones: Zone[]   // Zone = { kind: 'heal'|'fire'|'poison'|'smoke', team, x, y, radius, untilTick, dps?, source }
//   objects: Obj[]  // Obj = { kind: 'trap'|'fence'|'decoy', team, x, y, ... }
//   ultimateUsed: { red: boolean, blue: boolean }
//   formationBonuses: { red: FBonus[], blue: FBonus[] }   // 試合開始時に判定したもの
//   firstStrike: { team, unitId, tick } | null
```

計画1の `healZones` と `fireZones` は `zones` にまとめる（Task 1）。

---

### Task 1: 修正値フェーズと効果・ゾーンのしくみ

**Files:**
- Create: `src/sim/modifiers.js`, `src/sim/zones.js`
- Modify: `src/sim/battle.js`（フェーズ2を `recomputeModifiers` に置き換え、`zones` を初期化）、`src/sim/combat.js`、`src/sim/movement.js`、`src/sim/healing.js`、`src/sim/schemes.js`、`src/sim/bonuses.js`、`src/sim/formations.js`（Unit の新しい項目）
- Test: `test/modifiers.test.js`, `test/zones.test.js`

**Interfaces:**
- Produces:
  - `addEffect(unit, kind, value, untilTick, source)`：同じ `source` の効果は上書きする
  - `recomputeModifiers(battle)`：
    1. 期限の切れた効果（`untilTick <= tick`）を消す
    2. すべての倍率を1に、状態を初期値に戻す
    3. 将ボーナス（`computeBonuses`）→ 陣形ボーナス（Task 8 で足すつなぎ口。今は何もしない）→ 効果、の順に掛け合わせる
    - 倍率の項目：`atkMul`、`takenMul`、`speedMul`、`rangeMul`、`attackRateMul`、`healMul`、`rangedTakenMul`
    - 状態の項目：`rooted`（効果 `root` があれば真）、`noHeal`、`hiddenRadius`（`hidden` 効果のうちいちばん小さい値）、`firstHitMul`
  - `zones.js`：
    - `addZone(battle, zone)`
    - `tickZones(battle)`：`heal` は回復（`noHeal` のユニットは回復しない）、`fire` と `poison` は敵に `dps / TICKS_PER_SEC × takenMul` のダメージ、`poison` はさらに中の敵へ `noHeal` 効果を20刻みつける。そのあと期限切れのゾーンを消す
    - `inZone(battle, kind, x, y, teamFilter) -> boolean`
- ほかのファイルを、新しい修正値を読む形に変える：
  - 移動：速さに `speedMul` を掛ける。`rooted` なら動かない。`route` が空でなければ、その先頭を目標にする（0.3m 以内に着いたら先頭を外す）
  - 攻撃：射程に `rangeMul` を掛ける。攻撃間隔は `Math.floor(attackTicks / attackRateMul)`。遠距離からのダメージには、さらに相手の `rangedTakenMul` を掛ける。最初の一撃には `firstHitMul` を掛け、当てたら `firstHit` の効果を消す。`hiddenRadius` を持つ敵は、その距離より遠いと見えない
  - 回復量に `healMul` を掛ける。`noHeal` のユニットは回復しない
  - `slowUntil` は効果 `speed 0.5` に置き換える（落石と既存のテストの意味は変えない）
  - ダメージで倒れたとき、`diedAt = tick` にする
  - 火計の炎と回復エリアは `zones` に移す。計画1のテストの期待値（81刻み・101刻みも含む）は変えない

- [ ] **Step 1: 失敗するテストを書く**

```js
test('効果は掛け算で重なり、期限で消える', () => { /* atk 1.3 と atk 1.2 を別 source で → atkMul 1.56。untilTick を過ぎたら 1 */ });
test('同じ source は上書き', ...);
test('root 効果で動かない、speed 0.5 で半分', ...);
test('noHeal のユニットは回復エリアで回復しない', ...);
test('毒ゾーン：敵だけにダメージ、noHeal がつく', ...);
test('rangedTakenMul は遠距離の攻撃にだけ効く', ...);
test('route があると先頭へ向かい、着いたら外す', ...);
```

- [ ] **Step 2:** 失敗を確認する
- [ ] **Step 3:** 実装する。計画1のテストは、そのまますべて通ること
- [ ] **Step 4:** `npm test` がすべて PASS（鏡写しのテストを含む）
- [ ] **Step 5:** コミット `feat: modifier phase, effects and zones`

### Task 2: 薬師の薬（回復・毒・火薬）

**Files:**
- Modify: `src/sim/army.js`, `src/sim/formations.js`（`unit.potion`）, `src/sim/healing.js`, `src/sim/constants.js`, `src/sim/battle.js`（`copyArmy`）, `tools/balance.js`（`armyFor` が `potions` を埋める）
- Test: `test/army.test.js`, `test/healing.test.js`

**Interfaces:**
- Produces:
  - `POTIONS = { heal: <計画1の HEAL>, poison: { castRange: 6, radius: 2.5, dps: 4, durationTicks: 80, cooldownTicks: 140 }, bomb: { castRange: 7, radius: 1.5, damage: 20, cooldownTicks: 120 } }`。`HEAL` は `POTIONS.heal` の別名として残す
  - `validateArmy` の新しいエラーコード：
    - `'bad-potions'`：`potions` が10個の配列でない／ヒーラーの slot に薬がない／ヒーラー以外か軍師に薬がある／知らない薬の名前
    - `'too-many-poison'`、`'too-many-bomb'`：毒・火薬がそれぞれ2体以上
  - `resolveHealers` を `resolveApothecaries(battle)` に改名する（`resolveHealers` は別名として残す）。薬ごとの動き：
    - `heal`：計画1と同じ
    - `poison`：`castRange` 以内で見える敵のうち、半径 `radius` に入る敵がいちばん多くなる、敵の位置を中心に毒ゾーンを置く（同じ数なら id の小さい敵）。いなければ置かない
    - `bomb`：`chooseTarget` の相手が `castRange` 以内なら、その位置で即座に爆発させる。半径 `radius` の敵に `damage × takenMul`
  - イベント：`{ type: 'potion', from, potion, x, y }`

- [ ] **Step 1: 失敗するテストを書く**：「毒の薬師2体は too-many-poison」「ヒーラー以外に薬があると bad-potions」「potions がない軍は bad-potions（投げない）」「毒の薬師は敵が密集した場所に毒を置く」「爆弾は近くの敵にダメージ、味方は無傷」「軍師のヒーラーは何もしない」
- [ ] **Step 2〜4:** 失敗の確認 → 実装 → PASS の確認（計画1のテストで使う軍は、すべてのヒーラーを `heal` にして `potions` を足す）
- [ ] **Step 5:** コミット `feat: apothecary potions`

### Task 3: 計略のしくみを一般化し、地形で強くする

**Files:**
- Modify: `src/sim/schemes.js`, `src/sim/army.js`
- Test: `test/schemes.test.js`, `test/army.test.js`

**Interfaces:**
- Produces:
  - 必要な鬼 `req` に使える鍵：`melee`、`balance`、`ranged`（役職）、`heal`、`poison`、`bomb`（その薬を持つ薬師）、`any`（どの役職でも）。`validateArmy` の `scheme-requirement` は、割り振った slot の数え方が `req` と**ぴったり一致**するかを見る（`any` は余りを数える）
  - `SCHEME_HANDLERS[id] = { onCast(battle, team, order, casters, def), onFire(battle, pending, def) }` の登録表にする。`applySchemeOrder` と `tickSchemes` はこの表を引くだけ
  - 計略の定義に `maps?: MapId[]` を足す。対象外の戦場では `'wrong-map'` を返し、使用済みにしない（ステータスの確認順は `bad-index`、`used`、`wrong-map`、`no-strategist`、`unit-lost`）
  - 地形で強くなる：
    - 火計：中心が森なら半径 ×1.5
    - 落石：中心が高台の上か、壁から3m 以内なら半径 ×1.5
  - 数値はすべて `SCHEMES` の表に置く
- [ ] **Step 1: 失敗するテストを書く**：「爆弾投擲の req `{ ranged: 2, bomb: 1 }` は、回復の薬師では満たせない」「`any:1` はどの役職1体でも満たせる」「森での火計は半径6」「谷道の壁ぎわでの落石は半径4.5」「`maps: ['kawa']` の計略を heigen で使うと wrong-map で、使用済みにならない」
- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: generic scheme registry and terrain boosts`

### Task 4: 範囲と強化の計略（爆弾投擲・煙幕・毒煙・麻痺毒散布・鬨の声）

**Files:**
- Modify: `src/sim/schemes.js`, `src/sim/combat.js`（煙）, `src/sim/movement.js`（吹き飛ばし用の関数）
- Test: `test/schemes-area.test.js`

**Interfaces:**
- Produces（`SCHEMES` に追加）：

| id | name | req | castTicks | 効果 |
|---|---|---|---|---|
| bakudan | 爆弾投擲 | ranged 2, bomb 1 | 40 | 半径3の敵に40ダメージ。中心から外向きに3m 吹き飛ばす |
| enmaku | 煙幕 | heal 2 | 40 | 半径4の煙ゾーンを160刻み |
| dokuen | 毒煙 | heal 2, poison 1 | 40 | 煙と毒（dps 4）を同じ場所に160刻み |
| mahi | 麻痺毒散布 | ranged 2, poison 1 | 40 | 半径3.5の敵に root 80刻みと毒（dps 4）80刻み |
| toki | 鬨の声 | balance 1, heal 1 | 20 | 生きている味方全員に atk 1.3 の効果を200刻み |

  - `knockback(unit, fromX, fromY, dist, map)`（`movement.js`）：0.25m 刻みで外向きに動かし、通れない場所の手前で止める。中心ぴったりにいるユニットは、赤は −y、青は +y に動かす（鏡写し）。最後に `snapPoint` でそろえる
  - 煙：攻撃する側か相手のどちらかが煙ゾーンの中にいると、遠距離（`role === 'ranged'`）の攻撃は相手を狙えない
- [ ] **Step 1: 失敗するテストを書く**：表の行ごとに1つ。さらに「吹き飛ばしは壁の手前で止まる」「煙の中の敵は弓に狙われないが、近接には狙われる」
- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: area and buff schemes`

### Task 5: 地面に置く計略（落とし穴・毒落とし穴・逆茂木・爆ぜる柵・影武者）

**Files:**
- Create: `src/sim/objects.js`
- Modify: `src/sim/schemes.js`, `src/sim/movement.js`（柵は通れない）, `src/sim/combat.js`（柵を攻撃する）, `src/sim/battle.js`（`objects` の初期化と、毎刻みの `tickObjects`）
- Test: `test/objects.test.js`

**Interfaces:**
- Produces（`SCHEMES` に追加。どれも castTicks 60）：

| id | name | req | 置くもの |
|---|---|---|---|
| otoshiana | 落とし穴 | balance 2 | `trap`：半径1.5。敵からは見えない。最初に敵が入った刻みで、半径2の敵に20ダメージと root 100刻みを与えて消える |
| dokuana | 毒落とし穴 | balance 2, poison 1 | 落とし穴に加えて、毒の効果（4/秒・160刻み・noHeal）を与える |
| sakamogi | 逆茂木 | balance 3 | `fence`：中心 (x, y)、x 方向の幅6・y 方向の厚み0.6、体力150。**どちらのチームも通れない** |
| hazeru | 爆ぜる柵 | balance 3, bomb 1 | 逆茂木と同じ柵。壊れたとき、半径3の敵に40ダメージ |
| kagemusha | 影武者 | any 1 | `decoy`：偽の将旗を300刻み。旗から10m 以内で、狙う相手がいない敵は旗へ向かう |

  - `objectBlocks(battle, x, y) -> boolean`：`terrainAt` の通れる判定と合わせて、移動・押し離し・吹き飛ばし・`desiredPoint` の壁よけで使う
  - 柵の攻撃：`chooseTarget` で相手が見つからず、敵の柵が `range + 0.5` 以内にあれば、柵を攻撃する（相性はない）。柵の体力が0になったら消す
  - 柵に向かって進めない鬼のための決まり：`desiredPoint` が柵の向こう側にあり、まっすぐ進めないときは、柵の中心へ向かって攻撃する（固まらないため。Review Focus 2）
  - 影武者の旗に向かうのは、`desiredPoint` の代わりに旗の位置を目標にする形で行う
  - イベント：`{ type: 'object', action: 'place'|'trigger'|'destroy', kind, team, x, y }`。罠は相手から見えないので、表示側は `place` のイベントを持ち主のチームにだけ見せる（計画3で守る。ここではイベントに `team` があればよい）
- [ ] **Step 1: 失敗するテストを書く**：表の行ごとに1つ。さらに「谷道を逆茂木でふさぐと、敵は柵を壊して3600刻み以内に抜ける」「柵は味方も通れない」
- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: placed schemes — traps, fences, decoy`

### Task 6: 動きの計略（奇襲・伏兵・水攻め）

**Files:**
- Modify: `src/sim/schemes.js`, `src/sim/battle.js`（`route` と隠れの扱い）
- Test: `test/schemes-maneuver.test.js`

**Interfaces:**
- Produces：

| id | name | req | castTicks | 効果 |
|---|---|---|---|---|
| kishuu | 奇襲 | melee 2 | 20 | 割り振った鬼に route を設定する：(端の x, いまの y) → (端の x, 敵の砦の y ∓ 4)。端の x は、指示の x が10未満なら1、それ以外は19。着くまで hidden 3。着いたら atk 1.5 を200刻み |
| fukuhei | 伏兵 | melee 2 | 20 | 指示の地点へ route を設定する。着いたら hidden 2（森の中なら1）にして、その場で待つ（`holdUntil`：600刻み、または最初の攻撃まで）。最初の一撃は ×2（効果 `firstHit 2`） |
| mizuzeme | 水攻め | melee 3 | 80 | `maps: ['kawa']`。川の中の敵すべてに40ダメージと root 40刻み。押し流す向きは、赤が使えば +x、青が使えば −x に4m（`knockback` と同じ止まり方） |

  - 待っている伏兵は `desiredPoint` に向かわず、その場で止まる。待っているあいだに狙う相手が見つかれば、攻撃してよい
  - 終点に着く前に route の点が通れないときは、その点を飛ばす
- [ ] **Step 1: 失敗するテストを書く**：表の行ごとに1つ。さらに「奇襲の鬼は敵の後ろに回りこむ（y が敵の砦から4m 以内に達する）」「伏兵は隠れているあいだ、3m 先の敵からも見えない」
- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: maneuver schemes`

### Task 7: 将ボーナスを14種に

**Files:**
- Modify: `src/sim/bonuses.js`, `src/sim/constants.js`（`BONUS_RULES`）, `src/sim/battle.js`（`firstStrike` を記録）
- Test: `test/bonuses.test.js`

**Interfaces:**
- Produces（`BONUSES` に追加。`fukuhei` は `senpuku`／潜伏 に改名し、中身はそのまま）：

| id | name | 条件 | 効果 |
|---|---|---|---|
| ichibanyari | 一番槍 | 試合で最初にユニットへ攻撃を当てたのが将（`battle.firstStrike`） | そこから300刻み、atk ×1.3 |
| jintou | 陣頭指揮 | 将が、自軍で生きている鬼のうちいちばん前（赤は y 最大、青は y 最小。同じなら将を優先） | 将から5m 以内の味方（将以外）の atk ×1.15 |
| shishi | 獅子奮迅 | 将の kills ≥ 3 | attackRate ×1.3 |
| hitonowa | 人の和 | 将から5m 以内に、生きている味方が5体以上 | taken ×0.85 |
| niou | 仁王立ち | バランスの将が、壁から3m 以内にいて、前の刻みから動いた距離が0.05m 未満 | taken ×0.75 |
| chinori | 地の利 | 遠距離の将が高台の上にいる | range ×1.2 |
| kyuso | 窮鼠猫を噛む | 将の hp が maxHp の30%未満 | atk ×1.4 |
| haisui | 背水の陣 | 将以外の生きている味方が3体以下 | taken ×0.8 |
| toka | 渡河の勇 | 将が川の中にいる | 川の遅さを打ち消す（speed ×2。川の0.5と掛けて1） |

  - 「前の刻みの位置」を覚えるため、Unit に `prevX`、`prevY` を足す（フェーズ3の前に記録する）
  - `computeBonuses` は修正値フェーズから呼ばれ、効果を修正値に足す形にする（Task 1 のつなぎ口）。陣頭指揮のように将以外にも効くボーナスは、その味方の修正値に掛ける
- [ ] **Step 1: 失敗するテストを書く**：表の行ごとに「条件を満たすと発動する」「満たさないと発動しない」の2つ。さらに「潜伏という名前で、id は senpuku」
- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: fourteen general bonuses`

### Task 8: 陣形ボーナス

**Files:**
- Create: `src/sim/formationBonuses.js`
- Modify: `src/sim/battle.js`（開始時に判定して `battle.formationBonuses` に入れる）, `src/sim/modifiers.js`（つなぎ口）
- Test: `test/formationBonuses.test.js`

**Interfaces:**
- Produces:
  - `detectFormationBonuses(army) -> FBonus[]`。`FBonus = { id, name, slots: number[] }`。陣形のずれ（自軍から見た向き。前が +dy）と役職で判定する。作戦画面（計画4）もこの関数を使う
  - 「同じ列」は dy の差が0.3以内、「隣り合う」は距離1.6以内

| id | name | 判定 | 効果（戦闘中、成立中だけ） |
|---|---|---|---|
| tatemusou | 盾無双 | いちばん前の列にバランスが3体以上 | その列のバランスの taken ×0.8 |
| phalanx | ファランクス | 将・軍師・ヒーラーのどれか P の前後左右それぞれに、バランスがいる（P から見てその方向に0.5〜1.8m、横ずれ0.7以内） | P の rangedTaken ×0.2 |
| twoman | ツーマンセル | ヒーラー以外で同じ役職の2体が隣り合う（slot 番号の小さい順に組み、1体は1組だけ） | 2体の atk ×1.1。2体目は、相方が狙っている相手がいればそれを狙う |
| yarabusuma | 槍衾 | 近接4体以上が同じ列で、隣との間隔がすべて1.6以内 | その鬼に firstHit ×2 |
| yumishu | 弓衆 | dy < 0 の列に、弓3体以上が同じ列 | その弓の range ×1.15 |
| teppeki | 鉄壁 | ヒーラーのすぐ前（同じ dx ±0.4、dy が0.6〜1.8前）にバランス | そのヒーラーの heal ×1.25 |
| ittoppa | 一点突破 | 近接3体以上が同じ dx（±0.2）に縦に並び、間隔が1.6以内 | その鬼の speed ×1.2 |
| yuugeki | 遊撃 | |dx| ≥ 5 の近接で、3m 以内にほかの鬼がいない | その鬼の speed ×1.25 |
| preset:<id> | 型どおりの<陣形名> | ずれの集合が、名前つき陣形のどれかと完全に一致する（slot の順番は問わない） | 魚鱗：近接 atk ×1.1／鶴翼：遠距離 range ×1.1／偃月：将 taken ×0.9／鋒矢：全員 speed ×1.1／方円：全員 taken ×0.95／雁行：遠距離 atk ×1.1／長蛇：バランス taken ×0.9／衡軛：ヒーラー heal ×1.1 |

  - 戦闘中の「成立中」：そのボーナスの鬼が全員生きていて、いまの位置の最大距離が「開始時の最大距離＋2m」以下であること。型どおりの陣形のボーナスは、6体以上が生きているあいだ続く
  - 将や軍師を判定に使うボーナス（ファランクス）は相手に将を明かすので、表示側は自分の軍のボーナスだけを見せる（計画4で守る）
- [ ] **Step 1: 失敗するテストを書く**：表の行ごとに「成立する配置」「成立しない配置」。さらに「8つの名前つき陣形は、それぞれ preset:<id> を出す」「バラバラになると切れる」
- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: formation bonuses`

### Task 9: 編成の必殺技

**Files:**
- Create: `src/sim/ultimates.js`
- Modify: `src/sim/battle.js`（`ultimate` の指示、`ultimateUsed`）, `src/sim/constants.js`
- Test: `test/ultimates.test.js`

**Interfaces:**
- Produces:
  - `ULTIMATES[role] = { id, name, ... }`：melee → `berserker`／バーサーカー、balance → `konoe`／近衛兵、ranged → `hyappatsu`／百発万中、healer → `tenshi`／戦場の天使
  - `ultimateRole(army) -> Role | null`：将・軍師を除いて5体以上いる役職。2つの役職が5体ずつのときは、`ROLES` の順で先の役職
  - `applyUltimateOrder(battle, team, order) -> 'ok'|'not-eligible'|'wrong-role'|'used'|'not-enough-alive'|'no-target'`
    - `not-eligible`：その軍に必殺技がない
    - `wrong-role`：指示の `role` が `ultimateRole` と違う
    - `not-enough-alive`：その役職の鬼（将・軍師を除く）で生きているのが5体未満
    - `no-target`：戦場の天使で、よみがえらせる相手がいない。使用済みにしない
  - 効果：
    - **バーサーカー**：生きている近接全員に atk ×1.6、speed ×1.4、taken ×1.3 を300刻み
    - **近衛兵**：生きているバランス全員に taken ×0.5 を300刻み。将が生きていれば、そのあいだは将のまわり（半径1.5の円上、slot 順に等間隔）を目標にする。赤と青で鏡写しにする
    - **百発万中**：生きている弓全員が、その場で `chooseTarget`（射程 ×1.5、煙と森を無視）の相手に ×2 のダメージ。さらに200刻み atk ×1.3
    - **戦場の天使**：倒れた味方（将を除く）のうち `diedAt` がいちばん新しい1体（同じなら id の小さいほう）を、生きているヒーラーの重心（`snapPoint`。通れなければ自軍の陣の中心）に、hp 50%でよみがえらせる。効果はすべて消し、kills はそのまま
  - イベント：`{ type: 'ultimate', team, id }`
- [ ] **Step 1: 失敗するテストを書く**：「将と軍師は5体に数えない（近接5のうち1体が将なら not-eligible）」「4体しか生きていなければ not-enough-alive」「2回目は used」「天使：相手がいなければ no-target で、あとでまた使える」「天使：最後に倒れた鬼がよみがえる」と、4つの効果それぞれ
- [ ] **Step 2〜5:** 失敗の確認 → 実装 → PASS の確認 → コミット `feat: role ultimates`

### Task 10: 鏡写しの公平さ（新しいルールすべて）と再生

**Files:**
- Modify: `test/battle.test.js`（ファズテストを広げる）, `src/sim/battle.js`（`runBattle` が `ultimate` の指示を通すこと）
- Test: `test/battle.test.js`

- [ ] **Step 1: 失敗しうるテストを書く**：
  - 乱数の種から軍を作る。薬（毒・火薬は1体まで）・計略（作れるものから最大3つ）・陣形・将・軍師もすべて乱数で選ぶ
  - 移動・計略・必殺技の指示も乱数で決め、点対称にして両軍に渡す
  - 5つの戦場すべてで、毎刻み、青の slot k が赤の slot k のちょうど (20−x, 40−y) にいて、hp・alive・効果の数が同じこと。結果が引き分けであること
  - 種は30個以上
  - 色の入れ替え：A（赤）対 B（青）と、B（赤）対 A（青）で、勝者が入れ替わること（reason と ticks は同じ）
- [ ] **Step 2:** 走らせる。崩れたら、最初に崩れた刻みとフェーズを特定し、その非対称な処理を直す（直したファイルをレポートに書く）
- [ ] **Step 3:** `npm test` がすべて PASS
- [ ] **Step 4:** コミット `test: mirror fairness across all new rules`

### Task 11: バランスの測り直し

**Files:**
- Modify: `tools/balance.js`, `src/sim/constants.js`, `docs/balance-notes.md`

- [ ] **Step 1:** `armyFor` に薬（全員 `heal`）を足す。測る型（variant）に「将が先頭で、陣頭指揮が発動する魚鱗」を加えた4〜5型にする
- [ ] **Step 2:** heigen と tanimichi で、step 2 の表を出す
- [ ] **Step 3:** `constants.js` の数値だけで調整する（最大3ラウンド）。目標は「全型まとめで勝率80%以上の編成がない」「将を先頭に置いたときの勝率が30%以上に上がる」。届かなければ正直に記録する
- [ ] **Step 4:** `docs/balance-notes.md` に「計画2」の節を足して記録する
- [ ] **Step 5:** コミット `tune: rebalance with plan-2 rules`

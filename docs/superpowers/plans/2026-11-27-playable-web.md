# 鬼の集団戦略ゲーム：遊べるWeb版 実装計画（計画3：モデル・戦闘画面・作戦画面・ステージ・共有リンク）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 計画1・2の戦闘シミュレーションを使って、スマホの縦画面ブラウザで最後まで遊べるゲームにする。流れは、タイトル → ステージを選ぶ → 作戦を立てる → 3Dの戦闘（場所の指示・計略・必殺技）→ 結果（将の正体を明かす・共有）。友達に作戦リンクを送る対戦（B方式）も入れる。

**Architecture:** Vite＋Three.js で、1つの静的サイトとして作る（`web/`）。シミュレーション（`src/sim`）は手を加えずにそのまま import する。表示は、毎刻みのシミュレーションの状態を読んで描くだけにする。描くときは、前の刻みと今の刻みのあいだを補間する。画面ごとにファイルを分け、DOM で作った UI を 3D の上に重ねる。

**Tech Stack:** Node 22、Vite、three（npm）、`@gltf-transform`・`meshoptimizer`・`sharp`（モデルの軽量化。開発時だけ使う）、`puppeteer-core` と `/usr/bin/google-chrome`（画面の確認用）、`node:test`

**Spec:** `docs/superpowers/specs/2026-11-27-oni-senryaku-design.md`（10章の画面、9章のモード、11章の作り方、13章）

## Global Constraints

- スマホの縦画面（基準は 390×844）。戦場は斜め上から見下ろし、**自分の砦が下**に来る。自分が青のときは戦場を180°回して表示し、タップした位置は (20−x, 40−y) に変換してからシミュレーションに渡す
- 相手の将は、試合が終わるまで見分けられないようにする：相手の鬼に将の印をつけない、相手の将ボーナスを表示しない、相手が受けたダメージの数字を出さない、相手の落とし穴を表示しない
- 自軍の陣形ボーナスと将ボーナスは、名前を表示してよい
- 鬼の見た目：赤チームは赤のモデル、青チームは青のモデル（近接＝金棒・こん棒、バランス＝剣と盾、遠距離＝弓、ヒーラー＝薬瓶）。ヒーラーの瓶の色で薬がわかるようにする（回復は元の色、毒は緑、火薬は黒っぽく）
- 骨は最低限で、ふにゃふにゃした揺れを残す。攻撃の動き（振る・射る・撒く・投げる）ははっきり見せる。遠距離は矢を飛ばさず、光の筋と着弾のエフェクトでしっかり見せる
- 敵を倒した鬼は、`unit.scale` に合わせて大きく描く
- UI の文字はすべて日本語
- ブラウザの保存（localStorage）は、try/catch で囲んで「あれば使う」程度にとどめる
- 完成品は `web/dist` に静的ファイルとして出す。モデルは合計 6MB 以下、1体 1MB 以下

## Review Focus

1. **青側で遊ぶ人**：表示が180°回っていて、タップした場所に鬼が向かう（Task 6 のテスト）
2. **相手の将がばれない**：戦闘中の DOM と3Dに、相手の `isGeneral`・`bonuses`・ダメージの数字が出ない（Task 5・6 のテスト）
3. **壊れた共有リンク**：開いてもアプリが落ちず、「リンクが壊れています」と出してタイトルに戻る（Task 9）
4. **画面の縦横や大きさが変わる**：表示が崩れず、タップの位置もずれない（Task 6）
5. **モデルの読みこみが遅い・失敗する**：読みこみ中の表示が出る。失敗したら色つきの簡単な形で代わりに描いて、遊び続けられる（Task 4）

---

## ファイル構成

```
web/index.html
web/vite.config.js            root: web, base: './'（どこに置いても動くように）
web/public/models/<team>-<role>.glb   軽量化したモデル8体
web/src/main.js               画面の切り替え
web/src/state.js              画面をまたいで持つデータ（選んだステージ、作った軍、共有リンクの中身）
web/src/screens/title.js
web/src/screens/stageSelect.js
web/src/screens/strategy.js   作戦画面
web/src/screens/battle.js     戦闘画面（3Dと操作）
web/src/screens/result.js
web/src/render/scene.js       Three.js の場面・カメラ・地形・砦
web/src/render/units.js       鬼の表示・補間・大きさ・倒れたとき
web/src/render/rig.js         実行時に骨を作る・動きをつける
web/src/render/rigConfig.js   モデルごとの骨の位置
web/src/render/effects.js     攻撃・ゾーン・計略・必殺技のエフェクト
web/src/game/coords.js        画面の座標とシミュレーションの座標の変換（青側の反転を含む）
web/src/game/stages.js        5つのステージ（敵の軍と、敵の指示の台本）
web/src/game/cpu.js           敵の指示の台本を刻みごとに出す
web/src/game/share.js         作戦リンクの作成と読みこみ
web/src/game/text.js          エラーコードや名前の日本語表示
web/src/ui/*.css
tools/build-assets.mjs        モデルの軽量化
test/web/*.test.js            画面に依存しない部分のテスト（node:test）
tools/screenshot.mjs          puppeteer-core で各画面を撮る
```

`package.json` には `dev`、`build`（`vite build web`）、`assets`、`shots` を足す。

---

### Task 1: モデルの軽量化

**Files:** Create `tools/build-assets.mjs`, `web/public/models/*.glb`（8体）
- 元のモデルは `/mnt/user-data/uploads/Meshy_AI_*.glb`。名前と出力先の対応：Cheerful_Little_Oni → `red-melee`、Cheerful_Oni_Warrior → `red-balance`、Cupid_Oni → `red-ranged`、Oni_Healer → `red-healer`、Little_Blue_Oni → `blue-melee`、Cloudhorn_Guardian → `blue-balance`、Cheerful_Oni_Archer → `blue-ranged`、Potion_Sprite → `blue-healer`
- 処理：mesh と node の `extras` を空にする（ここが約4MB ある）→ `dedup` → `weld` → `simplify`（meshopt、ratio 0.012、error 0.002）→ テクスチャを 512px の webp（品質85）に → `prune`
- 検証：8体とも 1MB 以下、合計 6MB 以下、頂点数は 8,000〜20,000。`node tools/build-assets.mjs` の出力に、各モデルの頂点数とサイズを出す
- [ ] 実装 → 実行 → 数値を確認 → コミット `feat: lightweight oni models`

### Task 2: Vite の土台・画面の切り替え・座標の変換

**Files:** Create `web/index.html`, `web/vite.config.js`, `web/src/main.js`, `web/src/state.js`, `web/src/game/coords.js`, `web/src/game/text.js`, `web/src/ui/base.css`, `test/web/coords.test.js`。Modify `package.json`
**Interfaces:**
- `showScreen(name, params)`：`title | stageSelect | strategy | battle | result` を切り替える。それぞれの画面は `mount(root, params) -> unmount()` を持つ
- `coords.js`：
  - `toSim(team, x, y)`：表示の座標（自分の砦が下、x は 0〜20、y は 0〜40）→ シミュレーションの座標。赤ならそのまま、青なら (20−x, 40−y)
  - `fromSim(team, x, y)`：その逆
  - `snapOrder(x, y)`：`snapPoint` と同じ格子にそろえる
- `text.js`：`validateArmy` のエラーコードすべてに日本語の文を返す `armyErrorText(code)`。役職名・薬名・計略名・ボーナス名・必殺技名も、シミュレーションの表から引く
- テスト：「青の toSim/fromSim は往復で元に戻る」「エラーコードはすべて日本語に変換される（`army.js` に出てくるコードを全部確かめる）」
- [ ] テスト → 実装 → `npm run build` が通る → コミット `feat: web app skeleton`

### Task 3: 戦場の3D表示（地形・砦・カメラ）

**Files:** Create `web/src/render/scene.js`
**Interfaces:** `createScene(canvas, { mapId, viewTeam }) -> { scene, camera, renderer, resize(), pick(clientX, clientY) -> {x, y} | null /* 表示の座標 */, dispose() }`
- 戦場は 20×40。地面は淡い緑の平面。壁は岩の箱、高台は1.2m 高い台、森は木（円錐と円柱をインスタンス描画で数十本）、川は半透明の青い平面。砦は木の柵と門の簡単な形で、チームの色の旗を立てる
- カメラ：縦画面で、自分の砦が手前の下、敵の砦が奥の上に来る斜め見下ろし。戦場全体が見える距離にする。`viewTeam` が青なら、場面全体を180°回す（または同じ効果になるようにカメラを置く）
- `pick` は地面との交点を、表示の座標で返す
- [ ] 実装 → `tools/screenshot.mjs` で5つの戦場を撮って確認 → コミット `feat: battlefield scene`

### Task 4: 鬼の表示と動き（実行時の骨入れ）

**Files:** Create `web/src/render/units.js`, `web/src/render/rig.js`, `web/src/render/rigConfig.js`
**Interfaces:**
- `loadOniModels() -> Promise<Map<'red-melee'|..., GLTF>>`：失敗したモデルは、役職の形を表す色つきの簡単な代わり（カプセル＋武器の棒）にする
- `createUnitViews(scene, models, battle, viewTeam) -> { update(prevSnapshot, currSnapshot, alpha, events), dispose() }`
- `rig.js`：読みこんだメッシュから `SkinnedMesh` を作る。骨は 根・胴・頭・右腕（武器側）・左腕 の5本。重みは、頂点の位置から `rigConfig` の骨の位置への距離で決め、なめらかに混ぜる。武器が手と一体になっているので、武器側の腕の範囲は武器まで含むように広くとる
- `rigConfig.js`：モデルごとの骨の位置（モデルの座標で、高さは約 −0.95〜0.95）と武器側。武器は、近接・バランス・ヒーラーが x<0 側、弓（Cupid と Archer）が x>0 側
- 動き（すべてプログラムで作る）：
  - 待機：ゆらゆら揺れる（上下と左右、ふにゃっと）
  - 移動：ぴょこぴょこ跳ねる
  - 攻撃：近接は振りかぶって振り下ろす、バランスは突く・盾を構える、弓は引いて放つ、ヒーラーは瓶を振って撒く
  - 被弾：ぷるっと縮む
  - 倒れる：ころんと転がって薄くなり、消える
  - 必殺技・計略の実行中：その場で回る、跳ねる
  - 攻撃の動きは、シミュレーションの `attack` イベントの刻みに合わせて始める
- 位置は前の刻みと今の刻みのあいだを補間する。向きは移動の方向か、攻撃した相手の方向に向ける。大きさは `unit.scale`
- ヒーラーの瓶の色は、薬の種類で変える（瓶の範囲の頂点色かマテリアルを差し替える）
- 自軍の将には小さな冠、軍師には扇の印を頭上につける。**相手の鬼には何もつけない**
- 自軍だけ、頭上に小さな体力バーを出す。相手は試合が終わるまで出さない
- [ ] 実装 → 8体を横に並べて、待機・移動・攻撃の3コマずつ撮って確認（`tools/screenshot.mjs --rig`）→ コミット `feat: oni views with runtime rig and procedural motion`

### Task 5: エフェクト

**Files:** Create `web/src/render/effects.js`
**Interfaces:** `createEffects(scene, viewTeam) -> { onEvents(events, battle), update(dt), dispose() }`
- 弓：光の筋（細く長い光る板が相手まで伸びる）と着弾の光の輪。キューピッドは桃色、青の弓は水色
- 近接・バランス：当たったところに白い斬撃の弧と小さな星
- 薬：回復は緑の柔らかい光の円、毒は紫の泡、火薬は橙の爆発と煙
- ゾーン（`battle.zones`）：回復・炎・毒・煙を、地面の円と粒子で描く。消えたら消す
- 地面に置くもの（`battle.objects`）：柵は木の柵、偽の旗は相手の色の旗。落とし穴は**自軍のものだけ**、うっすら描く
- 計略：発動したときに画面の上に名前の帯を出す（「火計！」など）。それぞれに見た目を用意する：落石は岩が降る、水攻めは波、奇襲は土煙、鬨の声は全員の上に光、など
- 必殺技：画面全体を一瞬光らせ、名前を大きく出す
- 将の名前つきボーナスは、自軍だけ、発動した瞬間に将の頭上に小さく名前を出す
- 相手が受けたダメージの数字は出さない。自軍のダメージの数字も、出すなら小さく
- [ ] 実装 → 主なエフェクトを撮って確認 → コミット `feat: battle effects`

### Task 6: 戦闘画面（進行と操作）

**Files:** Create `web/src/screens/battle.js`, `web/src/ui/battle.css`, `test/web/battleLoop.test.js`
**Interfaces:**
- `createBattleLoop({ setup, myTeam, cpu }) -> { step(): void, battle, recordedOrders, pushOrder(order) }`：シミュレーションを1刻み進める。自分の指示（`pushOrder` で受けたもの）と、CPU の指示（`cpu.ordersAt(tick)`）を `stepBattle` に渡す。受け付けられた自分の指示は、`recordedOrders` に `tick` 付きで記録する
- 画面：
  - 上：残り時間、両軍の残り人数、自軍の砦の体力、相手の砦の体力
  - 下：移動指示の待ち時間のゲージ、計略ボタン（使えるものだけ明るく。押してから場所をタップ）、必殺技ボタン（条件を満たすときだけ光る）、速さの切り替え（×1・×2）、一時停止
  - 戦場をタップすると移動指示。タップした場所に印を出す
- 進め方：1秒に20刻みの固定刻み（`requestAnimationFrame` で時間をためて進め、そのあいだを補間して描く）
- 決着がついたら、結果の画面に `{ result, battle, recordedOrders }` を渡す
- テスト（画面なし）：「青で遊ぶとき、画面の (x, y) をタップすると、シミュレーションには (20−x, 40−y) の移動指示が入る」「受け付けられた指示だけが記録される」「同じ setup・同じ記録を再生すると同じ結果になる」
- [ ] テスト → 実装 → `tools/screenshot.mjs` で戦闘中を撮る → コミット `feat: battle screen and controls`

### Task 7: 作戦画面

**Files:** Create `web/src/screens/strategy.js`, `web/src/ui/strategy.css`, `test/web/strategyModel.test.js`, `web/src/game/strategyModel.js`
**Interfaces:**
- `strategyModel.js`（画面に依存しない、作戦の中身の操作）：
  - `newArmy()`：近接3・バランス3・遠距離2・ヒーラー2、魚鱗、将はバランス、軍師なし
  - `setRole(army, slot, role)`、`setPotion(army, slot, potion)`、`moveSlot(army, slot, dx, dy)`（配置エリアの中に収め、1/256 格子にそろえる）、`applyPreset(army, presetId)`、`setGeneral`、`setStrategist`、`toggleSchemeSlot(army, schemeId, slot)`、`availableSchemes(army)`（いまの編成で組める計略）、`summary(army) -> { errors: string[]（日本語）, formationBonuses, ultimate }`
- 画面：
  - 上半分：配置エリア（自軍から見た向き）に10体を丸い駒で置く。指で動かせる。駒には役職のアイコン、薬の色、将の冠、軍師の扇をつける
  - 名前つき陣形のボタン（8つ）と、陣形の名前の入力（12文字まで）
  - 駒をタップすると、役職・薬・将にする・軍師にする、を選べる
  - 成立した陣形ボーナスの名前を光らせて並べ、必殺技が使えるならその名前を出す
  - 計略の一覧：組めるものだけ選べる。選ぶと、割り振る鬼を駒のタップで選ぶ
  - エラーがあれば日本語で出し、「出陣」ボタンを押せないようにする
- テスト：「newArmy は validateArmy を通る」「毒の薬師を2体にするとエラーになる」「applyPreset のあと陣形ボーナスに型どおりの陣形が出る」「近接5体（将・軍師を除く）でバーサーカーが出る」「moveSlot は配置エリアの外に出さない」
- [ ] テスト → 実装 → 撮って確認 → コミット `feat: strategy screen`

### Task 8: ステージと CPU

**Files:** Create `web/src/game/stages.js`, `web/src/game/cpu.js`, `web/src/screens/stageSelect.js`, `web/src/screens/title.js`, `test/web/stages.test.js`
**Interfaces:**
- `STAGES`：5つ。それぞれ `{ id, name, mapId, story, enemy: Army, enemyTeam: 'blue', script: Order[] }`
  - 1 平原「はじめての合戦」：素直な編成、計略なし
  - 2 谷道「一本道の攻防」：盾の多い編成、逆茂木を使う
  - 3 高台「見下ろす弓」：弓の多い編成、地の利
  - 4 森「森にひそむもの」：伏兵・潜伏・火計
  - 5 川「水の陣」：水攻め・毒煙、必殺技あり
  - CPU は計略と必殺技も台本どおりに使う。台本の指示は、敵側（青）のシミュレーションの座標で書く
- `createCpu(script) -> { ordersAt(tick) }`
- ステージ選択：クリアの印を localStorage に保存する（try/catch）
- タイトル：ゲーム名（仮：「鬼合戦」）、「ひとりで遊ぶ」「作戦リンクで対戦」「遊び方」
- テスト：「5つのステージの敵軍はすべて validateArmy を通る」「台本の計略の番号と必殺技の役職は、その軍で使える」「CPU は刻みが一致した指示だけを返す」
- [ ] テスト → 実装 → コミット `feat: stages and cpu`

### Task 9: 結果画面と作戦リンク（対戦B方式）

**Files:** Create `web/src/game/share.js`, `web/src/screens/result.js`, `test/web/share.test.js`
**Interfaces:**
- `encodeChallenge({ army, mapId, orders, name }) -> string`：JSON を短くして base64url にする。URL は `<今のページ>#c=<文字列>`
- `decodeChallenge(str) -> { ok: true, challenge } | { ok: false, error }`：`validateArmy`・`MAPS`・指示の形（tick は 0〜3599 の整数、kind は既知のもの、座標は有限の数）を確かめる。壊れていても例外を投げない
- 送る側：ステージを1つクリアするか、「作戦リンクを作る」から、自分の軍で試しに1回戦う。そのとき記録された指示を、送る側の指示としてリンクに入れる（送る側は赤として記録する）
- 受け取る側：リンクを開くと「○○からの挑戦状」（戦場と名前だけ表示。相手の編成は見せない）→ 自分の作戦を立てる → 青として戦う。相手（赤）は、リンクの軍と記録された指示を CPU として再生する
- 結果画面：勝ち・負け・引き分けと理由（将を討った・砦を壊した・時間切れ）。両軍の将の正体を明かす（将にスポットライトを当てる）。相手の陣形の名前も明かす。「Xで共有」ボタンは `https://twitter.com/intent/tweet?text=...&url=...` を開く。文面の例：「鬼合戦で○○の軍に勝った！ 将は〇〇だった #鬼合戦」。「もう一度」「作戦を変える」「タイトルへ」のボタンも置く
- テスト：「encode して decode すると元に戻る」「1文字壊したリンク・空・巨大な文字列は ok:false になり、例外を投げない」「tick が範囲外の指示は弾く」
- [ ] テスト → 実装 → コミット `feat: result screen and challenge links`

### Task 10: 仕上げと通しの確認

**Files:** Create `tools/screenshot.mjs`（もっと前に必要になったら先に作ってよい）、`web/src/screens/howto.js`。Modify 各画面
- 遊び方の画面：作戦（編成・陣形・将・軍師・計略・薬）→ 戦闘（タップで移動・計略・必殺技）を、図つきで短く説明する
- 通しの確認：`tools/screenshot.mjs` で、390×844 の縦画面で次を撮る
  - タイトル
  - ステージ選択
  - 作戦画面
  - 戦闘の始まり・中盤・計略・必殺技
  - 結果
  - 青側で受けた作戦リンク
  - 壊れたリンク
- 撮るときは、本物の Chrome でステージ1を最後まで自動で進め、コンソールにエラーがないことを確かめる。画面ごとの1秒あたりのコマ数の目安もレポートに書く
- `npm run build` で `web/dist` を作る。モデルの合計サイズを確かめる
- [ ] 実装 → 撮って確認 → 見つけた崩れを直す → コミット `feat: polish and end-to-end check`

### Task 11: カード・図鑑・見つける楽しみ（設計書14章）

**Files:** Create `web/src/game/discovery.js`, `web/src/ui/cards.js`, `web/src/ui/cardArt.js`, `web/src/screens/zukan.js`, `test/web/discovery.test.js`。Modify 作戦画面・戦闘画面・結果画面・タイトル
- `discovery.js`（DOM なし）：
  - `CARD_CATALOG`：全カード `{ kind: 'scheme'|'generalBonus'|'formationBonus'|'ultimate'|'formation', id, name, text, condition, hint, basic: boolean }`。`hint` は裏向きのときに見せる、なぞなぞ風に少しぼかした日本語のヒント（隠れたカードには必ずつける）。基本は14章のとおり
  - `loadDiscovered() / saveDiscovered()`：localStorage（try/catch。失敗したらその場だけの記憶）
  - `isKnown(kind, id)`、`discover(kind, id) -> boolean（新しく見つけたら true）`、`unlockedSchemes()`
  - `discoveriesFromTick({ events, battle, myTeam, formationBonusesActive })`：自軍の将ボーナスの初発動・自軍の陣形ボーナスの初成立・敵の計略の発動（名前だけのイベントも含む）・自軍の必殺技、から新しい発見のリストを返す
  - `discoveriesFromStageClear(stage)`：そのステージの敵の計略
- 作戦画面：計略は見つけたものだけ選べる。見つけていない計略は裏向きのカードで、押せない。陣形ボーナスと将ボーナスは、見つけたものだけ名前を出し、見つけていないものは出さない（効果は出る）
- 戦闘中：初めて見つけたら「新発見！」のポップな演出（カードがくるっと表になる）。結果画面に、その試合で見つけたカードを並べる
- カードの絵：`cardArt.js` にカードごとの小さな SVG を作る（炎・岩・背中合わせの2体・盾の列・薬瓶・旗・波・煙・穴・柵、など）。かわいい丸い形、カードの種類ごとに枠の色を変える
- 図鑑：タイトルから入れる。種類ごとのタブ、見つけた枚数／全部。裏向きのカードは「？？？」とヒントを見せる（作戦画面の裏向きの計略カードも同じ）
- テスト：「基本のカードは最初から見える」「隠れた計略は作戦画面で選べない」「自軍の将ボーナスの初発動で見つかる、2回目は新発見にならない」「敵の計略を見たら覚える」「ステージをクリアすると、そのステージの敵の計略を覚える」「保存できなくても例外を出さない」
- [ ] テスト → 実装 → 撮って確認 → コミット `feat: cards, zukan and discovery`

### Task 12: ポップな文字

- 必殺技・計略・新発見の文字を、ポップな字（Google Fonts の丸く太い日本語フォント。例：Dela Gothic One や M PLUS Rounded 1c の太字。fonts.googleapis.com から読む。読めないときの代わりの字も指定する）、色の縁取り、はずむ動きにする。タイトルロゴやボタンも同じ雰囲気にそろえる
- [ ] 実装 → 撮って確認 → コミット `feat: pop lettering`

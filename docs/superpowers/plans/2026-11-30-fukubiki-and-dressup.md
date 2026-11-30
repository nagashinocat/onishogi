# 鬼将鬼：縁日の福引・名札・着せかえ 実装計画（計画10）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 勝って小判を集め、ガラガラの福引で見た目だけの景品を当て、自分の10体に名前と着せかえをつけて愛着を持てるようにする。
**Architecture:** データと決まり（景品の一覧・保存・福引）は DOM なしの `web/src/game` に置いてテストで固める。3D の見た目は見本（`docs/design/dressup/dressup.spike.js` v2/v4）を本物にした `web/src/render/dressup.js` 1か所にまとめ、戦場・作戦画面の着せかえ・福引の当たり画面・図鑑の3D小窓が同じ関数を使う。名前と着せかえは端末の中だけで、軍（Army）にも作戦コードにも入れない。
**Tech Stack:** Three.js 0.187・Vite・node:test。
**Spec:** docs/superpowers/specs/2026-11-27-oni-senryaku-design.md 21章（＋13〜20章の決まり）。

## Global Constraints

- **強さは一切変わらない**：景品・名前は src/sim を読まない・書かない。src/sim のファイルは変えない
- **名前と着せかえは自分の画面だけ**：作戦コード・挑戦状・Army オブジェクトに入れない。相手の鬼はいつもの見た目で、名前は「近接の鬼」などの役職名
- 盾の紋の塗りかえはしない（本人が良くないと言った）。盾はもとの紋（赤＝巴、青＝雲）のまま
- 保存は localStorage（try/catch。使えない・壊れている JSON でも遊べる。使えないときはその起動のあいだだけ覚える。clears.js と同じ作り）
- 名前は6文字まで（`Array.from` で数える。絵文字1つ＝1文字）。表示は必ず textContent／キャンバスの fillText（innerHTML に入れない）
- 名札は体力バー・提灯ざおと重ならない高さ。戦闘中は小さく、近くの名札と重ならないようずらす。設定で消せる
- スマホ 390×844 と 375×667 で崩れない。押せる所は 44px 以上。和の祭り風デザイン（web/src/ui/festival.css の変数とクラス）を使う
- ゲーム内の文は日本語・かわいい口調
- 公開先は claude.ai のアーティファクト（配る総量はなるべく小さく。新しい画像は webp）
- 福引の乱数は見た目の乱数なので Math.random でよい。ただし関数は `rng` を引数で受け取り、テストでは決まった値を渡す

## 数値（Claude の案。21章「数は Claude の案で、バランスで調整」）

| 項目 | 値 |
|---|---|
| はじめての福引のおまけ | 60 小判（初回に1度だけ） |
| ステージで勝つ | 20（初クリアならさらに +40） |
| 相手の将を自軍が討ち取って勝つ | +10 |
| 負け・引き分け | 5 |
| 挑戦状・試し合戦で勝つ／負け・引き分け | 20 ／ 5 |
| 福引1回 | 30 小判 |
| 玉の出やすさ | 白 62・青 27・赤 9・金 2（％） |
| 天井 | 白・青が10回続いたら、次は必ず赤以上（赤 80・金 20） |
| かけら | 持っている景品が出たら1個。10個で好きな景品1つと交換 |
| 全部持っているとき | 玉は回せて、出たものはかけらになる |

## 景品の一覧（33個。`PRIZES` の id・名前・玉の色）

| 置き場所 slot | id（玉の色） |
|---|---|
| hair 髪の色 | hair-pink 桃色（青）・hair-silver 銀（赤）・hair-green 若葉（青）・hair-purple 藤（赤）・hair-gold 金（金） |
| pole 提灯ざお | pole-red-oni 赤い鬼紋（白）・pole-white-sakura 白い桜紋（白）・pole-pink-sakura 桜色（青）・pole-gold-oni 金の鬼紋（赤） |
| top 頭の飾り | top-flower 大輪の花（青）・top-ribbon リボン（青）・top-kasa 笠（赤）・top-gold-flower 金の大輪（金） |
| tag 名札 | tag-urushi 赤うるし（白）・tag-sakura 桜（青）・tag-gold 金箔（赤）　※木の名札ははじめから持っている（景品ではない） |
| hachimaki はちまき | hachi-hinomaru 日の丸（白）・hachi-red 赤（白）・hachi-purple 紫（青） |
| happi 法被 | happi-blue 青・祭（白）・happi-red 赤・祭（青）・happi-purple 紫・鬼（赤）・happi-gold 金・祭（金） |
| mask お面 | mask-fox 狐（青）・mask-hyottoko ひょっとこ（青）・mask-gold-fox 金の狐（金） |
| horn 角飾り | horn-kouhaku 紅白の輪（白）・horn-bell 鈴（青）・horn-sakura 桜（青） |
| hip 腰提灯 | hip-oni 鬼紋（白）・hip-sakura 桜紋（白） |
| weapon 武器の見た目 | weapon-gold 金の武器（赤）・weapon-plum 金に梅の紋（金） |

戦場で見えるのは hair・pole・top・tag（README の「戦場の距離での見え方」）。ほかは近くの絵で楽しむ物。

## Review Focus

1. **localStorage が使えない・壊れた JSON・古い形**：福引・名前・着せかえが例外で止まらず、空の状態から遊べる（Task 1 のテスト）
2. **作戦コードに名前・着せかえが混ざらない**：名前と着せかえを設定したあとでも `encodeChallenge` の出力が設定前と同じ（Task 1 のテスト）
3. **薬師の薬の色の材質と髪の色**：薬師は `tpl.potionMaterials[potion]` に材質を差しかえる。髪の色はその差しかえた材質の上でも効き、瓶の色を壊さない（Task 3 のテスト）
4. **戦闘を何回くり返しても GPU が増えない**：着せかえで作った形・材質・テクスチャを戦闘の終わりにすべて捨てる（Task 3 のテスト＋ releaseGpu の流れ）
5. **長い名前・絵文字・`<b>` のような名前**：6文字で切れて、画面にタグとして入らない（Task 1・5 のテスト）

---

### Task 1: 景品の一覧・保存・福引の決まり（DOM なし）

**Files:**
- Create: `web/src/game/wardrobe.js`（景品の一覧と保存）、`web/src/game/fukubiki.js`（福引と小判）
- Test: `test/web/wardrobe.test.js`、`test/web/fukubiki.test.js`

**Interfaces（後のタスクはこの名前を使う）:**
- `SLOTS`：`['hair','pole','top','tag','hachimaki','happi','mask','horn','hip','weapon']`
- `SLOT_NAMES`：slot → 日本語（上の表）
- `PRIZES`：`[{ id, slot, name, rarity: 'white'|'blue'|'red'|'gold', look }]`（33個、上の表のとおり。`look` は Task 3 の描き方に渡す値：色の16進数・紋 `'oni'|'sakura'|'祭'|'鬼'` など）
- `prizeOf(id) -> prize|null`
- `NAME_MAX = 6`、`cleanName(s) -> string`（前後の空白を取り、改行・制御文字を消し、`Array.from` で6文字まで）
- 保存の形（キー `'oni-shogi.wardrobe'`）：`{ v: 1, koban, gift: bool, owned: [id], shards, pity, names: [10 個の文字列], looks: [10 個の { slot: id }], tagsOn: bool }`
- `loadWardrobe(storage?) -> state`（壊れていたら初期値。足りない欄は初期値で埋める）、`saveWardrobe(state, storage?)`
- 純粋な操作（元を変えず新しい state を返す）：`setName(st, slot, name)`、`setLook(st, slot, part, id|null)`（持っていない景品は付けられない＝変えずに返す）、`setTagsOn(st, on)`
- `nameOf(st, slotIndex, role) -> string`（名前がなければ `'近接の鬼'` など。text.js の roleName を使う）
- fukubiki.js：`PULL_COST = 30`、`FIRST_GIFT = 60`、`RARITY_WEIGHTS`、`PITY_AFTER = 10`、`SHARDS_PER_EXCHANGE = 10`
  - `pull(st, rng) -> { st, ball: rarity, prize, duplicate: bool, pity: bool } | { st, error: 'koban' }`
  - `exchange(st, prizeId) -> st | null`（かけら不足・持っている・ない id なら null）
  - `kobanFor({ mode: 'stage'|'challenge'|'sender', outcome, firstClear, tookGeneral }) -> number`
  - `claimGift(st) -> { st, amount }`（2回目からは amount 0）

- [ ] **Step 1: 失敗するテストを書く**（どれも `createMemoryStorage()` を使う。clears.js のものを使ってよい）
  - 景品は33個、id は重ならない、色ごとの数が表のとおり、slot はすべて `SLOTS` の中
  - `loadWardrobe` に `null`・`'{'`・`'[]'`・`{ v:1, koban:'x' }` を入れても例外なく初期値（koban 0、names は空文字10個、looks は空10個、tagsOn true）
  - `getItem`／`setItem` が例外を投げる保存先でも load・save が止まらない
  - `cleanName('ごん太ごん太ごん太')` → 6文字、`cleanName('🐱🐱🐱🐱🐱🐱🐱')` → 6個、`cleanName(' a\nb ')` → `'ab'`
  - `setLook` で持っていない景品は付かない。持っていれば付く。`null` で外せる
  - `pull`：小判不足は `error:'koban'` で state そのまま。rng が 0（いちばん小さい）なら白、0.999 なら金（重みの順は 白→青→赤→金）
  - 天井：白・青を10回引いたあとの11回目は rng が 0 でも赤以上。赤以上が出たら pity は 0 に戻る
  - 同じ景品が出たら `duplicate:true` でかけら +1、owned は増えない
  - `exchange`：かけら10で交換でき、10減る。9なら null
  - `kobanFor`：表のとおり（stage 勝ち初クリア将あり＝70、stage 負け＝5、challenge 勝ち＝20、challenge で tookGeneral は足さない）
  - `claimGift` は1回目だけ60
  - **Review Focus 2**：`encodeChallenge`（share.js）にある軍を入れた出力を、名前・着せかえを保存したあとにもう一度作っても同じ文字列
- [ ] **Step 2: テストを走らせて失敗を見る** — `npm test -- test/web/wardrobe.test.js test/web/fukubiki.test.js`（node --test に渡す。だめなら `node --test test/web/wardrobe.test.js test/web/fukubiki.test.js`）
- [ ] **Step 3: wardrobe.js・fukubiki.js を書く**。localStorage の扱いは clears.js と同じ（defaultStorage・try/catch・使えないときは起動のあいだのメモリ）
- [ ] **Step 4: テストが通る、`npm test` 全部が通る**
- [ ] **Step 5: コミット** `feat: prize catalog, wardrobe store and fukubiki rules`

### Task 2: 小判をもらう・結果画面で名前で活躍を言う

**Files:**
- Modify: `web/src/screens/result.js`、`web/src/game/text.js`（文を足すなら）
- Create: `web/src/game/heroes.js`（結果から「だれが何をしたか」を出す。DOM なし）
- Test: `test/web/heroes.test.js`

**Interfaces:**
- Consumes: Task 1 の `kobanFor`、`loadWardrobe`/`saveWardrobe`、`nameOf`
- `tookGeneral(battle, myTeam) -> bool`（相手の将の `kill` イベントの `from` が自軍の鬼）
- `heroLines(battle, myTeam, st) -> string[]`（最大3行。自軍の鬼の `slot` から名前。名前がない鬼は役職名）
  - 相手の将を討った鬼：「ごん太が将を討ち取った！」
  - いちばん多く倒した鬼（2体以上）：「ごん太が4体たおした！」
  - 自軍の将が生きのこって勝ったとき：「将のごん太が生きのこった！」
  - 名前が1つもないときは空の配列（いまの結果画面のまま）

- [ ] **Step 1: 失敗するテスト**：`battle.events` と `battle.units`（`id, team, slot, role, isGeneral, alive, kills`）を手で作る。将を討った鬼の行／名前なしなら役職名／名前が1つもないと空／計略で倒れた（`from: null`）将は「討ち取った」に入らない／相手の軍の鬼の名前は出ない（相手の slot が同じでも自軍の名前を使わない）
- [ ] **Step 2: 失敗を見る**
- [ ] **Step 3: heroes.js を書き、result.js に足す**：
  - 結果画面を開いたら1度だけ小判を足して保存（`mode` は stage／challenge／sender から。stage の初クリアは `markCleared` の前に `isCleared` で見る）。「小判 +70」を勝ち負けの文字の下に小判の絵（CSS の丸、金色）つきで出す
  - `heroLines` を「将の正体」の上に出す（textContent）
  - 「もう一度」で同じ結果画面に来たときは、その試合の分だけ足す（同じ結果画面を2回 mount しても二重に足さない：`params.result` ごとに1回。params に `kobanGiven` の印を持たせる）
- [ ] **Step 4: テストが通る、`npm test` 全部、撮影**：docs/screens/koban-result-win.png（390×844）
- [ ] **Step 5: コミット** `feat: koban rewards and named heroes on the result screen`

### Task 3: 着せかえの3D（見本を本物にする）

**Files:**
- Create: `web/src/render/dressup.js`
- Modify: `web/src/render/units.js`（createUnitViews に着せかえと名札をつなぐ）
- Test: `test/web/dressup.test.js`（three.js は node で動く：既存の units.test.js・releaseGpu.test.js のやり方にならう）
- 参照（コピー元）：`docs/design/dressup/dressup.spike.js`（v2 の法被・はちまき・角の輪・お面のひも、v4 の提灯）、`docs/design/dressup/README.md`、画像 `b-lineup-dressed-800-v4.png`・`c1-hachimaki-happi-v2.png`・`c2-mask-horn-v2.png`・`lantern-closeup.png`・`d-battle-60-v4.png`

**Interfaces:**
- Consumes: Task 1 の `prizeOf`、`PRIZES[i].look`
- `dressFit(tpl) -> fit`（テンプレートごとに1回。角・髪・帯・背中・胴の頂点から置き場所を読む。見本の fitOf・lanternFit。結果は tpl にキャッシュ）
- `applyDress(inst, tpl, looks, opts?) -> { update(t), dispose() }`
  - `looks` は `{ hair?, pole?, top?, hachimaki?, happi?, mask?, horn?, hip?, weapon? }`（景品の id）
  - `update(t)` は毎フレーム：提灯をつるす向きに直して少し揺らす（見本の settleHangers）
  - `dispose()` は作った形・材質・テクスチャを全部捨て、差しかえた材質をもとに戻す
- `createNameTag(name, tagStyle) -> { sprite, dispose() }`（tagStyle：`null`＝木、`'tag-urushi'|'tag-sakura'|'tag-gold'`）
- units.js：`createUnitViews(target, models, battle, viewTeam, dress?)`、`dress = { looks: [10], names: [10], tagsOn }`。**自軍（viewTeam）の鬼だけ** `slot` 番目を使う。相手の鬼には何もしない。名札は名前があって tagsOn のときだけ
- 戻り値の dispose（いまある後片付け）で、全員の着せかえと名札も捨てる

決まり：
- 髪の色：見本の hairMaterial（髪の頂点の色に近いところだけ塗る、範囲をしぼって瓶の縄にうつさない）。薬師の薬の材質に差しかえたあとの材質にかける（Review Focus 3）
- 提灯ざお：見本 v4 の backPoleLantern。提灯の色を look から（赤・白・桜色・金）、紋は鬼・桜
- 頭の飾り：大輪の花（見本の flowerMesh を頭のてっぺんに大きく）、リボン・笠は新しく作る（粘土のつや消し roughness 0.9、金は 0.6）。体力バーより下、提灯ざおと当たらない位置
- はちまき・法被・角の輪・お面のひもは v2 の殻（頂点から作る）。腰提灯は v4
- 武器：見本の goldWeaponMaterial（＋梅は plumStuds）。盾の紋の塗りかえ（shieldPaintMaterial・shieldShell・shieldCrest）は移さない
- 材質はモデルと同じ MeshStandardMaterial（roughness 1・metalness 0 基準）
- 名札：木の札のスプライト（見本の nameTagTexture をもとに4種）。戦闘中は大きさ 1.0m くらい、体力バーの上、提灯ざおのある鬼はさらに上。毎フレーム、画面の上で近い名札（自軍だけ）が重なったら上下にずらす（`layoutTags(views, camera)`：重なり検出は画面座標の矩形。ずらしは前のフレームから滑らかに）
- 見本の `q`（URL の問い合わせ）や撮影用の関数は移さない

- [ ] **Step 1: 失敗するテスト**（見本の 8 モデルの代わりに、テストではフォールバックの形 `makeFallbackGeometry`／いまのテストが使う作り方で）
  - `applyDress` に全部の slot を入れても例外なし、`dispose()` のあと、作った geometry・material・texture の `dispose` がすべて呼ばれている（数を数える）
  - 薬師（毒の薬）で髪の色を付けたとき、`inst.mesh.material` は薬の材質をもとにした新しい材質で、`dispose()` のあとは薬の材質に戻る
  - `createUnitViews` に dress を渡すと、自軍の鬼にだけ着せかえ・名札が付き、相手の鬼には付かない（相手の slot が同じでも）
  - tagsOn false なら名札なし、名前が空なら名札なし
  - `layoutTags`：同じ場所の2つの名札は、ずらしたあと画面で重ならない
- [ ] **Step 2: 失敗を見る**
- [ ] **Step 3: dressup.js を書き、units.js につなぐ**。battle.js からの呼び出しで、ステージ・挑戦状・試し合戦のどれでも自分の着せかえを渡す（`loadWardrobe()` を戦闘の始まりに1回）
- [ ] **Step 4: テスト・`npm test` 全部・撮影**：戦場 390×844（heigen、赤軍10体みんな着せかえ＋名前）docs/screens/dress-battle.png と、その切りぬき2倍。見本 d-battle-60-v4.png と見くらべて、名札・提灯・体力バーが重ならないこと。フレームの重さを測って報告（着せかえなし／10体全部ありで、1フレームの描く時間を dev の battleView で）
- [ ] **Step 5: コミット** `feat: dress-up rendering and name tags in battle`

### Task 4: 鬼を大きく見せる小窓（作戦の着せかえ・福引の当たり・図鑑で使う）

**Files:**
- Create: `web/src/ui/oniStage.js`（3D の小窓）、`web/src/ui/dressup.css`
- Test: `test/web/oniStage.test.js`（DOM なしで決まる部分だけ：カメラの寄り方の計算など）

**Interfaces:**
- Consumes: Task 3 の `applyDress`、`createNameTag`、modelCache の `getOniModels`／`releaseOniModelsGpu`
- `mountOniStage(container, { key: 'red-melee' など, looks, name, tagStyle, potion?, turn?: bool }) -> { set({ key?, looks?, name?, tagStyle?, potion? }), dispose() }`
  - 縁日の夕方の地（タイトルの絵と同じ光：HemisphereLight 0xfff4ee/0xe8c0c8 1.35、Directional 0xffe6cc 1.9）、鬼1体を足もとから頭の飾りまで入るように寄せる。指で左右に回せる（turn）。待ちの動き（computePose）
  - 3D が使えない（WebGL がない）ときは役職の字の丸い駒（いまの作戦の駒と同じ見た目）を出して止まらない
  - 画面が隠れているときは描かない。dispose で renderer も含め全部捨てる（`releaseOniModelsGpu` の注意：同時に2つ開かない）

- [ ] **Step 1: 失敗するテスト**：`stageFraming(heightM, hasPole, hasTop, aspect) -> { dist, lookY }`：提灯ざお・頭の飾りがあると引く、縦長と横長で全身が入る
- [ ] **Step 2: 失敗を見る**
- [ ] **Step 3: oniStage.js・dressup.css を書く**。dev ページ `web/src/dev/oniStageView.js`（既存の dev ページのならい）で全部の景品を順に出せるようにする
- [ ] **Step 4: テスト・撮影**：景品10種を付けた鬼 docs/screens/dress-stage-*.png（赤・青 × 4役職から数枚）
- [ ] **Step 5: コミット** `feat: close-up oni stage for dress-up`

### Task 5: 作戦画面で名前と着せかえ

**Files:**
- Modify: `web/src/screens/strategy.js`、`web/src/ui/strategy.css`
- Create: `web/src/ui/dressSheet.js`（着せかえの下から出る画面）

**Interfaces:**
- Consumes: Task 1（`loadWardrobe`、`saveWardrobe`、`setName`、`setLook`、`cleanName`、`NAME_MAX`、`PRIZES`、`SLOTS`、`SLOT_NAMES`）、Task 4 の `mountOniStage`
- `openDressSheet(screen, { slotIndex, role, team, potion, onClose })`

決まり：
- 鬼をタップしたときの設定（いまの st-sheet）の上に「名前」の入力（6文字まで、`maxlength` は使わず `cleanName` で切る。空なら役職名を薄く表示）と「着せかえ」ボタン
- 駒の下に名前を小さく出す（名前があるときだけ、textContent）
- 着せかえの画面：上半分に `mountOniStage`、下に slot のタブ（10種。持っている数）と景品のボタン（持っていない物は「？」の玉で押せない）。「はずす」。付けると小窓がすぐ変わる。閉じると保存
- **相手を作る画面（挑戦状づくり以外の相手の軍）は出さない**：自分の軍を作るときだけ。挑戦状を受けて自分の軍を作るときは出す（自分の鬼なので）
- 名前・着せかえは `slot` 番号につく（役職を変えても名前と着せかえは残る。並べかえ moveSlot は slot 番号を変えないことを確かめる）

- [ ] **Step 1: 失敗するテスト**（strategyModel.test.js のならい）：`moveSlot`・`setRole`・`applyPreset` のあと、slot 番号は変わらない（名前の付く先が変わらない）
- [ ] **Step 2: 失敗を見る（もし通るなら、そのまま次へ。理由を報告に書く）**
- [ ] **Step 3: 書く**
- [ ] **Step 4: `npm test`・撮影**：名前の入力と駒の名前 docs/screens/dress-strategy.png、着せかえ画面 docs/screens/dress-sheet.png（390×844・375×667）。`<b>x</b>` という名前がそのまま字で出ること
- [ ] **Step 5: コミット** `feat: name and dress your oni on the strategy screen`

### Task 6: 福引の画面（ガラガラ）

**Files:**
- Create: `web/src/screens/fukubiki.js`、`web/src/ui/fukubiki.css`
- Modify: `web/src/screens/title.js`（メニューに「福引」。小判の数を小さく）、`web/src/main.js`（画面の登録）、`web/src/audio/sfx.js`（ガラガラ・玉の音・金の鐘：合成の音でよい）

**Interfaces:**
- Consumes: Task 1（`loadWardrobe`、`saveWardrobe`、`pull`、`exchange`、`claimGift`、`PULL_COST`、`PITY_AFTER`）、Task 4 の `mountOniStage`
- 画面名 `'fukubiki'`、params `{ onReady? }`

決まり：
- 屋台の絵（CSS と SVG、和の祭り風）：赤い布の屋台、八角形のガラガラ抽選機、受け皿、鐘
- 「回す」（小判30）：抽選機がガラガラ回り（約1.4秒）、玉がころんと受け皿に出る。玉の色で白・青・赤・金。金は鐘がカランカラン、紙ふぶき、光の筋（派手）
- 当たり：景品の名前と slot、`mountOniStage` で景品を付けた鬼を大きく（作戦の1体目の鬼の役職と、いまの着せかえに景品を足した姿）。「つけてみる」で自分の鬼を選んで付けられる（10体の小さな駒から選ぶ）
- 持っている景品なら「かけら +1（いま 7/10）」
- 天井のめやす「あと3回で赤以上」
- かけら10個で「交換」：持っていない景品の一覧から選ぶ
- はじめて開いたとき：「はじめてのおまけ 小判60」（claimGift）
- 小判が足りないときはボタンが薄く「小判が足りないよ（ステージで勝つともらえる）」
- 連打しても1回ずつ（回している間は押せない）。画面を離れても、引いた結果は保存ずみ

- [ ] **Step 1: 失敗するテスト**（`test/web/fukubikiFlow.test.js`）：画面の流れを DOM なしの小さな状態機械 `fukubikiStep(state, event)` に出してテスト（introFlow.js のならい）：idle →（回す・小判あり）spinning →（時間）reveal → idle、spinning 中の「回す」は無視、小判なしの「回す」は idle のまま `notice:'koban'`
- [ ] **Step 2: 失敗を見る**
- [ ] **Step 3: 書く**
- [ ] **Step 4: `npm test`・撮影**：docs/screens/fukubiki-idle.png・fukubiki-spin.png・fukubiki-gold.png・fukubiki-prize.png（390×844、375×667 で1枚）。dev から玉の色を決めて撮れるように params `{ forceBall? }`（dev・撮影用）
- [ ] **Step 5: コミット** `feat: fukubiki lottery stall`

### Task 7: 図鑑の「着せかえ」タブと名札の設定

**Files:**
- Modify: `web/src/screens/zukan.js`、`web/src/ui/menu.css`（または festival.css）、`web/src/game/howtoPages.js`（遊び方に1ページ：小判・福引・着せかえは見た目だけ・名前は自分の画面だけ）、`test/web/howto.test.js`（ページ数が変わるなら）

決まり：
- タブの最後に「着せかえ」（集めた数 / 33）。slot ごとに並べ、持っている景品は玉の色の枠と名前、持っていない景品は「？」（名前も出さない）
- 景品をタップ：`mountOniStage` で付けた姿を見る（いまの作戦の1体目の役職）
- タブの上に「名札を出す」の切りかえ（`setTagsOn`）と「福引へ」のボタン

- [ ] **Step 1: 失敗するテスト**：howto のページ数・見出しのテスト（いまのテストのならい）
- [ ] **Step 2: 失敗を見る**
- [ ] **Step 3: 書く**
- [ ] **Step 4: `npm test`・撮影**：docs/screens/zukan-dress.png、howto の新しいページ。e2e（`npm run e2e`）が通る
- [ ] **Step 5: コミット** `feat: dress-up collection in the zukan`

### Task 8: 通しの確かめ → 公開（コントローラ）

- [ ] `npm test`・`npm run e2e`・`npm run build`
- [ ] 配る総量の差を報告（新しい画像・JS の増えた量）
- [ ] 戦場のフレームの重さ（Task 3 の測り）を見て、重ければ「着せかえは自軍の10体だけ・腰提灯など見えない物は戦場で省く」を検討
- [ ] 公開（web/dist → /home/claude/oni-dist、.glb を除く、get_artifact → list_files → publish_files patch、古い assets を remove）
- [ ] 本人に画面写真と報告

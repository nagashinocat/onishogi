# 鬼合戦：BGM・効果音・開戦エフェクト・砦攻めの修正 実装計画（計画4）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** 本人の要望3つ（2026-11-28 朝）に応える。
1. BGM と効果音をつける
2. 戦闘の始めに、将ボーナスと陣形ボーナスのエフェクトを出す
3. 相手の砦まで行った鬼が何もしない不具合を直す

**Spec:** `docs/superpowers/specs/2026-11-27-oni-senryaku-design.md`

## Global Constraints
- 公開先（claude.ai の artifact）では外部からファイルを取ってこられない。音は**ファイルを使わず Web Audio でその場で作る**。音を鳴らし始めるのは、ユーザーが最初にタップしたあと
- 音を消す・BGM だけ消すボタンを置く。設定は localStorage に保存する（try/catch）
- 相手の将がわかる音や演出は出さない。自軍の将ボーナス・陣形ボーナスの開戦エフェクトは自軍だけ
- シミュレーションの変更は、決定性と赤青の鏡写しの公平さを保つ（鏡写しのファズテストが通ること）
- 音の雰囲気（Claude の判断）：和風ポップ。五音音階、太鼓、かわいい撥弦音（三味線や琴っぽい合成音）

## Review Focus
1. 砦に着いた鬼が、近接も遠距離もちゃんと砦を叩く（陣形のどこにいても）
2. 音が鳴らない環境（自動再生の制限・AudioContext が作れない）でもエラーにならない
3. 一時停止・画面を切り替えたときに音が止まる、鳴りっぱなしにならない
4. 開戦エフェクトに相手の情報が出ない

---

### Task 1: 砦攻めの修正（シミュレーション）
**Files:** `src/sim/battle.js`, `src/sim/constants.js`, `test/battle.test.js`
- 原因：狙う相手がいない戦う鬼は、`desiredPoint`（目標地点＋陣形のずれ）へ向かって止まる。陣形のずれは横に最大7m あるので、砦の射程（射程＋砦の半径1.5m）に入らない鬼が多い
- 直し方：戦う鬼（atk > 0）に狙う相手がいなくて、敵の砦がその鬼から `SIEGE_RADIUS`（10m。constants.js に置く）以内なら、目標を敵の砦の中心にする。止まる距離は `射程×rangeMul + FORT_RADIUS − 0.2`
- テスト：
  - 「砦の前に陣形で並んだ近接・バランス・遠距離が、全員いずれ砦を攻撃する（attack イベントの to が fort:<敵>）」
  - 「敵の鬼がいるときは、そちらを先に狙う」
  - 鏡写しのファズテストが通る
- コミット `fix: units besiege the enemy fort`

### Task 2: 音（BGM と効果音）
**Files:** Create `web/src/audio/engine.js`, `web/src/audio/music.js`, `web/src/audio/sfx.js`, `test/web/audio.test.js`。Modify 画面・render/effects.js・UI
- `engine.js`：AudioContext を最初のタップで作る（作れなければ何もしない）。BGM 用と効果音用の音量。`setMuted(all|bgm)`、localStorage に保存（try/catch）。画面が隠れたら（visibilitychange）止める
- `music.js`：先読みスケジューラで小節単位に鳴らす BGM。曲は4つ
  - タイトル：のんびり明るい
  - 作戦：考えごと用に静か
  - 戦闘：太鼓が効いた速め
  - 勝ち・負け：短いジングル
  - 五音音階（ヨナ抜き・都節）を使い、太鼓（ノイズ＋低い音）・撥弦（短いノコギリ波＋フィルター）・笛（サイン波＋ビブラート）で作る。一時停止中は戦闘 BGM を小さくする
- `sfx.js`：効果音の一覧
  - 近接の打撃
  - 盾で受ける
  - 弓の発射と着弾
  - 薬（回復・毒・爆発）
  - 計略の帯
  - 必殺技
  - 新発見
  - 鬼が倒れる
  - 砦が壊れる
  - 移動指示のタップ
  - ボタン
  - 勝ち・負け
  - 同じ音は短い間隔で鳴らしすぎない（1種類につき最大4同時、50ms 以内の重なりは間引く）
- つなぐ場所：戦闘のイベント（attack・kill・potion・scheme・ultimate・発見）、UI ボタン、画面の切り替え。**相手の隠れた計略は、名前だけのときは帯の音だけ**
- 画面右上に 🔊 ボタンを置く。押すと、音あり → BGM なし → 音なし、の順に切り替わる
- テスト（DOM なし）：AudioContext がない環境で、どの関数を呼んでも例外を出さない。同じ効果音を連打しても、同時に鳴るのは最大4つ。ミュートの保存と読みこみ
- コミット `feat: bgm and sound effects`

### Task 3: 開戦エフェクト（将ボーナス・陣形ボーナス）
**Files:** Modify `web/src/render/effects.js` または新しく `web/src/render/openingFx.js`、`web/src/screens/battle.js`
- 戦闘が始まってすぐ（最初の1〜2秒、シミュレーションはそのまま進める）に、自軍で成立している陣形ボーナスを1枚ずつカードで出す。カードは小さめにして、画面の下から順に出す
- それぞれのボーナスにかかわる鬼の足元に、ボーナスの色の輪を光らせ、鬼どうしを線でつなぐ
- 将ボーナスが最初から発動していれば、将の頭上に名前を出す（自軍だけ）
- 見つけていない（隠れた）ボーナスは、ここでは「？？？」として出さない。見つけるのは発動したときのまま
- 演出には音もつける（Task 2 の効果音）
- 相手の陣形ボーナスと将ボーナスは出さない
- 撮って確認：`docs/screens/opening-*.png`
- コミット `feat: opening bonus effects`

### Task 4: 公開しなおし
- `npm run build` → 公開用のフォルダ（.glb を除く）→ 同じ artifact に publish_files で置きかえる（mode replace）

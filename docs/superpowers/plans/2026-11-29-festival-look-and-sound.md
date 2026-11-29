# 鬼将鬼：スタート画面・和の祭り風デザイン・和楽器BGM・陣形の型ボーナス 実装計画（計画9）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development.

**Goal:** 本人の絵に合わせて見た目と音を作り直し、自分で並べた陣形に「型」ボーナスを足す。
**Spec:** 設計書 18・19・20章。
**Global Constraints:** 計画6〜8と同じ（決定性：+ - * / Math.sqrt/floor/min/max/abs/imul のみ、乱数・三角関数なし、20刻み/秒、赤青の鏡写し・同時適用。数値は constants.js。隠れた情報は見せない。スマホ 390×844 と 375×667 で崩れない。押せる所は 44px 以上。公開先は claude.ai のアーティファクト（.glb は配れないので .glb.txt、画像は webp 推奨、配る総量はなるべく小さく）。ゲーム内の文は日本語・かわいい口調）。

**Review Focus:**
- 比率の違う画面（375×667 の横長寄り、430×932 の縦長）でスタート画面の巻物の当たり判定が絵の巻物とずれない
- 音色ファイルが読めないとき（遅い回線・失敗）でもゲームが止まらず、音なしで進む
- 型ボーナスが相手の隠れた情報（優先など）を見せない、将が分かる手がかりにならない
- 作戦コード（共有リンク）で型ボーナスが相手側でも同じになる（自分で並べた陣形の判定が往復で変わらない）
- 配る総量が増えすぎない（画像と音色の合計を報告）

### Task 1: スタート画面とデザインの土台・メニュー・ステージ選び
**Files:** web/public（start.webp）、web/src/screens/title.js・stageSelect.js、web/src/ui の css（色・ボタン・パネルの共通の決まりを1か所に）、tools/screenshot.mjs・e2e-final.mjs
- スタート画面（19章）→ メニュー → ステージ選び（お城へ続く道の巻物の地図）
- 色・ボタン・パネル・背景の共通の決まり（CSS の変数とクラス）を作り、ほかの画面が使えるようにする
- 撮って確認（390×844・375×667・430×932）：docs/screens/festival-*.png
- コミット `feat: festival start screen and menu look`

### Task 2: ほかの画面にデザインを広げる
**Files:** strategy・battle（上下のボタンだけ）・result・challenge・howto・zukan の css と少しの markup
- Task 1 の共通の決まりを使う。戦場の見やすさを落とさない
- 撮って確認：docs/screens/festival-*.png、e2e 通し
- コミット `feat: festival look across screens`

### Task 3: 和楽器の音色で BGM（Task 1・2 と並行可：web/src/audio だけ）
**Files:** tools（音色を取ってきて小さくするスクリプト）、web/public/audio、web/src/audio/music.js（＋サンプラー）、howto のクレジット1行、tools/render-audio.mjs
- 20章。必要な音の高さだけを取り出し、配る量を小さく（合計の目安 1.5MB 以下）
- 読めないときは今の合成の音にもどる（または無音）、止まらない
- 5曲の試聴ファイル（docs/audio/*.wav は git に入れない）
- コミット `feat: koto and taiko soundtrack`

### Task 4: 自分で並べた陣形の型ボーナス
**Files:** src/sim（formationTypes.js 新規、bonuses/battle/constants）、web の strategy（型カード・あと1体の手がかり）、openingBonuses、discovery（図鑑5枚）、howto
- 18章。テスト：条件・同数の優先・プリセットでは付かない・鏡写し・共有リンク往復
- コミット `feat: formation type bonuses`

### Task 5: バランスとステージの測りなおし → 公開（コントローラ）
- 型ボーナスで崩れた所を constants.js で直す（どの組み合わせも 80% 以下、ステージ順、城の門のテスト）
- コミット `tune: formation type balance`

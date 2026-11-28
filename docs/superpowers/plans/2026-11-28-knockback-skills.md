# 鬼合戦：吹っ飛ばし技 実装計画（計画8）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development.

**Goal:** 近接・バランス・弓に自動の吹っ飛ばし技を入れ、混戦をほぐす。
**Spec:** 設計書17章。**Global Constraints:** 計画6・7と同じ（決定性：+ - * / Math.sqrt/floor/min/max/abs/imul のみ、乱数・三角関数なし、20 刻み/秒。赤青の鏡写し・同時適用・snapPoint 1/256。数値は constants.js。隠れた情報は見せない。スマホ 390×844 と 375×667。押せる所は 44px 以上）。

**Review Focus:**
- 3体以上が同じ刻みにおたがいを吹っ飛ばすときの順番（同時に集めてから当てる）
- 吹っ飛ばし先が壁・深い川・閉じた門・地図の外にならない
- 待ち伏せ中・軍師・ヒーラー・死んだ鬼は出さない
- 見えない敵がきっかけにならない、見えない敵への当たりを描かない
- 将が誰か分かる手がかりにならない

### Task 1: 吹っ飛ばし技（シミュレーション）
**Files:** 新規 `src/sim/autoSkills.js`、`src/sim/battle.js`、`src/sim/constants.js`（`AUTO_SKILLS`）、tests
- 17章の表のとおり。両軍の発動を1刻みで集めてから同時に当てる。ふだんの攻撃との順番を決めて書く
- 出来事 `{ type: 'autoSkill', skill: 'spin'|'shove'|'powerShot', team, unit, hits:[…] }` を出す（visibility の eventVisibleTo を通るように）
- テスト：技ごとのきっかけ・効果・待ち時間、壁で止まる、post の鬼は出さない、見えない敵がきっかけにならない、鏡写しファズに入れる
- コミット `feat: auto knockback skills`

### Task 2: 見た目・音・遊び方・図鑑
**Files:** web/src/render（rig の回転・盾・引きしぼり、effects のつむじ風・衝撃波・光る矢）、web/src/audio/sfx.js、howtoPages、discovery（図鑑3枚）
- 見えない敵への当たりは描かない・鳴らさない
- 撮って確認：`docs/screens/knock-*.png`
- コミット `feat: knockback skill visuals`

### Task 3: バランスとステージの測りなおし
- tools/balance.js の総当たり（どの優先の組み合わせも 80% 以下）、ステージ順 s1 < … < s5 ≤ s6、0% なし、城の門のテストが通る。数値は constants.js（必要ならステージの敵データ）
- `docs/balance-notes.md` に「計画8」
- コミット `tune: knockback balance`

### Task 4: 公開（コントローラ）

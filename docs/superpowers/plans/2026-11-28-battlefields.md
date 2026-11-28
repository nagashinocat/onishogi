# 鬼合戦：戦場の作り込み 実装計画（計画7）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development.

**Spec:** 設計書16章。**Global Constraints:** 計画6と同じ（決定性・鏡写し・数値は constants.js）。すべての戦場は点対称。スマホで重くしない。

### Task 1: 見た目（今ある5つの戦場）— 計画6のシミュレーション作業と並行してよい
- web/src/render/scene.js と新しい `web/src/render/atmosphere.js`：戦場ごとの空のグラデーション、遠景のシルエット、時間帯と季節の色、光の色。水の流れ（UV スクロール）、草と木の揺れ（頂点シェーダー）、舞う粒（葉・ほたる・花びら。数は控えめ）
- 戦場ごとの設定表 `MAP_LOOKS`（16.2章の見た目）
- 撮って確認：`docs/screens/look-<map>.png`（赤視点・青視点ひとつずつ）
- 1秒あたりのコマ数が下がりすぎないこと（粒は合計 200 以下、影は今のまま）
- コミット `feat: battlefield atmosphere`

### Task 2: 地形のしくみ（シミュレーション）— 計画6の Task 1〜3 のあと
- `maps.js` の地形の種類を増やす：'deep'（渡れない）、'shallow'（今の river）、'bridge'（物体：体力つき、落ちたら deep）、'slope'（高台への上り口。high と同じ扱いで、通れる）、'bush'（隠れ場所）、'castleWall'（通れない）、'gate'（物体：チームの門。体力つき。持ち主のチームは通れる）
- 坂：高いところ（high）から低いところへの攻撃は、近接も ×1.2（`TERRAIN_RULES.downhillMeleeMul`）
- 茂み：中の鬼は 2m より遠くの敵から見えない（visibility と canSee）
- 橋と門は計画2の objects の仕組みに乗せる。橋：爆弾・落石・火計のダメージで体力が減り、0 で落ちる。門：敵が叩いて壊す。砦優先の鬼は門を壊してから砦へ
- 5つの戦場を16.2章のとおりに作りなおし、新しい戦場「城攻め」（id: shiro）を足す。すべて点対称
- テスト：地形ごと（通れる・通れない・遅い・見えない・ダメージ倍率）、橋が落ちる、門を壊して入る、鏡写しファズを6戦場で
- コミット `feat: richer terrain`

### Task 3: 地形の見た目と、新しい戦場・ステージ6
- 新しい地形を描く：深い川と浅瀬の色の違い、木の橋（壊れると落ちる演出）、坂、茂み、城壁と門（壊れる演出）、堀、ちょうちん
- 城攻めの見た目（夜の城下）
- ステージ6「城攻め」：敵の軍・優先・計略の置き場所・台本。難しさはステージ5と同じくらいか少し上。ステージ5までクリアで出る
- 図鑑やヒントに地形の話が出てくるところは合わせる。遊び方に地形のページ
- 撮って確認：`docs/screens/terrain-*.png`、`stage6-*.png`
- コミット `feat: terrain visuals and castle stage`

### Task 4: バランスとステージの測りなおし → 公開

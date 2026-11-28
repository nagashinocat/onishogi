# 鬼合戦：動きの優先・号令・仕掛ける計略・陣形技 実装計画（計画6）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** 設計書15章を実装し、バトルのバランスを作り込める土台にする。
**Spec:** `docs/superpowers/specs/2026-11-27-oni-senryaku-design.md` 15章（と13・14章）

## Global Constraints
- 決定性と赤青の鏡写しの公平さ（鏡写しファズ・色入れ替えテストが通る）。新しい指示・設定も点対称に与えれば鏡写しのまま
- 軍のデータはチームに依存しない（自軍から見た座標）。共有リンクで送る側＝赤、受け取る側＝青でも同じ軍が使えること
- 相手の将・相手の優先・相手の計略の置き場所は、戦闘中に見えない
- 数値は constants.js
- 計画5の暫定ルール「敵の砦をタップ＝砦攻め」は、この計画で「砦優先」に置きかえて取り除く

## 共通の型の追加
```js
// Army に追加:
//   stances: Array<'auto'|'attack'|'siege'|'guardFort'|'guardAlly'> (10個。省略時はすべて 'auto')
//     attack=敵兵優先, siege=砦優先, guardFort=砦守り優先, guardAlly=味方守り優先
//   schemes[i].at: { dx, dy }   // 仕掛ける場所。自軍から見た座標（自軍の砦が下、+dy が敵のほう）。
//                               // dx は −10..10、dy は 0..40 を自軍の砦 y=0 側からの距離で表す（赤ならそのまま (10+dx, dy)、青なら点対称）
// Order に追加:
//   { tick, kind: 'rally', stance: 'attack'|'siege'|'guardFort'|'guardAlly' }
//   { tick, kind: 'scheme', scheme }            // x, y は使わない（仕掛けた場所で発動）
//   { tick, kind: 'formationSkill', bonus: FormationBonusId }
```

---

### Task 1: 動きの優先と号令（シミュレーション）
**Files:** `src/sim/stances.js`（新規）, `src/sim/battle.js`, `src/sim/combat.js`, `src/sim/army.js`, `src/sim/constants.js`, tests
- `resolveStance(unit, army, teamState, tick)`：号令中なら号令の優先、そうでなければ `army.stances[slot]`。'auto' は陣形のずれ dy で決める（dy > 陣形の dy の中央値なら 'attack'、それ以外は 'guardAlly'。同じ値はスロット番号で決めて、赤青で同じ結果になるようにする）
- 優先ごとの「狙う相手」と「向かう先」：
  - attack：今の chooseTarget。相手がいなければ陣形の位置（waypoint＋ずれ）へ
  - siege：敵の鬼は、3m 以内に来たときだけ相手にする。それ以外は敵の砦へ向かい、届けば砦を叩く（相手がいても砦を優先）
  - guardFort：自軍の砦から `GUARD_FORT_RADIUS`（8m）以内の敵だけを狙う。いなければ砦の前（自軍側 4m）に戻って待つ
  - guardAlly：自軍の将、または直近 60刻みにダメージを受けた味方から `GUARD_ALLY_RADIUS`（6m）以内の敵を優先する。いなければ将の近くへ。ヒーラーは傷ついた味方のそばへ寄る
- 号令：`applyRallyOrder` → `teams[team].rally = { stance, until: tick + RALLY_DURATION(200) }`、待ち時間 `RALLY_COOLDOWN(600)`。ステータス 'ok' | 'cooldown' | 'bad-order'
- `validateArmy`：stances が10個の既知の値か、省略。エラーコード 'bad-stances'
- 計画5の暫定ルール（`assaultingFort` と、移動指示の砦攻め扱い）を取り除く。そのテストは「砦優先の鬼は、守りの敵がいても砦を叩く」に書きかえる
- テスト：優先ごとに1つ以上、'auto' の前後の割り振り、号令の切り替えと期限・待ち時間、鏡写しファズに stances と rally を足す
- コミット `feat: per-unit stances and rally`

### Task 2: 仕掛ける計略（シミュレーション）
**Files:** `src/sim/schemes.js`, `src/sim/battle.js`, `src/sim/army.js`, tests
- `schemes[i].at` を必須にする（なければ 'scheme-no-place'）。範囲外は 'scheme-bad-place'。通れない場所は、いちばん近い通れる点に寄せる（赤青で鏡写し）
- 開戦時：割り振られた鬼は route で仕掛ける場所へ向かい、着いたら待つ（holdUntil を無期限にし、戦わない。自分が攻撃されたら反撃はする）。待っている鬼には効果 'hidden'（2）をつける（伏兵と同じ見つかりにくさ）
- 発動：`{ kind: 'scheme', scheme }` で、仕掛けた場所に発動する。担当がまだ着いていなくても発動できるが、castTicks は今と同じ
- 計略ごとの「場所」の意味は今と同じ（火計は炎の中心、落とし穴は穴の位置、逆茂木は柵の中心、奇襲は回りこむ側の決め手、伏兵は待ち伏せの場所、など）
- 計画2〜5の、場所つきの scheme 指示は受け付けない（x, y は無視）
- ステージの台本・共有リンクの形式は Task 4 で直す
- テスト：仕掛けた場所に担当が向かう、待っているあいだ攻撃しない、発動で効果が仕掛けた場所に出る、鏡写し
- コミット `feat: placed schemes`

### Task 3: 陣形技（シミュレーション）
**Files:** `src/sim/formationSkills.js`（新規）, `src/sim/battle.js`, `src/sim/constants.js`, tests
- 成立している陣形ボーナスごとに1回ずつ。`applyFormationSkill(battle, team, order)` → 'ok' | 'not-active' | 'used' | 'bad-order'
- 技（数値は constants.js の FORMATION_SKILLS）：
  - tatemusou シールドバッシュ：前列のバランスが前へ 2m 突き出し、正面 3m の敵に小ダメージと 3m の吹き飛ばし、0.5 秒の足止め（相手の陣形を崩す）
  - phalanx 亀甲の構え：守られた鬼と囲むバランスが 4 秒間、遠距離ダメージを受けない（かわりに動かない）
  - twoman 連携攻撃：組んだ2体の次の一撃が ×2
  - yarabusuma 突撃：その列の近接が前へ 4m 駆け、最初の一撃 ×2
  - yumishu 一斉射：その弓が、それぞれ射程内の敵にすぐ1発（×1.5）
  - teppeki 守護の薬：その薬師のまわり 4m の味方を大きく回復
  - ittoppa 突進：その列の近接が 3 秒間 足が ×2、被ダメ ×0.8
  - yuugeki 回りこみ：その近接が、敵の陣の横（同じ側の端）へ素早く回りこむ
  - preset:* 陣形ごとの陣形技（魚鱗＝くさび突撃：全員 3 秒 速さ×1.3・攻撃×1.2、鶴翼＝包みこみ：両端の鬼が敵の側面へ寄る、偃月＝大将の一喝：将のまわりの敵を 1 秒足止め、鋒矢＝一番乗り：先頭の鬼が砦へ駆ける、方円＝円陣：全員 4 秒被ダメ×0.7、雁行＝斜め撃ち：弓の射程×1.3 を 4 秒、長蛇＝蛇行：全員 3 秒 足×1.3、衡軛＝連環：隣どうしの回復 ×1.5 を 5 秒）
- 鏡写しの公平さ：向き（前・横）はチームで反転
- テスト：技ごとに1つ以上、陣形がくずれたら 'not-active'、2回目は 'used'、鏡写し
- コミット `feat: formation skills`

### Task 4: 画面とデータ（作戦画面・戦闘画面・共有・ステージ・図鑑・遊び方）
**Files:** web/src 全般, tests
- 作戦画面：
  - 駒の優先を選べる（シートに4つ＋自動）。駒にマーク（剣・旗・盾・ハート）、自動は薄く、境目の線を薄く表示
  - 計略の置き場所：計略を選んで担当を決めたら、戦場の小さな地図（地形つき）をタップして場所を置く。地図の上に計略のアイコンを出す
- 戦闘画面：
  - 号令ボタン（4つ。待ち時間ゲージ）
  - 計略ボタンは「発動」だけにする（場所のタップはいらない）
  - 「陣形技」ボタン：押すと使える技のカードが並ぶ
  - 自軍の待ち伏せ中の担当の足元に、小さく準備中のマーク
- 相手の優先・置き場所は出さない
- 共有リンク：形式の版を上げて stances と at を入れる。古いリンクは「古い作戦コードです」と出す
- ステージ5つの敵：stances と計略の置き場所を設計しなおす（台本の scheme 指示は場所なし）。難しさの順番を保つ
- 図鑑：陣形技のカードを足す（陣形ボーナスのカードの裏面などでもよい）
- 遊び方：優先・号令・仕掛ける計略・陣形技のページ
- コミット `feat: stances, placed schemes and formation skills in the UI`

### Task 5: バランスの作り込み
- `tools/balance.js` を広げて、優先の組み合わせ（全員 auto／前攻め後ろ守り／全員砦優先／全員守り／半々）× 編成 × 陣形で総当たりを測る
- 目標：どの優先の組み合わせも勝率 80% を超えない。全員砦優先の早攻めが、守りの優先で止められる（じゃんけんの関係になる）
- constants.js だけで調整（最大3ラウンド）。`docs/balance-notes.md` に「計画6」として記録
- ステージを測りなおして、難しさの順番を保つ
- コミット `tune: stance balance`

### Task 6: 公開しなおし

# 鬼将鬼（おにしょうぎ）

鬼10体で1チームの、スマホ向け3D集団戦略ゲーム。役職と陣形を決め、隠れた将を守りながら戦います。

**遊ぶ：** https://nagashinocat.github.io/onishogi/

- 役職（近接・バランス・弓・薬師）、陣形、計略、構え、号令
- 戦場の地形（平原・森・川・高台・城攻め など）
- 果たし状：自分の軍で書いた果たし状を友だちに送って勝負
- 縁日の福引・名札・着せかえ（見た目だけ。強さは変わりません）

## 開発

```bash
npm install
npm run dev     # web/ を Vite で開く
npm test        # テスト（シミュレーションのバランス確認を含むので時間がかかります）
npm run build   # web/dist に書き出し
```

- `src/sim/` … 戦いのシミュレーション（決定的。赤と青は左右対称で公平）
- `web/src/` … 画面・3D（Three.js）・音
- `docs/superpowers/` … 設計と作業の記録

main に push すると GitHub Actions が `web/dist` を GitHub Pages に公開します。

## クレジット

- 鬼の3Dモデル・スタート画面の絵・ロゴ：nagashinocat
- 音色：FluidR3 GM（Frank Wen）CC BY 3.0（https://creativecommons.org/licenses/by/3.0/）・必要な音だけ切り出して使用

作：nagashinocat（ながしの猫） / X: @nagashino_cat

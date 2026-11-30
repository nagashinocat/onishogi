// スタート画面の絵（web/public/start.webp、元は docs/design/start-screen.png）の置きかた。DOM なしの計算だけ。
// 絵は画面いっぱい（cover）に置くが、ロゴと「スタート」の巻物は必ず画面の中に入るよう、必要なら少し小さくする
// （そのときは余白が出る。余白はぼかした同じ絵でうめる）。巻物の当たりは絵の座標で決めて、画面の座標へ写す。

export const ART = {
  width: 941,
  height: 1671,
  scroll: { x: 150, y: 1455, w: 641, h: 196 }, // 「スタート」の巻物（ふさまで）
  logo: { x: 95, y: 25, w: 751, h: 270 }, // ロゴ（雲のはしまで）
};

// 必ず見せる範囲（ロゴの上はしから巻物の下はしまで、左右はロゴの雲のはしまで）
const KEEP = {
  x: Math.min(ART.logo.x, ART.scroll.x),
  y: ART.logo.y,
  r: Math.max(ART.logo.x + ART.logo.w, ART.scroll.x + ART.scroll.w),
  b: ART.scroll.y + ART.scroll.h,
};

// 画面 w×h に置いたときの絵の位置と大きさ（{ x, y, w, h, scale }）と、画面上の巻物の長方形
export function startLayout(vw, vh) {
  const keepW = KEEP.r - KEEP.x;
  const keepH = KEEP.b - KEEP.y;
  const cover = Math.max(vw / ART.width, vh / ART.height);
  const fit = Math.min(vw / keepW, vh / keepH);
  const scale = Math.min(cover, fit);
  const w = ART.width * scale;
  const h = ART.height * scale;
  const place = (view, size, keepMid) => {
    if (size <= view) return (view - size) / 2;
    const want = view / 2 - keepMid * scale; // 見せる範囲をまん中に
    return Math.min(0, Math.max(view - size, want)); // 絵のはしが画面の内側に入らないように
  };
  const x = place(vw, w, (KEEP.x + KEEP.r) / 2);
  const y = place(vh, h, (KEEP.y + KEEP.b) / 2);
  const L = { x, y, w, h, scale };
  L.scroll = toScreen(L, ART.scroll);
  return L;
}

// オープニング動画（web/public/intro/intro.mp4）の大きさ。最後のコマの絵は startLayout(720, 1280) の位置に描いてある
export const VIDEO = { width: 720, height: 1280 };

// 画面 w×h に動画の要素を置く位置と大きさ（{ x, y, w, h }）。動画の中の絵が、本物のスタート画面の絵
// （startLayout(vw, vh)）とぴったり重なるように置く（つなぎ目なしでスタート画面へ替えるため）
export function introVideoLayout(vw, vh) {
  const inVideo = startLayout(VIDEO.width, VIDEO.height);
  const L = startLayout(vw, vh);
  const s = L.scale / inVideo.scale;
  return { x: L.x - inVideo.x * s, y: L.y - inVideo.y * s, w: VIDEO.width * s, h: VIDEO.height * s };
}

// 絵の座標の長方形 → 画面の座標
export function toScreen(L, r) {
  return { x: L.x + r.x * L.scale, y: L.y + r.y * L.scale, w: r.w * L.scale, h: r.h * L.scale };
}

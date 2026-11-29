// ステージ選択の道の地図：巻物（カード）の高さに合わせて、下から其の一…と行を積む。DOM なしの計算だけ。
// heights[i] は下から i 番目の巻物の高さ（px）。行の高さは max(高さ + gap, minRow)。
// 返す ys[i] は巻物と道の札の中心の高さ（上が 0）、height は地図全体の高さ（上にお城の top、下に bottom）。
export function roadRows(heights, { top = 128, bottom = 18, gap = 10, minRow = 84 } = {}) {
  const rows = heights.map((h) => Math.max(h + gap, minRow));
  const height = top + rows.reduce((a, b) => a + b, 0) + bottom;
  const ys = [];
  let y = height - bottom;
  for (const r of rows) {
    ys.push(y - r / 2);
    y -= r;
  }
  return { height, ys };
}

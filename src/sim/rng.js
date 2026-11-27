// シード付き乱数（mulberry32）。戦闘シミュレーションの乱数はここからだけ取る。
// 使う数学: Math.imul（32ビット乗算）、Math.floor、>>> 0 による32ビット化のみ。

export function createRng(seed) {
  let state = seed >>> 0;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(n) {
    return Math.floor(next() * n);
  }

  return { next, int };
}

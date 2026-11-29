// 舞う桜の花びら（festival.css の .fs-petals / .fs-petal）。数は少なく決まった数だけ作って、CSS の動きをくり返す（作りなおさない）。
// 並びは決まった式で散らす（Math.random なし。撮影でも毎回同じ）。動きを減らす設定の人には出さない（CSS 側で消す）。
export function mountPetals(parent, count = 9) {
  const box = parent.ownerDocument.createElement('div');
  box.className = 'fs-petals';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const p = parent.ownerDocument.createElement('span');
    p.className = 'fs-petal';
    const k = (i * 37) % 100; // 0..99 をばらばらに
    p.style.setProperty('--x', `${(k * 0.97 + 2).toFixed(1)}%`);
    p.style.setProperty('--dur', `${(9 + ((i * 7) % 6)).toFixed(1)}s`);
    p.style.setProperty('--delay', `${(-((i * 3.3) % 12)).toFixed(1)}s`);
    p.style.setProperty('--sway', `${((i % 2 ? 1 : -1) * (18 + ((i * 11) % 22)))}px`);
    p.style.setProperty('--size', `${9 + ((i * 5) % 7)}px`);
    box.append(p);
  }
  parent.prepend(box);
  return box;
}

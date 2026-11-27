// ポップな字（丸く太い日本語フォント）を Google Fonts から読む。
// 読めないとき（オフライン・ブロック）は、pop.css の代わりの字の並びがそのまま使われる。
// 読みこみを待たないように、<link> は JS から足す（描画をじゃましない）。font-display は swap。
export const POP_FONT_HREF = 'https://fonts.googleapis.com/css2?family=Mochiy+Pop+One&family=Noto+Sans+JP:wght@500;800&display=swap';

export function loadPopFont(doc = globalThis.document) {
  try {
    if (!doc || doc.getElementById('pop-font')) return;
    const link = doc.createElement('link');
    link.id = 'pop-font';
    link.rel = 'stylesheet';
    link.href = POP_FONT_HREF;
    link.addEventListener('error', () => link.remove()); // 読めなければ何もなかったことに
    doc.head.appendChild(link);
  } catch { /* 字が読めなくても遊べる */ }
}

export const prefersReducedMotion = () => {
  try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

// 1文字ずつ、少しずつ遅らせてはずませるために <span> に分ける
export function popChars(parent, text, step = 0.045) {
  [...text].forEach((ch, i) => {
    const s = parent.ownerDocument.createElement('span');
    s.className = 'pop-ch';
    s.textContent = ch;
    s.style.setProperty('--i', String(i));
    s.style.setProperty('--d', `${(i * step).toFixed(3)}s`);
    parent.appendChild(s);
  });
  return parent;
}

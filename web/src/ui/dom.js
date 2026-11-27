// 画面で使う小さな DOM の部品（CSS を読みこまないので、どの画面からも使える）。
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// 下から出るシートと、小さな部品（タイトル・結果・挑戦状の画面で使う）。
import '../ui/menu.css';

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function button(text, cls, fn) {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}

// 下から出るシート。build(sheet, close) で中身を作る。閉じる関数を返す
export function openSheet(container, title, build) {
  const veil = el('div', 'menu-veil');
  const sheet = el('div', 'menu-sheet');
  sheet.append(el('div', 'menu-sheet-title', title));
  const close = () => { veil.remove(); sheet.remove(); };
  veil.addEventListener('click', close);
  build(sheet, close);
  container.append(veil, sheet);
  return close;
}

// 読むだけの欄と「コピー」ボタン。コピーはクリックの中で clipboard を使い、だめなら欄の文字を選んでおく
export function copyField(label, value, { multiline = false } = {}) {
  const box = el('div', 'cp-box');
  box.append(el('div', 'cp-label', label));
  const row = el('div', 'cp-row');
  const field = el(multiline ? 'textarea' : 'input', 'cp-field');
  if (!multiline) field.type = 'text';
  field.readOnly = true;
  field.value = value;
  field.spellcheck = false;
  if (multiline) field.rows = 3;
  field.addEventListener('focus', () => field.select());
  const note = el('div', 'cp-note');
  const copy = button('コピー', 'cp-btn', () => {
    const selectIt = () => {
      field.focus();
      field.select();
      field.setSelectionRange?.(0, field.value.length);
      note.textContent = '選んだ文字をコピーしてください';
    };
    try {
      const p = navigator.clipboard?.writeText?.(value);
      if (!p) { selectIt(); return; }
      p.then(() => { note.textContent = 'コピーしました'; }, selectIt);
    } catch {
      selectIt();
    }
  });
  row.append(field, copy);
  box.append(row, note);
  return box;
}

// Xで共有（ふつうのリンク。window.open は使わない）
export function shareLink(text, href) {
  const a = el('a', 'menu-btn x-share', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

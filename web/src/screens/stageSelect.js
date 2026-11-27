// 仮の画面。のちのタスクで中身を作る。
export function mount(root, params = {}) {
  const el = document.createElement('div');
  el.className = 'screen';
  el.innerHTML = '<h1>ステージ選択</h1>';
  root.appendChild(el);
  return () => el.remove();
}

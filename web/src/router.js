// 画面の切り替え。各画面は mount(root, params) -> unmount() を持つ。
// 画面のモジュールはここを読みこんで showScreen を使う（main.js を読みこむと循環するため）。
const SCREENS = {};
let unmountCurrent = null;
let current = null;
const listeners = new Set();

// 画面が替わったあと（mount のあと）に fn(name, params, root) を呼ぶ。音や右上のボタンをつなぐ用
export function onScreenChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function registerScreens(map) {
  Object.assign(SCREENS, map);
}

export function currentScreen() {
  return current;
}

export function showScreen(name, params = {}) {
  if (!Object.hasOwn(SCREENS, name)) throw new Error(`unknown screen: ${name}`);
  const root = document.getElementById('app');
  if (unmountCurrent) unmountCurrent();
  unmountCurrent = null;
  root.replaceChildren();
  current = name;
  unmountCurrent = SCREENS[name].mount(root, params) || null;
  for (const fn of listeners) {
    try { fn(name, params, root); } catch (e) { console.error(e); } // おまけが壊れても画面は出す
  }
}

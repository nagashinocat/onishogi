// 画面の切り替え。各画面は mount(root, params) -> unmount() を持つ。
// 画面のモジュールはここを読みこんで showScreen を使う（main.js を読みこむと循環するため）。
const SCREENS = {};
let unmountCurrent = null;
let current = null;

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
}

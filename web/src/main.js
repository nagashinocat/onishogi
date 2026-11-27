// 画面の切り替え。各画面は mount(root, params) -> unmount() を持つ。
import * as title from './screens/title.js';
import * as stageSelect from './screens/stageSelect.js';
import * as strategy from './screens/strategy.js';
import * as battle from './screens/battle.js';
import * as result from './screens/result.js';

const SCREENS = { title, stageSelect, strategy, battle, result };

let unmountCurrent = null;
let current = null;

export function currentScreen() {
  return current;
}

export function showScreen(name, params = {}) {
  if (!Object.hasOwn(SCREENS, name)) throw new Error(`unknown screen: ${name}`);
  const root = document.getElementById('app');
  if (unmountCurrent) unmountCurrent();
  root.replaceChildren();
  current = name;
  unmountCurrent = SCREENS[name].mount(root, params) || null;
}

const query = new URLSearchParams(globalThis.location?.search ?? '');
if (import.meta.env.DEV && query.get('view') === 'scene') {
  // 開発用の場面だけ表示するルート（本番ビルドには入らない）
  import('./dev/sceneView.js').then((m) => m.mount(document.getElementById('app'), query));
} else if (import.meta.env.DEV && query.get('view') === 'rig') {
  // 開発用：鬼の骨入りと動きの確認
  import('./dev/rigView.js').then((m) => m.mount(document.getElementById('app'), query));
} else if (import.meta.env.DEV && query.get('view') === 'fx') {
  // 開発用：エフェクトの確認
  import('./dev/fxView.js').then((m) => m.mount(document.getElementById('app'), query));
} else {
  showScreen('title');
}

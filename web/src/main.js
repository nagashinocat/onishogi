// 入口：画面を登録して、最初の画面（または開発用のルート）を出す。切り替えは router.js。
import * as title from './screens/title.js';
import * as stageSelect from './screens/stageSelect.js';
import * as strategy from './screens/strategy.js';
import * as battle from './screens/battle.js';
import * as result from './screens/result.js';

import { registerScreens, showScreen, currentScreen } from './router.js';

registerScreens({ title, stageSelect, strategy, battle, result });
export { showScreen, currentScreen };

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
} else if (import.meta.env.DEV && query.get('view') === 'battle') {
  // 開発用：戦闘画面をデモの軍ですぐ開く（&team=blue&map=...&tick=N&pause=1）
  import('./dev/battleView.js').then((m) => m.mount(query));
} else if (import.meta.env.DEV && query.get('view') === 'strategy') {
  // 開発用：作戦画面をすぐ開く（&map=...&team=blue&bad=1）
  import('./dev/strategyView.js').then((m) => m.mount(query));
} else if (import.meta.env.DEV && (query.get('view') === 'title' || query.get('view') === 'stages')) {
  // 開発用：タイトル／ステージ選択（&clear=s1,s2 でクリアの印をつけてから開く）
  import('./game/clears.js').then(({ markCleared }) => {
    for (const id of (query.get('clear') || '').split(',').filter(Boolean)) markCleared(id);
    showScreen(query.get('view') === 'title' ? 'title' : 'stageSelect', { onReady: () => { window.__ready = true; } });
  });
} else {
  showScreen('title');
}

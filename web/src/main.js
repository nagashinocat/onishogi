// 入口：画面を登録して、最初の画面（または開発用のルート）を出す。切り替えは router.js。
import * as start from './screens/start.js';
import * as title from './screens/title.js';
import * as stageSelect from './screens/stageSelect.js';
import * as strategy from './screens/strategy.js';
import * as battle from './screens/battle.js';
import * as result from './screens/result.js';
import * as challenge from './screens/challenge.js';
import * as howto from './screens/howto.js';
import * as zukan from './screens/zukan.js';
import * as intro from './screens/intro.js';
import * as fukubiki from './screens/fukubiki.js';
import { readSeen, shouldShowIntro, INTRO_MIME } from './game/introFlow.js';
import { decodeChallenge, payloadFromHash, decodeErrorText, BROKEN_LINK_TEXT } from './game/share.js';
import { state } from './state.js';
import './ui/pop.css'; // 他の css より後に読んで、文字だけポップに上書きする
import { loadPopFont } from './ui/popFont.js';

import { registerScreens, showScreen, currentScreen } from './router.js';
import { installSound } from './ui/soundToggle.js';

loadPopFont();
installSound(); // 音は最初のタップのあとから（engine.js）
registerScreens({ intro, start, title, stageSelect, strategy, battle, result, challenge, howto, zukan, fukubiki });
export { showScreen, currentScreen };

const query = new URLSearchParams(globalThis.location?.search ?? '');
if (import.meta.env.DEV && query.get('view') === 'scene') {
  // 開発用の場面だけ表示するルート（本番ビルドには入らない）
  import('./dev/sceneView.js').then((m) => m.mount(document.getElementById('app'), query));
} else if (import.meta.env.DEV && query.get('view') === 'rig') {
  // 開発用：鬼の骨入りと動きの確認
  import('./dev/rigView.js').then((m) => m.mount(document.getElementById('app'), query));
} else if (import.meta.env.DEV && query.get('view') === 'dress') {
  // 開発用：着せかえの確認（&set=a|b|plain&back=1）
  import('./dev/dressView.js').then((m) => m.mount(document.getElementById('app'), query));
} else if (import.meta.env.DEV && query.get('view') === 'oniStage') {
  // 開発用：鬼を大きく見せる小窓の確認（&key=red-melee&looks=...&name=...）
  import('./dev/oniStageView.js').then((m) => m.mount(document.getElementById('app'), query));
} else if (import.meta.env.DEV && query.get('view') === 'fx') {
  // 開発用：エフェクトの確認
  import('./dev/fxView.js').then((m) => m.mount(document.getElementById('app'), query));
} else if (import.meta.env.DEV && query.get('view') === 'pop') {
  // 開発用：ポップな字ですべての名前を並べて、足りない字がないか調べる
  import('./dev/popView.js').then((m) => m.mount(query));
} else if (import.meta.env.DEV && query.get('view') === 'battle') {
  // 開発用：戦闘画面をデモの軍ですぐ開く（&team=blue&map=...&tick=N&pause=1）
  import('./dev/battleView.js').then((m) => m.mount(query));
} else if (import.meta.env.DEV && query.get('view') === 'strategy') {
  // 開発用：作戦画面をすぐ開く（&map=...&team=blue&bad=1）
  import('./dev/strategyView.js').then((m) => m.mount(query));
} else if (import.meta.env.DEV && query.get('view') === 'intro') {
  // 開発用：オープニング動画（見たかどうかにかかわらず。&src=… で別の動画、&autoplay=1）
  showScreen('intro', { src: query.get('src') ?? undefined, autoplay: query.has('autoplay'), ...devReady(), next: { ...devReady(), next: devReady() } });
} else if (import.meta.env.DEV && query.get('view') === 'start') {
  // 開発用：スタートの絵
  showScreen('start', devReady());
} else if (import.meta.env.DEV && (query.get('view') === 'title' || query.get('view') === 'stages')) {
  // 開発用：タイトル／ステージ選択（&clear=s1,s2 でクリアの印をつけてから開く）
  import('./game/clears.js').then(({ markCleared }) => {
    for (const id of (query.get('clear') || '').split(',').filter(Boolean)) markCleared(id);
    showScreen(query.get('view') === 'title' ? 'title' : 'stageSelect', { sheet: query.get('sheet'), onReady: () => { window.__ready = true; } });
  });
} else if (import.meta.env.DEV && query.get('view') === 'howto') {
  // 開発用：遊び方（&page=N）
  showScreen('howto', { page: query.get('page'), onReady: () => { window.__ready = true; } });
} else if (import.meta.env.DEV && query.get('view') === 'zukan') {
  // 開発用：図鑑（&tab=scheme…&detail=kind:id&found=kind:id,…&fresh=1 で記録を消してから）
  import('./dev/zukanView.js').then((m) => m.mount(query));
} else if (import.meta.env.DEV && query.get('view') === 'fukubiki') {
  // 開発用：福引の屋台（&ball=gold で玉の色を決める。&koban=N&pity=N&shards=N&owned=all|id,… で小判などを決めてから。
  // &fresh=1 は記録を消して「はじめてのおまけ」から。&gift=0 でおまけを出さない）
  import('./game/wardrobe.js').then(({ loadWardrobe, saveWardrobe, initialWardrobe, PRIZES }) => {
    let st = query.has('fresh') ? initialWardrobe() : loadWardrobe();
    for (const k of ['koban', 'pity', 'shards']) if (query.has(k)) st[k] = Math.max(0, Number(query.get(k)) || 0);
    if (query.get('owned') === 'all') st.owned = PRIZES.map((p) => p.id);
    else if (query.get('owned')) st.owned = query.get('owned').split(',').filter((id) => PRIZES.some((p) => p.id === id));
    if (query.get('gift') === '0') st.gift = true;
    saveWardrobe(st);
    showScreen('fukubiki', { forceBall: query.get('ball') || undefined, onReady: () => { window.__ready = true; } });
  });
} else if (import.meta.env.DEV && query.get('view') === 'result') {
  // 開発用：結果の画面（&kind=win|lose|sender|challenge）。戦いは画面なしで最後まで進める
  import('./dev/resultView.js').then((m) => m.mount(query));
} else {
  // 最初はスタートの絵（巻物をタップでメニューへ）。果たし状のリンクやお知らせがあるときは、絵をとばしてその画面へ。
  // はじめて開いたときだけ、その前にオープニング動画（仕様 22章。果たし状のリンクでは流さない）
  openFromHash() || openStart();
}

function openStart() {
  const startParams = { ...devReady(), next: devReady() };
  if (shouldShowIntro({ challenge: false, seen: readSeen(safeStorage()), canPlay: canPlayIntro() })) {
    showScreen('intro', { ...devReady(), next: startParams });
  } else {
    showScreen('start', startParams);
  }
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

// この端末で H.264 + AAC の mp4 が再生できそうか（'' ならできない）
function canPlayIntro() {
  try { return document.createElement('video').canPlayType?.(INTRO_MIME) !== ''; } catch { return false; }
}

// 撮影用：画面ができたら window.__ready
function devReady() {
  return import.meta.env.DEV ? { onReady: () => { window.__ready = true; } } : {};
}

// '#c-<作戦コード>' なら果たし状の画面へ。壊れていれば「果たし状のリンクが壊れています」（古い版なら「古い作戦コードです」）とタイトルへ。
// 開いたら '#c-…' は消す（再読みこみで同じ果たし状が開きなおさないように）
function openFromHash() {
  const payload = payloadFromHash(globalThis.location?.hash ?? '');
  if (payload === null) return false;
  clearHash();
  const d = decodeChallenge(payload);
  if (d.ok) {
    state.shared = d.challenge;
    showScreen('challenge', { challenge: d.challenge, ...devReady() });
  } else {
    showScreen('title', { notice: decodeErrorText(d.error, BROKEN_LINK_TEXT), ...devReady() });
  }
  return true;
}

function clearHash() {
  try {
    const { pathname, search } = globalThis.location;
    globalThis.history?.replaceState?.(null, '', `${pathname}${search}`);
  } catch { /* 置き場所によっては使えない。残っていてもよい */ }
}

// 同じタブでリンクが変わったとき（貼りなおしなど）も開く。ただしメニューの画面にいるときだけ
// （作戦・戦闘・結果の途中で画面を奪わない）
const HASH_SCREENS = new Set(['intro', 'start', 'title', 'stageSelect', 'challenge']);
export function onHashChange() {
  if (!HASH_SCREENS.has(currentScreen())) return false;
  return openFromHash();
}
globalThis.addEventListener?.('hashchange', onHashChange);

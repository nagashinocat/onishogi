// オープニング動画（仕様 22章）。はじめて開いたときに main.js から、遊び方の最後の「オープニングを見る」から出す。
// 「タップしてはじめる」（動画の最初のコマ）→ タップで音のロックを外して音つきで再生（だめなら音なしで再生して「🔊 音を出す」）
// → 終わり・スキップで本物のスタート画面へ。動画の最後のコマはスタートの絵と同じ置きかた（game/startArt.js の introVideoLayout）。
// 動画は body の直下に重ねて出す。スタート画面へ替えるときは、下にスタート画面ができてから（絵が読めてから）消すので、
// あいだに何も出ない。読めない・止まった（最初のコマまで STALL_MS）ときは、すぐスタート画面へ。流れの決まりは game/introFlow.js。
// params: { next?（スタート画面に渡す params）, autoplay?（タップ待ちなしで再生。遊び方から）, src?, onReady? }
import '../ui/menu.css';
import '../ui/festival.css';
import '../ui/intro.css';
import { showScreen } from '../router.js';
import { el } from '../ui/dom.js';
import { engine } from '../audio/engine.js';
import { introVideoLayout } from '../game/startArt.js';
import { INTRO_SRC, INTRO_POSTER, STALL_MS, introStep, markSeen } from '../game/introFlow.js';

const START_ART = 'start.webp';
const REVEAL_WAIT_MS = 1500; // スタートの絵が読めるのを待つのはここまで

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function mount(root, params = {}) {
  const holder = el('div', 'op-holder');
  root.appendChild(holder);

  const screen = el('div', 'op-screen');
  const blur = el('div', 'fs-start-blur op-blur');
  blur.style.backgroundImage = `url(${START_ART})`;
  const video = document.createElement('video');
  video.className = 'op-video';
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.preload = 'auto';
  video.controls = false;
  video.disablePictureInPicture = true;
  video.poster = INTRO_POSTER;
  video.setAttribute('aria-label', 'オープニング動画');

  const tap = el('button', 'op-tap');
  tap.type = 'button';
  tap.dataset.noClickSound = '1';
  tap.setAttribute('aria-label', 'タップしてはじめる');
  const prompt = el('span', 'op-prompt fs-btn big');
  prompt.append(el('span', 'fs-btn-main', 'タップしてはじめる'), el('span', 'fs-btn-sub', '音が出ます'));
  tap.append(prompt);

  const skip = el('button', 'op-skip fs-back', 'スキップ');
  skip.type = 'button';
  skip.dataset.noClickSound = '1';
  skip.hidden = true;
  const unmute = el('button', 'op-unmute fs-back', '🔊 音を出す');
  unmute.type = 'button';
  unmute.dataset.noClickSound = '1';
  unmute.hidden = true;

  screen.append(blur, video, tap, skip, unmute);
  document.body.appendChild(screen);

  // 最後に替わるスタートの絵を先に読んでおく
  const pre = new Image();
  pre.src = START_ART;

  const layout = () => {
    const V = introVideoLayout(innerWidth, innerHeight);
    Object.assign(video.style, { left: `${V.x}px`, top: `${V.y}px`, width: `${V.w}px`, height: `${V.h}px` });
  };
  layout();
  globalThis.addEventListener?.('resize', layout);

  let state = 'tap';
  let stallTimer = 0, watchTimer = 0, revealTimer = 0;
  let lastTime = -1, lastMove = 0;
  let handoff = false, released = false, removed = false;

  function release() {
    if (released) return;
    released = true;
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch { /* */ }
  }
  function remove() {
    if (removed) return;
    removed = true;
    clearTimeout(revealTimer);
    release();
    screen.remove();
  }
  function stopTimers() {
    clearTimeout(stallTimer);
    clearInterval(watchTimer);
  }

  function send(ev) {
    const r = introStep(state, ev);
    state = r.state;
    if (r.action === 'play') play();
    else if (r.action === 'start') toStart();
    else if (state === 'playing' && ev === 'frame') clearTimeout(stallTimer);
  }

  function play() {
    try { engine.unlock(); } catch { /* 音が出なくても進む */ }
    tap.hidden = true;
    skip.hidden = false;
    video.muted = engine.getMode() === 'muted';
    const fail = () => send('error');
    const tryMuted = () => {
      if (state === 'done') return;
      video.muted = true;
      Promise.resolve(video.play()).then(() => { if (state !== 'done' && engine.getMode() !== 'muted') unmute.hidden = false; }, fail);
    };
    try {
      Promise.resolve(video.play()).catch((e) => (e?.name === 'NotAllowedError' ? tryMuted() : fail()));
    } catch { fail(); }
    stallTimer = setTimeout(() => send('stall'), STALL_MS);
    // 再生中に進まなくなったら（読みこみが止まったなど）、スタート画面へ。隠れているあいだは数えない
    lastMove = performance.now();
    watchTimer = setInterval(() => {
      if (state !== 'playing') return;
      if (document.hidden || video.paused) { lastMove = performance.now(); return; }
      if (video.currentTime !== lastTime) { lastTime = video.currentTime; lastMove = performance.now(); }
      else if (performance.now() - lastMove > STALL_MS) send('stall');
    }, 500);
  }

  function toStart() {
    stopTimers();
    markSeen(safeStorage());
    try { video.pause(); } catch { /* */ }
    handoff = true;
    const next = params.next ?? {};
    showScreen('start', { ...next, onReady: () => { reveal(); next.onReady?.(); } });
    revealTimer = setTimeout(reveal, REVEAL_WAIT_MS);
  }

  // 下のスタート画面ができたので、重ねていた動画をそっと消す
  function reveal() {
    if (removed || screen.classList.contains('leaving')) return;
    screen.classList.add('leaving');
    clearTimeout(revealTimer);
    revealTimer = setTimeout(remove, 260);
  }

  video.addEventListener('timeupdate', () => {
    if (video.currentTime > 0) send('frame');
    if (video.duration && video.currentTime > video.duration - 3) screen.classList.add('near-end');
  });
  video.requestVideoFrameCallback?.(() => send('frame'));
  video.addEventListener('ended', () => send('ended'));
  video.addEventListener('error', () => send('error'));
  tap.addEventListener('click', () => send('tap'));
  skip.addEventListener('click', (e) => { e.stopPropagation(); send('skip'); });
  unmute.addEventListener('click', (e) => {
    e.stopPropagation();
    try { engine.unlock(); } catch { /* */ }
    video.muted = false;
    unmute.hidden = true;
  });

  // 隠れたら止めて、もどったら続ける
  const onVisibility = () => {
    if (state !== 'playing' && state !== 'loading') return;
    if (document.hidden) video.pause();
    else Promise.resolve(video.play()).catch(() => {});
  };
  document.addEventListener('visibilitychange', onVisibility);

  video.src = params.src ?? INTRO_SRC;

  let ready = false;
  const done = () => { if (!ready) { ready = true; params.onReady?.(); } };
  const poster = new Image();
  poster.src = INTRO_POSTER;
  poster.decode?.().then(done, done) ?? done();

  if (params.autoplay) send('tap'); // 遊び方から：押したボタンのタップで、そのまま音つきで流す

  return () => {
    stopTimers();
    globalThis.removeEventListener?.('resize', layout);
    document.removeEventListener('visibilitychange', onVisibility);
    holder.remove();
    // スタート画面へ替えるときは、絵ができるまで重ねたまま（reveal で消す）。ほかの画面へ替わるときはすぐ消す
    if (handoff) { try { video.pause(); } catch { /* */ } } else remove();
  };
}

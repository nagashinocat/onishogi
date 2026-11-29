// スタート画面（仕様 19章）：本人の絵（start.webp）を画面いっぱいに。絵の「スタート」の巻物をタップするとメニュー（title）へ。
// 巻物の当たりは絵の座標から画面の座標へ写す（game/startArt.js）。ほかの場所のタップは何もしない（音のロックだけ外す）。
// スタートの絵は1回の訪問で1回だけ（ほかの画面から戻るときはメニューへ）。
// params: { onReady? }
import '../ui/menu.css';
import '../ui/festival.css';
import { showScreen } from '../router.js';
import { el } from '../ui/dom.js';
import { mountPetals } from '../ui/petals.js';
import { startLayout } from '../game/startArt.js';
import { engine } from '../audio/engine.js';

const SRC = 'start.webp';

export function mount(root, params = {}) {
  const screen = el('div', 'fs-start');
  const blur = el('div', 'fs-start-blur');
  blur.style.backgroundImage = `url(${SRC})`;
  const img = el('img', 'fs-start-art');
  img.src = SRC;
  img.alt = '鬼将鬼（おにしょうぎ）赤鬼と青鬼の合戦';
  img.decoding = 'async';
  const scroll = el('button', 'fs-start-scroll', 'スタート');
  scroll.type = 'button';
  scroll.setAttribute('aria-label', 'スタート');

  let left = false;
  const go = () => {
    if (left) return;
    left = true;
    try { engine.unlock(); } catch { /* 音が出なくても進む */ }
    screen.classList.add('leaving');
    setTimeout(() => showScreen('title', params.next ?? {}), 280);
  };
  scroll.addEventListener('click', go);
  // 巻物の外は何もしない（音のロックだけ外す）
  screen.addEventListener('pointerdown', () => { try { engine.unlock(); } catch { /* なし */ } });

  const layout = () => {
    const L = startLayout(screen.clientWidth || innerWidth, screen.clientHeight || innerHeight);
    Object.assign(img.style, { left: `${L.x}px`, top: `${L.y}px`, width: `${L.w}px`, height: `${L.h}px` });
    const s = L.scroll;
    Object.assign(scroll.style, { left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px` });
  };

  screen.append(blur, img, scroll);
  mountPetals(screen, 9);
  root.appendChild(screen);
  layout();
  globalThis.addEventListener?.('resize', layout);

  let ready = false;
  const done = () => { if (!ready) { ready = true; params.onReady?.(); } };
  img.decode?.().then(done, done) ?? done();
  img.addEventListener('error', done);

  return () => {
    globalThis.removeEventListener?.('resize', layout);
    screen.remove();
  };
}

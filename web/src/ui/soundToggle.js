// 音のつなぎこみ：画面ごとの BGM、右上の音ボタン、ボタンを押したときの音。main.js から installSound() を1回呼ぶ。
import './sound.css';
import { onScreenChange } from '../router.js';
import { engine } from '../audio/engine.js';
import { music, screenTrack } from '../audio/music.js';
import { sfx } from '../audio/sfx.js';

const LOOK = {
  all: { icon: '🔊', label: '音：あり（押すと BGM なし）' },
  'bgm-off': { icon: '🔈', label: '音：BGM なし（押すと音なし）' },
  muted: { icon: '🔇', label: '音：なし（押すと音あり）' },
};

function paint(btn) {
  const mode = engine.getMode();
  const look = LOOK[mode] ?? LOOK.all;
  btn.textContent = look.icon;
  if (mode === 'bgm-off') {
    const x = document.createElement('span');
    x.className = 'snd-x';
    x.textContent = '♪×';
    btn.append(x);
  }
  btn.setAttribute('aria-label', look.label);
  btn.title = look.label;
}

// 画面の中に音ボタンを置く（screen は画面のいちばん外の要素）
export function mountSoundToggle(screen, screenName) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `snd-btn snd-${screenName}`;
  btn.dataset.noClickSound = '1';
  paint(btn);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    engine.unlock();
    engine.cycleMode();
    paint(btn);
    sfx.play('click');
  });
  screen.append(btn);
  return btn;
}

let installed = false;
export function installSound() {
  if (installed) return;
  installed = true;
  onScreenChange((name, params, root) => {
    try {
      const track = screenTrack(name, params);
      if (track) music.play(track);
      else music.stop(); // オープニング動画：BGM は止めて動画の音だけ
      const screen = root?.firstElementChild;
      if (screen) mountSoundToggle(screen, name);
    } catch (e) { console.error(e); }
  });
  // ボタンの音（戦場のタップなどボタン以外は、それぞれの画面で鳴らす）
  document.addEventListener('click', (e) => {
    const b = e.target?.closest?.('button');
    if (!b || b.disabled || b.dataset.noClickSound) return;
    sfx.play('click');
  }, true);
}

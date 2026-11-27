// 音の土台：AudioContext を最初のタップで作る（作れなければ何もしない）。BGM 用と効果音用の音量。
// 音の設定は 3つ：'all'（音あり）→ 'bgm-off'（BGM なし）→ 'muted'（音なし）。localStorage に保存（try/catch）。
// 画面が隠れたら止める（visibilitychange で suspend / resume）。
// テストでは createEngine({ storage, AudioContextClass, doc }) で、ブラウザなしでも作れる。
export const MODES = ['all', 'bgm-off', 'muted'];
const STORAGE_KEY = 'oni-sound';
export const MASTER_VOLUME = 0.8;
export const BGM_VOLUME = 0.32; // 効果音が埋もれないように BGM は控えめ
export const SFX_VOLUME = 0.8;
const FADE = 0.15;

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function createEngine({
  storage = safeStorage(),
  AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext ?? null,
  doc = globalThis.document ?? null,
} = {}) {
  let mode = 'all';
  try {
    const v = storage?.getItem(STORAGE_KEY);
    if (MODES.includes(v)) mode = v;
  } catch { /* 使えなければ既定のまま */ }

  let ctx = null;
  let failed = false;
  let master = null, bgm = null, sfx = null;
  let hidden = !!doc?.hidden;
  const listeners = new Set();

  const bgmOn = () => mode === 'all';
  const sfxOn = () => mode !== 'muted';

  function applyGains(fade = FADE) {
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      for (const [node, on, vol] of [[bgm, bgmOn(), BGM_VOLUME], [sfx, sfxOn(), SFX_VOLUME]]) {
        node.gain.cancelScheduledValues(t);
        node.gain.setValueAtTime(node.gain.value, t);
        node.gain.linearRampToValueAtTime(on ? vol : 0, t + fade);
      }
    } catch { /* 音はおまけ */ }
  }

  function notify() {
    for (const fn of listeners) { try { fn(mode); } catch (e) { console.error(e); } }
  }

  // ユーザーの操作の中で呼ぶ。作れたら AudioContext、だめなら null
  function unlock() {
    if (!ctx && !failed && AudioContextClass) {
      try {
        ctx = new AudioContextClass({ latencyHint: 'interactive' });
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 4;
        comp.attack.value = 0.001; comp.release.value = 0.2;
        master = ctx.createGain();
        master.gain.value = MASTER_VOLUME;
        bgm = ctx.createGain();
        sfx = ctx.createGain();
        bgm.gain.value = bgmOn() ? BGM_VOLUME : 0;
        sfx.gain.value = sfxOn() ? SFX_VOLUME : 0;
        bgm.connect(master); sfx.connect(master);
        master.connect(comp); comp.connect(ctx.destination);
        notify();
      } catch (e) {
        failed = true; ctx = null;
        console.warn('audio unavailable', e);
      }
    }
    if (ctx && !hidden && ctx.state !== 'running') {
      try { ctx.resume()?.catch?.(() => {}); } catch { /* */ }
    }
    return ctx;
  }

  function setMode(m) {
    if (!MODES.includes(m)) return mode;
    mode = m;
    try { storage?.setItem(STORAGE_KEY, mode); } catch { /* 保存できなくても今は効く */ }
    applyGains();
    notify();
    return mode;
  }

  function cycleMode() {
    return setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length]);
  }

  // setMuted('all') 音なし / setMuted('bgm') BGM だけなし / setMuted('none') 音あり
  function setMuted(which) {
    return setMode(which === 'all' ? 'muted' : which === 'bgm' ? 'bgm-off' : 'all');
  }

  function setHidden(h) {
    hidden = !!h;
    if (!ctx) return;
    try {
      if (hidden) ctx.suspend()?.catch?.(() => {});
      else ctx.resume()?.catch?.(() => {});
    } catch { /* */ }
    notify();
  }

  const onVisibility = () => setHidden(doc.hidden);
  const onGesture = () => unlock();
  const GESTURES = ['pointerdown', 'touchend', 'keydown', 'click'];
  if (doc?.addEventListener) {
    doc.addEventListener('visibilitychange', onVisibility);
    for (const g of GESTURES) doc.addEventListener(g, onGesture, true);
  }

  function dispose() {
    if (doc?.removeEventListener) {
      doc.removeEventListener('visibilitychange', onVisibility);
      for (const g of GESTURES) doc.removeEventListener(g, onGesture, true);
    }
    listeners.clear();
  }

  return {
    unlock,
    context: () => ctx,
    bgmBus: () => bgm,
    sfxBus: () => sfx,
    getMode: () => mode,
    setMode, cycleMode, setMuted,
    bgmOn, sfxOn,
    isHidden: () => hidden,
    setHidden,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    dispose,
  };
}

// ゲームで使う 1つだけの音の土台（ブラウザがなければ何もしない）
export const engine = createEngine();

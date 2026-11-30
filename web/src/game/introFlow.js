// オープニング動画（仕様 22章）の決まり。DOM なしの計算だけ（画面は screens/intro.js）。
// - はじめて開いたときだけ流す。挑戦状のリンク（#c-…）・見たことがある・再生できない端末では流さない
// - 見たことは localStorage に保存（使えなければ毎回「見ていない」扱い。止まらない）
// - 流れ：tap（タップ待ち）→ loading（最初のコマ待ち）→ playing → done。読めない・止まったらすぐ done（スタートへ）

export const INTRO_KEY = 'oni-intro-seen';
export const INTRO_SRC = 'intro/intro.mp4';
export const INTRO_POSTER = 'intro/intro-poster.jpg';
// H.264 Main@3.1 + AAC-LC（docs/design/intro/intro.mp4）
export const INTRO_MIME = 'video/mp4; codecs="avc1.4D401F, mp4a.40.2"';
// タップしてから最初のコマが出るまで（または再生中に進まなくなってから）待つ長さ
export const STALL_MS = 4000;

export function readSeen(storage) {
  try { return storage?.getItem(INTRO_KEY) === '1'; } catch { return false; }
}

// 保存できたら true
export function markSeen(storage) {
  try {
    if (!storage) return false;
    storage.setItem(INTRO_KEY, '1');
    return true;
  } catch { return false; }
}

export function shouldShowIntro({ challenge, seen, canPlay }) {
  return !challenge && !seen && !!canPlay;
}

// 状態 state にできごと ev が来たら、次の状態と、することを返す。
// ev：'tap' | 'frame'（最初のコマが出た）| 'ended' | 'skip' | 'error' | 'stall'
// action：'play'（音つきで再生）| 'start'（スタート画面へ）| null
export function introStep(state, ev) {
  const stay = { state, action: null };
  if (state === 'done') return stay;
  if (ev === 'skip' || ev === 'error') return { state: 'done', action: 'start' };
  if (state === 'tap') return ev === 'tap' ? { state: 'loading', action: 'play' } : stay;
  if (ev === 'stall' || ev === 'ended') return { state: 'done', action: 'start' };
  if (state === 'loading' && ev === 'frame') return { state: 'playing', action: null };
  return stay;
}

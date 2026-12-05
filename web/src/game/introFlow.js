// オープニング動画（仕様 22章）の決まり。DOM なしの計算だけ（画面は screens/intro.js）。
// - はじめて開いたときだけ流す。果たし状のリンク（#c-…）・見たことがある・再生できない端末では流さない
// - 見たことは localStorage に保存（使えなければ毎回「見ていない」扱い。止まらない）
// - 流れ：tap（タップ待ち）→ loading（最初のコマ待ち）→ playing → done。読めない・止まったらすぐ done（スタートへ）

export const INTRO_KEY = 'oni-intro-seen';
export const INTRO_SRC = 'intro/intro.mp4';
export const INTRO_POSTER = 'intro/intro-poster.jpg';
// H.264 Main@3.1 + AAC-LC（docs/design/intro/intro.mp4）
export const INTRO_MIME = 'video/mp4; codecs="avc1.4D401F, mp4a.40.2"';
// タップしてから最初のコマが出るまで待つ長さ（スマホの回線で 5MB の頭を読むぶん、長めに）
export const FIRST_FRAME_MS = 8000;
// 再生中に進まなくなってから待つ長さ（ふつうのバッファ待ちでは終わらせない）
export const MID_STALL_MS = 6000;
// 見張りの1回の間隔として数えるのはここまで（隠れていて時計がとんだぶんは数えない）
const MAX_STEP_MS = 1000;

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
// 'start' のときの seen：最後まで見た・スキップしたときだけ true（読めない・止まったときは次の訪問でまた流す）
export function introStep(state, ev) {
  const stay = { state, action: null };
  if (state === 'done') return stay;
  if (ev === 'skip') return { state: 'done', action: 'start', seen: true };
  if (ev === 'error') return { state: 'done', action: 'start', seen: false };
  if (state === 'tap') return ev === 'tap' ? { state: 'loading', action: 'play' } : stay;
  if (ev === 'ended') return { state: 'done', action: 'start', seen: true };
  if (ev === 'stall') return { state: 'done', action: 'start', seen: false };
  if (state === 'loading' && ev === 'frame') return { state: 'playing', action: null };
  return stay;
}

// 止まりの見張り（タップのあと、だいたい 500ms ごとに stallTick を呼ぶ）。止まったら true。
// loading：最初のコマまで FIRST_FRAME_MS。playing：currentTime が MID_STALL_MS 進まなければ止まり。
// 画面が隠れているあいだと、隠れていて時計がとんだぶん（MAX_STEP_MS より長い間隔）は数えない
export function createStallWatch() {
  return { waited: 0, last: null, lastTime: null };
}

export function stallTick(w, { now, hidden, state, currentTime }) {
  const dt = w.last === null ? 0 : Math.min(MAX_STEP_MS, Math.max(0, now - w.last));
  w.last = now;
  if (hidden) return false;
  if (state === 'loading') {
    w.waited += dt;
    return w.waited > FIRST_FRAME_MS;
  }
  if (state === 'playing') {
    if (currentTime !== w.lastTime) { w.lastTime = currentTime; w.waited = 0; return false; }
    w.waited += dt;
    return w.waited > MID_STALL_MS;
  }
  return false;
}

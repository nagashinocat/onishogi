// 音の部品（BGM と効果音で共通）。ファイルを使わず、その場で Web Audio のノードを組む。
// どれも (ctx, out, t, ...) で、t に鳴り始める。鳴り終わったノードは stop で自然に消える。
const noiseCache = new WeakMap();

export const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);

export function noiseBuffer(ctx) {
  let b = noiseCache.get(ctx);
  if (!b) {
    const len = Math.floor(ctx.sampleRate * 1.5);
    b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let s = 12345; // 毎回同じノイズ（乱数は使わない）
    for (let i = 0; i < len; i++) { s = (Math.imul(s, 1103515245) + 12345) | 0; d[i] = ((s >>> 8) & 0xffff) / 32768 - 1; }
    noiseCache.set(ctx, b);
  }
  return b;
}

// 速く立ち上がって、指数で消える音量の形
function envGain(ctx, out, t, peak, attack, decay) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

// 単純な音：wave の音程を f0 → f1 に動かす
export function tone(ctx, out, t, { wave = 'sine', f0 = 440, f1 = f0, glide = 0.1, attack = 0.005, decay = 0.2, vel = 0.5, lp = 0 } = {}) {
  const o = ctx.createOscillator();
  o.type = wave;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + glide);
  const g = envGain(ctx, out, t, vel, attack, decay);
  if (lp) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = lp;
    o.connect(f); f.connect(g);
  } else o.connect(g);
  o.start(t); o.stop(t + attack + decay + 0.05);
  return o;
}

// フィルターを通したノイズ（打撃・風切り・泡・爆発の素）
export function noise(ctx, out, t, { type = 'bandpass', freq = 1000, freq1 = freq, sweep = 0.1, q = 1, attack = 0.002, decay = 0.1, vel = 0.5, rate = 1 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  src.playbackRate.value = rate;
  const f = ctx.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (freq1 !== freq) f.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t + sweep);
  const g = envGain(ctx, out, t, vel, attack, decay);
  src.connect(f); f.connect(g);
  const off = ((t * 7919) % 1); // 毎回少しちがう所から読む（同じ音色が続かないように）
  src.start(t, off); src.stop(t + attack + decay + 0.05);
  return src;
}

// 太鼓（ドン）：音程が下がるサイン波＋こもったノイズ
export function taiko(ctx, out, t, { vel = 0.8, pitch = 1, decay = 0.45 } = {}) {
  tone(ctx, out, t, { wave: 'sine', f0: 150 * pitch, f1: 52 * pitch, glide: 0.18, attack: 0.003, decay, vel });
  tone(ctx, out, t, { wave: 'triangle', f0: 240 * pitch, f1: 90 * pitch, glide: 0.06, attack: 0.002, decay: 0.08, vel: vel * 0.35 });
  noise(ctx, out, t, { type: 'lowpass', freq: 900, freq1: 250, sweep: 0.08, q: 0.7, decay: 0.09, vel: vel * 0.5 });
}

// 太鼓のふち（カッ）
export function ka(ctx, out, t, { vel = 0.4 } = {}) {
  noise(ctx, out, t, { type: 'bandpass', freq: 3200, q: 2.5, decay: 0.035, vel });
  tone(ctx, out, t, { wave: 'triangle', f0: 1250, f1: 900, glide: 0.03, decay: 0.03, vel: vel * 0.5 });
}

// 三味線っぽい撥弦：短いノコギリ波＋閉じていくローパス（＋ばちの「ペン」）
export function shamisen(ctx, out, t, freq, { vel = 0.35, decay = 0.35, bright = 3200 } = {}) {
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(freq * 1.012, t);
  o.frequency.exponentialRampToValueAtTime(freq, t + 0.03); // はじいた瞬間に少し高い（さわり）
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass'; f.Q.value = 4;
  f.frequency.setValueAtTime(bright, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(200, freq * 1.5), t + decay * 0.6);
  const g = envGain(ctx, out, t, vel, 0.002, decay);
  o.connect(f); f.connect(g);
  o.start(t); o.stop(t + decay + 0.05);
  noise(ctx, out, t, { type: 'highpass', freq: 2500, decay: 0.012, vel: vel * 0.25 });
}

// 琴っぽい撥弦：三角波＋倍音のサイン。余韻が長め
export function koto(ctx, out, t, freq, { vel = 0.3, decay = 0.9 } = {}) {
  tone(ctx, out, t, { wave: 'triangle', f0: freq * 1.006, f1: freq, glide: 0.04, attack: 0.002, decay, vel, lp: Math.min(6000, freq * 6) });
  tone(ctx, out, t, { wave: 'sine', f0: freq * 2, attack: 0.002, decay: decay * 0.4, vel: vel * 0.3 });
  tone(ctx, out, t, { wave: 'sine', f0: freq * 3, attack: 0.002, decay: decay * 0.15, vel: vel * 0.12 });
}

// 篠笛っぽい笛：サイン波＋遅れて入るビブラート＋息のノイズ
export function flute(ctx, out, t, freq, dur, { vel = 0.22, vib = 0.012 } = {}) {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq * 0.985, t);
  o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
  const lfo = ctx.createOscillator();
  lfo.type = 'sine'; lfo.frequency.value = 5.6;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, t);
  depth.gain.linearRampToValueAtTime(freq * vib, t + Math.min(0.35, dur * 0.6));
  lfo.connect(depth); depth.connect(o.frequency);
  const h = ctx.createOscillator(); // 少しの倍音
  h.type = 'triangle'; h.frequency.value = freq * 2;
  const hg = ctx.createGain(); hg.gain.value = 0.06;
  h.connect(hg);
  const g = ctx.createGain();
  const rel = 0.08;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vel, t + 0.04);
  g.gain.setValueAtTime(vel * 0.85, t + Math.max(0.05, dur - rel));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
  o.connect(g); hg.connect(g); g.connect(out);
  const end = t + dur + rel + 0.05;
  o.start(t); lfo.start(t); h.start(t);
  o.stop(end); lfo.stop(end); h.stop(end);
  noise(ctx, out, t, { type: 'bandpass', freq: freq * 2, q: 1.5, attack: 0.02, decay: 0.08, vel: vel * 0.15 });
}

// 鈴・チャイム：サインの倍音を少しずらして重ねる
export function bell(ctx, out, t, freq, { vel = 0.25, decay = 0.8 } = {}) {
  tone(ctx, out, t, { wave: 'sine', f0: freq, decay, vel });
  tone(ctx, out, t, { wave: 'sine', f0: freq * 2.76, decay: decay * 0.4, vel: vel * 0.35 });
  tone(ctx, out, t, { wave: 'sine', f0: freq * 5.4, decay: decay * 0.15, vel: vel * 0.15 });
}

// 銅鑼：低めの金属。うなる倍音を長く
export function gong(ctx, out, t, { vel = 0.4, freq = 110, decay = 1.6 } = {}) {
  for (const [r, v, d] of [[1, 1, 1], [1.48, 0.5, 0.8], [2.13, 0.4, 0.6], [2.95, 0.25, 0.4], [4.1, 0.15, 0.25]]) {
    tone(ctx, out, t, { wave: 'sine', f0: freq * r * 1.02, f1: freq * r, glide: 0.4, attack: 0.004, decay: decay * d, vel: vel * v * 0.6 });
  }
  noise(ctx, out, t, { type: 'bandpass', freq: 900, q: 1, decay: 0.15, vel: vel * 0.4 });
}

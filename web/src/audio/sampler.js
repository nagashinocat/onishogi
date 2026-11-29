// 録音の音色を鳴らす小さなサンプラー。音のファイルは web/public/audio/（samples.js の表）。
// prefetch() … ファイルを先に取ってくる（AudioContext がなくてよい。タイトルが出たときに呼ぶ）
// load(ctx) … 取ってきたものを1回だけ音にほどいて取っておく（最初のタップのあと）。1つでも失敗したら 'failed'
// play(ctx, out, inst, midi, t, opts) … いちばん近い録音を playbackRate で上げ下げして、音量の形をつけて鳴らす
// .mp3 を出せないホストのために、ほどけなかったら <名前>.mp3.txt（base64）も試す（ビルドで作る）。
import { SAMPLE_SET, sampleFile, nearestSample } from './samples.js';
import { base64ToArrayBuffer } from '../render/b64.js';

function decode(ctx, ab) {
  return new Promise((res, rej) => {
    try {
      const p = ctx.decodeAudioData(ab, res, rej); // 古い Safari は callback だけ
      if (p?.then) p.then(res, rej);
    } catch (e) { rej(e); }
  });
}

// 鳴りはじめの無音（mp3 の頭のすきま）を飛ばす位置（秒）
export function onsetOf(buffer, threshold = 0.02) {
  try {
    const d = buffer.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    const th = peak * threshold;
    for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > th) return Math.max(0, i / buffer.sampleRate - 0.002);
  } catch { /* */ }
  return 0;
}

export function createSampler({
  fetchImpl = globalThis.fetch ? (u) => globalThis.fetch(u) : null,
  baseUrl = import.meta.env?.BASE_URL ?? './',
  set = SAMPLE_SET,
} = {}) {
  let state = 'idle'; // idle → loading → ready / failed
  let bytes = null;   // Promise<Map<file, ArrayBuffer|null>>
  let loading = null;
  const buffers = new Map(); // file → { buffer, offset }
  const files = Object.entries(set).flatMap(([inst, s]) => s.notes.map((m) => sampleFile(inst, m)));
  const readyListeners = new Set();

  async function get(url) {
    const res = await fetchImpl(url);
    if (!res?.ok) throw new Error(`HTTP ${res?.status} ${url}`);
    return res;
  }

  function prefetch() {
    if (!bytes) {
      bytes = fetchImpl
        ? Promise.all(files.map(async (f) => {
          try { return [f, await (await get(`${baseUrl}audio/${f}.mp3`)).arrayBuffer()]; } catch { return [f, null]; }
        })).then((e) => new Map(e))
        : Promise.resolve(new Map());
    }
    return bytes;
  }

  async function decodeOne(ctx, f, ab) {
    if (ab) {
      try { return await decode(ctx, ab); } catch { /* 下の .txt を試す */ }
    }
    const text = await (await get(`${baseUrl}audio/${f}.mp3.txt`)).text();
    return decode(ctx, base64ToArrayBuffer(text));
  }

  function load(ctx) {
    if (loading) return loading;
    if (!fetchImpl || !ctx?.decodeAudioData) {
      state = 'failed';
      loading = Promise.resolve(false);
      return loading;
    }
    state = 'loading';
    loading = (async () => {
      const got = await prefetch();
      await Promise.all(files.map(async (f) => {
        const buffer = await decodeOne(ctx, f, got.get(f) ?? null);
        buffers.set(f, { buffer, offset: onsetOf(buffer) });
      }));
    })().then(() => {
      state = 'ready';
      for (const fn of readyListeners) { try { fn(); } catch (e) { console.error(e); } }
      return true;
    }, (e) => {
      state = 'failed';
      buffers.clear();
      console.warn('samples unavailable, using synthesized music', e);
      return false;
    });
    return loading;
  }

  // opts: vel 音量, dur 長さ（秒。なければ録音の自然な長さ）, attack, release, swell（0〜1：はじめを小さくしてふくらませる）,
  //       bend（はじめの音程のずれ・半音。0へもどる）, bendTime, lp（ローパス Hz）
  // 鳴らせたら AudioBufferSourceNode、だめなら null
  function play(ctx, out, inst, midi, t, opts = {}) {
    if (state !== 'ready') return null;
    const near = nearestSample(inst, midi, set);
    if (!near) return null;
    const s = buffers.get(sampleFile(inst, near.root));
    if (!s) return null;
    const { vel = 0.5, dur = 0, attack = 0.003, release = 0.12, swell = 0, bend = 0, bendTime = 0.08, lp = 0 } = opts;
    try {
      const src = ctx.createBufferSource();
      src.buffer = s.buffer;
      const rate = near.rate;
      if (bend) {
        src.playbackRate.setValueAtTime(rate * 2 ** (bend / 12), t);
        src.playbackRate.linearRampToValueAtTime(rate, t + bendTime);
      } else src.playbackRate.value = rate;
      const g = ctx.createGain();
      const natural = (s.buffer.duration - s.offset) / rate;
      const end = dur > 0 ? Math.min(dur, natural) : natural;
      g.gain.setValueAtTime(0, t);
      if (swell > 0) {
        g.gain.linearRampToValueAtTime(vel * (1 - swell), t + attack);
        g.gain.linearRampToValueAtTime(vel, t + Math.max(attack + 0.01, end * 0.7));
      } else g.gain.linearRampToValueAtTime(vel, t + attack);
      let stopAt = t + end;
      if (dur > 0 && dur < natural) {
        g.gain.setValueAtTime(vel, t + Math.max(attack + 0.01, dur));
        g.gain.linearRampToValueAtTime(0, t + dur + release);
        stopAt = t + dur + release;
      }
      let node = src;
      if (lp) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass'; f.frequency.value = lp;
        src.connect(f); node = f;
      }
      node.connect(g); g.connect(out);
      src.start(t, s.offset);
      src.stop(stopAt + 0.02);
      return src;
    } catch (e) {
      console.warn('sampler', e);
      return null;
    }
  }

  return {
    prefetch, load, play,
    state: () => state,
    ready: () => state === 'ready',
    files: () => files.slice(),
    buffer: (inst, root) => buffers.get(sampleFile(inst, root))?.buffer ?? null,
    // 自分で組みたいとき（法螺貝など）：{ buffer, offset, rate } か null
    pick(inst, midi) {
      if (state !== 'ready') return null;
      const near = nearestSample(inst, midi, set);
      const s = near && buffers.get(sampleFile(inst, near.root));
      return s ? { buffer: s.buffer, offset: s.offset, rate: near.rate } : null;
    },
    onReady(fn) { readyListeners.add(fn); return () => readyListeners.delete(fn); },
  };
}

// ゲームで使う 1つだけのサンプラー（ブラウザでないときは何も取りにいかない）
export const sampler = createSampler(globalThis.document ? {} : { fetchImpl: null });

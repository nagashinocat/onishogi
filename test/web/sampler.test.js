import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_SET, nearestSample, sampleRange, sampleFile } from '../../web/src/audio/samples.js';
import { createSampler, onsetOf } from '../../web/src/audio/sampler.js';
import { TRACK_DATA, makeSampledDefs } from '../../web/src/audio/tracks.js';
import { createEngine } from '../../web/src/audio/engine.js';
import { createMusic, TRACKS, scheduleTrack } from '../../web/src/audio/music.js';
import { horagaiSampled } from '../../web/src/audio/sfx.js';

// ---- 小さな偽の AudioContext ----
function fakeParam() {
  return {
    value: 0, events: [],
    setValueAtTime(v, t) { this.events.push(['set', v, t]); return this; },
    linearRampToValueAtTime(v, t) { this.events.push(['lin', v, t]); return this; },
    exponentialRampToValueAtTime(v, t) { this.events.push(['exp', v, t]); return this; },
    setTargetAtTime() { return this; }, cancelScheduledValues() { return this; },
  };
}
function fakeNode(extra = {}) {
  return {
    connect(d) { return d; }, disconnect() {}, start(...a) { this.started = a; }, stop() {},
    gain: fakeParam(), frequency: fakeParam(), detune: fakeParam(), Q: fakeParam(), playbackRate: fakeParam(),
    type: '', buffer: null, ...extra,
  };
}
const fakeBuffer = (name) => {
  const d = new Float32Array(1000);
  d.fill(0.5, 100); // 100 サンプルの無音のあとに鳴る
  return { name, duration: 1000 / 1000, sampleRate: 1000, length: 1000, getChannelData: () => d };
};
class FakeCtx {
  constructor({ decodeFails = () => false } = {}) {
    this.currentTime = 0; this.sampleRate = 48000; this.state = 'running'; this.destination = fakeNode();
    this.sources = []; this.decodeFails = decodeFails;
  }
  createGain() { return fakeNode(); }
  createOscillator() { return fakeNode(); }
  createBiquadFilter() { return fakeNode(); }
  createBufferSource() { const n = fakeNode(); this.sources.push(n); return n; }
  createDynamicsCompressor() { return fakeNode({ threshold: fakeParam(), knee: fakeParam(), ratio: fakeParam(), attack: fakeParam(), release: fakeParam() }); }
  createBuffer(ch, len, sr) { return fakeBuffer('noise', len, sr); }
  decodeAudioData(ab) {
    const name = new TextDecoder().decode(ab);
    return this.decodeFails(name) ? Promise.reject(new Error('bad data')) : Promise.resolve(fakeBuffer(name));
  }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
}
const enc = (s) => new TextEncoder().encode(s).buffer;
// 偽の fetch：ファイル名をそのまま中身として返す（.txt は base64）
function fakeFetch({ fail = () => false } = {}) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    if (fail(url)) return { ok: false, status: 404 };
    const name = url.replace(/^.*audio\//, '').replace(/\.mp3(\.txt)?$/, '');
    return {
      ok: true, status: 200,
      arrayBuffer: async () => enc(name),
      text: async () => Buffer.from(`${name}`).toString('base64'),
    };
  };
  fn.calls = calls;
  return fn;
}
const noTimers = { setInterval: () => 0, clearInterval: () => {}, setTimeout: () => 0, clearTimeout: () => {} };

test('いちばん近い録音と再生速度', () => {
  const k = (m) => nearestSample('koto', m);
  assert.deepEqual(k(60), { root: 60, rate: 1 });
  assert.equal(k(61).root, 60);
  assert.ok(Math.abs(k(61).rate - 2 ** (1 / 12)) < 1e-12);
  assert.equal(k(63).root, 64);
  assert.ok(Math.abs(k(63).rate - 2 ** (-1 / 12)) < 1e-12);
  assert.equal(k(62).root, 60, '同じ近さなら下の録音を上げる');
  assert.equal(k(86).root, 84);
  assert.equal(nearestSample('taiko', 41).root, 38);
  assert.equal(nearestSample('nope', 60), null);
  // 録音の間はどれも 4半音以内（上げ下げは最大 2半音）
  for (const [inst, s] of Object.entries(SAMPLE_SET)) {
    for (let i = 1; i < s.notes.length; i++) assert.ok(s.notes[i] - s.notes[i - 1] <= 4 * 2, inst);
    const [lo, hi] = sampleRange(inst);
    for (let m = lo; m <= hi; m++) assert.ok(Math.abs(nearestSample(inst, m).root - m) <= s.spread, `${inst} ${m}`);
  }
});

test('サンプラー：読みこみ → 近い録音を、正しい速さで、頭の無音を飛ばして鳴らす', async () => {
  const fetchImpl = fakeFetch();
  const s = createSampler({ fetchImpl, baseUrl: './' });
  assert.equal(s.state(), 'idle');
  const ctx = new FakeCtx();
  assert.equal(s.play(ctx, ctx.destination, 'koto', 60, 0), null, '読む前は鳴らさない');
  s.prefetch();
  const p = s.load(ctx);
  assert.equal(s.state(), 'loading');
  assert.equal(s.load(ctx), p, '読みこみは1回だけ');
  assert.equal(await p, true);
  assert.equal(s.state(), 'ready');
  assert.equal(fetchImpl.calls.length, s.files().length, 'ファイルごとに1回だけ取ってくる');
  assert.ok(fetchImpl.calls.every((u) => u.startsWith('./audio/') && u.endsWith('.mp3')));
  const src = s.play(ctx, ctx.destination, 'koto', 63, 1.5, { vel: 0.4, dur: 0.3 });
  assert.equal(src.buffer.name, sampleFile('koto', 64));
  assert.ok(Math.abs(src.playbackRate.value - 2 ** (-1 / 12)) < 1e-12);
  assert.equal(src.started[0], 1.5);
  assert.ok(Math.abs(src.started[1] - (0.1 - 0.002)) < 1e-9, '頭の無音のすぐ手前から');
  const sh = s.play(ctx, ctx.destination, 'shakuhachi', 74, 0);
  assert.equal(sh.buffer.name, sampleFile('shakuhachi', 72));
  assert.equal(s.play(ctx, ctx.destination, 'nope', 60, 0), null);
  assert.equal(onsetOf({ sampleRate: 10, getChannelData: () => new Float32Array([0, 0, 0, 1]) }), 0.3 - 0.002);
});

test('サンプラー：.mp3 がほどけないホストでは .mp3.txt（base64）を読む', async () => {
  const fetchImpl = fakeFetch({ fail: (u) => u.endsWith('.mp3') });
  const s = createSampler({ fetchImpl, baseUrl: 'x/' });
  assert.equal(await s.load(new FakeCtx()), true);
  assert.ok(fetchImpl.calls.some((u) => u === 'x/audio/koto-60.mp3.txt'));
  assert.equal(s.ready(), true);
});

test('サンプラー：読めないときは failed（例外を出さない）', async () => {
  const s1 = createSampler({ fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(await s1.load(new FakeCtx()), false);
  assert.equal(s1.state(), 'failed');
  assert.equal(s1.play(new FakeCtx(), null, 'koto', 60, 0), null);
  // 1つだけ壊れていても、まるごと合成にもどす
  const s2 = createSampler({ fetchImpl: fakeFetch({ fail: (u) => u.includes('taiko-45') }) });
  assert.equal(await s2.load(new FakeCtx({ decodeFails: (n) => n === 'taiko-45' })), false);
  // fetch がない・decodeAudioData がない
  assert.equal(await createSampler({ fetchImpl: null }).load(new FakeCtx()), false);
  assert.equal(await createSampler({ fetchImpl: fakeFetch() }).load({}), false);
});

function setup(sampler, timers) {
  const ctx = new FakeCtx();
  const engine = createEngine({ storage: null, AudioContextClass: function () { return ctx; }, doc: null });
  const music = createMusic(engine, timers, { sampler });
  return { ctx, engine, music };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

test('BGM：録音が読めないときは合成の曲で鳴らす（止まらない）', async () => {
  const sampler = createSampler({ fetchImpl: async () => { throw new Error('offline'); } });
  let tick = null;
  const { ctx, engine, music } = setup(sampler, { ...noTimers, setInterval: (fn) => { tick = fn; return 1; }, setTimeout: () => 1 });
  music.play('title');
  engine.unlock();
  await flush(); await flush();
  assert.equal(sampler.state(), 'failed');
  music.play('battle');
  assert.equal(music.current(), 'battle');
  assert.equal(music.kind(), 'synth');
  ctx.currentTime += 0.5; tick();
  assert.equal(ctx.sources.filter((n) => n.buffer?.name?.includes('-')).length, 0, '録音の音は使っていない');
});

test('BGM：遅いときは少しだけ待って、合成で始める。届いたらくり返しの曲は録音に替える', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const base = fakeFetch();
  const sampler = createSampler({ fetchImpl: async (u) => { await gate; return base(u); } });
  const timeouts = [];
  const { engine, music } = setup(sampler, { ...noTimers, setInterval: () => 1, setTimeout: (fn, ms) => { timeouts.push([fn, ms]); return timeouts.length; } });
  music.play('title');
  engine.unlock();
  assert.equal(sampler.state(), 'loading');
  assert.equal(music.current(), null, '待っているあいだは無音');
  const wait = timeouts.find(([, ms]) => ms >= 1000 && ms <= 5000);
  assert.ok(wait, '待つのは数秒まで');
  wait[0]();
  assert.equal(music.kind(), 'synth');
  release();
  for (let i = 0; i < 5; i++) await flush();
  assert.equal(sampler.state(), 'ready');
  assert.equal(music.current(), 'title');
  assert.equal(music.kind(), 'sample');
});

test('BGM：録音が読めたら録音で鳴らす。ミュートでは止まる。速さは曲の bpm だけで決まる', async () => {
  const sampler = createSampler({ fetchImpl: fakeFetch() });
  let tick = null;
  const { ctx, engine, music } = setup(sampler, { ...noTimers, setInterval: (fn) => { tick = fn; return 1; }, setTimeout: () => 1 });
  engine.unlock();
  await sampler.load(ctx);
  for (const t of TRACKS) {
    music.play(t);
    assert.equal(music.current(), t);
    assert.equal(music.kind(), 'sample');
    for (let i = 0; i < 20; i++) { ctx.currentTime += 0.1; tick?.(); }
  }
  assert.ok(ctx.sources.some((n) => n.buffer?.name === 'taiko-38'));
  music.play('battle');
  engine.setMode('bgm-off');
  assert.equal(music.current(), null);
  engine.setMode('all');
  assert.equal(music.current(), 'battle');
  // 16分音符の長さ：戦いの速さの設定は関係なく、表の bpm から
  const before = ctx.sources.length;
  const starts = [];
  const defs = makeSampledDefs({ play: (c, o, inst, m, t) => { starts.push(t); return null; } });
  for (let i = 0; i < 32; i++) defs.battle.step(ctx, null, i, i * (60 / 150 / 4), 60 / 150 / 4);
  assert.ok(starts.length > 0);
  assert.equal(ctx.sources.length, before);
});

test('曲の表：録音した高さの範囲内、小節の中、知っている楽器だけ', () => {
  for (const [name, d] of Object.entries(TRACK_DATA)) {
    assert.ok(d.events.length > 5, name);
    const steps = d.bars * 16;
    for (const e of d.events) {
      const r = sampleRange(e.inst);
      assert.ok(r, `${name}: ${e.inst}`);
      assert.ok(e.midi >= r[0] && e.midi <= r[1], `${name}: ${e.inst} ${e.midi} は ${r}`);
      assert.ok(Number.isInteger(e.s) && e.s >= 0 && e.s < steps, `${name}: 位置 ${e.s}`);
      assert.ok(e.vel > 0 && e.vel * (d.gain ?? 1) <= 1, `${name}: 音量 ${e.vel}`);
    }
  }
  for (const n of ['title', 'strategy', 'battle']) assert.equal(TRACK_DATA[n].loop, true);
  for (const n of ['win', 'lose']) { assert.equal(TRACK_DATA[n].loop, false); assert.equal(TRACK_DATA[n].next, 'title'); }
  // くり返しの曲は 15〜30秒
  for (const n of ['title', 'strategy', 'battle']) {
    const sec = TRACK_DATA[n].bars * 4 * 60 / TRACK_DATA[n].bpm;
    assert.ok(sec >= 15 && sec <= 30, `${n} ${sec}`);
  }
  for (const t of TRACKS) assert.ok(TRACK_DATA[t]);
});

test('書き出し用：録音で組める。ジングルのあとはタイトルが続く', async () => {
  const sampler = createSampler({ fetchImpl: fakeFetch() });
  const ctx = new FakeCtx();
  await sampler.load(ctx);
  scheduleTrack(ctx, null, 'win', 0, 12, { sampler });
  assert.ok(ctx.sources.some((n) => n.buffer.name.startsWith('shamisen')));
  assert.ok(ctx.sources.some((n) => (n.started?.[0] ?? 0) > 7), 'タイトルが続く');
  // くり返しの曲は1周目のあとも同じように鳴りつづける（つなぎ目なし）
  for (const name of ['title', 'strategy', 'battle']) {
    const c2 = new FakeCtx();
    const loop = TRACK_DATA[name].bars * 4 * 60 / TRACK_DATA[name].bpm;
    scheduleTrack(c2, null, name, 0, loop * 2, { sampler });
    const first = c2.sources.filter((n) => n.started[0] < loop - 1e-6).length;
    const second = c2.sources.filter((n) => n.started[0] >= loop - 1e-6).length;
    assert.equal(second, first, name);
  }
});

test('法螺貝：録音が読めていればホルンで、読めていなければ false（合成のまま）', async () => {
  const ctx = new FakeCtx();
  assert.equal(horagaiSampled(ctx, ctx.destination, 0, createSampler({ fetchImpl: null })), false);
  const sampler = createSampler({ fetchImpl: fakeFetch() });
  await sampler.load(ctx);
  assert.equal(horagaiSampled(ctx, ctx.destination, 1, sampler), true);
  const horn = ctx.sources.filter((n) => n.buffer?.name === 'horn-45');
  assert.equal(horn.length, 2);
  const ev = horn[0].playbackRate.events;
  assert.ok(ev[0][1] < ev[1][1], 'はじめは少し低く、ずり上がる');
  assert.ok(ev.at(-1)[1] < ev[1][1], '最後はストンと下がる');
  assert.ok(ev.at(-1)[2] - 1 <= 2.2, '2秒ほど');
});

test('配る音のファイル：表のとおりにそろっていて、合計 1.5MB 以下', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const dir = new URL('../../web/public/audio/', import.meta.url);
  const want = Object.entries(SAMPLE_SET).flatMap(([inst, s]) => s.notes.map((m) => `${sampleFile(inst, m)}.mp3`)).sort();
  const have = readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort();
  assert.deepEqual(have, want);
  const total = have.reduce((a, f) => a + statSync(new URL(f, dir)).size, 0);
  assert.ok(total <= 1.5 * 1024 * 1024, `${total} bytes`);
});

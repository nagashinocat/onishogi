import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, MODES } from '../../web/src/audio/engine.js';
import { createMusic, TRACKS, screenTrack } from '../../web/src/audio/music.js';
import { createSfx, createLimiter, SFX_NAMES, eventSounds } from '../../web/src/audio/sfx.js';

// ---- 小さな偽の AudioContext（音は出さず、呼ばれた形だけ受ける） ----
function fakeParam() {
  return {
    value: 0,
    setValueAtTime() { return this; }, linearRampToValueAtTime() { return this; },
    exponentialRampToValueAtTime() { return this; }, setTargetAtTime() { return this; },
    cancelScheduledValues() { return this; }, cancelAndHoldAtTime() { return this; },
  };
}
function fakeNode(extra = {}) {
  const n = {
    connect(d) { return d; }, disconnect() {}, start() {}, stop() {},
    gain: fakeParam(), frequency: fakeParam(), detune: fakeParam(), Q: fakeParam(), playbackRate: fakeParam(), pan: fakeParam(),
    type: '', buffer: null, loop: false, onended: null,
    ...extra,
  };
  return n;
}
class FakeCtx {
  constructor() { this.currentTime = 0; this.sampleRate = 48000; this.state = 'running'; this.destination = fakeNode(); this.created = 0; }
  createGain() { this.created++; return fakeNode(); }
  createOscillator() { this.created++; return fakeNode(); }
  createBiquadFilter() { this.created++; return fakeNode(); }
  createBufferSource() { this.created++; return fakeNode(); }
  createStereoPanner() { return fakeNode(); }
  createDynamicsCompressor() { return fakeNode({ threshold: fakeParam(), knee: fakeParam(), ratio: fakeParam(), attack: fakeParam(), release: fakeParam() }); }
  createBuffer(ch, len, sr) { const d = new Float32Array(len); return { length: len, sampleRate: sr, getChannelData: () => d }; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { return Promise.resolve(); }
}

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}

const noTimers = { setInterval: () => 0, clearInterval: () => {}, setTimeout: () => 0, clearTimeout: () => {} };

test('AudioContext がない環境では、どの関数を呼んでも例外を出さない', () => {
  const engine = createEngine({ storage: null, AudioContextClass: null, doc: null });
  assert.equal(engine.unlock(), null);
  assert.equal(engine.context(), null);
  const music = createMusic(engine, noTimers);
  const sfx = createSfx(engine);
  for (const t of TRACKS) music.play(t);
  music.duck(true); music.duck(false); music.stop();
  for (const n of SFX_NAMES) assert.equal(sfx.play(n), false);
  sfx.play('no-such-sound');
  for (const m of MODES) engine.setMode(m);
  engine.cycleMode(); engine.setMuted('all'); engine.setMuted('bgm'); engine.setMuted('none');
  engine.setHidden(true); engine.setHidden(false);
  engine.dispose();
});

test('localStorage が例外を投げても動く', () => {
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const engine = createEngine({ storage: bad, AudioContextClass: null, doc: null });
  assert.equal(engine.getMode(), 'all');
  engine.cycleMode();
  assert.equal(engine.getMode(), 'bgm-off');
});

test('ミュートの保存と読みこみ（音あり → BGMなし → 音なし → 音あり）', () => {
  const storage = memStorage();
  const a = createEngine({ storage, AudioContextClass: null, doc: null });
  assert.equal(a.getMode(), 'all');
  assert.equal(a.cycleMode(), 'bgm-off');
  assert.equal(createEngine({ storage, AudioContextClass: null, doc: null }).getMode(), 'bgm-off');
  assert.equal(a.cycleMode(), 'muted');
  assert.equal(createEngine({ storage, AudioContextClass: null, doc: null }).getMode(), 'muted');
  assert.equal(a.cycleMode(), 'all');
  a.setMuted('bgm');
  assert.equal(a.getMode(), 'bgm-off');
  assert.equal(a.bgmOn(), false);
  assert.equal(a.sfxOn(), true);
  a.setMuted('all');
  assert.equal(a.sfxOn(), false);
  // 壊れた値は既定に戻す
  assert.equal(createEngine({ storage: memStorage({ 'oni-sound': 'xyz' }), AudioContextClass: null, doc: null }).getMode(), 'all');
});

test('同じ効果音を連打しても、同時に鳴るのは最大4つ。50ms 以内の重なりは間引く', () => {
  const lim = createLimiter({ max: 4, gap: 0.05 });
  let ok = 0;
  for (let i = 0; i < 12; i++) if (lim.allow('attack', i * 0.06, 1)) ok++;
  assert.equal(ok, 4);
  // 別の種類は別に数える
  assert.equal(lim.allow('ko', 0.7, 1), true);
  // 50ms 以内は間引く
  assert.equal(lim.allow('ko', 0.73, 0.1), false);
  // 鳴り終われば、また鳴らせる
  assert.equal(lim.allow('attack', 5, 1), true);
});

test('偽の AudioContext で、すべての効果音と曲が例外なく組み立てられ、連打は4つまで', () => {
  const storage = memStorage();
  const engine = createEngine({ storage, AudioContextClass: FakeCtx, doc: null });
  const ctx = engine.unlock();
  assert.ok(ctx instanceof FakeCtx);
  const sfx = createSfx(engine);
  for (const n of SFX_NAMES) { ctx.currentTime += 1; assert.equal(sfx.play(n), true, n); }
  ctx.currentTime += 5;
  let ok = 0;
  for (let i = 0; i < 12; i++) { ctx.currentTime += 0.06; if (sfx.play('scheme')) ok++; } // 1秒ほど鳴る音を連打
  assert.equal(ok, 4);
  ctx.currentTime += 0.01;
  assert.equal(sfx.play('ko'), true);
  assert.equal(sfx.play('ko'), false); // 同じ時刻の重なり
  // 音なしでは鳴らさない
  engine.setMode('muted');
  ctx.currentTime += 5;
  assert.equal(sfx.play('ko'), false);

  // 曲：先読みで数小節ぶん組み立てる
  engine.setMode('all');
  let tick = null;
  const timers = { ...noTimers, setInterval: (fn) => { tick = fn; return 1; } };
  const music = createMusic(engine, timers);
  for (const t of TRACKS) {
    music.play(t);
    for (let i = 0; i < 40; i++) { ctx.currentTime += 0.1; tick?.(); }
  }
  assert.ok(ctx.created > 100);
  music.duck(true);
  music.play('battle');
  engine.setMode('bgm-off'); // BGM を止める
  music.stop();
});

test('画面ごとの曲', () => {
  assert.equal(screenTrack('title'), 'title');
  assert.equal(screenTrack('stageSelect'), 'title');
  assert.equal(screenTrack('strategy'), 'strategy');
  assert.equal(screenTrack('battle'), 'battle');
  assert.equal(screenTrack('result', { result: { winner: 'red' }, myTeam: 'red' }), 'win');
  assert.equal(screenTrack('result', { result: { winner: 'blue' }, myTeam: 'red' }), 'lose');
  assert.equal(screenTrack('result', { result: { winner: 'draw' }, myTeam: 'red' }), 'lose');
  for (const t of ['title', 'strategy', 'battle', 'win', 'lose']) assert.ok(TRACKS.includes(t));
});

// ---- 戦闘の出来事 → 効果音（見せてよい範囲だけ） ----
const units = [
  { id: 1, team: 'red', role: 'melee' }, { id: 2, team: 'red', role: 'ranged' }, { id: 3, team: 'red', role: 'balanced' },
  { id: 11, team: 'blue', role: 'melee' }, { id: 12, team: 'blue', role: 'ranged' }, { id: 13, team: 'blue', role: 'balanced' },
];
const byId = new Map(units.map((u) => [u.id, u]));
const ctxRed = { own: 'red', byId, seen: (u) => u.team === 'red' || u.id !== 12 };
const names = (evs) => eventSounds(evs, ctxRed).map(([n]) => n);

test('攻撃：近接は打撃、盾持ちへは盾、弓は発射、見えない敵の弓は打撃だけ', () => {
  assert.deepEqual(names([{ type: 'attack', from: 1, to: 11 }]), ['attack']);
  assert.deepEqual(names([{ type: 'attack', from: 11, to: 3 }]), ['shield']);
  assert.deepEqual(names([{ type: 'attack', from: 2, to: 11 }]), ['arrow']);
  assert.deepEqual(names([{ type: 'attack', from: 12, to: 1 }]), ['attack']);
  assert.deepEqual(names([{ type: 'attack', from: 1, to: 'fort:blue' }]), ['fortHit']);
  assert.deepEqual(names([{ type: 'attack', from: 3, to: 11 }]), ['slash']); // 剣はズバッ
  assert.deepEqual(names([{ type: 'attack', from: 3, to: 13 }]), ['shield']); // 盾持ちへは剣でもカン！
});

test('倒れる・薬・必殺技', () => {
  assert.deepEqual(names([{ type: 'kill', from: 1, to: 11 }]), ['ko']);
  assert.deepEqual(names([{ type: 'heal-zone', from: 1, x: 1, y: 1 }]), ['heal']);
  assert.deepEqual(names([{ type: 'potion', from: 1, potion: 'poison' }]), ['poisonLob']);
  assert.deepEqual(names([{ type: 'potion', from: 1, potion: 'bomb' }]), ['bombLob']);
  assert.deepEqual(names([{ type: 'ultimate', team: 'blue', id: 'x', hideCoords: true }]), ['ultimate']);
});

test('相手の隠れた計略は、名前だけのときは帯の音だけ', () => {
  assert.deepEqual(names([{ type: 'scheme-cast', team: 'blue', id: 'kishuu', hideCoords: true }]), ['scheme']);
  assert.deepEqual(names([{ type: 'scheme', team: 'blue', id: 'kishuu', hideCoords: true }]), []);
  assert.deepEqual(names([{ type: 'scheme', team: 'blue', id: 'otoshiana', x: 1, y: 1 }]), []);
  assert.deepEqual(names([{ type: 'object', action: 'place', kind: 'trap', team: 'blue' }]), []);
  // 見えている計略は中身の音
  assert.deepEqual(names([{ type: 'scheme', team: 'blue', id: 'bakudan', x: 1, y: 1 }]), ['explosion']);
  assert.deepEqual(names([{ type: 'scheme', team: 'red', id: 'kishuu', x: 1, y: 1 }]).length, 1);
});

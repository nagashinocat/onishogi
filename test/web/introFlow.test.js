import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INTRO_KEY, FIRST_FRAME_MS, MID_STALL_MS, readSeen, markSeen, shouldShowIntro, introStep, INTRO_MIME,
  createStallWatch, stallTick,
} from '../../web/src/game/introFlow.js';
import { ART, VIDEO, startLayout, introVideoLayout, toScreen } from '../../web/src/game/startArt.js';
import { screenTrack } from '../../web/src/audio/music.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};
const brokenStorage = {
  getItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('QuotaExceededError'); },
};

test('オープニング：はじめては流す、見たことがあれば・果たし状のリンク・再生できない端末では流さない', () => {
  assert.equal(shouldShowIntro({ challenge: false, seen: false, canPlay: true }), true);
  assert.equal(shouldShowIntro({ challenge: false, seen: true, canPlay: true }), false);
  assert.equal(shouldShowIntro({ challenge: true, seen: false, canPlay: true }), false);
  assert.equal(shouldShowIntro({ challenge: false, seen: false, canPlay: false }), false);
  assert.equal(shouldShowIntro({ challenge: true, seen: true, canPlay: false }), false);
});

test('オープニング：見たことは localStorage に保存し、次から読める', () => {
  const s = memStorage();
  assert.equal(readSeen(s), false);
  assert.equal(markSeen(s), true);
  assert.equal(s.m.get(INTRO_KEY), '1');
  assert.equal(readSeen(s), true);
});

test('オープニング：localStorage が使えなくても止まらない（見ていない扱い、保存は失敗を返すだけ）', () => {
  assert.equal(readSeen(brokenStorage), false);
  assert.equal(markSeen(brokenStorage), false);
  assert.equal(readSeen(null), false);
  assert.equal(markSeen(null), false);
  assert.equal(readSeen(undefined), false);
});

test('オープニングの流れ：タップ → 読みこみ → 最初のコマ → 終わり／スキップでスタートへ', () => {
  let r = introStep('tap', 'tap');
  assert.deepEqual(r, { state: 'loading', action: 'play' });
  r = introStep('loading', 'frame');
  assert.deepEqual(r, { state: 'playing', action: null });
  // 最後まで見た・スキップした → 見たことを保存する
  assert.deepEqual(introStep('playing', 'ended'), { state: 'done', action: 'start', seen: true });
  assert.deepEqual(introStep('playing', 'skip'), { state: 'done', action: 'start', seen: true });
  assert.deepEqual(introStep('loading', 'skip'), { state: 'done', action: 'start', seen: true });
  assert.deepEqual(introStep('tap', 'skip'), { state: 'done', action: 'start', seen: true });
});

test('オープニングの流れ：読めない・止まったら、すぐスタートへ（どの段階でも）。見たことにはしない（次も流す）', () => {
  for (const st of ['tap', 'loading', 'playing']) {
    assert.deepEqual(introStep(st, 'error'), { state: 'done', action: 'start', seen: false }, st);
  }
  assert.deepEqual(introStep('loading', 'stall'), { state: 'done', action: 'start', seen: false });
  assert.deepEqual(introStep('playing', 'stall'), { state: 'done', action: 'start', seen: false });
  // タップ前は読みこみ中でも待つ（タップを待っているだけ）
  assert.deepEqual(introStep('tap', 'stall'), { state: 'tap', action: null });
});

// 見張り：500ms ごとに呼ぶ想定
function feed(w, steps) {
  let now = 0, out = false;
  for (const s of steps) { now += s.dt ?? 500; out = stallTick(w, { now, hidden: !!s.hidden, state: s.state, currentTime: s.t ?? 0 }) || out; if (out) break; }
  return out;
}
const rep = (n, s) => Array.from({ length: n }, () => s);

test('止まりの見張り：最初のコマは FIRST_FRAME_MS まで待つ（4秒ではやめない）', () => {
  assert.ok(FIRST_FRAME_MS >= 7000 && MID_STALL_MS >= 5000);
  assert.equal(feed(createStallWatch(), rep(12, { state: 'loading' })), false); // 6秒：まだ待つ
  assert.equal(feed(createStallWatch(), rep(Math.ceil(FIRST_FRAME_MS / 500) + 2, { state: 'loading' })), true);
});

test('止まりの見張り：再生中は MID_STALL_MS のあいだ進まなければ止まり。進んでいれば何秒でもよい', () => {
  const going = Array.from({ length: 60 }, (_, i) => ({ state: 'playing', t: i * 0.5 }));
  assert.equal(feed(createStallWatch(), going), false);
  // 4秒の読みこみ待ち（ふつうのバッファ）は止まりにしない
  assert.equal(feed(createStallWatch(), [{ state: 'playing', t: 1 }, ...rep(8, { state: 'playing', t: 1 }), { state: 'playing', t: 1.5 }]), false);
  assert.equal(feed(createStallWatch(), [{ state: 'playing', t: 1 }, ...rep(Math.ceil(MID_STALL_MS / 500) + 2, { state: 'playing', t: 1 })]), true);
});

test('止まりの見張り：画面が隠れているあいだは数えない（もどったあとの長い間隔も数えない）', () => {
  const w = createStallWatch();
  // 最初のコマ待ちの途中で 5 分隠れる → もどってもすぐには止まりにしない
  const steps = [...rep(6, { state: 'loading' }), ...rep(600, { state: 'loading', hidden: true }), { state: 'loading', dt: 60000 }, ...rep(4, { state: 'loading' })];
  assert.equal(feed(w, steps), false);
  // 再生中に隠れて止まっていても止まりにしない
  assert.equal(feed(createStallWatch(), [{ state: 'playing', t: 2 }, ...rep(100, { state: 'playing', t: 2, hidden: true }), { state: 'playing', t: 2 }]), false);
  // タップ待ち・終わったあとは数えない
  assert.equal(feed(createStallWatch(), rep(100, { state: 'tap' })), false);
  assert.equal(feed(createStallWatch(), rep(100, { state: 'done' })), false);
});

test('オープニングの流れ：終わったあとは何が来ても何もしない（2回スタートへ行かない）', () => {
  for (const ev of ['tap', 'frame', 'ended', 'skip', 'error', 'stall']) {
    assert.deepEqual(introStep('done', ev), { state: 'done', action: null }, ev);
  }
  // 関係ないできごとはそのまま
  assert.deepEqual(introStep('playing', 'frame'), { state: 'playing', action: null });
  assert.deepEqual(introStep('playing', 'tap'), { state: 'playing', action: null });
  assert.deepEqual(introStep('loading', 'tap'), { state: 'loading', action: null });
});

test('オープニングの動画は H.264 + AAC の mp4 として確かめる', () => {
  assert.match(INTRO_MIME, /^video\/mp4; codecs="avc1\.[0-9A-F]{6}, mp4a\.40\.2"$/);
});

test('動画の置きかた：最後のコマの絵が、本物のスタート画面の絵とぴったり重なる（スマホ3種ほか）', () => {
  // 動画の中で絵は startLayout(720, 1280) の位置に描いてある（dev/promo2/main3.js の縦版）
  const inVideo = startLayout(VIDEO.width, VIDEO.height);
  for (const [w, h] of [[390, 844], [375, 667], [430, 932], [360, 780], [768, 1024], [1280, 720], [844, 390]]) {
    const V = introVideoLayout(w, h);
    const s = V.w / VIDEO.width;
    assert.ok(Math.abs(V.h / VIDEO.height - s) < 1e-9, `${w}x${h}: 縦横比を変えない`);
    const artInVideo = { x: V.x + inVideo.x * s, y: V.y + inVideo.y * s, w: inVideo.w * s, h: inVideo.h * s };
    const L = startLayout(w, h);
    for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(artInVideo[k] - L[k]) < 0.01, `${w}x${h} ${k}: ${artInVideo[k]} vs ${L[k]}`);
    // 巻物も同じ場所
    const sc = toScreen({ x: artInVideo.x, y: artInVideo.y, scale: inVideo.scale * s }, ART.scroll);
    assert.ok(Math.abs(sc.x - L.scroll.x) < 0.01 && Math.abs(sc.y - L.scroll.y) < 0.01);
  }
});

test('動画の置きかた：スマホ3種では画面いっぱい（すき間なし）', () => {
  for (const [w, h] of [[390, 844], [375, 667], [430, 932]]) {
    const V = introVideoLayout(w, h);
    assert.ok(V.x <= 0.5 && V.y <= 0.5 && V.x + V.w >= w - 0.5 && V.y + V.h >= h - 0.5, `${w}x${h}: ${JSON.stringify(V)}`);
  }
});

test('オープニングの画面では BGM を鳴らさない（動画の音だけ）', () => {
  assert.equal(screenTrack('intro'), null);
  assert.equal(screenTrack('start'), 'title');
});

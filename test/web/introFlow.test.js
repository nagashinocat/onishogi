import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INTRO_KEY, STALL_MS, readSeen, markSeen, shouldShowIntro, introStep, INTRO_MIME,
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

test('オープニング：はじめては流す、見たことがあれば・挑戦状のリンク・再生できない端末では流さない', () => {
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
  assert.deepEqual(introStep('playing', 'ended'), { state: 'done', action: 'start' });
  assert.deepEqual(introStep('playing', 'skip'), { state: 'done', action: 'start' });
  assert.deepEqual(introStep('loading', 'skip'), { state: 'done', action: 'start' });
  assert.deepEqual(introStep('tap', 'skip'), { state: 'done', action: 'start' });
});

test('オープニングの流れ：読めない・止まったら、すぐスタートへ（どの段階でも）', () => {
  for (const st of ['tap', 'loading', 'playing']) {
    assert.deepEqual(introStep(st, 'error'), { state: 'done', action: 'start' }, st);
  }
  assert.deepEqual(introStep('loading', 'stall'), { state: 'done', action: 'start' });
  assert.deepEqual(introStep('playing', 'stall'), { state: 'done', action: 'start' });
  // タップ前は読みこみ中でも待つ（タップを待っているだけ）
  assert.deepEqual(introStep('tap', 'stall'), { state: 'tap', action: null });
  assert.ok(STALL_MS >= 3000 && STALL_MS <= 5000);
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

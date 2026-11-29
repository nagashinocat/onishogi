import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ART, startLayout, toScreen } from '../../web/src/game/startArt.js';

const PHONES = [[390, 844], [375, 667], [430, 932]];
const OTHERS = [[360, 780], [320, 568], [412, 915], [768, 1024], [1280, 720], [844, 390]];
const inside = (r, w, h) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= w + 0.5 && r.y + r.h <= h + 0.5;

test('スタートの絵：スマホ3種では画面いっぱい（すき間なし）で、巻物とロゴが切れない', () => {
  for (const [w, h] of PHONES) {
    const L = startLayout(w, h);
    assert.ok(L.x <= 0.5 && L.y <= 0.5, `${w}x${h}: 左上にすき間`);
    assert.ok(L.x + L.w >= w - 0.5 && L.y + L.h >= h - 0.5, `${w}x${h}: 右下にすき間`);
    assert.ok(inside(L.scroll, w, h), `${w}x${h}: 巻物が切れる ${JSON.stringify(L.scroll)}`);
    assert.ok(inside(toScreen(L, ART.logo), w, h), `${w}x${h}: ロゴが切れる`);
    assert.ok(L.scroll.h >= 44 && L.scroll.w >= 200, `${w}x${h}: 巻物が小さすぎる`);
  }
});

test('スタートの絵：巻物の当たりは絵の巻物の位置に合う（390×844）', () => {
  const L = startLayout(390, 844);
  const s = 844 / ART.height; // 高さで合わせる cover
  assert.ok(Math.abs(L.scale - s) < 1e-9);
  const ox = (390 - ART.width * s) / 2;
  assert.ok(Math.abs(L.scroll.x - (ox + ART.scroll.x * s)) < 0.01);
  assert.ok(Math.abs(L.scroll.y - ART.scroll.y * s) < 0.01);
  assert.ok(Math.abs(L.scroll.w - ART.scroll.w * s) < 0.01);
  // 巻物の真ん中は画面の下のほう、横は真ん中あたり
  const cx = L.scroll.x + L.scroll.w / 2, cy = L.scroll.y + L.scroll.h / 2;
  assert.ok(Math.abs(cx - 195) < 20 && cy > 844 * 0.85, `${cx},${cy}`);
});

test('スタートの絵：横長・タブレットでも巻物とロゴは画面の中（余白は出てもよい）', () => {
  for (const [w, h] of [...PHONES, ...OTHERS]) {
    const L = startLayout(w, h);
    assert.ok(inside(L.scroll, w, h), `${w}x${h}: 巻物 ${JSON.stringify(L.scroll)}`);
    assert.ok(inside(toScreen(L, ART.logo), w, h), `${w}x${h}: ロゴ`);
    assert.ok(Math.abs(L.w / L.h - ART.width / ART.height) < 1e-9, '比率は変えない');
  }
});

test('toScreen：絵の座標の長方形を画面の座標へ（拡大と位置ずらし）', () => {
  const L = { x: -10, y: 5, scale: 0.5, w: 0, h: 0 };
  assert.deepEqual(toScreen(L, { x: 100, y: 200, w: 40, h: 20 }), { x: 40, y: 105, w: 20, h: 10 });
});

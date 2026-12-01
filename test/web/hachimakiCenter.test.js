// はちまきの日の丸が顔の真ん中に来る：中心の x は髪の帯の真ん中ではなく、目の真ん中にそろえる。
// 髪が片側だけもこもこで、帯の真ん中が顔からずれた作り物の頭でも、日の丸（u = 0.5）と結び目は目の真ん中の x に来る
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// node には document がないので、何を呼んでも何かを返す空の DOM を置く（布の画像の絵は見ない）
function stub() {
  const store = {};
  const f = function () {};
  return new Proxy(f, {
    get(_, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.iterator) return function* () {};
      if (k in store) return store[k];
      return stub();
    },
    set(_, k, v) { store[k] = v; return true; },
    apply() { return stub(); },
  });
}
globalThis.document ??= stub();
const { eyeMidX, hachimakiCenter, dressFit } = await import('../../web/src/render/dress/fit.js');
const { hachimakiShell, hachimakiKnot } = await import('../../web/src/render/dress/shells.js');

test('eyeMidX：左右の目の点の数がちがっても、目の高さから外れた点があっても、目の真ん中を返す', () => {
  const pts = [];
  for (let i = 0; i < 60; i++) pts.push([0.17 - 0.15 + (i % 6) * 0.01 - 0.025, 0.17 + (i % 5) * 0.005]); // 左目（多い）
  for (let i = 0; i < 25; i++) pts.push([0.17 + 0.15 + (i % 6) * 0.01 - 0.025, 0.17 + (i % 5) * 0.005]); // 右目
  pts.push([-0.6, 0.33], [0.9, 0.0]); // 弦・口の影など（目の高さでない）
  assert.ok(Math.abs(eyeMidX(pts) - 0.17) < 0.01);
  assert.equal(eyeMidX(pts.slice(0, 5)), null);
});

test('hachimakiCenter：顔がわかれば x は顔の真ん中、わからない・遠すぎるときは髪の帯の真ん中', () => {
  const band = { c: [0, 0.45, 0.02] };
  assert.deepEqual(hachimakiCenter({ band, faceX: 0.17 }), [0.17, 0.02]);
  assert.deepEqual(hachimakiCenter({ band, faceX: null }), [0, 0.02]);
  assert.deepEqual(hachimakiCenter({ band, faceX: 0.9 }), [0, 0.02]);
});

// 作り物の頭：髪の色の球（中心 x = FACE）の正面に黒い目2つ、右側（+x）にだけ髪のこぶ。全部が頭の骨（2番）
const FACE = 0.2;
function fakeHead() {
  const head = new THREE.SphereGeometry(0.6, 96, 48);
  head.translate(FACE, 0.3, 0.05);
  const lump = new THREE.SphereGeometry(0.3, 24, 12);
  lump.translate(0.85, 0.46, 0.0);
  const luv = lump.attributes.uv;
  for (let i = 0; i < luv.count; i++) luv.setXY(i, 0.75, 0.5); // こぶは後ろの髪の色だけ
  const geo = mergeGeometries([head, lump]);
  const n = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0).map((_, k) => (k % 4 === 0 ? 2 : 0)), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(n * 4).fill(0).map((_, k) => (k % 4 === 0 ? 1 : 0)), 4));
  // 色の画像：髪の灰色。正面（u = 0.25）の目の高さに、左右対称の黒い点
  const W = 256, H = 128, px = new Uint8Array(W * H * 4);
  const vEye = 1 - Math.acos((0.18 - 0.3) / 0.6) / Math.PI; // y = 0.18 の高さの v
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4;
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    const eye = [0.25 - 0.045, 0.25 + 0.045].some((ue) => Math.hypot((u - ue) * 2, v - vEye) < 0.03);
    px[k] = eye ? 10 : 200; px[k + 1] = eye ? 10 : 190; px[k + 2] = eye ? 10 : 180; px[k + 3] = 255;
  }
  const map = new THREE.DataTexture(px, W, H);
  const material = new THREE.MeshStandardMaterial({ map });
  const mesh = new THREE.SkinnedMesh(geo, material);
  const root = new THREE.Group();
  root.add(mesh);
  return { key: 'red-test', root, material };
}

test('髪の帯の真ん中が顔からずれても、日の丸（u = 0.5）と結び目は顔の真ん中の x に来る', () => {
  const tpl = fakeHead();
  const fit = dressFit(tpl);
  assert.ok(Math.abs(fit.band.c[0] - FACE) > 0.1, `帯の真ん中 ${fit.band.c[0]} が顔からずれている（作り物のつもりどおり）`);
  assert.ok(Math.abs(fit.faceX - FACE) < 0.02, `目の真ん中 ${fit.faceX}`);
  const shell = hachimakiShell(tpl, fit, 0xf6efe4, 0xe8384f);
  const pos = shell.geometry.attributes.position, uv = shell.geometry.attributes.uv;
  // 布の真正面（u = 0.5 のあたり、帯の高さの中ほど）の点の x
  let sx = 0, m = 0;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(uv.getX(i) - 0.5) < 0.02 && uv.getY(i) > 0.2 && uv.getY(i) < 0.8 && pos.getZ(i) > 0.3) { sx += pos.getX(i); m++; }
  }
  assert.ok(m > 0, '真正面に布がある');
  assert.ok(Math.abs(sx / m - FACE) < 0.03, `日の丸の x ${sx / m}`);
  const knot = hachimakiKnot(fit, 0xf6efe4, 0xe8384f);
  assert.ok(Math.abs(knot.position.x - FACE) < 0.02, `結び目の x ${knot.position.x}`);
});

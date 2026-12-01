// モデルから置き場所を読む：頂点の位置・法線・色（色の画像から）・骨の重み、角・髪・縄の帯・背中の範囲。
// 置き場所は手で決めず、モデルの色から読む（8体すべてでほぼそのまま合う）。テンプレートごとに1回だけ
import * as THREE from 'three';
import { isRope, isYellow } from './common.js';

const meshCache = new WeakMap();
const fitCache = new WeakMap();

function skinnedMeshOf(tpl) {
  let mesh = null;
  tpl.root.traverse((o) => { if (!mesh && o.isSkinnedMesh) mesh = o; });
  return mesh;
}

// 色の画像の画素（読めなければ null）：{ px, w, h, flipY }
function texturePixels(map) {
  const img = map && map.image;
  if (!img) return null;
  try {
    const w = img.width, h = img.height;
    if (!(w > 0 && h > 0)) return null;
    if (img.data && ArrayBuffer.isView(img.data)) return { px: img.data, w, h, flipY: !!map.flipY }; // DataTexture
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, w, h).data;
    return ArrayBuffer.isView(px) ? { px, w, h, flipY: !!map.flipY } : null;
  } catch {
    return null; // 別オリジンなどで読めない
  }
}

// 画像の (u, v) の色（0..1）
function texel(tex, u, v, out) {
  u %= 1; v %= 1;
  if (u < 0) u += 1;
  if (v < 0) v += 1;
  if (tex.flipY) v = 1 - v;
  const k = (Math.min(tex.h - 1, Math.floor(v * tex.h)) * tex.w + Math.min(tex.w - 1, Math.floor(u * tex.w))) * 4;
  out[0] = tex.px[k] / 255; out[1] = tex.px[k + 1] / 255; out[2] = tex.px[k + 2] / 255;
  return out;
}

// 頂点ごとの色（0..1、画像の値）。色の画像が読めればそれ、なければ頂点色（代わりの形）、それもなければ灰色
function vertexColors(geo, tex) {
  const n = geo.attributes.position.count;
  const out = new Float32Array(n * 3).fill(0.5);
  const uv = geo.attributes.uv;
  if (tex && uv) {
    const c = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      texel(tex, uv.getX(i), uv.getY(i), c);
      out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2];
    }
    return out;
  }
  const col = geo.attributes.color;
  if (col) {
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      // 頂点色は線形の値なので、画像と同じ sRGB の値にそろえる
      c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).convertLinearToSRGB();
      out[i * 3] = c.r; out[i * 3 + 1] = c.g; out[i * 3 + 2] = c.b;
    }
  }
  return out;
}

// その鬼の頂点の位置・法線・色・骨の重み（骨ごと bw[i*5+骨]）
export function meshData(tpl) {
  if (meshCache.has(tpl)) return meshCache.get(tpl);
  const mesh = skinnedMeshOf(tpl);
  const geo = mesh.geometry, pos = geo.attributes.position, nor = geo.attributes.normal;
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const n = pos.count;
  const tex = texturePixels(tpl.material?.map);
  const col = vertexColors(geo, tex);
  const bw = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) bw[i * 5 + si.getComponent(i, j)] += sw.getComponent(i, j);
  const index = geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, i) => i);
  const d = { mesh, geo, pos, nor, si, sw, col, bw, n, index, tex };
  meshCache.set(tpl, d);
  return d;
}

// 目（顔の黒い点）の左右の真ん中の x。pts は黒い画素の [x, y]（モデルの座標）。
// 目の高さ（y の中ほど）から外れた点（弓の弦・口の影など）は捨て、両はしの 3% も捨てて、左右のはしの真ん中を取る。
// 両目が同じ大きさなら、点の数がかたよっても真ん中は動かない。足りなければ null
export function eyeMidX(pts, { band = 0.05, trim = 0.03, min = 20 } = {}) {
  if (pts.length < min) return null;
  const ys = pts.map((p) => p[1]).sort((a, b) => a - b);
  const my = ys[Math.floor(ys.length / 2)];
  const xs = pts.filter((p) => Math.abs(p[1] - my) < band).map((p) => p[0]).sort((a, b) => a - b);
  if (xs.length < min) return null;
  const q = (f) => xs[Math.round(f * (xs.length - 1))];
  return (q(trim) + q(1 - trim)) / 2;
}

// 顔の真ん中の x（目の真ん中）。頭の骨の、前を向いた三角形の中を色の画像で細かく見て、黒い点を集める
// （目は小さいので、頂点の色だけでは拾いきれない）。色の画像が読めなければ null
function faceCenterX(d) {
  if (!d.tex) return null;
  const uv = d.geo.attributes.uv;
  if (!uv) return null;
  const S = 6, c = [0, 0, 0], pts = [];
  for (let t = 0; t < d.index.length; t += 3) {
    const a = d.index[t], b = d.index[t + 1], e = d.index[t + 2];
    if (d.bw[a * 5 + 2] < 0.5 || d.bw[b * 5 + 2] < 0.5 || d.bw[e * 5 + 2] < 0.5) continue;
    if (d.nor.getZ(a) + d.nor.getZ(b) + d.nor.getZ(e) < 0.6) continue; // 前を向いた面だけ
    const ids = [a, b, e];
    if (ids.some((i) => d.pos.getZ(i) < 0.15 || d.pos.getY(i) < -0.1 || d.pos.getY(i) > 0.36)) continue;
    for (let p = 0; p <= S; p++) for (let q = 0; q <= S - p; q++) {
      const w = [p / S, q / S, (S - p - q) / S];
      let u = 0, v = 0, x = 0, y = 0;
      for (let k = 0; k < 3; k++) { u += w[k] * uv.getX(ids[k]); v += w[k] * uv.getY(ids[k]); x += w[k] * d.pos.getX(ids[k]); y += w[k] * d.pos.getY(ids[k]); }
      texel(d.tex, u, v, c);
      if (Math.max(c[0], c[1], c[2]) < 0.27) pts.push([x, y]);
    }
  }
  return eyeMidX(pts);
}

// はちまきの中心（上から見た位置）。おでこの日の丸がちょうど顔の真ん中に来るよう、x は顔の真ん中（目の真ん中）、
// z は髪の帯の真ん中。顔がわからなければ髪の帯の真ん中
export function hachimakiCenter(fit) {
  const ok = Number.isFinite(fit.faceX) && Math.abs(fit.faceX - fit.band.c[0]) < 0.35; // 遠すぎるのは見まちがい
  const x = ok ? fit.faceX : fit.band.c[0];
  return [x, fit.band.c[2]];
}

const acc = () => ({ min: [9, 9, 9], max: [-9, -9, -9], s: [0, 0, 0], n: 0 });
const add = (b, a) => { for (let k = 0; k < 3; k++) { b.min[k] = Math.min(b.min[k], a[k]); b.max[k] = Math.max(b.max[k], a[k]); b.s[k] += a[k]; } b.n++; };
const mean = (b, dflt = [0, 0, 0]) => (b.n ? b.s.map((v) => v / b.n) : dflt);

// 置き場所（見本の fitOf と lanternFit をまとめたもの）。結果は tpl ごとにキャッシュ
export function dressFit(tpl) {
  if (fitCache.has(tpl)) return fitCache.get(tpl);
  const d = meshData(tpl);
  const P = (i) => [d.pos.getX(i), d.pos.getY(i), d.pos.getZ(i)];
  const C = (i) => [d.col[i * 3], d.col[i * 3 + 1], d.col[i * 3 + 2]];
  // 角（黄色の頂点、左右）と髪のてっぺんの色
  const hornA = acc(), hornB = acc(), lowA = acc(), lowB = acc(), hairTopB = acc(), hairCol = acc();
  const hornPts = [[], []];
  for (let i = 0; i < d.n; i++) {
    const p = P(i);
    const [r, g, b] = C(i);
    const yellow = isYellow(r, g, b);
    if (yellow && p[1] > 0.55) {
      const a = p[0] < 0.1 ? 0 : 1;
      add(a ? hornB : hornA, p);
      hornPts[a].push(p);
      if (p[1] < 0.66) add(a ? lowB : lowA, p);
    } else if (p[1] > 0.7 && !yellow) { add(hairTopB, p); add(hairCol, [r, g, b]); }
  }
  const horn = (h, low, dx) => {
    const c = mean(h, [dx, 0.75, 0.1]);
    return { c, base: low.n ? mean(low) : [c[0], c[1] - 0.08, c[2]], top: h.n ? h.max[1] : c[1] + 0.1 };
  };
  const ref = mean(hairCol, [0.85, 0.8, 0.75]);
  const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const chroma = (c) => c.map((v) => v / Math.max(0.02, lum(c)));
  const rc = chroma(ref);
  // 髪の帯（はちまきの高さ）の範囲と、頭の横（お面）
  const band = acc(), side = acc();
  for (let i = 0; i < d.n; i++) {
    const p = P(i);
    const cc = chroma(C(i));
    if (Math.hypot(cc[0] - rc[0], cc[1] - rc[1], cc[2] - rc[2]) > 0.25) continue;
    if (p[1] > 0.38 && p[1] < 0.52) add(band, p);
    if (p[1] > 0.3 && p[1] < 0.6 && p[2] > 0.0) add(side, p);
  }
  const lin = new THREE.Color().setRGB(ref[0], ref[1], ref[2], THREE.SRGBColorSpace);
  const bandFit = band.n > 3
    ? { c: [(band.min[0] + band.max[0]) / 2, 0.45, (band.min[2] + band.max[2]) / 2], rx: (band.max[0] - band.min[0]) / 2, rz: (band.max[2] - band.min[2]) / 2 }
    : { c: [0, 0.45, 0.05], rx: 0.45, rz: 0.4 };

  // 縄の帯・背中・髪（頭の骨）の範囲（提灯の置き場所）
  const cz = 0.12;
  const rope = [];
  let hairBackZ = 9, hairTop = -9, hairMinX = 9, hairMaxX = -9;
  for (let i = 0; i < d.n; i++) {
    const [x, y, z] = P(i);
    const arm = d.bw[i * 5 + 3] + d.bw[i * 5 + 4];
    const [r, g, b] = C(i);
    if (y > -0.64 && y < -0.3 && arm < 0.3 && isRope(r, g, b)) rope.push(i);
    if (d.bw[i * 5 + 2] > 0.5 && y > 0.05) { hairBackZ = Math.min(hairBackZ, z); hairTop = Math.max(hairTop, y); hairMinX = Math.min(hairMinX, x); hairMaxX = Math.max(hairMaxX, x); }
  }
  if (hairTop < -1) { hairTop = 0.9; hairBackZ = -0.35; hairMinX = -0.45; hairMaxX = 0.45; }
  // 体の外側の距離（腕・武器を除く）：角度 a・高さ y0〜y1 のあたりで、中心からいちばん遠いところ
  const reach = (a, y0, y1, win = 0.3) => {
    let best = 0;
    for (let i = 0; i < d.n; i++) {
      if (d.bw[i * 5 + 3] + d.bw[i * 5 + 4] > 0.4) continue;
      const [x, y, z] = P(i);
      if (y < y0 || y > y1) continue;
      let da = Math.abs(Math.atan2(x, z - cz) - a); if (da > Math.PI) da = 2 * Math.PI - da;
      if (da > win) continue;
      best = Math.max(best, Math.hypot(x, z - cz));
    }
    return best;
  };
  // 帯の上の点：角度 a に近い縄の頂点の、中心からの距離の中ほど（矢筒・結び目の飾りなど、外へ出た物は使わない）
  const beltAt = (a) => {
    const hit = [];
    for (const i of rope) {
      const [x, y, z] = P(i);
      let da = Math.abs(Math.atan2(x, z - cz) - a); if (da > Math.PI) da = 2 * Math.PI - da;
      if (da > 0.25) continue;
      hit.push([Math.hypot(x, z - cz), y, i]);
    }
    if (hit.length < 3) return null;
    hit.sort((p1, p2) => p1[0] - p2[0]);
    const mid = hit.slice(Math.floor(hit.length * 0.4), Math.floor(hit.length * 0.85) + 1);
    const r = mid[mid.length - 1][0], y = mid.reduce((s0, h) => s0 + h[1], 0) / mid.length, bi = mid[mid.length - 1][2];
    const bone = [0, 1].reduce((m, k) => (d.bw[bi * 5 + k] > d.bw[bi * 5 + m] ? k : m), 0);
    return { p: new THREE.Vector3(Math.sin(a) * r, y, cz + Math.cos(a) * r), r, bone };
  };
  // 背中の輪郭：x のまわり・高さ y の、いちばん後ろの z（腕・武器を除く）
  const backZ = (x0, y, wx = 0.08, wy = 0.04) => {
    let z0 = 9;
    for (let i = 0; i < d.n; i++) {
      if (d.bw[i * 5 + 3] + d.bw[i * 5 + 4] > 0.4) continue;
      const [x, yy, z] = P(i);
      if (Math.abs(x - x0) < wx && Math.abs(yy - y) < wy) z0 = Math.min(z0, z);
    }
    return z0 < 9 ? z0 : null;
  };

  const fit = {
    horns: [horn(hornA, lowA, -0.22), horn(hornB, lowB, 0.22)], hornPts,
    hairColor: [lin.r, lin.g, lin.b], hairColorS: ref,
    band: bandFit, faceX: faceCenterX(d), sideX: side.n ? side.max[0] : 0.4,
    rope, reach, beltAt, backZ, hairBackZ, hairTop, hairMinX, hairMaxX, cz,
  };
  fitCache.set(tpl, fit);
  return fit;
}

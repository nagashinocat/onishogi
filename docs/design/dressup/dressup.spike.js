// SPIKE（使い捨て）：着せかえ（福引の景品）の見た目の試し。/src/dev/dressup.html?mode=...
//  debug   … 骨の位置合わせ用の目盛りつき（正面・横）
//  lineup  … 4役職を並べる（&dress=0|1、&team=red|blue|both）
//  close   … 1体の近く（&key=red-melee&look=hachimaki,happi...）
//  battle  … 戦場のカメラで、着せかえた鬼と名札
import * as THREE from 'three';
import { loadOniModels, riggedTemplate, instantiate, createUnitViews, snapshotUnits } from '../render/units.js';
import { applyPose, computePose, hairMaskFromTexture } from '../render/rig.js';
import { createScene } from '../render/scene.js';
import { createBattle, stepBattle } from '../../../src/sim/battle.js';
import { presetFormation } from '../../../src/sim/formations.js';
import { TICKS_PER_SEC } from '../../../src/sim/constants.js';

const q = new URLSearchParams(location.search);
const V1 = q.get('v') === '1';
const POP = '"Mochiy Pop One", "Noto Sans CJK JP", sans-serif';

async function loadPopFont() {
  try {
    const f = new FontFace('Mochiy Pop One', 'url(https://fonts.gstatic.com/s/mochiypopone/local.ttf)');
    await f.load();
    document.fonts.add(f);
  } catch (e) { console.warn('pop font missing', e.message); }
}

// ---------- 道具 ----------
const toon = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...extra });
const gold = () => new THREE.MeshStandardMaterial({ color: 0xf2b630, roughness: 0.6, metalness: 0.15, emissive: 0x3a2400, emissiveIntensity: 0.25 });

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- モデルから置き場所を読む（角・髪・胴の範囲、髪の色） ----------
const fitCache = new WeakMap();
function fitOf(tpl) {
  if (fitCache.has(tpl)) return fitCache.get(tpl);
  let mesh; tpl.root.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  const geo = mesh.geometry, pos = geo.attributes.position, uv = geo.attributes.uv;
  const map = tpl.material.map, img = map.image;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  const col = (i) => { let u = uv.getX(i) % 1, v = uv.getY(i) % 1; if (u < 0) u += 1; if (v < 0) v += 1; if (map.flipY) v = 1 - v;
    const k = (Math.min(c.height - 1, Math.floor(v * c.height)) * c.width + Math.min(c.width - 1, Math.floor(u * c.width))) * 4; return [px[k] / 255, px[k + 1] / 255, px[k + 2] / 255]; };
  const acc = () => ({ min: [9, 9, 9], max: [-9, -9, -9], s: [0, 0, 0], n: 0 });
  const add = (b, a) => { for (let k = 0; k < 3; k++) { b.min[k] = Math.min(b.min[k], a[k]); b.max[k] = Math.max(b.max[k], a[k]); b.s[k] += a[k]; } b.n++; };
  const hornA = acc(), hornB = acc(), hairTop = acc(), hairCol = acc();
  const hornPtsA = [], hornPtsB = [];
  const lowA = acc(), lowB = acc();
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const [r, gg, b] = col(i);
    const yellow = r > 0.6 && gg > 0.4 && b < 0.35 && r - b > 0.4;
    if (yellow && p[1] > 0.55) {
      add(p[0] < 0.1 ? hornA : hornB, p);
      (p[0] < 0.1 ? hornPtsA : hornPtsB).push(p);
      if (p[1] < 0.66) add(p[0] < 0.1 ? lowA : lowB, p);
    } else if (p[1] > 0.7 && !yellow) { add(hairTop, p); add(hairCol, [r, gg, b]); }
  }
  const mean = (b) => b.s.map((v) => v / Math.max(1, b.n));
  const horn = (h, low) => ({ c: mean(h), base: low.n ? mean(low) : mean(h), top: h.max[1] });
  const ref = mean(hairCol);
  const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const chroma = (c) => c.map((v) => v / Math.max(0.02, lum(c)));
  const rc = chroma(ref);
  // 髪の帯（はちまきの高さ）の範囲
  const band = acc(), side = acc();
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const cc = chroma(col(i));
    const d = Math.hypot(cc[0] - rc[0], cc[1] - rc[1], cc[2] - rc[2]);
    if (d > 0.25) continue;
    if (p[1] > 0.38 && p[1] < 0.52) add(band, p);
    if (p[1] > 0.3 && p[1] < 0.6 && p[2] > 0.0) add(side, p);
  }
  const lin = new THREE.Color().setRGB(ref[0], ref[1], ref[2], THREE.SRGBColorSpace);
  const fit = {
    horns: [horn(hornA, lowA), horn(hornB, lowB)], hornPts: [hornPtsA, hornPtsB], hairColor: [lin.r, lin.g, lin.b], hairColorS: ref, hairTop: hairTop.max[1],
    band: { c: [(band.min[0] + band.max[0]) / 2, 0.45, (band.min[2] + band.max[2]) / 2], rx: (band.max[0] - band.min[0]) / 2, rz: (band.max[2] - band.min[2]) / 2 },
    sideX: side.max[0],
  };
  fitCache.set(tpl, fit);
  return fit;
}

// ---------- 体に沿う殻（モデルの頂点から作る：法被・はちまき・盾の紋） ----------
// その鬼の頂点の位置・法線・色（色の画像から）・骨の重み
const meshDataCache = new WeakMap();
function meshData(tpl) {
  if (meshDataCache.has(tpl)) return meshDataCache.get(tpl);
  let mesh; tpl.root.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  const geo = mesh.geometry, pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const map = tpl.material.map, img = map.image;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  const n = pos.count;
  const col = new Float32Array(n * 3);
  const bw = new Float32Array(n * 5); // 骨ごとの重み
  for (let i = 0; i < n; i++) {
    let u = uv.getX(i) % 1, v = uv.getY(i) % 1; if (u < 0) u += 1; if (v < 0) v += 1; if (map.flipY) v = 1 - v;
    const k = (Math.min(c.height - 1, Math.floor(v * c.height)) * c.width + Math.min(c.width - 1, Math.floor(u * c.width))) * 4;
    col[i * 3] = px[k] / 255; col[i * 3 + 1] = px[k + 1] / 255; col[i * 3 + 2] = px[k + 2] / 255;
    for (let j = 0; j < 4; j++) bw[i * 5 + si.getComponent(i, j)] += sw.getComponent(i, j);
  }
  const d = { mesh, geo, pos, nor, si, sw, col, bw, n, index: geo.index.array };
  meshDataCache.set(tpl, d);
  return d;
}

// keep(i) が真の頂点だけでできた三角形を写して、法線の向きに offset だけふくらませた骨入りの殻を作る。
// uvOf(i) → [u, v]、shade(i, boundary) → 明るさ（縁を暗くして、なじませる）
function buildShell(tpl, keep, uvOf, offset, material, shadeOf = null, offsetDir = null) {
  const d = meshData(tpl);
  const ok = new Uint8Array(d.n);
  for (let i = 0; i < d.n; i++) ok[i] = keep(i) ? 1 : 0;
  const tris = [];
  for (let t = 0; t < d.index.length; t += 3) {
    const a = d.index[t], b = d.index[t + 1], c = d.index[t + 2];
    if (ok[a] && ok[b] && ok[c]) tris.push(a, b, c);
  }
  // 縁（三角形1つだけが使う辺）の頂点。位置で見る（継ぎ目で複製された頂点は同じ位置）
  const keyOf = (i) => `${d.pos.getX(i).toFixed(4)},${d.pos.getY(i).toFixed(4)},${d.pos.getZ(i).toFixed(4)}`;
  const edgeCount = new Map();
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) {
    const p = keyOf(tris[t + e]), q = keyOf(tris[t + (e + 1) % 3]);
    const k = p < q ? p + '|' + q : q + '|' + p;
    edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
  }
  const edgeV = new Set();
  for (const [k, cnt] of edgeCount) if (cnt === 1) { const [p, q] = k.split('|'); edgeV.add(p); edgeV.add(q); }
  // 縁の1つ内側も少し暗く
  const near = new Set();
  for (let t = 0; t < tris.length; t += 3) {
    const ks = [0, 1, 2].map((e) => keyOf(tris[t + e]));
    if (ks.some((k) => edgeV.has(k))) ks.forEach((k) => near.add(k));
  }
  const remap = new Map();
  const P = [], N = [], UV = [], C = [], SI = [], SW = [], I = [];
  for (const v of tris) {
    let j = remap.get(v);
    if (j === undefined) {
      j = remap.size; remap.set(v, j);
      const nx = d.nor.getX(v), ny = d.nor.getY(v), nz = d.nor.getZ(v);
      const k = keyOf(v);
      const edge = edgeV.has(k), nr = near.has(k);
      const off = offset * (edge ? 0.35 : 1); // 縁は体に寄せて、厚みをやわらかく
      const ox = offsetDir ? offsetDir.x : nx, oy = offsetDir ? offsetDir.y : ny, oz = offsetDir ? offsetDir.z : nz;
      P.push(d.pos.getX(v) + ox * off, d.pos.getY(v) + oy * off, d.pos.getZ(v) + oz * off);
      N.push(nx, ny, nz);
      UV.push(...uvOf(v));
      const s = (shadeOf ? shadeOf(v) : 1) * (edge ? 0.82 : nr ? 0.93 : 1);
      C.push(s, s, s);
      for (let q = 0; q < 4; q++) { SI.push(d.si.getComponent(v, q)); SW.push(d.sw.getComponent(v, q)); }
    }
    I.push(j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  g.setIndex(I);
  g.computeVertexNormals(); // ふくらませたあとの形でなめらかに
  const m = new THREE.SkinnedMesh(g, material);
  m.frustumCulled = false;
  return m;
}
// 殻を、その鬼の骨につなぐ
function attachShell(inst, shell) {
  inst.mesh.parent.add(shell);
  shell.bind(inst.mesh.skeleton, inst.mesh.bindMatrix);
  return shell;
}

// 体と同じ、粘土のような質感（色の画像＋頂点の明るさ）
const clayMat = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0, vertexColors: true, ...extra });

// 布の画像：うすい織り目のむら
function fabricNoise(c, w, h, base) {
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < w * h / 40; i++) {
    c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
    c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 1);
  }
}
// 少し灰色に寄せる（モデルの色合いになじませる）
function soften(hex, k = 0.18) {
  const c = new THREE.Color(hex);
  const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  c.r += (l - c.r) * k; c.g += (l - c.g) * k; c.b += (l - c.b) * k;
  return '#' + c.getHexString();
}

const isSkin = (team, r, g, b) => (team === 'red' ? r > 0.45 && g < 0.4 && b < 0.4 && r - g > 0.3 : b > 0.45 && r < 0.4 && b - r > 0.25);
const isYellow = (r, g, b) => r > 0.6 && g > 0.4 && b < 0.35 && r - b > 0.4;
const isRope = (r, g, b) => { const hi = Math.max(r, g, b), lo = Math.min(r, g, b); return hi > 0.45 && (hi - lo) / hi < 0.45 && r >= b; };

// 法被：胴の肌の頂点をそのまま写して少しふくらませる。裾は縄の帯の上で止まり、前はあいて、えり・裾の帯・紋は布に刷る
function happiShell(tpl, key, color, crest) {
  const d = meshData(tpl);
  const team = key.split('-')[0];
  const TOP = -0.1, LOW = -0.66;
  const cx = 0.0, cz = 0.12;
  const angOf = (i) => Math.atan2(d.pos.getX(i) - cx, d.pos.getZ(i) - cz);
  // 角度ごとの縄のてっぺん（裾の高さ）
  const BINS = 36, ropeTop = new Array(BINS).fill(-Infinity);
  const binOf = (a) => Math.min(BINS - 1, Math.floor((a + Math.PI) / (2 * Math.PI) * BINS));
  for (let i = 0; i < d.n; i++) {
    const y = d.pos.getY(i);
    if (y < -0.62 || y > -0.25) continue;
    if (d.bw[i * 5 + 3] + d.bw[i * 5 + 4] > 0.3) continue;
    const r = d.col[i * 3], g = d.col[i * 3 + 1], b = d.col[i * 3 + 2];
    if (isRope(r, g, b)) { const k = binOf(angOf(i)); ropeTop[k] = Math.max(ropeTop[k], y); }
  }
  const known = ropeTop.filter(Number.isFinite).sort((a, b) => a - b);
  const med = known.length ? known[Math.floor(known.length / 2)] : -0.45;
  for (let k = 0; k < BINS; k++) if (!Number.isFinite(ropeTop[k]) || Math.abs(ropeTop[k] - med) > 0.12) ropeTop[k] = med;
  // なめらかに
  const hem = ropeTop.map((_, k) => (ropeTop[(k + BINS - 1) % BINS] + 2 * ropeTop[k] + ropeTop[(k + 1) % BINS]) / 4);
  const hemAt = (a) => hem[binOf(a)];
  const OPEN = 0.3;
  const shR = new THREE.Vector3(...tpl.cfg.shoulderR), shL = new THREE.Vector3(...tpl.cfg.shoulderL);
  const tmp = new THREE.Vector3();
  // 短い袖：肩のまわりの腕の肌（腕の骨で動く）
  const sleeve = (i) => {
    tmp.set(d.pos.getX(i), d.pos.getY(i), d.pos.getZ(i));
    return Math.min(tmp.distanceTo(shR), tmp.distanceTo(shL)) < 0.24;
  };
  const keep = (i) => {
    const y = d.pos.getY(i);
    if (y > TOP || y < LOW) return false;
    const arm = d.bw[i * 5 + 3] + d.bw[i * 5 + 4];
    if (d.bw[i * 5 + 2] > 0.6) return false;
    if (arm > 0.35 && !sleeve(i)) return false;
    const a = angOf(i);
    if (Math.abs(a) < OPEN) return false;
    if (y < hemAt(a) - 0.01) return false;
    // 縄・腰みの（黄色）・肩ひもなどの小物は外す（その上に出る）。肌の色むらでは穴をあけない
    const r = d.col[i * 3], g = d.col[i * 3 + 1], b = d.col[i * 3 + 2];
    if (isRope(r, g, b) || isYellow(r, g, b)) return false;
    return isSkin(team, r, g, b) || Math.max(r, g, b) < 0.75;
  };
  // u：前（あき）から回って一周、0.5 が背中。v：裾 0 → 首 1
  const uvOf = (i) => {
    const a = angOf(i);
    const u = ((a / (2 * Math.PI)) + 1) % 1;
    const v = (d.pos.getY(i) - hemAt(a)) / (TOP - hemAt(a));
    return [u, Math.max(0, Math.min(1, v))];
  };
  // 腕のつけ根・縄のそばは少し暗く（なじませる影）
  const shadeOf = (i) => {
    const arm = d.bw[i * 5 + 3] + d.bw[i * 5 + 4];
    const y = d.pos.getY(i);
    const nearHem = 1 - Math.min(1, (y - hemAt(angOf(i))) / 0.05);
    // わきの下（腕と胴の境目）だけ少し暗く
    const pit = arm > 0.1 && arm < 0.6 ? 0.2 : 0;
    return 1 - pit - 0.12 * Math.max(0, nearHem);
  };
  const W = 1024, H = 256;
  const base = soften(color);
  const tex = canvasTex(W, H, (c) => {
    fabricNoise(c, W, H, base);
    const white = soften('#fbf6ea', 0.05);
    // 裾の帯（v 0〜0.13 → 画像の下）
    c.fillStyle = white; c.fillRect(0, H * 0.87, W, H * 0.13);
    // えり：あきの両ふち（u 0.067〜0.125 と 0.875〜0.933）
    const u0 = OPEN / (2 * Math.PI);
    c.fillRect(0, 0, (u0 + 0.06) * W, H); c.fillRect((1 - u0 - 0.06) * W, 0, (u0 + 0.06) * W, H);
    // えりの字（祭）の小さな白抜き
    c.fillStyle = base;
    c.font = `30px ${POP}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const u of [u0 + 0.03, 1 - u0 - 0.03]) for (const v of [0.3, 0.6]) {
      c.save(); c.translate(u * W, v * H); c.scale(0.55, 1); c.fillText(crest, 0, 0); c.restore();
    }
    // 背中の大きな紋（布の上で丸に見えるよう、横をちぢめる。周り 約2.6m、高さ 約0.35m）
    const sx = (W / 2.6) / (H / 0.36);
    const crestAt = (u, v, r) => {
      c.save(); c.translate(u * W, (1 - v) * H); c.scale(sx, 1);
      c.fillStyle = white; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
      c.fillStyle = base; c.font = `${r * 1.45}px ${POP}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(crest, 0, r * 0.08);
      c.restore();
    };
    crestAt(0.5, 0.56, 92);
  });
  tex.wrapS = THREE.RepeatWrapping;
  return buildShell(tpl, keep, uvOf, 0.028, clayMat(tex));
}

// はちまき：髪の頂点（はちまきの高さの帯）を写した布。もこもこに沿って食いこむ
function hachimakiShell(tpl, fit, color, accent) {
  const d = meshData(tpl);
  const team = tpl.key.split('-')[0];
  const [rr, rg, rb] = fit.hairColorS;
  const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
  const rl = lum(rr, rg, rb);
  const Y0 = 0.37, Y1 = 0.55; // 少し広く取って、布のふちは画像の透明で切る（三角形のぎざぎざを出さない）
  const cx = fit.band.c[0], cz = fit.band.c[2];
  const angOf = (i) => Math.atan2(d.pos.getX(i) - cx, d.pos.getZ(i) - cz);
  // 前（u=0.5）を少し上げる
  const yAdj = (i) => d.pos.getY(i) - 0.04 * Math.cos(angOf(i));
  const keep = (i) => {
    const y = yAdj(i);
    if (y < Y0 || y > Y1) return false;
    // 頭の骨の髪（角・肌・武器は外す）。髪の色むら・すき間の影では穴をあけない
    if (d.bw[i * 5 + 2] < 0.5) return false;
    const r = d.col[i * 3], g = d.col[i * 3 + 1], b = d.col[i * 3 + 2];
    return !isYellow(r, g, b) && !isSkin(team, r, g, b);
  };
  const uvOf = (i) => [((angOf(i) / (2 * Math.PI)) + 0.5 + 1) % 1, (yAdj(i) - Y0) / (Y1 - Y0)];
  const W = 1024, H = 64;
  const base = soften(color, 0.1);
  const tex = canvasTex(W, H, (c) => {
    fabricNoise(c, W, H, base);
    // 布のしわ（横の線）と、ふちの影
    c.fillStyle = 'rgba(0,0,0,0.08)'; c.fillRect(0, H * 0.48, W, 2);
    c.fillStyle = 'rgba(0,0,0,0.14)'; c.fillRect(0, H * 0.2, W, 3); c.fillRect(0, H * 0.78, W, 3);
    c.clearRect(0, 0, W, H * 0.2); c.clearRect(0, H * 0.8, W, H * 0.2);
    // おでこの日の丸（u=0.5）
    c.save(); c.translate(W * 0.5, H / 2); c.scale(0.65, 1);
    c.fillStyle = soften(accent, 0.1); c.beginPath(); c.arc(0, 0, H * 0.36, 0, Math.PI * 2); c.fill();
    c.restore();
  });
  tex.wrapS = THREE.RepeatWrapping;
  return buildShell(tpl, keep, uvOf, 0.02, clayMat(tex, { alphaTest: 0.5, side: THREE.DoubleSide }), () => 1);
}

// 盾の紋：盾の前の面の頂点を写して、紋を刷った薄い膜（盾の丸みに沿う）
const SHIELD_FACE = {
  'red-balance': { c: [0.59, -0.36], r: 0.24, nz: 0.4 },
  'blue-balance': { c: [0.49, -0.42], r: 0.2, nz: 0.3 },
};
function shieldShell(tpl, key, kind) {
  const d = meshData(tpl);
  const s = SHIELD_FACE[key];
  const keep = (i) => {
    if (d.bw[i * 5 + 4] < 0.5) return false;
    const dx = d.pos.getX(i) - s.c[0], dy = d.pos.getY(i) - s.c[1];
    return Math.hypot(dx, dy) < s.r * 1.08 && d.nor.getZ(i) > s.nz;
  };
  // 盾の面の向き（選んだ頂点の法線の平均）に合わせて、まっすぐ投影する
  const nAvg = new THREE.Vector3(), cAvg = new THREE.Vector3(); let cnt = 0;
  for (let i = 0; i < d.n; i++) if (keep(i)) { nAvg.x += d.nor.getX(i); nAvg.y += d.nor.getY(i); nAvg.z += d.nor.getZ(i); cAvg.x += d.pos.getX(i); cAvg.y += d.pos.getY(i); cAvg.z += d.pos.getZ(i); cnt++; }
  nAvg.normalize(); cAvg.multiplyScalar(1 / cnt);
  const ex = new THREE.Vector3(0, 1, 0).cross(nAvg).normalize(), ey = nAvg.clone().cross(ex).normalize();
  const tv = new THREE.Vector3();
  const uvOf = (i) => { tv.set(d.pos.getX(i), d.pos.getY(i), d.pos.getZ(i)).sub(cAvg); return [0.5 + tv.dot(ex) / (2 * s.r), 0.5 + tv.dot(ey) / (2 * s.r)]; };
  const tex = crestTexture(kind, true);
  return buildShell(tpl, keep, uvOf, 0.006, clayMat(tex, { transparent: true, alphaTest: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }), () => 1, nAvg);
}

// ---------- 道具 ----------
// はちまき：もこもこの髪のふちに巻いた布の帯（楕円の筒）＋おでこの日の丸＋後ろの結び目とひらひら
function hachimaki(fit, color = 0xffffff, accent = 0xe8384f, knotOnly = false) {
  const g = new THREE.Group();
  const mat = toon(color, { side: THREE.DoubleSide });
  const rx = fit.band.rx * 0.9, rz = knotOnly ? fit.band.rz * 0.86 : fit.band.rz * 0.84;
  if (!knotOnly) {
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.04, 0.14, 48, 1, true), mat);
  band.scale.set(rx, 1, rz);
  g.add(band);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.075, 24), toon(accent));
  dot.position.set(0, 0, rz * 1.02 + 0.005);
  g.add(dot);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), mat);
  knot.position.set(0, 0, -rz - 0.04);
  knot.scale.set(1.2, 0.9, 0.7);
  g.add(knot);
  const tailGeo = new THREE.BoxGeometry(0.1, 0.38, 0.03);
  tailGeo.translate(0, -0.19, 0);
  for (const s of [-1, 1]) {
    const tail = new THREE.Group();
    tail.position.set(0.05 * s, 0, -rz - 0.08);
    tail.rotation.set(-0.35, 0, 0.5 * s);
    const cloth = new THREE.Mesh(tailGeo, mat);
    tail.add(cloth);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.035), toon(accent));
    tip.position.y = -0.36;
    tail.add(tip);
    g.add(tail);
  }
  g.position.set(fit.band.c[0], 0.46, fit.band.c[2]);
  g.rotation.x = -0.1; // 前が少し上がる
  return g;
}

// 法被：胴にかぶせる短い上着（前あき、ろくろで回した殻）＋白いえり＋裾の帯＋背中の大きな紋
function happi(color = 0x2a5fd6, crest = '祭', collar = 0xffffff) {
  const g = new THREE.Group();
  const hex = '#' + new THREE.Color(color).getHexString();
  const crestTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(w / 2, h / 2, 124, 0, Math.PI * 2); c.fill();
    c.fillStyle = hex;
    c.font = `176px ${POP}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(crest, w / 2, h / 2 + 10);
  });
  const crestMat = new THREE.MeshStandardMaterial({ map: crestTex, roughness: 0.6, transparent: true, alphaTest: 0.5 });
  // 輪郭（半径, 高さ）：首 → 肩 → 腰 → 裾
  const prof = [[0.16, 0.06], [0.3, 0.02], [0.4, -0.06], [0.44, -0.18], [0.46, -0.3], [0.5, -0.42]].map(([r, y]) => new THREE.Vector2(r, y));
  const open = 0.85; // 前あきの幅（ラジアン）
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 40, open / 2, Math.PI * 2 - open), toon(color, { side: THREE.DoubleSide }));
  g.add(body);
  const grow = (p, d) => p.map((v) => new THREE.Vector2(v.x + d, v.y));
  // えり：前あきの両ふち
  const collarMat = toon(collar, { side: THREE.DoubleSide });
  for (const [st, len] of [[open / 2 - 0.02, 0.24], [Math.PI * 2 - open / 2 - 0.22, 0.24]]) {
    g.add(new THREE.Mesh(new THREE.LatheGeometry(grow(prof, 0.012), 6, st, len), collarMat));
  }
  // 裾の白い帯
  const hemProf = [new THREE.Vector2(0.475, -0.34), new THREE.Vector2(0.5, -0.42)];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(grow(hemProf, 0.008), 40, open / 2, Math.PI * 2 - open), collarMat));
  // 背中の紋（大）
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), crestMat);
  back.position.set(0, -0.2, -0.47);
  back.rotation.set(0.08, Math.PI, 0);
  g.add(back);
  // 胸の紋（小、両胸）
  for (const s of [-1, 1]) {
    const chest = new THREE.Mesh(new THREE.CircleGeometry(0.075, 24), crestMat);
    const th = s * 0.85;
    chest.position.set(Math.sin(th) * 0.455, -0.16, Math.cos(th) * 0.455);
    chest.rotation.set(-0.05, th, 0);
    g.add(chest);
  }
  g.scale.set(1, 1, 0.88);
  g.position.set(0, -0.14, 0.12);
  return g;
}

// お面（狐・ひょっとこ）：頭の横にななめにつける
function foxMask() {
  const g = new THREE.Group();
  const white = toon(0xfffaf0);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), white);
  face.rotation.x = Math.PI / 2;
  face.scale.set(1, 0.5, 1.05);
  g.add(face);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.16, 16), white);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.07, 0.13);
  g.add(snout);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), toon(0x222222));
  nose.position.set(0, -0.07, 0.215);
  g.add(nose);
  const red = toon(0xe8384f);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.2, 4), white);
    ear.position.set(s * 0.12, 0.2, 0.0);
    ear.rotation.z = -s * 0.35;
    g.add(ear);
    const earIn = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.12, 4), red);
    earIn.position.set(s * 0.12, 0.19, 0.04);
    earIn.rotation.z = -s * 0.35;
    g.add(earIn);
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.016, 6, 16, Math.PI), red);
    eye.position.set(s * 0.08, 0.04, 0.09);
    eye.rotation.set(-0.3, 0, Math.PI + s * 0.35);
    g.add(eye);
  }
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.03, 12), red);
  dot.position.set(0, 0.13, 0.065);
  dot.rotation.x = -0.6;
  g.add(dot);
  return g;
}
function hyottokoMask() {
  const g = new THREE.Group();
  const skin = toon(0xffe2b8);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), skin);
  face.rotation.x = Math.PI / 2;
  face.scale.set(0.92, 0.5, 1.15);
  g.add(face);
  const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.12, 14), toon(0xffcf95));
  mouth.rotation.set(Math.PI / 2, 0, 0);
  mouth.position.set(0.05, -0.09, 0.1);
  g.add(mouth);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.03, 14), toon(0x8a2a2a));
  hole.position.set(0.05, -0.09, 0.162);
  g.add(hole);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), toon(0x222222));
    eye.scale.set(1, s > 0 ? 1 : 0.35, 0.5);
    eye.position.set(s * 0.075, 0.05, 0.088);
    g.add(eye);
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.035, 14), toon(0xff8a9a));
    cheek.position.set(s * 0.12, -0.03, 0.068);
    cheek.rotation.y = s * 0.7;
    g.add(cheek);
  }
  const brow = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 12, Math.PI), toon(0x222222));
  brow.position.set(-0.075, 0.11, 0.085);
  g.add(brow);
  return g;
}
function sideMask(fit, kind = 'fox') {
  const m = kind === 'fox' ? foxMask() : hyottokoMask();
  const holder = new THREE.Group();
  holder.add(m);
  m.scale.setScalar(1.45);
  // ひも：お面の両はしから、頭（お面の裏 = -Z）へ回して髪にもぐる
  const cordMat = toon(0xd8384a);
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.27, 0.03, -0.02), new THREE.Vector3(s * 0.34, 0.04, -0.12), new THREE.Vector3(s * 0.36, 0.05, -0.3),
    ]);
    holder.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.014, 6), cordMat));
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), cordMat);
    knot.position.set(s * 0.27, 0.03, -0.02);
    holder.add(knot);
  }
  // 頭の右横（見る人から見て右、+X）にななめ。髪に少しうめる
  holder.position.set(fit.sideX - 0.2, 0.42, 0.26);
  holder.rotation.set(0.05, 0.95, -0.3);
  return holder;
}

// 花（桜・梅）
function flowerMesh(color = 0xffb7d0, center = 0xffe066) {
  const g = new THREE.Group();
  const petal = new THREE.SphereGeometry(0.05, 12, 8);
  const m = toon(color);
  for (let i = 0; i < 5; i++) {
    const p = new THREE.Mesh(petal, m);
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    p.position.set(Math.cos(a) * 0.052, Math.sin(a) * 0.052, 0);
    p.scale.set(1, 1, 0.4);
    g.add(p);
  }
  const c = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), toon(center));
  c.position.z = 0.016;
  g.add(c);
  return g;
}

// 角の飾り：左の角に金の輪2つ、右の角の根もとに桜
function hornDeco(fit) {
  const g = new THREE.Group();
  const [a, b] = fit.horns;
  const goldM = gold();
  // 角の軸（根もと → 中心）の向き
  const axis = (h) => new THREE.Vector3(...h.c).sub(new THREE.Vector3(...h.base)).normalize();
  // 軸：根もとから 0.4 以内の角の頂点の重心へ
  const ctr = new THREE.Vector3(); let nc = 0;
  for (const p of fit.hornPts[0]) { const v = new THREE.Vector3(...p); if (v.distanceTo(new THREE.Vector3(...a.base)) < 0.4) { ctr.add(v); nc++; } }
  const ax = nc ? ctr.multiplyScalar(1 / nc).sub(new THREE.Vector3(...a.base)).normalize() : axis(a);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax);
  // 角の太さ（軸からの距離）をその高さで測って、輪をぴったりはめる
  const B0 = new THREE.Vector3(...a.base);
  // 角の頂点だけ（根もとから 0.4 以内）。その高さの輪切りで、軸からの距離の 80% 点を太さにする
  const radiusAt = (t0) => {
    const rs = [];
    for (const p of fit.hornPts[0]) {
      const v = new THREE.Vector3(...p).sub(B0);
      if (v.length() > 0.4) continue;
      const t = v.dot(ax);
      if (Math.abs(t - t0) < 0.03) rs.push(v.addScaledVector(ax, -t).length());
    }
    rs.sort((x, y) => x - y);
    return rs.length ? Math.min(0.15, rs[Math.floor(rs.length * 0.8)]) : 0.1;
  };
  for (const [t, m] of [[0.02, toon(0xd8384a)], [0.065, toon(0xf6f0e4)], [0.11, goldM]]) {
    const tube = 0.022;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radiusAt(t) * 0.96 + tube * 0.4, tube, 10, 32), m);
    ring.position.copy(B0).addScaledVector(ax, t);
    ring.quaternion.copy(q);
    g.add(ring);
  }
  // 鈴を1つ下げる
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), goldM);
  bell.position.copy(B0).addScaledVector(ax, 0.02).add(new THREE.Vector3(-radiusAt(0.02) - 0.03, -0.05, 0.03));
  g.add(bell);
  const bb = new THREE.Vector3(...b.base);
  const s = flowerMesh();
  s.position.copy(bb).add(new THREE.Vector3(-0.02, 0.0, 0.1));
  s.rotation.set(-0.2, 0.25, 0);
  s.scale.setScalar(1.6);
  g.add(s);
  const s2 = flowerMesh(0xffffff, 0xff8fb0);
  s2.position.copy(bb).add(new THREE.Vector3(0.12, -0.03, 0.1));
  s2.rotation.set(-0.2, 0.7, 0);
  s2.scale.setScalar(1.1);
  g.add(s2);
  return g;
}

// 名札：木の板に名前（スプライト）
function nameTagTexture(name) {
  return canvasTex(256, 100, (c, w, h) => {
    c.fillStyle = '#d8995a';
    c.strokeStyle = '#6b3f1a'; c.lineWidth = 8;
    c.beginPath(); c.roundRect(8, 16, w - 16, h - 24, 18); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(107,63,26,0.3)'; c.lineWidth = 2;
    for (const y of [36, 56, 74]) { c.beginPath(); c.moveTo(24, y); c.bezierCurveTo(90, y - 6, 160, y + 6, w - 24, y - 2); c.stroke(); }
    // つるすひも
    c.strokeStyle = '#e8384f'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(w / 2 - 40, 16); c.lineTo(w / 2, 2); c.lineTo(w / 2 + 40, 16); c.stroke();
    c.font = `48px ${POP}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 9; c.strokeStyle = '#fff4dc'; c.strokeText(name, w / 2, h / 2 + 8);
    c.fillStyle = '#3a2210'; c.fillText(name, w / 2, h / 2 + 8);
  });
}
function nameTag(name, size = 0.55) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTagTexture(name), depthTest: false }));
  s.scale.set(size, size * 100 / 256, 1);
  s.renderOrder = 20;
  return s;
}

// 髪の色：その鬼の髪の色（てっぺんの色）に近いところだけを塗りかえる。髪の高さより上だけ
function hairMaterial(base, tint, ref, minY = 0.0) {
  const m = base.clone();
  const prevCompile = base.onBeforeCompile, prevKey = base.customProgramCacheKey.bind(base);
  const color = new THREE.Color(tint);
  m.onBeforeCompile = (shader, r) => {
    prevCompile.call(m, shader, r);
    shader.uniforms.uHair = { value: color };
    shader.uniforms.uRef = { value: new THREE.Vector3(...ref) };
    shader.uniforms.uMinY = { value: minY };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uMinY;\nvarying float vHairY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHairY = smoothstep(uMinY - 0.03, uMinY + 0.03, position.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHair;\nuniform vec3 uRef;\nvarying float vHairY;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          // 明るさをそろえて、色合いが髪に近いか（影でも当たるように）
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          float lr = dot(uRef, vec3(0.3, 0.59, 0.11));
          vec3 a = diffuseColor.rgb / max(l, 0.02), b = uRef / max(lr, 0.02);
          float d = length(a - b);
          float k = vHairY * (1.0 - smoothstep(0.3, 0.5, d)) * smoothstep(0.05, 0.12, l);
          diffuseColor.rgb = mix(diffuseColor.rgb, uHair * (l / lr) * 0.95, k);
        }`);
  };
  m.customProgramCacheKey = () => prevKey() + '|oni-hair-' + tint + ref.join(',');
  return m;
}

// 武器の見た目：金の金棒（武器の黒・茶色を金に塗る）
function goldWeaponMaterial(base) {
  const m = base.clone();
  const prevCompile = base.onBeforeCompile, prevKey = base.customProgramCacheKey.bind(base);
  m.onBeforeCompile = (shader, r) => {
    prevCompile.call(m, shader, r);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vArm;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vArm = (skinIndex.x == 3.0 ? skinWeight.x : 0.0) + (skinIndex.y == 3.0 ? skinWeight.y : 0.0) + (skinIndex.z == 3.0 ? skinWeight.z : 0.0) + (skinIndex.w == 3.0 ? skinWeight.w : 0.0);
        vArm *= smoothstep(-0.25, -0.1, position.y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vArm;\nvarying vec3 vGoldN;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float hi = max(max(c.r, c.g), c.b), lo = min(min(c.r, c.g), c.b);
          float sat = hi > 0.0 ? (hi - lo) / hi : 0.0;
          // 黒い鉄（暗い）か、茶色の木（赤 > 緑 > 青、くすんだ）
          float dark = 1.0 - smoothstep(0.22, 0.32, hi);
          float brown = step(c.b, c.g) * step(c.g, c.r) * smoothstep(0.15, 0.3, (c.g - c.b) / max(hi, 0.01)) * (1.0 - smoothstep(0.62, 0.72, hi)) * step(0.2, sat);
          float k = smoothstep(0.5, 0.9, vArm) * max(dark, brown);
          float l = dot(c, vec3(0.3, 0.59, 0.11));
          vec3 g = vec3(1.0, 0.58, 0.06) * (0.8 + 3.0 * l);
          diffuseColor.rgb = mix(c, g, k);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.25, 0.0);');
  };
  m.customProgramCacheKey = () => prevKey() + '|oni-gold-weapon';
  return m;
}
// 金棒のこぶに梅の紋をつける（右腕の骨）。こぶの軸は rigConfig の腕の最後のカプセル
function plumStuds(cfg) {
  const g = new THREE.Group();
  const [a, b, r, sc = [1, 1, 1]] = cfg.armR[cfg.armR.length - 1];
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  for (const [t, dx, color] of [[0.3, 0.02, 0xe8384f], [0.62, -0.02, 0xffffff], [0.9, 0.0, 0xe8384f]]) {
    const f = flowerMesh(color, 0xffd23f);
    const p = A.clone().lerp(B, t);
    p.x += dx;
    p.z += r * sc[2] * 0.8;
    f.position.copy(p);
    f.scale.setScalar(1.1);
    g.add(f);
  }
  return g;
}

// 盾の紋：盾の前に別の紋の円盤をかぶせる（左腕の骨）
function crestTexture(kind, decal = false, field = null) {
  return canvasTex(256, 256, (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    if (!decal) { c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(cx, cy, 126, 0, Math.PI * 2); c.fill(); }
    // 盾に塗るとき：地の色で全体をうめる（もとの紋を消す）。ふちは色で見分けて残すので、形どおりに止まる
    if (field) { c.fillStyle = soften(field, 0.1); c.fillRect(0, 0, w, h); }
    const R = field ? (kind === 'sakura' ? 106 : 104) : decal ? 127 : 110;
    c.fillStyle = kind === 'sakura' ? soften('#ff8fb0') : '#2a2630';
    c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
    if (field) { c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 5; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke(); }
    if (kind === 'sakura') {
      c.fillStyle = '#fff';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        c.save(); c.translate(cx + Math.cos(a) * 42, cy + Math.sin(a) * 42); c.rotate(a + Math.PI / 2);
        c.beginPath(); c.ellipse(0, 0, 30, 40, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#ff8fb0'; c.beginPath(); c.moveTo(0, -40); c.lineTo(-8, -26); c.lineTo(8, -26); c.fill(); c.fillStyle = '#fff';
        c.restore();
      }
      c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(cx, cy, 18, 0, Math.PI * 2); c.fill();
    } else {
      c.fillStyle = soften('#ffd23f');
      c.font = `150px ${POP}`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('鬼', cx, cy + 10);
    }
  });
}
const SHIELD = {
  'red-balance': { c: [0.6, -0.36, 0.5], r: 0.27, rot: [0, 0.32, 0] },
  'blue-balance': { c: [0.49, -0.42, 0.63], r: 0.24, rot: [0, 0.32, 0] },
};
function shieldCrest(key, kind) {
  const s = SHIELD[key];
  const m = new THREE.Mesh(new THREE.CircleGeometry(s.r, 40), new THREE.MeshStandardMaterial({ map: crestTexture(kind), roughness: 0.4, transparent: true, alphaTest: 0.5 }));
  m.position.set(...s.c);
  m.rotation.set(...s.rot);
  return m;
}


// 盾の紋の塗りかえ：盾そのもののマテリアルで、もとの紋のところを新しい紋に塗る（膜を重ねない）。
// 盾の面（左腕の骨・前向きの面）の頂点を、盾の面の向きにまっすぐ投影した座標で紋の画像を読む。
// 形（ふち・浮き彫り）はそのままなので、光と影はモデルの形のまま、色だけが変わる
const SHIELD_PAINT = {
  // c：紋の中心（モデルの座標）、n：盾の面の向き、r：塗る円の半径（もとの紋をおおう大きさ）
  // rim：ふち・びょうの色（ここは塗らない）。0 = 金（赤の丸い盾）、1 = 灰青（青の盾）。field：紋のまわりの地の色
  'red-balance': { c: [0.614, -0.357, 0.4], n: [0.21, -0.03, 0.98], r: 0.25, rim: 0, field: '#a01c22' },
  'blue-balance': { c: [0.517, -0.371, 0.48], n: [0.08, 0.0, 1.0], r: 0.26, rim: 1, field: '#1d4fbf' },
};
function shieldPaintMaterial(base, key, kind) {
  const sp = SHIELD_PAINT[key];
  const m = base.clone();
  const prevCompile = base.onBeforeCompile, prevKey = base.customProgramCacheKey.bind(base);
  const n = new THREE.Vector3(...sp.n).normalize();
  const ex = new THREE.Vector3(0, 1, 0).cross(n).normalize(), ey = n.clone().cross(ex).normalize();
  const tex = crestTexture(kind, true, sp.field);
  const dbg = q.get('shieldDebug') ? 1 : 0;
  m.onBeforeCompile = (shader, r) => {
    prevCompile.call(m, shader, r);
    Object.assign(shader.uniforms, {
      uShC: { value: new THREE.Vector3(...sp.c) }, uShN: { value: n }, uShX: { value: ex }, uShY: { value: ey },
      uShR: { value: sp.r }, uCrest: { value: tex }, uShDbg: { value: dbg }, uShRim: { value: sp.rim },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uShC, uShN, uShX, uShY;\nuniform float uShR;\nvarying vec2 vShUV;\nvarying float vShOn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 rel = position - uShC;
          vShUV = vec2(dot(rel, uShX), dot(rel, uShY)) / (2.0 * uShR) + 0.5;
          float armL = (skinIndex.x == 4.0 ? skinWeight.x : 0.0) + (skinIndex.y == 4.0 ? skinWeight.y : 0.0) + (skinIndex.z == 4.0 ? skinWeight.z : 0.0) + (skinIndex.w == 4.0 ? skinWeight.w : 0.0);
          // 前を向いた面で、盾の面から前後 0.1 以内（裏側・腕は塗らない）
          float centre = 1.0 - smoothstep(0.3, 0.4, length(vShUV - 0.5));
          // まん中（浮き彫りの横の面も）は向きを問わず塗る。外側は前向きの面だけ
          float facing = max(centre * step(-0.2, dot(normal, uShN)), smoothstep(0.15, 0.35, dot(normal, uShN)));
          vShOn = step(0.5, armL) * facing * (1.0 - smoothstep(0.08, 0.12, abs(dot(rel, uShN))));
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uCrest;\nuniform float uShDbg, uShRim;\nvarying vec2 vShUV;\nvarying float vShOn;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec4 cr = texture2D(uCrest, clamp(vShUV, 0.0, 1.0));
          // もとの紋のところだけ塗る：ふち・びょう（金 / 灰青）は色で見分けて残す
          vec3 o = diffuseColor.rgb;
          float rim = uShRim < 0.5
            ? smoothstep(0.3, 0.42, o.g / max(o.r, 0.001)) * (1.0 - smoothstep(0.08, 0.14, o.b / max(o.r, 0.001))) * smoothstep(0.12, 0.22, o.r)
            : smoothstep(0.22, 0.28, o.r / max(o.b, 0.001)) * smoothstep(0.15, 0.25, o.b);
          rim *= smoothstep(0.3, 0.38, length(vShUV - 0.5)); // まん中にふちはない（もとの紋の線を拾わない）
          float inside = step(0.0, vShUV.x) * step(vShUV.x, 1.0) * step(0.0, vShUV.y) * step(vShUV.y, 1.0);
          float k = vShOn * inside * cr.a * (1.0 - rim);
          diffuseColor.rgb = mix(diffuseColor.rgb, cr.rgb, k);
          if (uShDbg > 0.5) { vec2 g = abs(fract(vShUV * 8.0) - 0.5); if (vShOn > 0.5 && min(g.x, g.y) < 0.04) diffuseColor.rgb = vec3(0.0, 1.0, 0.0); }
        }`);
  };
  m.customProgramCacheKey = () => prevKey() + '|oni-shield-' + key + kind + dbg;
  return m;
}

// ---------- v4：提灯（ちょうちん） ----------
// 紙の画像：赤白。紋（鬼 / 桜）は前と後ろ（u=0, 0.5）に刷る。横の線は竹ひごの影。
// R・H は提灯の半径と高さ（紋が丸く見えるよう、画像の上で横をちぢめる）
function lanternPaper(kind, R, H, glow = false) {
  const W = 1024, Hp = 512;
  const red = soften('#d8283c', 0.12), white = soften('#fbf3e2', 0.04), ink = '#2a2026';
  const sx = (W / (2 * Math.PI * R * 0.9)) / (Hp / H); // 横の画素 / 縦の画素（1m あたり）
  return canvasTex(W, Hp, (c) => {
    const body = kind === 'oni' ? red : white, band = kind === 'oni' ? white : red;
    fabricNoise(c, W, Hp, body);
    // 上下の帯
    c.fillStyle = band;
    if (kind === 'oni') { c.fillRect(0, Hp * 0.06, W, Hp * 0.05); c.fillRect(0, Hp * 0.89, W, Hp * 0.05); }
    else { c.fillRect(0, 0, W, Hp * 0.14); c.fillRect(0, Hp * 0.86, W, Hp * 0.14); c.fillStyle = white; c.fillRect(0, Hp * 0.15, W, Hp * 0.015); c.fillRect(0, Hp * 0.835, W, Hp * 0.015); }
    // 紋
    const mark = (u) => {
      c.save(); c.translate(u * W, Hp * 0.5); c.scale(sx, 1);
      const r = Hp * 0.3;
      if (kind === 'oni') {
        c.fillStyle = white; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
        c.fillStyle = ink; c.font = `${r * 1.5}px ${POP}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('鬼', 0, r * 0.08);
      } else {
        c.fillStyle = red;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
          c.save(); c.rotate(a + Math.PI / 2); c.translate(0, -r * 0.52);
          c.beginPath(); c.ellipse(0, 0, r * 0.34, r * 0.5, 0, 0, Math.PI * 2); c.fill();
          // 花びらの先の切れこみ
          c.fillStyle = white; c.beginPath(); c.moveTo(0, -r * 0.3); c.lineTo(-r * 0.1, -r * 0.55); c.lineTo(r * 0.1, -r * 0.55); c.fill(); c.fillStyle = red;
          c.restore();
        }
        c.fillStyle = white; c.beginPath(); c.arc(0, 0, r * 0.16, 0, Math.PI * 2); c.fill();
        c.fillStyle = red;
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2 + Math.PI / 5; c.beginPath(); c.arc(Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24, r * 0.035, 0, Math.PI * 2); c.fill(); }
      }
      c.restore();
    };
    for (const u of [0, 0.5, 1]) mark(u);
    // 竹ひごの影（横の細い線）
    c.fillStyle = 'rgba(40,10,10,0.13)';
    for (let k = 1; k < 14; k++) c.fillRect(0, (k / 14) * Hp - 1.5, W, 3);
    if (glow) {
      // 中の灯り：まん中が明るく、口に近いほど暗い
      const gr = c.createLinearGradient(0, 0, 0, Hp);
      gr.addColorStop(0, '#000'); gr.addColorStop(0.3, '#999'); gr.addColorStop(0.55, '#fff'); gr.addColorStop(0.8, '#888'); gr.addColorStop(1, '#000');
      c.globalCompositeOperation = 'multiply'; c.fillStyle = gr; c.fillRect(0, 0, W, Hp); c.globalCompositeOperation = 'source-over';
    }
  });
}

// 提灯：原点がつるす点（ひもの上のはし）。体は -Y に下がる
function lantern(kind, R = 0.12, H = 0.3, cord = 0.08) {
  const g = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x2a2428, roughness: 0.85, metalness: 0 });
  const cordMat = toon(0x2a2428);
  // ひも
  const cm = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, cord, 6), cordMat);
  cm.position.y = -cord / 2;
  g.add(cm);
  // 吊り金具（輪）
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 6, 14), black);
  hook.position.y = -cord - 0.012;
  g.add(hook);
  const rimH = Math.max(0.03, H * 0.1), rimR = R * 0.6;
  const top = -cord - 0.03;
  // 上の口（黒い輪）と、そのふた
  const rimTop = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.92, rimR, rimH, 24), black);
  rimTop.position.y = top - rimH / 2;
  g.add(rimTop);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.008, 6, 24), black);
  lip.rotation.x = Math.PI / 2; lip.position.y = top - rimH;
  g.add(lip);
  // 紙の胴：ふくらんだ丸（竹ひごのでこぼこ入り）
  const bodyH = H - 2 * rimH;
  const y0 = top - rimH; // 胴の上のはし
  const pts = [];
  const N = 84, RIBS = 14;
  for (let j = 0; j <= N; j++) {
    const v = j / N; // 0 = 下、1 = 上
    const base = R * (0.58 + 0.42 * Math.pow(Math.sin(Math.PI * v), 0.7));
    const rib = 1 + 0.018 * Math.cos(2 * Math.PI * v * RIBS);
    pts.push(new THREE.Vector2(base * rib, y0 - bodyH + v * bodyH));
  }
  const paperMat = new THREE.MeshStandardMaterial({
    map: lanternPaper(kind, R, bodyH), roughness: 0.95, metalness: 0,
    emissive: 0xffa050, emissiveMap: lanternPaper(kind, R, bodyH, true), emissiveIntensity: 0.32,
  });
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), paperMat);
  g.add(body);
  // 下の口
  const rimBot = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR * 0.92, rimH, 24), black);
  rimBot.position.y = y0 - bodyH - rimH / 2;
  g.add(rimBot);
  const lip2 = lip.clone(); lip2.position.y = y0 - bodyH;
  g.add(lip2);
  // 底の小さな房（つまみ）
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), black);
  knob.position.y = y0 - bodyH - rimH - 0.012;
  g.add(knob);
  g.userData.length = cord + 0.03 + H + 0.03;
  return g;
}

// つるした物：毎回の描画の前に、重力の向き（モデルの下）に向けなおして、少し揺らす
const hangers = [];
function makeHanger(inst, lan, restDir = new THREE.Vector3(0, -1, 0), amp = 0.06, phase = 0) {
  const pivot = new THREE.Group();
  pivot.add(lan);
  pivot.userData = { inst, tilt: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), restDir.clone().normalize()), amp, phase };
  hangers.push(pivot);
  return pivot;
}
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function settleHangers(scene, t = Number(q.get('swayT') ?? 0.6)) {
  scene.updateMatrixWorld(true);
  for (const p of hangers) {
    const { inst, tilt, amp, phase } = p.userData;
    inst.mesh.matrixWorld.decompose(_v, _q1, _s); // モデルの向き（まっすぐ立った体）
    p.parent.matrixWorld.decompose(_v, _q2, _s); // 骨の向き
    _e.set(Math.sin(t * 1.9 + phase) * amp, 0, Math.sin(t * 1.3 + phase + 1) * amp * 1.3);
    const sway = new THREE.Quaternion().setFromEuler(_e);
    p.quaternion.copy(_q2.invert()).multiply(_q1).multiply(tilt).multiply(sway);
  }
  scene.updateMatrixWorld(true);
}

// 置き場所：縄の帯・背中・髪の範囲をモデルの頂点から読む
const lanternFitCache = new WeakMap();
function lanternFit(tpl) {
  if (lanternFitCache.has(tpl)) return lanternFitCache.get(tpl);
  const d = meshData(tpl);
  const P = (i) => [d.pos.getX(i), d.pos.getY(i), d.pos.getZ(i)];
  const cz = 0.12;
  const rope = [];
  let hairBackZ = 9, hairTop = -9, hairMinX = 9, hairMaxX = -9;
  for (let i = 0; i < d.n; i++) {
    const [x, y, z] = P(i);
    const arm = d.bw[i * 5 + 3] + d.bw[i * 5 + 4];
    const r = d.col[i * 3], g = d.col[i * 3 + 1], b = d.col[i * 3 + 2];
    if (y > -0.64 && y < -0.3 && arm < 0.3 && isRope(r, g, b)) rope.push(i);
    if (d.bw[i * 5 + 2] > 0.5 && y > 0.05) { hairBackZ = Math.min(hairBackZ, z); hairTop = Math.max(hairTop, y); hairMinX = Math.min(hairMinX, x); hairMaxX = Math.max(hairMaxX, x); }
  }
  // 体の外側の距離（腕・武器を除く）：角度 a・高さ y0〜y1 のあたりで、中心からいちばん遠いところ
  const reach = (a, y0, y1, win = 0.3) => {
    let best = 0;
    for (let i = 0; i < d.n; i++) {
      if (d.bw[i * 5 + 3] + d.bw[i * 5 + 4] > 0.4) continue;
      const [x, y, z] = P(i);
      if (y < y0 || y > y1) continue;
      const aa = Math.atan2(x, z - cz);
      let da = Math.abs(aa - a); if (da > Math.PI) da = 2 * Math.PI - da;
      if (da > win) continue;
      best = Math.max(best, Math.hypot(x, z - cz));
    }
    return best;
  };
  // 帯の上の点：角度 a に近い縄の頂点のうち、いちばん外
  const beltAt = (a) => {
    // 窓の中の縄の頂点の、中心からの距離の中ほど（矢筒・結び目の飾りなど、外へ出た物は使わない）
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
  const f = { rope, reach, beltAt, backZ, hairBackZ, hairTop, hairMinX, hairMaxX, cz };
  lanternFitCache.set(tpl, f);
  return f;
}

// (a) 腰提灯：武器を持たない側の腰、少し後ろ。縄の帯に結んだ短いひもで下がり、腰みのに軽くもたれる
function hipLantern(inst, tpl, kind) {
  const lf = lanternFit(tpl);
  // 武器と反対の側（x の向き）。剣と盾は盾が腰をかくすので、剣の側
  const side = tpl.key.endsWith('balance') ? tpl.cfg.side : -tpl.cfg.side;
  const R = 0.13, H = 0.32, cord = 0.09;
  // 横の少し後ろで、帯から下の出っぱり（腰みの・矢筒）がいちばん少ないところ
  let a = side * 1.85, belt = null, best = Infinity;
  for (const aa of [1.5, 1.7, 1.85, 2.0, 2.2, 2.4].map((x) => x * side)) {
    const b = lf.beltAt(aa);
    if (!b) continue;
    const over = lf.reach(aa, b.p.y - cord - H, b.p.y - 0.05, 0.3) - b.r + Math.abs(aa) * 0.02;
    if (over < best) { best = over; a = aa; belt = b; }
  }
  if (!belt) return;
  const lan = lantern(kind, R, H, cord);
  // ひもの結び目（帯の上）
  const knot = new THREE.Group();
  const ropeMat = toon(0xd9c6a0);
  const k1 = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), ropeMat); k1.scale.set(1.2, 0.9, 0.9); knot.add(k1);
  for (const s of [-1, 1]) {
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 0.07, 5), ropeMat);
    tail.position.set(s * 0.015, -0.035, 0.01); tail.rotation.z = s * 0.35; knot.add(tail);
  }
  // 下がる向き：腰みのの外側をよけるよう、外へ少しかたむける
  const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
  const midY = belt.p.y - cord - H * 0.6;
  const need = lf.reach(a, midY - 0.12, belt.p.y - 0.05, 0.35) + R * 0.95; // 提灯の中心がほしい中心からの距離
  const drop = cord + H * 0.6;
  const dx = Math.min(0.09, Math.max(0, need - belt.r));
  const dir = new THREE.Vector3(0, -drop, 0).addScaledVector(out, dx).normalize();
  lan.rotation.y = a * 0.55; // 紋が前と横のあいだ（ななめ前）を向く
  const pivot = makeHanger(inst, lan, dir, 0.07, a * 3);
  pivot.position.copy(belt.p).addScaledVector(out, 0.012);
  knot.position.copy(pivot.position);
  knot.lookAt(knot.position.clone().add(out)); // 結び目は外向き
  const bone = belt.bone === 0 ? 'root' : 'spine';
  attach(inst, bone, pivot);
  attach(inst, bone, knot);
}

// (b) 背中の提灯ざお：縄の帯の後ろに差した竹ざお。背中に沿って立ち、頭の後ろ上で先がうしろへ曲がって、提灯を下げる
function backPoleLantern(inst, tpl, kind) {
  const lf = lanternFit(tpl);
  const side = -tpl.cfg.side; // 武器と反対へ少しずらす（お面は +X、頭の後ろで重ならない）
  const px = 0.1 * side;
  const belt = lf.beltAt(Math.PI) || { p: new THREE.Vector3(0, -0.5, lf.cz - 0.4), bone: 0 };
  const yb = belt.p.y - 0.04;
  const zb = (lf.backZ(px, yb) ?? belt.p.z) - 0.035;
  // 背中・髪に当たらない傾き（z は後ろが負）
  const yTop = lf.hairTop + 0.3;
  let slope = 0; // dz/dy
  for (let y = yb + 0.08; y < yTop; y += 0.04) {
    const xs = px + (y - yb) * 0.05 * side;
    const bz = lf.backZ(xs, y, 0.07, 0.03);
    if (bz === null) continue;
    slope = Math.min(slope, (bz - 0.045 - zb) / (y - yb));
  }
  const B = new THREE.Vector3(px, yb - 0.1, zb - slope * 0.1); // 帯の下まで少し差しこむ
  const T = new THREE.Vector3(px + (yTop - yb) * 0.05 * side, yTop, zb + slope * (yTop - yb));
  const g = new THREE.Group();
  const bamboo = toon(0xc8ad62);
  const node = toon(0xa88a44);
  const axis = T.clone().sub(B);
  const len = axis.length();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, len, 10), bamboo);
  pole.position.copy(B).addScaledVector(axis, 0.5);
  pole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
  g.add(pole);
  // 竹のふし
  for (let t = 0.16; t < 1; t += 0.2) {
    const n = new THREE.Mesh(new THREE.TorusGeometry(0.026 - t * 0.004, 0.007, 6, 14), node);
    n.position.copy(B).addScaledVector(axis, t);
    n.quaternion.copy(pole.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
    g.add(n);
  }
  // 先：釣りざおのように頭の上へ前に曲がる細い竹。提灯は頭の後ろ上にくる（上の後ろからのカメラで、頭の上に見える）
  const LR = 0.17, LH = 0.42, LC = 0.07;
  const tipEnd = new THREE.Vector3(T.x + 0.12 * side, lf.hairTop + 0.06 + LC + 0.03 + LH + 0.04, Math.max(T.z + 0.05, -0.12));
  const tipCurve = new THREE.QuadraticBezierCurve3(T.clone(), T.clone().addScaledVector(axis.clone().normalize(), Math.max(0.08, tipEnd.y - T.y + 0.06)), tipEnd);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(tipCurve, 16, 0.016, 8), bamboo));
  const tip = tipCurve.getPoint(1);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), node); cap.position.copy(tip); g.add(cap);
  // 縛り：帯のところと、背中のまん中に縄を巻いて、背中を横切るひもでとめる
  const ropeMat = toon(0xd9c6a0);
  const tieAt = (t) => {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.011, 6, 14), ropeMat);
    r.position.copy(B).addScaledVector(axis, t);
    r.quaternion.copy(pole.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
    g.add(r);
    return r.position.clone();
  };
  tieAt(0.1); // 帯のところ
  const tieY = -0.22;
  const tTie = (tieY - B.y) / axis.y;
  const tp = tieAt(tTie);
  // 背中を横切るたすきのひも（背中の面に沿う）
  const pts = [];
  for (let x = -0.3; x <= 0.301; x += 0.03) {
    const y = tieY + (x - tp.x) * -0.35 * side; // 少しななめ（たすき）
    const z = lf.backZ(x, y, 0.04, 0.04);
    if (z === null) continue;
    let zz = z - 0.012;
    if (Math.abs(x - tp.x) < 0.06) zz = Math.min(zz, tp.z - 0.04); // さおの後ろを回る
    pts.push(new THREE.Vector3(x, y, zz));
  }
  if (pts.length > 2) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 6), ropeMat));
  attach(inst, 'spine', g);
  // 提灯（大きめ：戦場で見えるように）
  const lan = lantern(kind, LR, LH, LC);
  const pivot = makeHanger(inst, lan, new THREE.Vector3(0, -1, 0), 0.05, side);
  pivot.position.copy(tip);
  attach(inst, 'spine', pivot);
}

// 骨の子にする（骨は静止で回転なし：骨からの相対 = モデルの座標 − 骨の位置）
function attach(inst, boneName, obj) {
  const b = inst.bones[boneName];
  inst.object.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(inst.mesh.matrixWorld).invert();
  const bonePos = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld));
  obj.position.sub(bonePos);
  b.add(obj);
  return obj;
}

const HAIR_TINTS = { pink: 0xff86c0, silver: 0xe4ecf8, green: 0x6fe08a, gold: 0xffd23f, purple: 0xb48cff };

// look：'hachimaki[:red|blue]' | 'happi[:red|blue|purple|green]' | 'mask:fox|hyottoko' | 'horn' | 'hair:<色>' | 'weapon[:sakura|oni]' | 'name:<名前>'
function dress(inst, tpl, key, looks, opts = {}) {
  const fit = fitOf(tpl);
  const role = key.split('-')[1];
  inst.object.updateMatrixWorld(true);
  // 先に法被を着せてから頭の物
  for (const look of looks) {
    const [k, arg] = look.split(':');
    if (k === 'hachimaki') {
      const [c1, c2] = arg === 'red' ? [0xe8384f, 0xffffff] : arg === 'blue' ? [0x2a5fd6, 0xffffff] : [0xf6f0e4, 0xe8384f];
      if (V1) attach(inst, 'head', hachimaki(fit, c1, c2));
      else {
        attachShell(inst, hachimakiShell(tpl, fit, c1, c2));
        attach(inst, 'head', hachimaki(fit, c1, c2, true));
      }
    } else if (k === 'happi') {
      const col = { red: 0xd8283c, purple: 0x7a4ac8, green: 0x2e9e5a, blue: 0x2a5fd6 }[arg] ?? 0x2a5fd6;
      const crest = opts.crest || (arg === 'purple' ? '鬼' : '祭');
      if (V1) attach(inst, 'spine', happi(col, crest));
      else attachShell(inst, happiShell(tpl, key, '#' + new THREE.Color(col).getHexString(), crest));
    } else if (k === 'mask') {
      attach(inst, 'head', sideMask(fit, arg || 'fox'));
    } else if (k === 'horn') {
      attach(inst, 'head', hornDeco(fit));
    } else if (k === 'hair') {
      inst.mesh.material = hairMaterial(inst.mesh.material, HAIR_TINTS[arg] ?? HAIR_TINTS.pink, fit.hairColor, tpl.cfg.hairMinY ?? 0.0);
    } else if (k === 'weapon') {
      if (role === 'melee') {
        inst.mesh.material = goldWeaponMaterial(inst.mesh.material);
        attach(inst, 'armR', plumStuds(tpl.cfg));
      } else if (role === 'balance') {
        if (V1) attach(inst, 'armL', shieldCrest(key, arg || 'sakura'));
        else if (q.get('v') === '2') attachShell(inst, shieldShell(tpl, key, arg || 'sakura'));
        else inst.mesh.material = shieldPaintMaterial(inst.mesh.material, key, arg || 'sakura');
      }
    } else if (k === 'lantern') {
      const how = look.split(':')[2] || 'hip';
      if (how === 'back') backPoleLantern(inst, tpl, arg || 'oni');
      else hipLantern(inst, tpl, arg || 'oni');
    } else if (k === 'name') {
      const t = nameTag(arg, opts.tagSize || 0.75);
      t.position.set(0, looks.some((l) => l.endsWith(':back')) ? 1.78 : 1.22, 0);
      inst.object.add(t);
    }
  }
}

// ---------- 画面 ----------
function stage(root, bg = 0xeef4f8) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  root.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bg);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8e4d0, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(2, 5, 6);
  scene.add(sun);
  return { canvas, renderer, scene };
}

function label(root, text, css) {
  const d = document.createElement('div');
  d.textContent = text;
  d.style.cssText = `position:fixed;font:15px ${POP};color:#2a2a3a;white-space:nowrap;${css}`;
  root.appendChild(d);
  return d;
}

function perspective(target, dist, fov = 30, yaw = 0.0, pitch = 0.12) {
  const cam = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.1, 100);
  cam.position.set(target.x + Math.sin(yaw) * dist * Math.cos(pitch), target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * dist * Math.cos(pitch));
  cam.lookAt(target);
  return cam;
}

function debugView(root, models) {
  const keys = (q.get('only') || 'red-melee,red-balance,blue-melee,blue-balance').split(',');
  const { renderer, scene } = stage(root);
  const aspect = innerWidth / innerHeight;
  const halfH = 1.05 * keys.length;
  const cam = new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 0.1, 50);
  cam.position.set(0, 0, 12); cam.lookAt(0, 0, 0);
  const looks = (q.get('look') || '').split(',').filter(Boolean);
  keys.forEach((key, r) => [0, Math.PI / 2, -Math.PI / 2].forEach((rot, c) => {
    const tpl = riggedTemplate(models, key);
    const inst = instantiate(tpl);
    const cx = (c - 1) * 2.1, cy = (keys.length - 1) * 1.05 - r * 2.1;
    inst.object.position.set(cx, cy, 0);
    inst.object.rotation.y = rot;
    scene.add(inst.object);
    dress(inst, tpl, key, looks);
    const g = new THREE.GridHelper(2, 20, 0x99a0aa, 0xcfd6de);
    g.rotation.x = Math.PI / 2;
    g.position.set(cx, cy, -1.5);
    scene.add(g);
  }));
  settleHangers(scene);
  renderer.render(scene, cam);
}

const ROLES = ['melee', 'balance', 'ranged', 'healer'];
const ROLE_JA = { melee: '金棒', balance: '剣と盾', ranged: '弓', healer: '薬師' };

// 1体ずつの着せかえ（ラインナップ用）
const FULL_LOOKS_V3 = {
  'red-melee': ['hachimaki', 'happi:blue', 'weapon', 'name:ごん太'],
  'red-balance': ['hachimaki:red', 'mask:fox', 'weapon:oni', 'name:おにまる'],
  'red-ranged': ['hair:pink', 'horn', 'happi:purple', 'name:もも'],
  'red-healer': ['hair:silver', 'mask:hyottoko', 'horn', 'name:くすりん'],
  'blue-melee': ['hachimaki:red', 'happi:red', 'weapon', 'name:あお吉'],
  'blue-balance': ['hair:green', 'mask:fox', 'weapon:sakura', 'name:たて坊'],
  'blue-ranged': ['hachimaki', 'horn', 'happi:green', 'name:ひゅん'],
  'blue-healer': ['hair:pink', 'horn', 'mask:hyottoko', 'name:ぷく'],
};
// v4：盾の紋はもとのまま。盾の塗りかえの代わりに提灯（腰提灯 / 背中の提灯ざお）
const FULL_LOOKS_V4 = {
  'red-melee': ['hachimaki', 'happi:blue', 'weapon', 'lantern:oni:hip', 'name:ごん太'],
  'red-balance': ['hachimaki:red', 'mask:fox', 'lantern:oni:back', 'name:おにまる'],
  'red-ranged': ['hair:pink', 'horn', 'happi:purple', 'lantern:sakura:hip', 'name:もも'],
  'red-healer': ['hair:silver', 'mask:hyottoko', 'horn', 'lantern:sakura:back', 'name:くすりん'],
  'blue-melee': ['hachimaki:red', 'happi:red', 'weapon', 'lantern:sakura:back', 'name:あお吉'],
  'blue-balance': ['hair:green', 'mask:fox', 'lantern:sakura:hip', 'name:たて坊'],
  'blue-ranged': ['hachimaki', 'horn', 'happi:green', 'lantern:oni:back', 'name:ひゅん'],
  'blue-healer': ['hair:pink', 'horn', 'mask:hyottoko', 'lantern:oni:hip', 'name:ぷく'],
};
const FULL_LOOKS = ['1', '2', '3'].includes(q.get('v')) ? FULL_LOOKS_V3 : FULL_LOOKS_V4;

function lineupView(root, models) {
  const team = q.get('team') || 'red';
  const dressed = q.get('dress') === '1';
  const teams = team === 'both' ? ['red', 'blue'] : [team];
  const { renderer, scene } = stage(root, 0xf6efe0);
  const keys = teams.flatMap((t) => ROLES.map((r) => `${t}-${r}`));
  const portrait = innerHeight > innerWidth;
  const cols = portrait ? 2 : 4;
  const rows = Math.ceil(keys.length / cols);
  const colW = 2.05, rowH = dressed ? 3.25 : 2.5;
  const W = cols * colW, H = rows * rowH;
  const aspect = innerWidth / innerHeight;
  const halfH = Math.max(H / 2, W / 2 / aspect) * 1.0 + 0.35 + (dressed && FULL_LOOKS === FULL_LOOKS_V4 ? 0.25 : 0);
  const cam = new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 0.1, 50);
  const lift = dressed && FULL_LOOKS === FULL_LOOKS_V4 ? 0.45 : 0; // v4：提灯ざおの上の名札が題にかからないよう、少し上を見る
  cam.position.set(0, 2.2 + lift, 12); cam.lookAt(0, -0.25 + lift, 0); cam.updateMatrixWorld(true);
  // 床の影
  keys.forEach((key, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const tpl = riggedTemplate(models, key);
    const inst = instantiate(tpl);
    const x = (c - (cols - 1) / 2) * colW, y = (rows - 1) / 2 * rowH - r * rowH - 0.15;
    inst.object.position.set(x, y, 0);
    inst.object.rotation.y = Number(q.get('yaw') ?? 0.35);
    scene.add(inst.object);
    if (dressed) dress(inst, tpl, key, FULL_LOOKS[key]);
    applyPose(inst, computePose({ t: 0.9 }), tpl.cfg.side);
    const halfW = halfH * aspect;
    const px = ((x + halfW) / (2 * halfW)) * 100;
    // 平行投影：画面の y
    const v = new THREE.Vector3(x, y - 0.98, 0.3).project(cam);
    label(root, ROLE_JA[key.split('-')[1]], `left:${px}%;top:${(1 - (v.y + 1) / 2) * 100}%;transform:translate(-50%,0);font-size:13px;color:#6b5a40`);
  });
  label(root, dressed ? '着せかえ（福引の景品）' : 'いつもの鬼（着せかえなし）', 'top:6px;left:50%;transform:translateX(-50%);font-size:18px');
  settleHangers(scene);
  renderer.render(scene, cam);
}

function closeView(root, models) {
  const key = q.get('key') || 'red-melee';
  const looks = (q.get('look') || '').split(',').filter(Boolean);
  const { renderer, scene } = stage(root, 0xf6efe0);
  const tpl = riggedTemplate(models, key);
  const inst = instantiate(tpl);
  scene.add(inst.object);
  inst.object.rotation.y = Number(q.get('yaw') ?? 0.4);
  dress(inst, tpl, key, looks, { tagSize: 0.8 });
  const pose = q.get('pose');
  const role = key.split('-')[1];
  applyPose(inst, computePose(pose === 'strike' ? { t: 0.9, action: { role, p: 0.36 } } : { t: 0.9 }), tpl.cfg.side);
  const target = new THREE.Vector3(Number(q.get('tx') ?? 0), Number(q.get('ty') ?? 0.15), 0);
  const cam = perspective(target, Number(q.get('dist') ?? 5.6), 30, Number(q.get('cyaw') ?? 0), Number(q.get('pitch') ?? 0.18));
  if (q.get('title')) label(root, q.get('title'), 'top:14px;left:50%;transform:translateX(-50%);font-size:19px');
  // 2体目（くらべる用：何もつけない）
  if (q.get('compare')) {
    const t2 = instantiate(tpl);
    t2.object.position.x = -2.1;
    inst.object.position.x = 1.05;
    t2.object.position.x = -1.05;
    t2.object.rotation.y = inst.object.rotation.y;
    applyPose(t2, computePose({ t: 0.9 }), tpl.cfg.side);
    scene.add(t2.object);
    label(root, 'いつも', 'bottom:16%;left:28%;transform:translateX(-50%)');
    label(root, '着せかえ', 'bottom:16%;left:72%;transform:translateX(-50%)');
  }
  settleHangers(scene);
  renderer.render(scene, cam);
}

// 何体かを横に並べる：items=key~look,look|key~look...&names=ラベル|ラベル
function multiView(root, models) {
  const items = q.get('items').split('|').map((it) => { const [key, l = '', yaw] = it.split('~'); return { key, looks: l.split(',').filter(Boolean), yaw: yaw === undefined ? null : Number(yaw) }; });
  const names = (q.get('names') || '').split('|');
  const { renderer, scene } = stage(root, 0xf6efe0);
  const gap = Number(q.get('gap') || 1.9);
  const n = items.length;
  const cols = Number(q.get('cols') || n);
  const rows = Math.ceil(n / cols);
  const rowH = 2.55;
  const objs = [];
  items.forEach((it, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const tpl = riggedTemplate(models, it.key);
    const inst = instantiate(tpl);
    inst.object.position.set((c - (cols - 1) / 2) * gap, ((rows - 1) / 2 - r) * rowH, 0);
    inst.object.rotation.y = it.yaw ?? Number(q.get('yaw') ?? 0.3);
    scene.add(inst.object);
    dress(inst, tpl, it.key, it.looks, { tagSize: 0.8 });
    applyPose(inst, computePose({ t: 0.9 }), tpl.cfg.side);
    objs.push(inst.object);
  });
  const target = new THREE.Vector3(0, Number(q.get('ty') ?? 0.1), 0);
  const tanH = Math.tan((30 / 2) * Math.PI / 180);
  const fitDist = Math.max((cols * gap / 2 + 0.15) / (tanH * innerWidth / innerHeight), (rows * rowH / 2 + 0.45) / tanH) + 0.6;
  const cam = perspective(target, Number(q.get('dist') ?? fitDist), 30, Number(q.get('cyaw') ?? 0), Number(q.get('pitch') ?? 0.15));
  cam.updateMatrixWorld(true);
  items.forEach((it, i) => {
    if (!names[i]) return;
    const v = objs[i].position.clone().add(new THREE.Vector3(0, -1.02, 0.4)).project(cam);
    label(root, names[i], `left:${(v.x + 1) / 2 * 100}%;top:${(1 - (v.y + 1) / 2) * 100}%;transform:translateX(-50%);font-size:${q.get('fs') || 14}px;color:#6b5a40;text-align:center`);
  });
  if (q.get('title')) label(root, q.get('title'), 'top:10px;left:50%;transform:translateX(-50%);font-size:18px');
  settleHangers(scene);
  renderer.render(scene, cam);
}

function army(slots, formation, general, strategist, potions) {
  return { slots, formation: presetFormation(formation), general, strategist, schemes: [], potions };
}

function battleView(root, models) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  root.appendChild(canvas);
  const mapId = q.get('map') || 'heigen';
  const sc = createScene(canvas, { mapId, viewTeam: 'red' });
  const slots = ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'healer', 'healer'];
  const potions = [null, null, null, null, null, null, null, 'heal', 'poison', 'bomb'];
  const battle = createBattle({
    seed: 7, mapId,
    red: army(slots, 'gyorin', 2, 9, [...potions.slice(0, 9), null]),
    blue: army(slots, 'houen', 3, null, potions),
  });
  const views = createUnitViews(sc, models, battle, 'red');
  const names = ['ごん太', 'おにまる', 'もも', 'くすりん', 'あお吉', 'たて坊', 'ひゅん', 'ぷく', 'つの丸', 'しま'];
  const tagMode = q.get('tags') || 'own';
  let i = 0, li = 0;
  for (const v of views.views.values()) {
    const key = `${v.team}-${v.role}`;
    if (v.team === 'red') {
      let looks = FULL_LOOKS[key].filter((l) => !l.startsWith('name'));
      // v4：赤軍はみんな背中の提灯ざお（lan=hip で腰提灯、lan=none でなし）
      const lan = q.get('lan') || 'back';
      if (FULL_LOOKS === FULL_LOOKS_V4) {
        looks = looks.filter((l) => !l.startsWith('lantern'));
        if (lan !== 'none') looks.push(`lantern:${li++ % 2 ? 'sakura' : 'oni'}:${lan}`);
      }
      dress(v.inst, v.tpl, key, looks);
      if (tagMode !== 'none') {
        const t = nameTag(names[i++ % names.length], Number(q.get('tag') || 1.3));
        t.position.y = 1.9 * 1.35 + 0.95;
        v.holder.add(t);
      }
    }
  }
  const stopAt = Number(q.get('tick') || 0);
  const dt = 1 / TICKS_PER_SEC;
  let prev = snapshotUnits(battle.units), curr = prev, now = 0;
  views.update(prev, curr, 1, [], now);
  while (battle.tick < stopAt && !battle.result) {
    const from = battle.events.length;
    prev = curr;
    stepBattle(battle, { red: battle.tick === 0 ? [{ kind: 'move', x: 10, y: 22 }] : [], blue: [] });
    curr = snapshotUnits(battle.units);
    const evs = battle.events.slice(from);
    for (let k = 1; k <= 4; k++) { now += dt / 4; views.update(prev, curr, k / 4, k === 1 ? evs : [], now); }
  }
  sc.resize();
  // 近づいた（ズーム）カメラ：同じ向きのまま距離だけ縮める
  const zoom = Number(q.get('zoom') || 1);
  if (zoom !== 1) {
    const red = [...views.views.values()].filter((v) => v.team === 'red' && !v.gone);
    const c = new THREE.Vector3();
    red.forEach((v) => c.add(v.holder.position));
    c.multiplyScalar(1 / red.length);
    const cam = sc.camera;
    const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
    // いまの注視点（地面との交点）
    const t = -cam.position.y / dir.y;
    const look = cam.position.clone().addScaledVector(dir, t);
    const off = cam.position.clone().sub(look).multiplyScalar(1 / zoom);
    cam.position.copy(c).add(off);
    cam.updateMatrixWorld(true);
  }
  settleHangers(sc.scene, now);
  sc.render(now);
}

function statsOf(models) {
  const out = {};
  for (const t of ['red', 'blue']) for (const r of ROLES) {
    const key = `${t}-${r}`;
    const tpl = riggedTemplate(models, key);
    let mesh; tpl.root.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
    const geo = mesh.geometry, pos = geo.attributes.position;
    const hair = hairMaskFromTexture(geo, tpl.material.map);
    // 色を読む
    const img = tpl.material.map.image; const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); const px = g.getImageData(0, 0, c.width, c.height).data;
    const uv = geo.attributes.uv;
    const col = (i) => { let u = uv.getX(i) % 1, v = uv.getY(i) % 1; if (u < 0) u += 1; if (v < 0) v += 1; if (tpl.material.map.flipY) v = 1 - v;
      const k = (Math.min(c.height - 1, Math.floor(v * c.height)) * c.width + Math.min(c.width - 1, Math.floor(u * c.width))) * 4; return [px[k], px[k + 1], px[k + 2]]; };
    const bb = () => ({ min: [9, 9, 9], max: [-9, -9, -9], n: 0, sum: [0, 0, 0] });
    const add = (b, x, y, z) => { const a = [x, y, z]; for (let k = 0; k < 3; k++) { b.min[k] = Math.min(b.min[k], a[k]); b.max[k] = Math.max(b.max[k], a[k]); b.sum[k] += a[k]; } b.n++; };
    const hb = bb(), hornL = bb(), hornR = bb(), torso = bb(), all = bb(), face = bb();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      add(all, x, y, z);
      const [R, G, B] = col(i);
      const isHair = hair && hair[i] > 0.5 && y > (tpl.cfg.hairMinY ?? 0);
      if (isHair) add(hb, x, y, z);
      const yellow = R > 150 && G > 100 && B < 90 && y > 0.55;
      if (yellow) add(x < 0.12 ? hornL : hornR, x, y, z);
      if (y > -0.5 && y < -0.2 && Math.abs(x) < 0.35 && !isHair) add(torso, x, y, z);
      if (y > 0.0 && y < 0.4 && Math.abs(x) < 0.15 && z > 0) add(face, x, y, z);
    }
    const f = (b) => ({ min: b.min.map((v) => +v.toFixed(2)), max: b.max.map((v) => +v.toFixed(2)), c: b.sum.map((v) => +(v / Math.max(1, b.n)).toFixed(2)), n: b.n });
    out[key] = { all: f(all), hair: f(hb), hornL: f(hornL), hornR: f(hornR), torso: f(torso), face: f(face) };
  }
  return out;
}

(async () => {
  await loadPopFont();
  const models = await loadOniModels('/');
  const root = document.getElementById('app');
  const mode = q.get('mode') || 'lineup';
  if (mode === 'shield') {
    const out = {};
    for (const key of ['red-balance', 'blue-balance']) {
      const tpl = riggedTemplate(models, key); const d = meshData(tpl);
      const sf = SHIELD_FACE[key];
      const pts = [];
      for (let i = 0; i < d.n; i++) {
        if (d.bw[i * 5 + 4] < 0.5) continue;
        const x = d.pos.getX(i), y = d.pos.getY(i), z = d.pos.getZ(i);
        if (Math.hypot(x - sf.c[0], y - sf.c[1]) > 0.45 || d.nor.getZ(i) < 0.3 || y < -0.8) continue;
        pts.push([+x.toFixed(3), +y.toFixed(3), +z.toFixed(3), +d.nor.getX(i).toFixed(2), +d.nor.getY(i).toFixed(2), +d.nor.getZ(i).toFixed(2), Math.round(d.col[i * 3] * 255), Math.round(d.col[i * 3 + 1] * 255), Math.round(d.col[i * 3 + 2] * 255)]);
      }
      out[key] = pts;
    }
    window.__shield = out; console.log('SHIELD' + JSON.stringify(out));
  } else if (mode === 'mat') { const t = riggedTemplate(models, 'red-melee'); const m = t.material; console.log(JSON.stringify({ type: m.type, rough: m.roughness, metal: m.metalness, maps: Object.keys(m).filter((k) => m[k] && m[k].isTexture), attrs: Object.keys(t.root.children[0].geometry.attributes), vc: m.vertexColors, color: m.color.getHexString(), emissive: m.emissive?.getHexString() })); }
  else if (mode === 'stats') { const o = {}; for (const t of ['red', 'blue']) for (const r of ROLES) o[`${t}-${r}`] = fitOf(riggedTemplate(models, `${t}-${r}`)); console.log(JSON.stringify(o)); }
  else if (mode === 'debug') debugView(root, models);
  else if (mode === 'close') closeView(root, models);
  else if (mode === 'multi') multiView(root, models);
  else if (mode === 'battle') battleView(root, models);
  else lineupView(root, models);
  window.__ready = true;
})();

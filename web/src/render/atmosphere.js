// 戦場ごとの空気感：空のグラデーション、遠景のシルエット、光の色、草木の揺れ、水の流れ、舞う粒。
// 見た目だけ（シミュレーションには関わらない）。鬼とエフェクトが見やすいよう、戦場の中は明るいまま。
import * as THREE from 'three';

export const MAX_PARTICLES = 200;

// 16.2章：平原＝昼の草原・花・そよぐ草／谷道＝夕焼けの岩山／高台＝秋の高原・紅葉／
// 森＝霧の森・木もれ日・ほたる／川＝雨上がりの川・水の流れ
// sky：画面の上から下への色（[位置 0..1, 色]）。ridges：奥から手前の順。z はワールドの奥行き、y は根元の高さ。
export const MAP_LOOKS = Object.freeze({
  heigen: {
    name: '昼の草原',
    sky: [[0, '#5bb8ff'], [0.1, '#8fd0ff'], [0.17, '#d4efff'], [1, '#e9f8ff']],
    hemi: { sky: 0xffffff, ground: 0xe6f4d4, intensity: 1.1 },
    sun: { color: 0xfff1dc, intensity: 2.1, pos: [-12, 24, 10] },
    ground: { a: 0xa8f08a, b: 0x96e578, outer: 0x86dba0, dirt: 0xe8d4a8 },
    leafHue: [0.30, 0.05],
    ridges: [
      { kind: 'round', seed: 11, color: '#b4daf2', z: -44, y: -12.0, height: 4.2, width: 150 },
      { kind: 'round', seed: 12, color: '#9fdcb4', z: -34, y: -6.0, height: 2.6, width: 130 },
      { kind: 'treesRound', seed: 13, color: '#6cc48d', z: -24.5, y: -1.6, height: 2.4, width: 110 },
    ],
    clouds: { count: 4, color: '#ffffff', opacity: 0.95 },
    grass: { count: 260, inField: 0.08, colors: ['#86d870', '#7acc66', '#92de78'], height: 0.6 },
    flowers: { count: 150, inField: 0.22, colors: ['#ffffff', '#ffc6e2', '#fff07a', '#ffb3c7'] },
    particles: { kind: 'petal', count: 70, colors: ['#ffd6ea', '#ffffff', '#ffc2dc'], size: 0.32 },
    sway: 0.10,
  },
  tanimichi: {
    name: '夕焼けの岩山',
    sky: [[0, '#8c7ad6'], [0.08, '#e88db4'], [0.14, '#ffb48a'], [0.19, '#ffe0a3'], [1, '#ffe9c2']],
    hemi: { sky: 0xffe4cc, ground: 0xe8d2e6, intensity: 1.2 },
    sun: { color: 0xffd3a8, intensity: 2.0, pos: [-18, 15, -14] },
    ground: { a: 0xecd6b2, b: 0xe4cca6, outer: 0xd0bcb0, dirt: 0xf4dcc4 },
    rock: 0xc7b3c4, rockTop: 0xdcc6cf,
    leafHue: [0.24, 0.05],
    sunDisc: { color: '#fff1c2', glow: '#ffbf8a', x: 9, size: 5.5 },
    ridges: [
      { kind: 'rocky', seed: 21, color: '#c9a3c9', z: -44, y: -12.7, height: 5.2, width: 150 },
      { kind: 'rocky', seed: 22, color: '#b48aaf', z: -34, y: -6.6, height: 3.4, width: 130 },
      { kind: 'rocky', seed: 23, color: '#9c7a96', z: -24.5, y: -1.8, height: 2.2, width: 110 },
    ],
    grass: { count: 180, inField: 0.06, colors: ['#c8c07a', '#bdb46e', '#d2c88a'], height: 0.55 },
    flowers: { count: 30, inField: 0.1, colors: ['#ffe39a', '#ffd0a8'] },
    particles: { kind: 'sparkle', count: 50, colors: ['#ffe2a8', '#ffc58f', '#fff4d6'], size: 0.26 },
    sway: 0.08,
  },
  takadai: {
    name: '秋の高原',
    sky: [[0, '#6fb7f0'], [0.1, '#a6d6f5'], [0.17, '#f4ecd6'], [1, '#fbf1dc']],
    hemi: { sky: 0xfff6e6, ground: 0xf0e2c8, intensity: 1.12 },
    sun: { color: 0xffe6c4, intensity: 2.1, pos: [-14, 22, 8] },
    ground: { a: 0xf2de8a, b: 0xead47e, outer: 0xe2c68c, dirt: 0xf0d6a6 },
    high: 0xb7814c, highTop: 0xf0e08e,
    leafHue: [0.05, 0.08],
    ridges: [
      { kind: 'round', seed: 31, color: '#c6c8e4', z: -44, y: -12.0, height: 4.4, width: 150 },
      { kind: 'treesRound', seed: 32, color: '#f2a65a', z: -34, y: -5.8, height: 2.6, width: 130 },
      { kind: 'treesRound', seed: 33, color: '#e86f4f', z: -24.5, y: -1.8, height: 2.4, width: 110 },
      { kind: 'treesRound', seed: 34, color: '#f7cf4f', z: -24.2, y: -2.4, height: 2.2, width: 110 },
    ],
    clouds: { count: 3, color: '#ffffff', opacity: 0.85 },
    grass: { count: 200, inField: 0.06, colors: ['#d6c76a', '#e0b85e', '#c4cf70'], height: 0.55 },
    flowers: { count: 40, inField: 0.08, colors: ['#ffffff', '#f6a0c8'] },
    particles: { kind: 'leaf', count: 90, colors: ['#ff7a45', '#ffb43c', '#f2523e', '#ffd55a'], size: 0.36 },
    sway: 0.09,
  },
  mori: {
    name: '霧の森',
    sky: [[0, '#a8d8c8'], [0.12, '#d4eee2'], [0.2, '#eef8f0'], [1, '#f2faf4']],
    hemi: { sky: 0xf2fff6, ground: 0xd8ecd2, intensity: 1.2 },
    sun: { color: 0xfff6d8, intensity: 1.9, pos: [-10, 24, 12] },
    ground: { a: 0x86cc7a, b: 0x7ec472, outer: 0x6eb98a, dirt: 0xd8cca4 },
    leafHue: [0.33, 0.05],
    ridges: [
      { kind: 'treesPine', seed: 41, color: '#bfe0d2', z: -44, y: -12.0, height: 4.6, width: 150 },
      { kind: 'treesPine', seed: 42, color: '#93cdb2', z: -34, y: -6.0, height: 3.4, width: 130 },
      { kind: 'treesPine', seed: 43, color: '#5fb38e', z: -24.5, y: -1.8, height: 2.8, width: 110 },
    ],
    mist: { count: 7, color: '#ffffff', opacity: 0.5 },
    beams: { count: 4, color: '#fff7c8', opacity: 0.14 },
    grass: { count: 220, inField: 0.06, colors: ['#6cc472', '#7ed07a', '#64b86a'], height: 0.65 },
    flowers: { count: 30, inField: 0.06, colors: ['#ffffff', '#e2f6ff'] },
    particles: { kind: 'firefly', count: 70, colors: ['#f2ff8a', '#d8ff7a', '#fffbb0'], size: 0.4 },
    sway: 0.07,
  },
  kawa: {
    name: '雨上がりの川',
    sky: [[0, '#7cbff0'], [0.1, '#a9d9f7'], [0.18, '#e6f5ff'], [1, '#eef9ff']],
    hemi: { sky: 0xf4fbff, ground: 0xd6efe0, intensity: 1.15 },
    sun: { color: 0xfffaf0, intensity: 2.1, pos: [-12, 24, 10] },
    ground: { a: 0x96dca2, b: 0x8cd398, outer: 0x78cdb0, dirt: 0xd8ccae },
    terrain: { deep: 0x2f86d8, shallow: 0x8ee4ff },
    leafHue: [0.31, 0.05],
    rainbow: { opacity: 0.55 },
    ridges: [
      { kind: 'round', seed: 51, color: '#aed2ee', z: -44, y: -12.0, height: 4.6, width: 150 },
      { kind: 'round', seed: 52, color: '#93d2c0', z: -34, y: -6.0, height: 2.8, width: 130 },
      { kind: 'treesRound', seed: 53, color: '#62c08e', z: -24.5, y: -1.6, height: 2.3, width: 110 },
    ],
    clouds: { count: 5, color: '#ffffff', opacity: 0.9 },
    puddles: 7,
    grass: { count: 240, inField: 0.07, colors: ['#78d672', '#8ce082', '#6acb68'], height: 0.6 },
    flowers: { count: 50, inField: 0.08, colors: ['#ffffff', '#b8e4ff', '#fff07a'] },
    particles: { kind: 'sparkle', count: 60, colors: ['#ffffff', '#d8f2ff', '#e6fff4'], size: 0.24 },
    sway: 0.08,
  },
  shiro: {
    name: '夜の城下',
    sky: [[0, '#141a46'], [0.08, '#262c6e'], [0.15, '#5a4a8c'], [0.2, '#9a6f9c'], [1, '#a9809f']],
    hemi: { sky: 0xc8d0ff, ground: 0xd8c8d8, intensity: 1.05 },
    sun: { color: 0xe4e8ff, intensity: 1.85, pos: [12, 22, -6] }, // 月の光
    ground: { a: 0xa3c8ae, b: 0x99bea6, outer: 0x5f7896, dirt: 0xd2c4ae },
    rock: 0xa8a6bc, rockTop: 0xc4c0d4,
    leafHue: [0.36, 0.05],
    bushHue: [0.38, 0.06],
    moon: { color: '#fff6d6', glow: '#a8b4ff', x: -15, y: -17.4, size: 2.6 }, // 上の操作パネルの下、遠くの山の上
    stars: { count: 60 },
    keep: { x: 6, z: -45, color: '#2a2552', windows: '#ffcf7a' },
    ridges: [
      { kind: 'round', seed: 61, color: '#3e3a78', z: -50, y: -14.6, height: 3.4, width: 150 }, // 低めにして、月の見える夜空をあける
      { kind: 'roofs', seed: 62, color: '#35305e', z: -34, y: -6.2, height: 2.6, width: 130, lights: 22 },
      { kind: 'roofs', seed: 63, color: '#2c2850', z: -24.5, y: -1.8, height: 2.2, width: 110, lights: 16 },
    ],
    grass: { count: 160, inField: 0.05, colors: ['#6fa88c', '#78b296', '#64a084'], height: 0.55 },
    flowers: { count: 20, inField: 0.04, colors: ['#ffffff', '#ffe6a8'] },
    particles: { kind: 'firefly', count: 60, colors: ['#ffd27a', '#ffb860', '#fff0c0'], size: 0.34 },
    lanterns: true,
    sway: 0.06,
  },
});

export function particleTotal(look) {
  return look.particles.count;
}

// 0x rgb か '#rrggbb' の明るさ（0..1, sRGB のまま簡易）
export function luminance(c) {
  const n = typeof c === 'number' ? c : parseInt(c.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 遠景の稜線（x を左から右へ、y は 0..height 程度）。毎回同じ形になる。
export function ridgeProfile({ kind, seed, height, width }) {
  const rnd = lcg(seed * 7919 + 17);
  const half = width / 2;
  const pts = [];
  const step = kind === 'rocky' ? 1.6 : 0.8;
  const n = Math.ceil(width / step);
  if (kind === 'round' || kind === 'rocky') {
    const peaks = [];
    const m = Math.round(width / (kind === 'rocky' ? 9 : 14));
    for (let i = 0; i < m; i++) {
      peaks.push({ x: -half + (i + 0.5) * (width / m) + (rnd() - 0.5) * 6, h: height * (0.45 + rnd() * 0.55), w: (kind === 'rocky' ? 4 : 7) + rnd() * 5 });
    }
    for (let i = 0; i <= n; i++) {
      const x = -half + i * step;
      let y = height * 0.18;
      for (const p of peaks) {
        const d = (x - p.x) / p.w;
        y = Math.max(y, kind === 'rocky' ? p.h * Math.max(0, 1 - Math.abs(d) * 0.9) : p.h * Math.exp(-d * d));
      }
      if (kind === 'rocky') y *= 0.88 + rnd() * 0.12;
      pts.push({ x, y: Math.min(y, height * 1.5) });
    }
  } else if (kind === 'roofs') {
    // 城下町の家並み：切妻の屋根がつづく（ときどき高い蔵）
    const houses = [];
    let x = -half - 2;
    while (x < half + 3) {
      const w = 2 + rnd() * 2.4;
      houses.push({ x0: x, x1: x + w, base: height * (0.35 + rnd() * 0.3) * (rnd() < 0.15 ? 1.6 : 1), peak: height * (0.18 + rnd() * 0.12) });
      x += w + rnd() * 0.3;
    }
    for (let i = 0; i <= n * 2; i++) {
      const px = -half + i * step / 2;
      let y = height * 0.2;
      for (const h of houses) {
        if (px < h.x0 || px > h.x1) continue;
        const c = (h.x0 + h.x1) / 2, hw = (h.x1 - h.x0) / 2;
        y = Math.max(y, h.base + h.peak * (1 - Math.abs(px - c) / hw));
      }
      pts.push({ x: px, y: Math.max(0, Math.min(y, height * 1.5)) });
    }
  } else {
    // 木の並び：丸い木（広葉樹）か、三角の木（針葉樹）
    const trees = [];
    let x = -half - 1;
    while (x < half + 2) {
      const r = (kind === 'treesPine' ? 0.9 : 1.0) + rnd() * 0.9;
      trees.push({ x, r, h: height * (0.55 + rnd() * 0.45) });
      x += r * (kind === 'treesPine' ? 1.1 : 1.3);
    }
    for (let i = 0; i <= n * 2; i++) {
      const px = -half + i * step / 2;
      let y = height * 0.3;
      for (const t of trees) {
        const d = Math.abs(px - t.x);
        if (d > t.r * 1.2) continue;
        if (kind === 'treesPine') y = Math.max(y, t.h * Math.max(0, 1 - d / (t.r * 0.75)));
        else y = Math.max(y, t.h - t.r + Math.sqrt(Math.max(0, t.r * t.r - d * d)));
      }
      pts.push({ x: px, y: Math.max(0, Math.min(y, height * 1.5)) });
    }
  }
  return pts;
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function softDiscTexture() {
  return canvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

// 草木の揺れ：頂点シェーダーで、ワールドの x 方向に風が吹くように揺らす。geometry の y が高いほど大きく揺れる
// reveal：uniforms.uReveal（vec4 の配列。xz が地面の位置、w>0.5 で有効）のまわりで、カメラから見て手前をすかす（森の葉の下の自軍が見えるように）
export const REVEAL_MAX = 12;
export function createSharedUniforms() {
  return { uTime: { value: 0 }, uReveal: { value: Array.from({ length: REVEAL_MAX }, () => new THREE.Vector4()) } };
}
export function addSway(material, uniforms, amp, top = 1, { reveal = false } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSway = { value: amp };
    if (reveal) {
      shader.uniforms.uReveal = uniforms.uReveal;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform vec4 uReveal[${REVEAL_MAX}];\nvarying vec3 vSwayW;`)
        .replace('#include <opaque_fragment>', `{
  // 画面でこの点の奥にある地面（鬼の胸の高さ）を求め、自軍の鬼に近いほど葉をすかす
  vec3 dir = vSwayW - cameraPosition;
  float k = (vSwayW.y - 0.6) / max(0.001, -dir.y);
  vec2 g = vSwayW.xz + dir.xz * k;
  float f = 1.0;
  for (int i = 0; i < ${REVEAL_MAX}; i++) {
    if (uReveal[i].w > 0.5) f = min(f, smoothstep(1.0, 2.4, distance(g, uReveal[i].xz)));
  }
  diffuseColor.a *= mix(0.1, 1.0, f);
}
#include <opaque_fragment>`);
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform float uSway;${reveal ? '\nvarying vec3 vSwayW;' : ''}`)
      .replace('#include <project_vertex>', `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
{
  float hh = clamp(position.y / ${top.toFixed(2)}, 0.0, 1.0);
  hh *= hh;
  vec4 wp = modelMatrix * mvPosition;
  float ph = uTime * 1.7 + wp.x * 0.23 + wp.z * 0.31;
  mvPosition.x += (sin(ph) + 0.35 * sin(ph * 2.3 + 1.0)) * uSway * hh * (mvPosition.y + 0.3);
  mvPosition.z += cos(ph * 0.7) * uSway * 0.4 * hh * (mvPosition.y + 0.3);
}
${reveal ? 'vSwayW = (modelMatrix * mvPosition).xyz;' : ''}
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`);
  };
  material.customProgramCacheKey = () => `sway${amp}/${top}/${reveal}`;
  return material;
}

// 舞う粒：位置はすべてシェーダーで時間から決める（CPU の負担なし）
const PARTICLE_KIND = { petal: 0, leaf: 1, firefly: 2, sparkle: 3 };
const particleVS = `
uniform float uTime; uniform float uScale; uniform float uSize; uniform float uKind;
uniform vec3 uMin; uniform vec3 uMax;
attribute vec4 aSeed; attribute vec3 color;
varying vec3 vColor; varying float vAlpha; varying float vRot;
void main() {
  vec3 size = uMax - uMin;
  vec3 p = uMin + aSeed.xyz * size;
  float t = uTime;
  vAlpha = 1.0;
  if (uKind < 1.5) {
    // 花びら・葉：風に流されながらひらひら落ちる
    float fall = (uKind < 0.5 ? 0.55 : 0.75) * (0.7 + aSeed.w * 0.6);
    p.y = uMax.y - mod(aSeed.y * size.y + t * fall, size.y);
    p.x = uMin.x + mod(aSeed.x * size.x + t * (uKind < 0.5 ? 0.9 : 0.5) + sin(t * 1.3 + aSeed.w * 9.0) * 0.8, size.x);
    p.z += sin(t * 0.9 + aSeed.w * 13.0) * 0.8;
    vRot = t * (1.5 + aSeed.w * 2.0) + aSeed.w * 6.28;
    float edge = min(p.y - uMin.y, uMax.y - p.y);
    vAlpha = clamp(edge * 1.5, 0.0, 1.0);
  } else if (uKind < 2.5) {
    // ほたる：ふわふわ漂って、ゆっくり明滅
    p.x += sin(t * 0.5 + aSeed.w * 20.0) * 1.2;
    p.z += cos(t * 0.4 + aSeed.w * 31.0) * 1.2;
    p.y += sin(t * 0.8 + aSeed.w * 11.0) * 0.4;
    vAlpha = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(t * (1.2 + aSeed.w) + aSeed.w * 40.0), 2.0);
    vRot = 0.0;
  } else {
    // きらめき：ゆっくり上って、ときどき光る
    p.y = uMin.y + mod(aSeed.y * size.y + t * 0.25 * (0.5 + aSeed.w), size.y);
    p.x += sin(t * 0.6 + aSeed.w * 17.0) * 0.6;
    vAlpha = pow(0.5 + 0.5 * sin(t * (1.5 + aSeed.w * 2.0) + aSeed.w * 50.0), 3.0);
    vRot = 0.0;
  }
  vColor = color;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.75 + aSeed.w * 0.5) * uScale / -mv.z;
}`;
const particleFS = `
uniform float uKind;
varying vec3 vColor; varying float vAlpha; varying float vRot;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float a;
  if (uKind < 1.5) {
    float c = cos(vRot), s = sin(vRot);
    q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    q.x *= uKind < 0.5 ? 1.0 : 0.8;
    q.y *= abs(cos(vRot * 0.7)) * 1.4 + 0.9; // くるくる回って薄く見える
    float d = length(q * vec2(1.0, 1.9));
    a = smoothstep(0.5, 0.42, d);
  } else {
    float d = length(q);
    a = smoothstep(0.5, 0.0, d);
    a = a * a * (uKind < 2.5 ? 1.6 : 1.4);
  }
  a *= vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, min(a, 1.0));
  #include <colorspace_fragment>
}`;

// root：地形を置くグループ。isFree(wx, wz)：草や花を置いてよい地面か（壁・高台・川・砦は避ける）
export function createAtmosphere({ scene, root, renderer, camera, look, isFree, forestRects = [], riverRects = [], uniforms = createSharedUniforms() }) {
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };
  const rnd = lcg(0x5eed + look.name.length * 131);
  const updaters = [];

  // 空：遠景の後ろの大きな板にグラデーション（画面いっぱいの背景テクスチャより軽い）。
  // look.sky の位置は「画面の上からの割合」。戦闘画面のカメラで、奥の板の高さに置きかえる
  const SKY_BACK_Z = -66;
  const skyRows = [[20, look.sky[0][1]], ...look.sky.map(([at, c]) => [Math.max(-80, -9.5 - 0.13 * at * 844), c])];
  const skyGeo = track(new THREE.BufferGeometry());
  {
    const pos = [], colr = [], idx = [];
    const cc = new THREE.Color();
    skyRows.forEach(([y, c], i) => {
      cc.set(c);
      pos.push(-150, y, 0, 150, y, 0);
      colr.push(cc.r, cc.g, cc.b, cc.r, cc.g, cc.b);
      if (i) idx.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
    });
    skyGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    skyGeo.setIndex(idx);
  }
  const skyMesh = new THREE.Mesh(skyGeo, track(new THREE.MeshBasicMaterial({ vertexColors: true, depthWrite: false, toneMapped: false })));
  skyMesh.position.z = SKY_BACK_Z;
  skyMesh.renderOrder = -10;
  root.add(skyMesh);
  const skyTop = new THREE.Color(look.sky[0][1]);
  scene.background = skyTop;

  const basic = (color, extra = {}) => track(new THREE.MeshBasicMaterial({ color, ...extra }));
  const soft = track(softDiscTexture());

  // 空の飾り（遠景より奥）：雲・夕日・虹
  const SKY_Z = -60;
  if (look.sunDisc) {
    const s = look.sunDisc;
    const glow = new THREE.Mesh(track(new THREE.PlaneGeometry(s.size * 4, s.size * 4)), basic(s.glow, { map: soft, transparent: true, opacity: 0.8, depthWrite: false }));
    glow.position.set(s.x, -18.5, SKY_Z);
    const disc = new THREE.Mesh(track(new THREE.CircleGeometry(s.size / 2, 32)), basic(s.color));
    disc.position.set(s.x, -18.5, SKY_Z + 0.5);
    root.add(glow, disc);
  }
  // 月（夜の城下）：やわらかい光の輪と、まるい月
  if (look.moon) {
    const s = look.moon;
    const glow = new THREE.Mesh(track(new THREE.PlaneGeometry(s.size * 5, s.size * 5)), basic(s.glow, { map: soft, transparent: true, opacity: 0.55, depthWrite: false }));
    glow.position.set(s.x, s.y, SKY_Z);
    const disc = new THREE.Mesh(track(new THREE.CircleGeometry(s.size / 2, 32)), basic(s.color));
    disc.position.set(s.x, s.y, SKY_Z + 0.5);
    root.add(glow, disc);
  }
  // 星：空の上のほうに小さな点（1回の描画）。またたきは全体の明るさで
  if (look.stars) {
    const pos = [];
    for (let i = 0; i < look.stars.count; i++) pos.push(-70 + rnd() * 140, -16 + rnd() * 30, SKY_Z - 1);
    const g = track(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mat = track(new THREE.PointsMaterial({ color: 0xfff8e0, map: soft, size: 0.9, transparent: true, depthWrite: false, toneMapped: false }));
    const stars = new THREE.Points(g, mat);
    stars.renderOrder = -9;
    root.add(stars);
    updaters.push((t) => { mat.opacity = 0.75 + 0.2 * Math.sin(t * 1.7); });
  }
  // 遠くの天守（城の影絵）と、窓の明かり
  if (look.keep) {
    const k = look.keep;
    const shape = new THREE.Shape();
    const tiers = [[7, 0, 3.2], [5.4, 3.2, 2.6], [3.8, 5.8, 2.2], [2.6, 8.0, 1.9]];
    shape.moveTo(-9, -6);
    shape.lineTo(-8, 0);
    for (const [hw, y0, h] of tiers) {
      shape.lineTo(-hw, y0); shape.lineTo(-hw - 0.9, y0 + h * 0.55); shape.lineTo(-hw * 0.72, y0 + h * 0.55); shape.lineTo(-hw * 0.72, y0 + h);
    }
    shape.lineTo(-0.5, 10.6); shape.lineTo(0, 11.2); shape.lineTo(0.5, 10.6);
    for (const [hw, y0, h] of [...tiers].reverse()) {
      shape.lineTo(hw * 0.72, y0 + h); shape.lineTo(hw * 0.72, y0 + h * 0.55); shape.lineTo(hw + 0.9, y0 + h * 0.55); shape.lineTo(hw, y0);
    }
    shape.lineTo(8, 0); shape.lineTo(9, -6);
    const keep = new THREE.Mesh(track(new THREE.ShapeGeometry(shape)), basic(k.color));
    keep.position.set(k.x, -10.5, k.z);
    keep.scale.setScalar(0.75);
    root.add(keep);
    const wins = [];
    for (const [hw, y0, h] of tiers) for (let i = -1; i <= 1; i++) wins.push(k.x + i * hw * 0.38 * 0.75, -10.5 + (y0 + h * 0.3) * 0.75, k.z + 0.2);
    const g = track(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(wins, 3));
    root.add(new THREE.Points(g, track(new THREE.PointsMaterial({ color: k.windows, map: soft, size: 1.3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))));
  }
  if (look.rainbow) {
    const ring = track(new THREE.RingGeometry(26, 29.5, 64, 6, 0, Math.PI));
    const colors = [];
    const bands = ['#ff8a8a', '#ffc27a', '#fff28a', '#9ff0a0', '#8ad0ff', '#b49cff'];
    const pos = ring.attributes.position;
    const cc = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      const k = Math.min(bands.length - 1, Math.max(0, Math.floor(((r - 26) / 3.5) * bands.length)));
      cc.set(bands[bands.length - 1 - k]);
      colors.push(cc.r, cc.g, cc.b);
    }
    ring.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const bow = new THREE.Mesh(ring, track(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: look.rainbow.opacity, depthWrite: false })));
    bow.position.set(10, -45.5, SKY_Z - 2);
    root.add(bow);
  }
  if (look.clouds) {
    const cloudGeo = track(new THREE.CircleGeometry(1, 20));
    const mat = basic(look.clouds.color, { transparent: true, opacity: look.clouds.opacity, depthWrite: false });
    for (let i = 0; i < look.clouds.count; i++) {
      const g = new THREE.Group();
      const parts = [[0, 0, 1.4], [1.5, -0.3, 1.1], [-1.5, -0.35, 1.0], [0.6, 0.6, 1.0], [2.8, -0.6, 0.7], [-2.7, -0.6, 0.7]];
      for (const [x, y, r] of parts) {
        const m = new THREE.Mesh(cloudGeo, mat);
        m.position.set(x, y, 0);
        m.scale.setScalar(r);
        g.add(m);
      }
      const k = 1.1 + rnd() * 0.9;
      g.scale.set(k * 1.3, k * 0.8, 1);
      const x0 = -45 + (i + rnd() * 0.6) * (90 / look.clouds.count);
      g.position.set(x0, -17 - rnd() * 2.5, SKY_Z + 1 + i * 0.1);
      root.add(g);
      const speed = 0.25 + rnd() * 0.3;
      updaters.push((t) => { g.position.x = -55 + ((x0 + 55 + t * speed) % 110); });
    }
  }

  // 遠景のシルエット（奥から手前へ。手前の列は地面の切れ目を隠す）
  for (const r of look.ridges) {
    const pts = ridgeProfile(r);
    const shape = new THREE.Shape();
    shape.moveTo(pts[0].x, -40);
    for (const p of pts) shape.lineTo(p.x, p.y);
    shape.lineTo(pts[pts.length - 1].x, -40);
    const mesh = new THREE.Mesh(track(new THREE.ShapeGeometry(shape)), basic(r.color));
    mesh.position.set(0, r.y, r.z);
    root.add(mesh);
    // 家の窓の明かり（城下町）
    if (r.lights) {
      const pos = [];
      for (let i = 0; i < r.lights; i++) {
        const pt = pts[Math.floor(rnd() * pts.length)];
        pos.push(pt.x, r.y + pt.y * (0.25 + rnd() * 0.35), r.z + 0.1);
      }
      const g = track(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const lights = new THREE.Points(g, track(new THREE.PointsMaterial({ color: '#ffc86a', map: soft, size: 0.9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
      root.add(lights);
    }
  }

  // 霧（森）：遠景のあいだと戦場のまわりに、やわらかい白いもや
  if (look.mist) {
    const mat = basic(look.mist.color, { map: soft, transparent: true, opacity: look.mist.opacity, depthWrite: false });
    const geo = track(new THREE.PlaneGeometry(1, 1));
    const spots = [[-14, -6.5, -38, 26, 5], [12, -6.8, -38, 30, 5], [0, -3.2, -29, 40, 4], [-12, 0.4, -21.5, 12, 2.4], [12, 0.4, -21.5, 12, 2.4], [-13, 0.8, 4, 6, 3], [13, 0.8, -4, 6, 3]];
    for (let i = 0; i < Math.min(look.mist.count, spots.length); i++) {
      const [x, y, z, w, h] = spots[i];
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(w, h, 1);
      m.rotation.x = -0.5;
      m.renderOrder = 5;
      root.add(m);
      const ph = rnd() * 6;
      updaters.push((t) => { m.position.x = x + Math.sin(t * 0.15 + ph) * 2; });
    }
  }

  // 木もれ日：森の上に斜めの光の帯（加算・うすく）
  if (look.beams && forestRects.length) {
    const tex = track(canvasTexture(64, 128, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0, 'rgba(255,255,255,0.9)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 128);
      const side = g.createLinearGradient(0, 0, 64, 0);
      side.addColorStop(0, 'rgba(0,0,0,1)');
      side.addColorStop(0.3, 'rgba(0,0,0,0)');
      side.addColorStop(0.7, 'rgba(0,0,0,0)');
      side.addColorStop(1, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = side;
      g.fillRect(0, 0, 64, 128);
    }));
    const geo = track(new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0));
    const f = forestRects[0];
    for (let i = 0; i < look.beams.count; i++) {
      const mat = basic(look.beams.color, { map: tex, transparent: true, opacity: look.beams.opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const m = new THREE.Mesh(geo, mat);
      const x = f.cx - f.w / 2 + (i + 0.5) * (f.w / look.beams.count) + (rnd() - 0.5) * 2;
      m.position.set(x, 9, f.cz - 2 + (rnd() - 0.5) * f.d * 0.5);
      m.scale.set(0.9 + rnd() * 0.9, 11, 1);
      m.rotation.set(-0.7, 0, 0.45);
      m.renderOrder = 6;
      root.add(m);
      const ph = rnd() * 6;
      updaters.push((t) => { mat.opacity = look.beams.opacity * (0.6 + 0.4 * Math.sin(t * 0.6 + ph)); });
    }
  }

  // 水たまり（雨上がり）：戦場の外の地面に
  if (look.puddles) {
    const mat = basic('#bfe6ff', { transparent: true, opacity: 0.75, depthWrite: false });
    const geo = track(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2));
    const spots = [[-11.8, 12], [11.6, 6], [-11.6, -9], [12, -15], [-6, 22.6], [5, 23], [-12, 18.5]];
    for (let i = 0; i < Math.min(look.puddles, spots.length); i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(spots[i][0], 0.02, spots[i][1]);
      m.scale.set(0.9 + rnd() * 0.6, 1, 0.5 + rnd() * 0.4);
      m.renderOrder = 1;
      root.add(m);
    }
  }

  // 水の流れ：川の上に、流れる波の筋を重ねる（UV をずらす）
  const waterTex = [];
  if (riverRects.length) {
    for (const [k, alpha] of [[0, 0.85], [1, 0.55]]) {
      const tex = track(canvasTexture(128, 128, (g) => {
        const r2 = lcg(91 + k * 7);
        g.clearRect(0, 0, 128, 128);
        g.strokeStyle = `rgba(255,255,255,${alpha})`;
        g.lineCap = 'round';
        for (let i = 0; i < (k ? 6 : 9); i++) {
          const y = (i + 0.5) * (128 / (k ? 6 : 9)) + (r2() - 0.5) * 8;
          const x = r2() * 128, len = 26 + r2() * 40;
          g.lineWidth = k ? 3 : 4;
          for (const dx of [-128, 0, 128]) {
            g.beginPath();
            for (let s = 0; s <= 12; s++) {
              const px = x + dx + (s / 12) * len;
              const py = y + Math.sin((s / 12) * Math.PI * 2) * 3;
              if (s) g.lineTo(px, py); else g.moveTo(px, py);
            }
            g.stroke();
          }
        }
      }));
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      waterTex.push({ tex, speed: k ? 0.05 : 0.09 });
    }
    for (const rr of riverRects) {
      // 繰り返しの数（幅 7 m・奥行き 3 m ごとに1回）は面ごとの UV に入れる。テクスチャは全部の面で同じもの（repeat 1）なので、
      // tex.repeat に入れると最後の面の値になり、ほかの面の筋が伸びる
      const geo = track(new THREE.PlaneGeometry(rr.w, rr.d).rotateX(-Math.PI / 2));
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (rr.w / 7), uv.getY(i) * (rr.d / 3));
      waterTex.forEach((wt, k) => {
        const m = new THREE.Mesh(geo, basic(0xffffff, { map: wt.tex, transparent: true, depthWrite: false }));
        m.position.set(rr.cx, 0.07 + k * 0.005, rr.cz);
        m.renderOrder = 3;
        root.add(m);
      });
    }
    updaters.push((t) => {
      for (const wt of waterTex) wt.tex.offset.set((t * wt.speed) % 1, Math.sin(t * 0.7) * 0.02);
    });
  }

  // 草むらと花：揺れる。戦場の中は少なめ、外のふちに多め
  function scatter(count, inField) {
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < count * 30) {
      const inside = rnd() < inField;
      let x, z;
      if (inside) { x = (rnd() - 0.5) * 19.4; z = (rnd() - 0.5) * 39.4; }
      else {
        x = (rnd() - 0.5) * 34; z = -23 + rnd() * 50;
        if (Math.abs(x) < 10.4 && Math.abs(z) < 20.4) continue;
      }
      if (!isFree(x, z)) continue;
      out.push({ x, z });
    }
    return out;
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
  if (look.grass) {
    // 3枚の細い葉を交差させた草むら（高さ 1）
    const blade = new THREE.BufferGeometry();
    const verts = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      const cx = Math.cos(a) * 0.16, cz = Math.sin(a) * 0.16;
      const ox = (i - 1) * 0.12;
      verts.push(-cx + ox, 0, -cz, cx + ox, 0, cz, ox * 2.2, 1, 0);
    }
    blade.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    blade.computeVertexNormals();
    track(blade);
    const mat = track(addSway(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), uniforms, look.sway * 1.4));
    const spots = scatter(look.grass.count, look.grass.inField);
    const mesh = new THREE.InstancedMesh(blade, mat, spots.length);
    spots.forEach((o, i) => {
      const k = look.grass.height * (0.7 + rnd() * 0.6);
      q.setFromAxisAngle(p.set(0, 1, 0), rnd() * 3);
      m4.compose(p.set(o.x, 0, o.z), q, s.set(k * 1.6, k, k * 1.6));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, col.set(look.grass.colors[i % look.grass.colors.length]));
    });
    mesh.renderOrder = 1;
    track(mesh);
    root.add(mesh);
  }
  if (look.flowers) {
    // 茎の先に丸い花（茎は細い円柱、花は平たい球）。1つの形にまとめて色はインスタンスごと
    const stem = new THREE.CylinderGeometry(0.02, 0.02, 0.32, 4).translate(0, 0.16, 0);
    const head = new THREE.SphereGeometry(0.11, 8, 5).scale(1, 0.55, 1).translate(0, 0.34, 0);
    const heart = new THREE.SphereGeometry(0.05, 6, 4).translate(0, 0.38, 0);
    const parts = [stem, head, heart];
    const shades = [[0.45, 0.75, 0.4], [1, 1, 1], [1, 0.85, 0.3]];
    const merged = mergeGeometries(parts, shades);
    parts.forEach((g) => g.dispose());
    track(merged);
    const mat = track(addSway(new THREE.MeshLambertMaterial({ vertexColors: true }), uniforms, look.sway * 1.6, 0.4));
    const spots = scatter(look.flowers.count, look.flowers.inField);
    const mesh = new THREE.InstancedMesh(merged, mat, spots.length);
    spots.forEach((o, i) => {
      const k = 1.2 + rnd() * 0.8;
      m4.compose(p.set(o.x, 0, o.z), q.identity(), s.set(k, k, k));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, col.set(look.flowers.colors[Math.floor(rnd() * look.flowers.colors.length)]));
    });
    track(mesh);
    root.add(mesh);
  }

  // 舞う粒（1回の描画）
  const pc = look.particles;
  const n = Math.max(0, Math.min(pc.count, MAX_PARTICLES)); // 設定が多すぎても 200 まで
  const pg = track(new THREE.BufferGeometry());
  const seeds = new Float32Array(n * 4), colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    seeds.set([rnd(), rnd(), rnd(), rnd()], i * 4);
    col.set(pc.colors[i % pc.colors.length]);
    colors.set([col.r, col.g, col.b], i * 3);
  }
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  pg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  pg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const kind = PARTICLE_KIND[pc.kind];
  const box = kind === 2
    ? (forestRects[0] ? { min: [-12, 0.4, forestRects[0].cz - forestRects[0].d / 2 - 2], max: [12, 3.2, forestRects[0].cz + forestRects[0].d / 2 + 2] } : { min: [-12, 0.4, -22], max: [12, 3, 22] })
    : kind === 3 ? { min: [-13, 0.2, -23], max: [13, 4.5, 24] } : { min: [-14, 0, -24], max: [14, 7, 24] };
  const pmat = track(new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime, uScale: { value: 400 }, uSize: { value: pc.size }, uKind: { value: kind },
      uMin: { value: new THREE.Vector3(...box.min) }, uMax: { value: new THREE.Vector3(...box.max) },
    },
    vertexShader: particleVS,
    fragmentShader: particleFS,
    transparent: true,
    depthWrite: false,
    blending: kind >= 2 ? THREE.AdditiveBlending : THREE.NormalBlending,
  }));
  const points = new THREE.Points(pg, pmat);
  points.frustumCulled = false;
  points.renderOrder = 8;
  root.add(points);
  const buf = new THREE.Vector2();

  function update(t) {
    uniforms.uTime.value = t;
    renderer.getDrawingBufferSize(buf);
    pmat.uniforms.uScale.value = (buf.y * 0.5) / Math.tan((camera.fov * Math.PI) / 360);
    for (const u of updaters) u(t);
  }

  function dispose() {
    for (const d of disposables) d.dispose();
    if (scene.background === skyTop) scene.background = null;
  }

  return { update, dispose, uniforms, particleCount: n };
}

// 形を1つにまとめ、部品ごとに頂点色をつける（花の茎・花びら・しべ）
function mergeGeometries(parts, shades) {
  const pos = [], nor = [], colr = [];
  parts.forEach((g0, k) => {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const pa = g.attributes.position.array, na = g.attributes.normal.array;
    for (let i = 0; i < pa.length; i += 3) {
      pos.push(pa[i], pa[i + 1], pa[i + 2]);
      nor.push(na[i], na[i + 1], na[i + 2]);
      colr.push(...shades[k]);
    }
    if (g !== g0) g.dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  return out;
}

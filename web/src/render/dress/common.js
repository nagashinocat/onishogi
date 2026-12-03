// 着せかえの共通の道具：材質（粘土のつや消し）、キャンバスの画像、色の見分け、形のまとめ、作った物の後片付け。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ポップな字（読みこめていなければ、ふつうの丸い字）
export function popFont(px) {
  let ready = false;
  try { ready = [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Mochiy Pop One' && f.status === 'loaded'); } catch { /* 代わりの字 */ }
  return `${ready ? 400 : 800} ${px}px ${ready ? '"Mochiy Pop One", ' : ''}system-ui, "Hiragino Maru Gothic ProN", "Noto Sans CJK JP", sans-serif`;
}

// モデルと同じ粘土のような質感（roughness 0.9・metalness 0）。金はつやを少し（roughness 0.6）
export const toon = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...extra });
export const goldMat = (extra = {}) => new THREE.MeshStandardMaterial({ color: 0xf2b630, roughness: 0.6, metalness: 0.15, emissive: 0x3a2400, emissiveIntensity: 0.25, ...extra });
// 体と同じ、色の画像＋頂点の明るさ（殻に使う）
export const clayMat = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0, vertexColors: true, ...extra });

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// 布の画像：うすい織り目のむら（いつも同じ並び）
export function fabricNoise(c, w, h, base) {
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < w * h / 40; i++) {
    c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
    c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 1);
  }
}

// 少し灰色に寄せる（モデルの色合いになじませる）
export function soften(hex, k = 0.18) {
  const c = new THREE.Color(hex);
  const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  c.r += (l - c.r) * k; c.g += (l - c.g) * k; c.b += (l - c.b) * k;
  return '#' + c.getHexString();
}

// 色の見分け（色の画像の値 0..1）
export const isSkin = (team, r, g, b) => (team === 'red' ? r > 0.45 && g < 0.4 && b < 0.4 && r - g > 0.3 : b > 0.45 && r < 0.4 && b - r > 0.25);
export const isYellow = (r, g, b) => r > 0.6 && g > 0.4 && b < 0.35 && r - b > 0.4;
export const isRope = (r, g, b) => { const hi = Math.max(r, g, b), lo = Math.min(r, g, b); return hi > 0.45 && (hi - lo) / hi < 0.45 && r >= b; };

// 動かない道具の子たちを、材質ごとに1つの形へまとめる（描く回数を減らす）。子の位置・向きは形に焼きこむ
export function bake(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map();
  const loose = [];
  group.traverse((o) => {
    if (!o.isMesh || o === group) return;
    if (o.isSkinnedMesh || Array.isArray(o.material)) { loose.push(o); return; }
    const g = o.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const list = byMat.get(o.material) ?? [];
    list.push(g); byMat.set(o.material, list);
  });
  const out = new THREE.Group();
  out.position.copy(group.position);
  out.quaternion.copy(group.quaternion);
  out.scale.copy(group.scale);
  for (const [mat, list] of byMat) {
    const indexed = list.every((g) => g.index);
    const parts = indexed ? list : list.map((g) => (g.index ? g.toNonIndexed() : g));
    const merged = mergeGeometries(parts);
    for (const g of new Set([...list, ...parts])) g.dispose();
    out.add(new THREE.Mesh(merged, mat));
  }
  // もとの形は捨てる（材質はまとめた形が使う）
  group.traverse((o) => { if (o.isMesh && !loose.includes(o)) o.geometry.dispose(); });
  for (const o of loose) out.add(o);
  return out;
}

// 作った形・材質・画像を覚えておき、まとめて捨てる
export function createBin() {
  const items = new Set();
  const addMaterial = (m) => {
    if (!m || items.has(m)) return;
    items.add(m);
    for (const v of Object.values(m)) if (v && v.isTexture) items.add(v);
  };
  return {
    // 物の木を見て、その下の形・材質・画像をみな覚える
    adopt(root) {
      root.traverse((o) => {
        if (o.geometry) items.add(o.geometry);
        [o.material].flat().forEach(addMaterial);
      });
      return root;
    },
    material(m) { addMaterial(m); return m; },
    // 画像・形など、dispose() を持つ物を1つ覚える
    item(d) { items.add(d); return d; },
    dispose() {
      for (const d of items) d.dispose();
      items.clear();
    },
    get size() { return items.size; },
  };
}

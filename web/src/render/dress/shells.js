// 体に沿う殻（モデルの頂点から作る）：法被・はちまき。見本 v2 の buildShell・happiShell・hachimakiShell。
import * as THREE from 'three';
import { meshData, hachimakiCenter } from './fit.js';
import { canvasTex, clayMat, fabricNoise, soften, isRope, isSkin, isYellow, toon, popFont } from './common.js';

// keep(i) の頂点だけでできた三角形を写して、法線の向きに offset だけふくらませた骨入りの殻を作る。
// uvOf(i) → [u, v]、shadeOf(i) → 明るさ（縁を暗くして、なじませる）
function buildShell(tpl, keep, uvOf, offset, material, shadeOf = null) {
  const d = meshData(tpl);
  const ok = new Uint8Array(d.n);
  // keep(i)：0＝使わない、1＝使う、2＝ふちの外だが、使う頂点とつながる三角形なら使ってよい（布のふちは画像の透明で切る）
  for (let i = 0; i < d.n; i++) ok[i] = Number(keep(i)) || 0;
  const tris = [];
  for (let t = 0; t < d.index.length; t += 3) {
    const a = d.index[t], b = d.index[t + 1], c = d.index[t + 2];
    if (ok[a] && ok[b] && ok[c] && (ok[a] === 1 || ok[b] === 1 || ok[c] === 1)) tris.push(a, b, c);
  }
  // 縁（三角形1つだけが使う辺）の頂点。位置で見る（継ぎ目で複製された頂点は同じ位置）
  const keyOf = (i) => `${d.pos.getX(i).toFixed(4)},${d.pos.getY(i).toFixed(4)},${d.pos.getZ(i).toFixed(4)}`;
  const keys = new Map();
  const kOf = (i) => { let k = keys.get(i); if (k === undefined) { k = keyOf(i); keys.set(i, k); } return k; };
  const edgeCount = new Map();
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) {
    const p = kOf(tris[t + e]), q = kOf(tris[t + (e + 1) % 3]);
    const k = p < q ? p + '|' + q : q + '|' + p;
    edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
  }
  const edgeV = new Set();
  for (const [k, cnt] of edgeCount) if (cnt === 1) { const [p, q] = k.split('|'); edgeV.add(p); edgeV.add(q); }
  // 縁の1つ内側も少し暗く
  const near = new Set();
  for (let t = 0; t < tris.length; t += 3) {
    const ks = [0, 1, 2].map((e) => kOf(tris[t + e]));
    if (ks.some((k) => edgeV.has(k))) ks.forEach((k) => near.add(k));
  }
  const remap = new Map();
  const P = [], N = [], UV = [], C = [], SI = [], SW = [], I = [];
  for (const v of tris) {
    let j = remap.get(v);
    if (j === undefined) {
      j = remap.size; remap.set(v, j);
      const nx = d.nor.getX(v), ny = d.nor.getY(v), nz = d.nor.getZ(v);
      const k = kOf(v);
      const edge = edgeV.has(k), nr = near.has(k);
      const off = offset * (edge ? 0.35 : 1); // 縁は体に寄せて、厚みをやわらかく
      P.push(d.pos.getX(v) + nx * off, d.pos.getY(v) + ny * off, d.pos.getZ(v) + nz * off);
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
  if (I.length) g.computeVertexNormals(); // ふくらませたあとの形でなめらかに
  const m = new THREE.SkinnedMesh(g, material);
  m.frustumCulled = false;
  return m;
}

// 法被の形の決まり（モデルの座標）：上のはし TOP、下の限り LOW、前のあき OPEN（角度）、中心 (cx, cz)、
// 角度ごとの裾の高さ hem（縄の帯のてっぺん、HEM_BINS 区切り）、肩の位置。殻（happiShell）と塗り（戦場の happiPaint）が同じものを使う
export const HAPPI_TOP = -0.1, HAPPI_LOW = -0.66, HAPPI_OPEN = 0.3, HAPPI_CZ = 0.12, HEM_BINS = 36;
const frameCache = new WeakMap();
export function happiFrame(tpl) {
  let f = frameCache.get(tpl);
  if (f) return f;
  const d = meshData(tpl);
  const cx = 0.0, cz = HAPPI_CZ;
  const angOf = (i) => Math.atan2(d.pos.getX(i) - cx, d.pos.getZ(i) - cz);
  // 角度ごとの縄のてっぺん（裾の高さ）
  const ropeTop = new Array(HEM_BINS).fill(-Infinity);
  const binOf = (a) => Math.min(HEM_BINS - 1, Math.floor((a + Math.PI) / (2 * Math.PI) * HEM_BINS));
  for (let i = 0; i < d.n; i++) {
    const y = d.pos.getY(i);
    if (y < -0.62 || y > -0.25) continue;
    if (d.bw[i * 5 + 3] + d.bw[i * 5 + 4] > 0.3) continue;
    if (isRope(d.col[i * 3], d.col[i * 3 + 1], d.col[i * 3 + 2])) { const k = binOf(angOf(i)); ropeTop[k] = Math.max(ropeTop[k], y); }
  }
  const known = ropeTop.filter(Number.isFinite).sort((a, b) => a - b);
  const med = known.length ? known[Math.floor(known.length / 2)] : -0.45;
  for (let k = 0; k < HEM_BINS; k++) if (!Number.isFinite(ropeTop[k]) || Math.abs(ropeTop[k] - med) > 0.12) ropeTop[k] = med;
  const hem = new Float32Array(HEM_BINS);
  for (let k = 0; k < HEM_BINS; k++) hem[k] = (ropeTop[(k + HEM_BINS - 1) % HEM_BINS] + 2 * ropeTop[k] + ropeTop[(k + 1) % HEM_BINS]) / 4;
  f = {
    d, cx, cz, angOf, binOf, hem, hemAt: (a) => hem[binOf(a)],
    shR: new THREE.Vector3(...tpl.cfg.shoulderR), shL: new THREE.Vector3(...tpl.cfg.shoulderL),
  };
  frameCache.set(tpl, f);
  return f;
}

// 法被の布の画像（地・裾の帯・えり・えりの小さな字・背中の大きな紋）。u：前（あき）から回って一周、0.5 が背中。v：裾 0 → 首 1。
// W・H は画像の大きさ（戦場の塗りは小さめでよい）
export function happiTexture(look, W = 1024, H = 256) {
  const crest = look.crest || '祭';
  const base = soften(look.color);
  const k = W / 1024;
  const tex = canvasTex(W, H, (c) => {
    fabricNoise(c, W, H, base);
    const white = soften(look.gold ? '#8a2a1a' : '#fbf6ea', 0.05); // 金の法被は、えり・帯を赤茶に
    c.fillStyle = white; c.fillRect(0, H * 0.87, W, H * 0.13); // 裾の帯
    const u0 = HAPPI_OPEN / (2 * Math.PI);
    c.fillRect(0, 0, (u0 + 0.06) * W, H); c.fillRect((1 - u0 - 0.06) * W, 0, (u0 + 0.06) * W, H); // えり
    // えりの字の小さな白抜き
    c.fillStyle = base;
    c.font = popFont(30 * (H / 256)); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const u of [u0 + 0.03, 1 - u0 - 0.03]) for (const v of [0.3, 0.6]) {
      c.save(); c.translate(u * W, v * H); c.scale(0.55 * k / (H / 256), 1); c.fillText(crest, 0, 0); c.restore();
    }
    // 背中の大きな紋（布の上で丸に見えるよう、横をちぢめる。周り 約2.6m、高さ 約0.35m）
    const sx = (W / 2.6) / (H / 0.36);
    const R = 92 * (H / 256);
    c.save(); c.translate(0.5 * W, (1 - 0.56) * H); c.scale(sx, 1);
    c.fillStyle = white; c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.fill();
    c.fillStyle = base; c.font = popFont(R * 1.45); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(crest, 0, R * 0.08);
    c.restore();
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// 法被：胴の肌の頂点をそのまま写して少しふくらませる。裾は縄の帯の上で止まり、前はあいて、えり・裾の帯・紋は布に刷る
export function happiShell(tpl, look) {
  const f = happiFrame(tpl);
  const { d, angOf, hemAt, shR, shL } = f;
  const team = tpl.key.split('-')[0];
  const TOP = HAPPI_TOP, LOW = HAPPI_LOW, OPEN = HAPPI_OPEN;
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
  const uvOf = (i) => {
    const a = angOf(i);
    const v = (d.pos.getY(i) - hemAt(a)) / (TOP - hemAt(a));
    return [((a / (2 * Math.PI)) + 1) % 1, Math.max(0, Math.min(1, v))];
  };
  // わきの下（腕と胴の境目）と縄のそばは少し暗く（なじませる影）
  const shadeOf = (i) => {
    const arm = d.bw[i * 5 + 3] + d.bw[i * 5 + 4];
    const nearHem = 1 - Math.min(1, (d.pos.getY(i) - hemAt(angOf(i))) / 0.05);
    const pit = arm > 0.1 && arm < 0.6 ? 0.2 : 0;
    return 1 - pit - 0.12 * Math.max(0, nearHem);
  };
  const tex = happiTexture(look);
  return buildShell(tpl, keep, uvOf, 0.028, clayMat(tex, look.gold ? { roughness: 0.6, emissive: 0x3a2400, emissiveIntensity: 0.2 } : {}), shadeOf);
}

// はちまき：髪の頂点（はちまきの高さの帯）を写した布。もこもこに沿って食いこむ。おでこに日の丸（look.kind）
// 布の u は中心から見た角度で、u = 0.5（真正面）が日の丸。中心の x は顔の真ん中（目の真ん中）にそろえる
// （髪の帯の真ん中は、もこもこの片寄りで顔からずれる鬼がいて、日の丸が横へ寄って見えた）
export function hachimakiShell(tpl, fit, color, accent) {
  const d = meshData(tpl);
  const team = tpl.key.split('-')[0];
  const Y0 = 0.37, Y1 = 0.55; // 少し広く取って、布のふちは画像の透明で切る（三角形のぎざぎざを出さない）
  const [cx, cz] = hachimakiCenter(fit);
  const angOf = (i) => Math.atan2(d.pos.getX(i) - cx, d.pos.getZ(i) - cz);
  const yAdj = (i) => d.pos.getY(i) - 0.04 * Math.cos(angOf(i)); // 前を少し上げる
  // 髪の色合い（明るさをそろえた色）に近いか。赤鬼の桃色の髪の影は、肌の色と見分けにくいので先に見る
  const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const ref = fit.hairColorS, lr = Math.max(0.02, lum(ref));
  const hairLike = (r, g, b) => {
    const l = Math.max(0.02, lum([r, g, b]));
    return Math.hypot(r / l - ref[0] / lr, g / l - ref[1] / lr, b / l - ref[2] / lr) < 0.35;
  };
  const keep = (i) => {
    const y = yAdj(i);
    if (y < Y0 - 0.08 || y > Y1 + 0.08) return 0;
    if (d.bw[i * 5 + 2] < 0.5) return 0; // 頭の骨の髪（角・肌・武器は外す）
    const r = d.col[i * 3], g = d.col[i * 3 + 1], b = d.col[i * 3 + 2];
    if (isYellow(r, g, b) || !(hairLike(r, g, b) || !isSkin(team, r, g, b))) return 0;
    return y < Y0 || y > Y1 ? 2 : 1; // もこもこの段差で帯が切れないよう、ふちの外の頂点も三角形ごと使う
  };
  const uvOf = (i) => [((angOf(i) / (2 * Math.PI)) + 0.5 + 1) % 1, Math.max(-0.02, Math.min(1.02, (yAdj(i) - Y0) / (Y1 - Y0)))];
  // おでこでの中心からの遠さ（真正面あたりの帯の頂点）。日の丸が布の上で丸に見えるよう、横のちぢめ方をこれで決める
  let front = 0, nf = 0;
  for (let i = 0; i < d.n; i++) {
    if (keep(i) !== 1 || Math.abs(angOf(i)) > 0.2) continue;
    front += Math.hypot(d.pos.getX(i) - cx, d.pos.getZ(i) - cz); nf++;
  }
  front = nf ? front / nf + 0.02 : 0.5;
  const W = 1024, H = 64;
  const sx = Math.min(1.2, Math.max(0.5, (W / (2 * Math.PI * front)) / (H / (Y1 - Y0))));
  const base = soften(color, 0.1);
  const tex = canvasTex(W, H, (c) => {
    fabricNoise(c, W, H, base);
    c.fillStyle = 'rgba(0,0,0,0.08)'; c.fillRect(0, H * 0.48, W, 2); // 布のしわ
    c.fillStyle = 'rgba(0,0,0,0.14)'; c.fillRect(0, H * 0.2, W, 3); c.fillRect(0, H * 0.78, W, 3);
    c.clearRect(0, 0, W, H * 0.2); c.clearRect(0, H * 0.8, W, H * 0.2);
    if (accent !== null) {
      // 布の帯（H の 0.2〜0.8）の幅いっぱいの大きさ（はみ出さない）
      c.save(); c.translate(W * 0.5, H / 2); c.scale(sx, 1);
      c.fillStyle = soften(accent, 0.1); c.beginPath(); c.arc(0, 0, H * 0.3, 0, Math.PI * 2); c.fill();
      c.restore();
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return buildShell(tpl, keep, uvOf, 0.02, clayMat(tex, { alphaTest: 0.5, side: THREE.DoubleSide }), () => 1);
}

// はちまきの後ろの結び目とひらひら（頭の骨につける。位置はモデルの座標）。日の丸の真うしろ（顔の真ん中の x）に結ぶ
export function hachimakiKnot(fit, color, accent) {
  const g = new THREE.Group();
  const mat = toon(color, { side: THREE.DoubleSide });
  const rz = fit.band.rz * 0.86;
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), mat);
  knot.position.set(0, 0, -rz - 0.04);
  knot.scale.set(1.2, 0.9, 0.7);
  g.add(knot);
  const tailGeo = new THREE.BoxGeometry(0.1, 0.38, 0.03);
  tailGeo.translate(0, -0.19, 0);
  const tipMat = toon(accent ?? color);
  for (const s of [-1, 1]) {
    const tail = new THREE.Group();
    tail.position.set(0.05 * s, 0, -rz - 0.08);
    tail.rotation.set(-0.35, 0, 0.5 * s);
    tail.add(new THREE.Mesh(tailGeo, mat));
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.035), tipMat);
    tip.position.y = -0.36;
    tail.add(tip);
    g.add(tail);
  }
  const [cx, cz] = hachimakiCenter(fit);
  g.position.set(cx, 0.46, cz);
  g.rotation.x = -0.1;
  return g;
}

// 実行時の骨入れと、プログラムで作る動き。
// 読みこんだ1枚のメッシュに、根・胴・頭・右腕（武器側）・左腕 の5本の骨を入れて SkinnedMesh にする。
// 重みは頂点の位置から rigConfig の骨の範囲（体は高さ、腕はカプセル）への距離で決め、なめらかに混ぜる。
// computeWeights / bottleMask / computePose は three.js の描画に依存しないので node でテストできる。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BONES, BONE } from './rigConfig.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// 線分 ab までの距離。sc があれば軸ごとに距離を伸ばす（盾のような平たい範囲は z を大きくする）
function segDist(px, py, pz, a, b, sc) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const apx = px - a[0], apy = py - a[1], apz = pz - a[2];
  const len2 = abx * abx + aby * aby + abz * abz;
  const t = len2 > 0 ? clamp01((apx * abx + apy * aby + apz * abz) / len2) : 0;
  const dx = (apx - abx * t) * sc[0], dy = (apy - aby * t) * sc[1], dz = (apz - abz * t) * sc[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

const ONE = [1, 1, 1];

// カプセルの集まりへの近さ（中=1、外へ soft の幅でなめらかに 0）。
// カプセルは [a, b, 半径, 軸ごとの伸ばし?, solid?]。solid のカプセルの中は、髪の色をしていても腕にする（弓の弦の先など）
function capsuleWeight(px, py, pz, capsules, soft, out) {
  let w = 0, solid = 0;
  for (const [a, b, r, sc = ONE, isSolid = false] of capsules) {
    const d = segDist(px, py, pz, a, b, sc);
    const k = 1 - smoothstep(r - soft * 0.5, r + soft * 0.5, d);
    w = Math.max(w, k);
    if (isSolid) solid = Math.max(solid, k);
  }
  if (out) out.solid = Math.max(out.solid, solid);
  return w;
}

// 頂点ごとに4本までの骨と重み（合計1）。
// hairMask（任意）：頂点の色が髪らしさ 0..1。首より上で髪らしい頂点は、武器のカプセルに入っても頭に残す
// （振り上げた金棒のすぐ後ろに髪があるモデルのため。位置だけでは分けられない）
export function computeWeights(positions, cfg, hairMask = null) {
  const n = positions.length / 3;
  const indices = new Uint16Array(n * 4);
  const weights = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    // 頭のまん中寄りは、腕のカプセルが重なっても頭に残す
    const above = smoothstep(cfg.neckY, cfg.neckY + 0.12, y);
    // 首より上は境目を細くする（髪と武器の間で半端な重みの頂点が伸びて、とげにならないように）
    const soft = cfg.soft * (1 - 0.75 * above);
    const info = { solid: 0 };
    let ar = capsuleWeight(x, y, z, cfg.armR, soft, info);
    let al = capsuleWeight(x, y, z, cfg.armL, soft, info);
    const hairLike = hairMask ? hairMask[i] * smoothstep(cfg.hairMinY - 0.05, cfg.hairMinY + 0.05, y) * (1 - info.solid) : 0;
    const keepHead = above * Math.max(1 - smoothstep(cfg.headKeepX - 0.06, cfg.headKeepX + 0.06, Math.abs(x)), hairLike);
    ar *= 1 - keepHead;
    al *= 1 - keepHead;
    // 首より上では、腕か頭かをはっきり分ける（半端な重みの頂点が伸びて、とげにならないように）。継ぎ目は splitSeams で切る
    const hard = smoothstep(cfg.neckY + cfg.seamAboveNeck - 0.06, cfg.neckY + cfg.seamAboveNeck, y);
    ar += ((ar >= 0.5 ? 1 : 0) - ar) * hard;
    al += ((al >= 0.5 ? 1 : 0) - al) * hard;
    if (ar + al > 1) { const s = ar + al; ar /= s; al /= s; }
    const rest = 1 - ar - al;
    const head = smoothstep(cfg.neckY - 0.07, cfg.neckY + 0.07, y);
    const root = 1 - smoothstep(cfg.hipY - 0.08, cfg.hipY + 0.08, y);
    const spine = Math.max(0, 1 - head - root);
    const list = [
      [BONE.armR, ar], [BONE.armL, al], [BONE.head, rest * head], [BONE.spine, rest * spine], [BONE.root, rest * root],
    ].sort((p, q) => q[1] - p[1]);
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += list[k][1];
    for (let k = 0; k < 4; k++) {
      indices[i * 4 + k] = list[k][0];
      weights[i * 4 + k] = sum > 0 ? list[k][1] / sum : (k === 0 ? 1 : 0);
    }
  }
  return { indices, weights };
}

// 色の画像から、頂点ごとの「髪らしさ」（明るくて色の薄い灰色・ベージュ）を出す。画像が読めなければ null
export function hairMaskFromTexture(geometry, map) {
  const img = map && map.image;
  const uv = geometry.attributes.uv;
  if (!img || !uv || typeof document === 'undefined') return null;
  try {
    const w = img.width, h = img.height;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, w, h).data;
    const n = uv.count;
    const m = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let u = uv.getX(i) % 1, v = uv.getY(i) % 1;
      if (u < 0) u += 1;
      if (v < 0) v += 1;
      if (map.flipY) v = 1 - v;
      const k = (Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w))) * 4;
      const r = px[k] / 255, gg = px[k + 1] / 255, b = px[k + 2] / 255;
      const hi = Math.max(r, gg, b), lo = Math.min(r, gg, b);
      const sat = hi > 0 ? (hi - lo) / hi : 0;
      m[i] = smoothstep(0.44, 0.5, hi) * (1 - smoothstep(0.22, 0.28, sat));
    }
    return m;
  } catch {
    return null; // 画像が読めない（別オリジンなど）ときは、位置だけで決める
  }
}

// 頭と腕を直接つなぐ三角形（髪と武器がくっついた継ぎ目）の番号を返す。
// 腕を振るとこの三角形が長く伸びて筋になるので、splitSeams で継ぎ目を切りはなす
// minY より下（肩と頬がもともと隣り合う首まわり）は取りのぞかない。positions を渡さなければ高さで絞らない
export function seamTriangles(index, indices, weights, positions = null, minY = -Infinity, threshold = 0.5) {
  const side = (v) => {
    let head = 0, arm = 0;
    for (let k = 0; k < 4; k++) {
      const b = indices[v * 4 + k], w = weights[v * 4 + k];
      if (b === BONE.head) head += w;
      else if (b === BONE.armR || b === BONE.armL) arm += w;
    }
    return head >= threshold ? 1 : arm >= threshold ? 2 : 0;
  };
  const out = [];
  for (let t = 0; t < index.length; t += 3) {
    let h = false, a = false;
    for (let j = 0; j < 3; j++) {
      const s = side(index[t + j]);
      if (s === 1) h = true; else if (s === 2) a = true;
    }
    if (!(h && a)) continue;
    if (positions) {
      const cy = (positions[index[t] * 3 + 1] + positions[index[t + 1] * 3 + 1] + positions[index[t + 2] * 3 + 1]) / 3;
      if (cy < minY) continue;
    }
    out.push(t / 3);
  }
  return out;
}

// 継ぎ目の三角形を、頭か腕のどちらか一方に丸ごと持たせる。持ち主と違う側の頂点は複製し、複製には
// 持ち主側の頂点の重みを写す。静止時は複製が元と同じ位置なので見た目は変わらず、腕を振ると継ぎ目で離れる
// （三角形を消すと静止時にすき間が見えるので、消さずに切りはなす）。
// 戻り値：{ index 新しい三角形の番号, sources 複製の元の頂点, skinIndex/skinWeight 複製の重み }
export function splitSeams(index, indices, weights, positions, minY) {
  const seams = seamTriangles(index, indices, weights, positions, minY);
  const out = Array.from(index);
  const sources = [];
  const dupIdx = [];
  const dupW = [];
  const dup = new Map(); // `${頂点}:${持ち主}` -> 複製の番号（count からの相対）
  const n = positions.length / 3;
  const groupOf = (v) => {
    let head = 0, arm = 0;
    for (let k = 0; k < 4; k++) {
      const b = indices[v * 4 + k], w = weights[v * 4 + k];
      if (b === BONE.head) head += w;
      else if (b === BONE.armR || b === BONE.armL) arm += w;
    }
    return { head, arm };
  };
  for (const t of seams) {
    const vs = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]];
    const gs = vs.map(groupOf);
    const headSum = gs.reduce((a, g) => a + g.head, 0);
    const armSum = gs.reduce((a, g) => a + g.arm, 0);
    const owner = armSum > headSum ? 'arm' : 'head';
    // 持ち主側でいちばん強い頂点の重みを手本にする
    let model = 0;
    for (let j = 1; j < 3; j++) if (gs[j][owner] > gs[model][owner]) model = j;
    const mv = vs[model];
    for (let j = 0; j < 3; j++) {
      const g = gs[j];
      const other = owner === 'arm' ? g.head >= 0.5 : g.arm >= 0.5;
      if (!other) continue; // 持ち主側か、どちらでもない（胴など）頂点はそのまま
      const key = `${vs[j]}:${owner}:${mv}`;
      let d = dup.get(key);
      if (d === undefined) {
        d = sources.length;
        dup.set(key, d);
        sources.push(vs[j]);
        for (let k = 0; k < 4; k++) { dupIdx.push(indices[mv * 4 + k]); dupW.push(weights[mv * 4 + k]); }
      }
      out[t * 3 + j] = n + d;
    }
  }
  return { index: out, sources, skinIndex: Uint16Array.from(dupIdx), skinWeight: Float32Array.from(dupW), seams: seams.length };
}

// 薬瓶の範囲（1=中、0=外）
export function bottleMask(positions, cfg) {
  const n = positions.length / 3;
  const m = new Float32Array(n);
  const b = cfg.bottle;
  if (!b) return m;
  for (let i = 0; i < n; i++) {
    const dx = positions[i * 3] - b.center[0], dy = positions[i * 3 + 1] - b.center[1], dz = positions[i * 3 + 2] - b.center[2];
    m[i] = 1 - smoothstep(b.radius * 0.85, b.radius, Math.sqrt(dx * dx + dy * dy + dz * dz));
  }
  return m;
}

// ---- 動き ----

// 攻撃の動きの長さ（秒）
export const ACTION_SECONDS = Object.freeze({ melee: 0.6, balance: 0.55, ranged: 0.7, healer: 0.8 });
// 吹っ飛ばし技の動きの長さ（秒）。強射は引きしぼって光る POWER_WINDUP（0.3秒）のあとに放つ
export const SKILL_SECONDS = Object.freeze({ spin: 0.6, shove: 0.6, powerShot: 0.75 });
// 吹っ飛ばされて飛んでいく長さ（秒）：回転斬りはころんと宙返り、盾押しは滑る、強射は大きく宙返り
export const KNOCK_SECONDS = Object.freeze({ spin: 0.45, shove: 0.4, powerShot: 0.5, lunge: 0.2 });
// その動きの長さ。kind が吹っ飛ばし技ならその長さ、ほかは役職の長さ
export const actionSeconds = (role, kind = null) => (kind && Object.hasOwn(SKILL_SECONDS, kind) ? SKILL_SECONDS[kind] : ACTION_SECONDS[role]);
export const HIT_SECONDS = 0.35;
export const DEATH_SECONDS = 1.4;
export const SPECIAL_SECONDS = 1.3;

const easeOut = (t) => 1 - (1 - t) * (1 - t);
const easeIn = (t) => t * t;
// p が [a,b] のあいだを 0→1 に進む
const seg = (p, a, b) => clamp01((p - a) / (b - a));
// 0 →(a..b で上がる)→ 1 →(c..d で戻る)→ 0
const bump = (p, a, b, c, d) => easeOut(seg(p, a, b)) * (1 - easeIn(seg(p, c, d)));

function actionPose(o, role, p, kind = null) {
  if (kind === 'spin') {
    // 回転斬り：腕を広げて、くるっと1回転（少し跳ねる）
    const turn = seg(p, 0.05, 0.75);
    o.spin += turn * turn * (3 - 2 * turn) * Math.PI * 2;
    const open = bump(p, 0, 0.12, 0.75, 0.95);
    o.armR.z += 1.25 * open;
    o.armL.z += 1.1 * open;
    o.armR.x += 0.35 * open;
    o.rootY += 0.22 * Math.sin(turn * Math.PI);
    o.squash.y -= 0.08 * bump(p, 0.75, 0.8, 0.82, 0.95); // 着地でぷにっ
    return;
  }
  if (kind === 'shove') {
    // 盾押し：盾を前に構えて（ぎゅっとかがむ）→ 前へぐっと踏みこむ
    const brace = bump(p, 0, 0.15, 0.75, 1);
    const lunge = bump(p, 0.18, 0.32, 0.55, 0.9);
    o.armL.x += 1.15 * brace;
    o.armL.pz += 0.12 * brace + 0.22 * lunge;
    o.armR.x -= 0.4 * brace;
    o.squash.y -= 0.1 * bump(p, 0, 0.15, 0.18, 0.3);
    o.squash.x += 0.08 * lunge;
    o.lean += 0.32 * lunge;
    o.spine.x += 0.18 * lunge;
    return;
  }
  if (kind === 'powerShot') {
    // 強射：大きく引きしぼって、ぷるぷる力をためる（約0.3秒）→ 放つ（大きな反動）
    const aim = bump(p, 0, 0.12, 0.85, 1);
    const draw = easeOut(seg(p, 0.02, 0.3)) * (1 - seg(p, 0.4, 0.44));
    const shake = Math.sin(p * 90) * 0.04 * seg(p, 0.2, 0.3) * (1 - seg(p, 0.4, 0.42));
    const recoil = bump(p, 0.4, 0.46, 0.5, 0.85);
    o.armR.x += 0.4 * aim - 0.45 * recoil;
    o.armR.pz += 0.16 * aim;
    o.armL.pz += -0.42 * draw + 0.1 * recoil;
    o.armL.px += 0.08 * draw;
    o.armL.x += 0.28 * aim + shake;
    o.spine.x += -0.22 * draw + 0.2 * recoil;
    o.head.x += -0.08 * draw + 0.08 * recoil;
    o.rootY += 0.08 * recoil;
    return;
  }
  if (role === 'melee') {
    // 振りかぶって（後ろへ）→ 一気に振り下ろす → 戻す
    const back = easeOut(seg(p, 0, 0.4));
    const down = easeIn(seg(p, 0.4, 0.58));
    const ret = easeIn(seg(p, 0.75, 1));
    const a = (-1.0 * back * (1 - down) + 1.55 * down) * (1 - ret);
    o.armR.x += a;
    o.spine.x += a * 0.14;
    o.head.x -= a * 0.05;
    o.rootY += 0.08 * bump(p, 0.3, 0.42, 0.45, 0.6);
    o.squash.y -= 0.06 * bump(p, 0.55, 0.6, 0.62, 0.8);
  } else if (role === 'balance') {
    // 少し引いて → 突く。反対の手の盾は前に構える
    const pull = bump(p, 0, 0.25, 0.3, 0.38);
    const thrust = bump(p, 0.3, 0.45, 0.6, 1);
    o.armR.x += 0.75 * thrust - 0.35 * pull;
    o.armR.pz += 0.28 * thrust - 0.08 * pull;
    const guard = bump(p, 0, 0.2, 0.8, 1);
    o.armL.x += 0.55 * guard;
    o.armL.pz += 0.1 * guard;
    o.spine.x += 0.12 * thrust;
    o.rootY += 0.05 * thrust;
  } else if (role === 'ranged') {
    // 弓を前へ構え、弦の手を大きく引いて（体ものけぞる）→ 放つ（反動で前へ）
    const aim = bump(p, 0, 0.2, 0.8, 1);
    const draw = easeOut(seg(p, 0.1, 0.55)) * (1 - seg(p, 0.6, 0.64));
    const recoil = bump(p, 0.6, 0.66, 0.7, 0.95);
    o.armR.x += 0.35 * aim - 0.3 * recoil;
    o.armR.pz += 0.14 * aim;
    o.armL.pz += -0.3 * draw + 0.08 * recoil;
    o.armL.px += 0.06 * draw;
    o.armL.x += 0.25 * aim;
    o.spine.x += -0.16 * draw + 0.14 * recoil;
    o.head.x += -0.06 * draw + 0.06 * recoil;
    o.rootY += 0.05 * recoil;
  } else if (role === 'healer') {
    // 瓶を持ち上げて、ふりふり → 前へ放るように撒く（腕は短いので、回すより持ち上げて動かす）
    const lift = bump(p, 0, 0.18, 0.5, 0.62);
    const shake = Math.sin(p * 46) * bump(p, 0.08, 0.15, 0.42, 0.5);
    const toss = bump(p, 0.5, 0.66, 0.8, 1);
    o.armR.py += 0.24 * lift + 0.12 * toss;
    o.armR.px += 0.1 * lift;
    o.armR.z += 0.25 * lift + 0.3 * shake;
    o.armR.x += 0.75 * toss;
    o.armR.pz += 0.24 * toss;
    o.spine.z += shake * 0.06 - 0.08 * lift;
    o.spine.x += 0.14 * toss;
    o.rootY += 0.06 * bump(p, 0.5, 0.62, 0.65, 0.8);
    // 回復：くるっと1回転（跳ねながら）。撒く動きの前に回りきる
    if (kind === 'heal') {
      const sp = seg(p, 0.08, 0.52); // 0.8秒の動きのうち約0.35秒で1回転
      o.spin += (sp * sp * (3 - 2 * sp)) * Math.PI * 2;
      o.rootY += 0.26 * Math.sin(sp * Math.PI);
    }
  }
}

// 状態から各骨の動きを作る。
// state: { t 秒, phase 個体ごとのずれ, move 0..1, action {role,p,kind?}|null, hit 1→0, death 0..1|null, special 0..1|null,
//          knock {kind,p}|null（吹っ飛ばされている途中：kind は当てた技。lunge は盾押しで踏みこむ自分） }
export function computePose({ t, phase = 0, move = 0, action = null, hit = 0, death = null, special = null, knock = null }) {
  const o = {
    rootY: 0, lean: 0, spin: 0, roll: 0, opacity: 1,
    squash: { x: 1, y: 1 },
    spine: { x: 0, z: 0 },
    head: { x: 0, z: 0 },
    armR: { x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0 },
    armL: { x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0 },
  };
  // 待機：ふにゃっと上下左右に揺れる
  const w = t * 2.4 + phase;
  const idle = 1 - move;
  o.spine.z += 0.07 * Math.sin(w) * idle;
  o.head.z += -0.08 * Math.sin(w - 0.9) * idle;
  o.spine.x += 0.035 * Math.sin(w * 0.7 + 1) * idle;
  o.head.x += 0.04 * Math.sin(w * 0.7 - 0.3);
  const breathe = Math.sin(w * 1.6);
  o.squash.y += 0.035 * breathe * idle;
  o.armR.z += 0.06 * Math.sin(w + 0.5) * idle;
  o.armL.z += 0.08 * Math.sin(w + 2) * idle;
  o.armR.x += 0.05 * Math.sin(w * 0.8);
  // 移動：ぴょこぴょこ跳ねる
  if (move > 0) {
    const hp = t * Math.PI * 2.8 + phase;
    const hop = Math.abs(Math.sin(hp));
    o.rootY += 0.26 * hop * move;
    // 着地でつぶれ、空中で伸びる
    o.squash.y += (0.1 * hop - 0.07 * (1 - hop) * (1 - hop)) * move;
    o.lean += 0.14 * move;
    o.spine.z += 0.1 * Math.sin(hp) * move;
    o.head.z -= 0.08 * Math.sin(hp) * move;
    o.armL.x += 0.45 * Math.sin(hp) * move;
    o.armR.x -= 0.25 * Math.sin(hp) * move;
    o.armL.z += 0.25 * hop * move;
  }
  if (action) actionPose(o, action.role, clamp01(action.p), action.kind);
  // 被弾：ぷるっと縮む
  if (hit > 0) {
    const k = hit * Math.cos((1 - hit) * Math.PI * 3);
    o.squash.y -= 0.27 * k; // 当たった一瞬、ぎゅっとつぶれる（ヒットストップ風）
    o.squash.x += 0.19 * k;
    o.head.x -= 0.12 * hit;
  }
  // 吹っ飛ばされる：回転斬り・強射はころんと後ろへ宙返り（手足をばたばた）、盾押しはのけぞって滑る
  if (knock && death === null) {
    const k = clamp01(knock.p);
    if (knock.kind === 'spin' || knock.kind === 'powerShot') {
      const f = seg(k, 0, 0.85);
      o.lean -= f * f * (3 - 2 * f) * Math.PI * 2;
      const flail = bump(k, 0, 0.15, 0.7, 1);
      o.armR.z += 1.0 * flail + 0.25 * Math.sin(k * 30) * flail;
      o.armL.z += 1.0 * flail - 0.25 * Math.sin(k * 30) * flail;
      o.squash.y -= 0.12 * bump(k, 0.82, 0.88, 0.9, 1);
    } else if (knock.kind === 'shove') {
      const back = bump(k, 0, 0.15, 0.6, 1);
      o.lean -= 0.5 * back;
      o.armR.x -= 0.7 * back;
      o.armL.x -= 0.7 * back;
      o.armR.z += 0.4 * back;
      o.armL.z += 0.4 * back;
      o.head.x -= 0.15 * back;
    }
  }
  // 必殺技・計略：その場で回って跳ねる
  if (special !== null) {
    const s = clamp01(special);
    o.spin += easeOut(s) * Math.PI * 4;
    o.rootY += 0.4 * Math.abs(Math.sin(s * Math.PI * 3));
    o.armR.z += 0.6 * bump(s, 0, 0.15, 0.8, 1);
    o.armL.z += 0.6 * bump(s, 0, 0.15, 0.8, 1);
  }
  // 倒れる：ころんと転がって薄くなる
  if (death !== null) {
    const d = clamp01(death);
    const f = easeOut(seg(d, 0, 0.4));
    o.roll = -1.45 * f - 0.1 * Math.sin(seg(d, 0.4, 0.7) * Math.PI);
    o.rootY += 0.25 * Math.sin(seg(d, 0, 0.3) * Math.PI);
    o.opacity = 1 - seg(d, 0.5, 1);
    o.squash.y *= 1 - 0.1 * f;
  }
  o.squash.x = Math.max(0.6, o.squash.x);
  o.squash.y = Math.max(0.6, o.squash.y);
  return o;
}

// ---- three.js 側 ----

// 骨の位置（モデルの座標）
function bonePositions(cfg) {
  return {
    root: [0, cfg.rootY, 0],
    spine: [0, cfg.hipY, 0],
    head: [0, cfg.neckY, 0],
    armR: cfg.shoulderR,
    armL: cfg.shoulderL,
  };
}

// geometry に骨の重みと瓶の範囲をつけて、骨入りの SkinnedMesh を返す（geometry は書きかえる）
export function buildRig(geometry, material, cfg) {
  // 位置は交互配置（interleaved）のこともあるので、getX/Y/Z で詰めなおして読む
  const pa = geometry.attributes.position;
  const pos = new Float32Array(pa.count * 3);
  for (let i = 0; i < pa.count; i++) { pos[i * 3] = pa.getX(i); pos[i * 3 + 1] = pa.getY(i); pos[i * 3 + 2] = pa.getZ(i); }
  const hair = cfg.hairByColor ? hairMaskFromTexture(geometry, material && material.map) : null;
  const { indices, weights } = computeWeights(pos, cfg, hair);
  let skinIndex = indices, skinWeight = weights, mask = bottleMask(pos, cfg);
  if (geometry.index) {
    const sp = splitSeams(geometry.index.array, indices, weights, pos, cfg.neckY + cfg.seamAboveNeck);
    if (sp.sources.length) {
      // 頂点を後ろに足す（交互配置の属性もふつうの配列に詰めなおす）
      const n = pos.length / 3, m = n + sp.sources.length;
      for (const [name, attr] of Object.entries(geometry.attributes)) {
        const size = attr.itemSize;
        const arr = new Float32Array(m * size);
        const get = [attr.getX, attr.getY, attr.getZ, attr.getW];
        for (let i = 0; i < m; i++) {
          const src = i < n ? i : sp.sources[i - n];
          for (let c = 0; c < size; c++) arr[i * size + c] = get[c].call(attr, src);
        }
        geometry.setAttribute(name, new THREE.BufferAttribute(arr, size));
      }
      const grow = (a, extra, size) => { const r = new a.constructor(m * size); r.set(a); r.set(extra, n * size); return r; };
      skinIndex = grow(indices, sp.skinIndex, 4);
      skinWeight = grow(weights, sp.skinWeight, 4);
      const mm = new Float32Array(m); mm.set(mask); sp.sources.forEach((v, i) => { mm[n + i] = mask[v]; });
      mask = mm;
      geometry.setIndex(m > 65535 ? new THREE.Uint32BufferAttribute(sp.index, 1) : new THREE.Uint16BufferAttribute(sp.index, 1));
    }
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  geometry.setAttribute('bottleMask', new THREE.Float32BufferAttribute(mask, 1));
  const at = bonePositions(cfg);
  const bones = BONES.map((name) => { const b = new THREE.Bone(); b.name = name; return b; });
  const [root, spine, head, armR, armL] = bones;
  const place = (b, parentAt, here) => b.position.set(here[0] - parentAt[0], here[1] - parentAt[1], here[2] - parentAt[2]);
  place(root, [0, 0, 0], at.root);
  place(spine, at.root, at.spine);
  place(head, at.spine, at.head);
  place(armR, at.spine, at.armR);
  place(armL, at.spine, at.armL);
  root.add(spine);
  spine.add(head, armR, armL);
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false; // 骨で動くので、元の箱では切れてしまうことがある
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

// 複製した骨入りメッシュから、動かすのに使うものを集める
export function rigHandles(object) {
  const bones = {};
  let mesh = null;
  object.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isSkinnedMesh) mesh = o;
  });
  const bind = {};
  for (const [k, b] of Object.entries(bones)) bind[k] = b.position.clone();
  return { bones, mesh, bind };
}

// 動きを骨に当てる。side は武器側の x の向き（rigConfig の side）
export function applyPose(h, pose, side) {
  const { bones: b, bind } = h;
  b.root.position.set(bind.root.x, bind.root.y + pose.rootY, bind.root.z);
  b.root.rotation.set(pose.lean, pose.spin, pose.roll);
  b.root.scale.set(pose.squash.x, pose.squash.y, pose.squash.x);
  b.spine.rotation.set(pose.spine.x, 0, pose.spine.z);
  b.head.rotation.set(pose.head.x, 0, pose.head.z);
  // 腕の z 回転は「外へ上げる」が正になるよう、肩の x の向きをかける
  b.armR.rotation.set(pose.armR.x, pose.armR.y, pose.armR.z * side);
  // px は「外へ」が正（肩の x の向きをかける）
  b.armR.position.set(bind.armR.x + pose.armR.px * side, bind.armR.y + pose.armR.py, bind.armR.z + pose.armR.pz);
  b.armL.rotation.set(pose.armL.x, pose.armL.y, -pose.armL.z * side);
  b.armL.position.set(bind.armL.x - pose.armL.px * side, bind.armL.y + pose.armL.py, bind.armL.z + pose.armL.pz);
}

// 瓶の中身を塗りかえるマテリアル。色の画像と頂点色をかけたあと（color_fragment のあと）に塗るので、
// 画像つきのモデルにも、頂点色だけの代わりの形にも効く
export function makeBottleMaterial(base, tint) {
  const m = base.clone();
  const color = new THREE.Color(tint);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBottleTint = { value: color };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float bottleMask;\nvarying float vBottle;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBottle = bottleMask;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uBottleTint;\nvarying float vBottle;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float hi = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
          float lo = min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b);
          float k = vBottle * smoothstep(0.2, 0.42, hi - lo);
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = mix(diffuseColor.rgb, uBottleTint * (0.45 + 1.3 * l), k);
        }`);
  };
  m.customProgramCacheKey = () => 'oni-bottle';
  return m;
}

// 骨ごとの色（重みの確認用）
export const BONE_DEBUG_COLORS = Object.freeze([0x8a8a8a, 0x3fbf5f, 0xffd23f, 0xff3b6b, 0x3b8bff]);

export function weightDebugColors(geometry) {
  const n = geometry.attributes.position.count;
  const idx = geometry.attributes.skinIndex.array;
  const wt = geometry.attributes.skinWeight.array;
  const cols = BONE_DEBUG_COLORS.map((c) => new THREE.Color(c));
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) {
      const c = cols[idx[i * 4 + k]], w = wt[i * 4 + k];
      out[i * 3] += c.r * w; out[i * 3 + 1] += c.g * w; out[i * 3 + 2] += c.b * w;
    }
  }
  return new THREE.Float32BufferAttribute(out, 3);
}

// 読みこみに失敗したときの代わり：カプセルの体＋頭＋角＋役職の道具（頂点色つき）
export function makeFallbackGeometry(role, team, cfg) {
  const body = team === 'blue' ? 0x4a86f0 : 0xf05050;
  const parts = [];
  const add = (g, color, x = 0, y = 0, z = 0, rx = 0, rz = 0) => {
    g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    parts.push(g.index ? g.toNonIndexed() : g);
  };
  add(new THREE.CapsuleGeometry(0.4, 0.4, 4, 10), body, 0, -0.45);
  add(new THREE.SphereGeometry(0.42, 14, 10), body, 0, 0.3);
  add(new THREE.SphereGeometry(0.46, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xeedfc8, 0, 0.42);
  add(new THREE.ConeGeometry(0.1, 0.3, 8), 0xffc23a, -0.22, 0.85, 0, 0, 0.3);
  add(new THREE.ConeGeometry(0.1, 0.3, 8), 0xffc23a, 0.22, 0.85, 0, 0, -0.3);
  const s = cfg.side;
  if (role === 'melee') {
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6), 0x7a5230, s * 0.55, -0.05, 0.15);
    add(new THREE.CylinderGeometry(0.16, 0.08, 0.5, 8), 0x333333, s * 0.6, 0.42, 0.15);
  } else if (role === 'balance') {
    add(new THREE.BoxGeometry(0.1, 0.75, 0.04), 0xd8e2ea, s * 0.58, 0.2, 0.15);
    add(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 16), 0xd8a03a, -s * 0.55, -0.3, 0.25, Math.PI / 2);
  } else if (role === 'ranged') {
    add(new THREE.TorusGeometry(0.55, 0.035, 5, 16, Math.PI), 0x8a5a2a, s * 0.45, -0.15, 0.15, 0, -Math.PI / 2 * s);
  } else {
    // 瓶は体から離して持つ（瓶の範囲に体の色が入って、薬の色に塗られないように）
    add(new THREE.SphereGeometry(0.2, 12, 8), team === 'blue' ? 0x3fa0ff : 0xff4060, s * 0.7, -0.1, 0.22);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 8), 0xc89a6a, s * 0.7, 0.14, 0.22);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

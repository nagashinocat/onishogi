// 名札：板に名前を書いたスプライト（木・赤うるし・桜・金箔）と、画面の上で重ならないように置く layoutTags。
// 名前はキャンバスの fillText で書く（DOM には入れない）
import * as THREE from 'three';
import { canvasTex, popFont } from './common.js';

const TW = 256, TH = 100;
export const TAG_ASPECT = TH / TW;
// 戦場の細い札（compact）：高さ CH の画素に、字は CPX の大きさ（板いっぱいに字を書く）
const CH = 64, CPX = 50, CPAD = 12;

const STYLES = {
  wood: { board: '#d8995a', rim: '#6b3f1a', grain: 'rgba(107,63,26,0.3)', cord: '#e8384f', ink: '#3a2210', halo: '#fff4dc' },
  urushi: { board: '#b0232c', rim: '#5a0e14', grain: 'rgba(255,220,160,0.16)', cord: '#f2c230', ink: '#fff1cf', halo: '#5a0e14', gilt: '#e8b830' },
  sakura: { board: '#ffc4d8', rim: '#c0506e', grain: 'rgba(255,255,255,0.45)', cord: '#e8384f', ink: '#5a2030', halo: '#fff4f8', petals: true },
  gold: { board: '#f2c230', rim: '#8a5a00', grain: 'rgba(255,255,230,0.5)', cord: '#e8384f', ink: '#5a1a10', halo: '#fff6d0', shine: true },
};
const styleOf = (tagStyle) => STYLES[typeof tagStyle === 'string' ? tagStyle.replace(/^tag-/, '') : ''] ?? STYLES.wood;

function petal(c, x, y, r, rot) {
  c.save(); c.translate(x, y); c.rotate(rot);
  for (let i = 0; i < 5; i++) {
    c.rotate((Math.PI * 2) / 5);
    c.beginPath(); c.ellipse(0, -r * 0.55, r * 0.32, r * 0.5, 0, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

function drawTag(c, w, h, name, st) {
  c.clearRect(0, 0, w, h);
  c.fillStyle = st.board;
  c.strokeStyle = st.rim; c.lineWidth = 8;
  c.beginPath(); c.roundRect(8, 16, w - 16, h - 24, 18); c.fill();
  if (st.shine) {
    const gr = c.createLinearGradient(0, 16, 0, h - 8);
    gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.45, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(120,70,0,0.25)');
    c.fillStyle = gr; c.fill();
  }
  c.stroke();
  // 木目・うるしのつや・花びらの地紋
  c.strokeStyle = st.grain; c.lineWidth = 2;
  for (const y of [36, 56, 74]) { c.beginPath(); c.moveTo(24, y); c.bezierCurveTo(90, y - 6, 160, y + 6, w - 24, y - 2); c.stroke(); }
  if (st.gilt) { c.strokeStyle = st.gilt; c.lineWidth = 3; c.beginPath(); c.roundRect(17, 25, w - 34, h - 42, 12); c.stroke(); }
  if (st.petals) { c.fillStyle = 'rgba(255,255,255,0.8)'; petal(c, 30, 34, 14, 0.3); petal(c, w - 30, h - 22, 12, 1.1); }
  // つるすひも
  c.strokeStyle = st.cord; c.lineWidth = 5;
  c.beginPath(); c.moveTo(w / 2 - 40, 16); c.lineTo(w / 2, 2); c.lineTo(w / 2 + 40, 16); c.stroke();
  // 名前：板に収まる大きさまで小さくする
  let px = 48;
  c.font = popFont(px);
  const room = w - 44;
  const mw = Number(c.measureText(name)?.width) || 0;
  if (mw > room) { px = Math.max(22, Math.floor(px * room / mw)); c.font = popFont(px); }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = Math.max(5, px * 0.19); c.strokeStyle = st.halo; c.strokeText(name, w / 2, h / 2 + 8);
  c.fillStyle = st.ink; c.fillText(name, w / 2, h / 2 + 8);
}

// 戦場の細い札：ひもは付けず、板の高さいっぱいに字を書く（小さく映っても読めるように）。横は字の長さに合わせる
function drawCompact(c, w, h, name, st) {
  c.clearRect(0, 0, w, h);
  c.fillStyle = st.board;
  c.strokeStyle = st.rim; c.lineWidth = 4;
  c.beginPath(); c.roundRect(2, 2, w - 4, h - 4, 12); c.fill();
  if (st.shine) {
    const gr = c.createLinearGradient(0, 3, 0, h - 3);
    gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.45, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(120,70,0,0.25)');
    c.fillStyle = gr; c.fill();
  }
  c.stroke();
  c.strokeStyle = st.grain; c.lineWidth = 2;
  for (const y of [h * 0.3, h * 0.7]) { c.beginPath(); c.moveTo(10, y); c.bezierCurveTo(w * 0.35, y - 4, w * 0.65, y + 4, w - 10, y - 1); c.stroke(); }
  if (st.gilt) { c.strokeStyle = st.gilt; c.lineWidth = 2; c.beginPath(); c.roundRect(8, 8, w - 16, h - 16, 9); c.stroke(); }
  if (st.petals) { c.fillStyle = 'rgba(255,255,255,0.85)'; petal(c, 12, 13, 9, 0.3); petal(c, w - 12, h - 12, 8, 1.1); }
  c.font = popFont(CPX);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = CPX * 0.16; c.strokeStyle = st.halo; c.strokeText(name, w / 2, h / 2 + 3);
  c.fillStyle = st.ink; c.fillText(name, w / 2, h / 2 + 3);
}

// 字の幅を測るためのキャンバス（1つだけ作って使い回す）
let measurer = null;
function textWidth(name) {
  try {
    measurer ??= document.createElement('canvas').getContext('2d');
    measurer.font = popFont(CPX);
    return Number(measurer.measureText(name)?.width) || 0;
  } catch {
    return 0;
  }
}

// tagStyle：null＝木、'tag-urushi' | 'tag-sakura' | 'tag-gold'。大きさは横 1（m）。使う側で scale を変える。
// opts.compact：戦場の細い札（ひもなし、字に合わせた横の長さ）。戻り値の aspect は 高さ / 横
export function createNameTag(name, tagStyle = null, { compact = false } = {}) {
  const text = String(name ?? '');
  const st = styleOf(tagStyle);
  let tex, aspect;
  if (compact) {
    const w = Math.max(Math.round(CH * 1.4), Math.ceil(textWidth(text) + CPAD * 2));
    tex = canvasTex(w, CH, (c, cw, ch) => drawCompact(c, cw, ch, text, st));
    aspect = CH / w;
  } else {
    tex = canvasTex(TW, TH, (c, w, h) => drawTag(c, w, h, text, st));
    aspect = TAG_ASPECT;
  }
  const material = new THREE.SpriteMaterial({ map: tex, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1, aspect, 1);
  sprite.renderOrder = 20;
  return {
    sprite,
    aspect,
    baseY: 0, // 親（鬼の holder）の中での、ずらす前の高さ（中心。近くの小窓が使う）
    anchorY: null, // 戦場：親の中での、札の下のはしを置く高さ（layoutTags が使う。null なら baseY と大きさから）
    shift: 0, // layoutTags が決めた、札の中心の、下のはし（anchorY）からの高さ（親の中の m）
    shiftX: 0, // layoutTags のずらし（横へ、カメラの右、m）
    size: 0, // layoutTags が決めた札の高さ（ワールドの m）
    slot: 0, // layoutTags が選んだ置き場所（前のフレームと同じなら選びやすくする）
    ey: 0, ex: 0, es: 0, // 置き場所を変えたときの、なめらかにする残り（高さ・横・大きさ）
    dispose() {
      sprite.removeFromParent();
      tex.dispose();
      material.dispose();
    },
  };
}

// ---- 名札が画面の上で重ならないように置く ----
// 札の高さは画面の上でほぼ一定（opts.px の CSS 画素）。遠くの札ほどワールドでは大きい。混んでいれば少し小さくし（CROWD）、
// 上へ積むのは MAX_ROWS 段まで（空きがなければ縮めて、かかりの少ない所に重ねる）、横へも少しずらす（自分の鬼の上から外れすぎない）。
// 体力バー・冠・扇・提灯ざおの提灯（よける物）と、すでに置いた札にかからない場所のうち、動きの少ない所を選ぶ。
// 将・軍師の札を先に置く（いちばん読みやすい場所を取る）。そのあとは画面の上（奥）から（奥の札が鬼のすぐ上に入り、手前の札が隙間に入る）。
// 毎フレーム呼ぶので、作業用の物はすべて使い回す（新しい物を作らない）
export const TAG_PX = 16; // 札の高さ（CSS 画素）。字の大きさは約 12.5 画素
const CROWD = 0.9; // 混んでいるときの縮め方（字は約 11 画素）
const MAX_ROWS = 3; // 積む段の数（自分の札の高さで数えて、すぐ上の段を入れて3段まで）
const SIDE = [0, -0.3, 0.3, -0.6, 0.6]; // 横のずらし（札の横の長さに対して）
const PAD_Y = 0.1, PAD_X = 0.04; // すき間（札の高さ・横に対して）
const GAP_PX = 2; // 体力バー・冠と札のすき間（CSS 画素）
const MIN_M = 0.2, MAX_M = 2.0; // 札の高さの限り（ワールドの m）

const _c = new THREE.Vector3(), _p = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3(), _s = new THREE.Vector3();
const _inv = new THREE.Matrix4(), _inv2 = new THREE.Matrix4();
const entries = []; // 名札の作業用（使い回し）
let nEntries = 0;
const order = []; // 置く順（entries の参照）
const rects = []; // よける物と置いた札の矩形（使い回し）
let nRects = 0;
let nBlocks = 0; // rects のうち、よける物の数（そのあとは置いた札）

function newRect() {
  let r = rects[nRects];
  if (!r) { r = { cx: 0, cy: 0, hw: 0, hh: 0 }; rects[nRects] = r; }
  nRects++;
  return r;
}
function newEntry() {
  let e = entries[nEntries];
  if (!e) {
    e = { t: null, prio: 0, ax: 0, ay: 0, drift: 0, at: new THREE.Vector3(), depth: 1, ps: 1, size: 0, hw: 0, hh: 0, perMx: 1, perMy: 1, x: 0, y: 0, k: 1, slot: 0 };
    entries[nEntries] = e;
  }
  nEntries++;
  return e;
}

// 物の画面の矩形（NDC）を out に入れる。world：中心のワールド位置、wx・wy：ワールドの半分の幅・高さ。カメラの後ろなら false
function rectOf(world, wx, wy, camera, out) {
  const ctr = _p.copy(world).project(camera);
  if (ctr.z > 1 || ctr.z < -1) return false;
  const cx = ctr.x, cy = ctr.y;
  out.hw = Math.abs(_p.copy(world).addScaledVector(_right, wx).project(camera).x - cx);
  out.hh = Math.abs(_p.copy(world).addScaledVector(_up, wy).project(camera).y - cy);
  out.cx = cx; out.cy = cy;
  return true;
}
// スプライト（体力バー・冠）の画面の矩形。center（つり下げの点）も見る
function addSprite(s, camera) {
  if (!s || !s.visible || !s.parent) return;
  s.updateWorldMatrix(true, false);
  _s.setFromMatrixScale(s.matrixWorld);
  _c.setFromMatrixPosition(s.matrixWorld)
    .addScaledVector(_right, (0.5 - s.center.x) * _s.x)
    .addScaledVector(_up, (0.5 - s.center.y) * _s.y);
  const r = newRect();
  if (!rectOf(_c, _s.x / 2, _s.y / 2, camera, r)) nRects--;
}
// 背中の提灯ざおの提灯：つるす点から下へ len、半径 r（親の大きさをかける）。
// 提灯は息・揺れ・振り向きで少しずつ動くので、鬼（holder）の真上に動かない箱として見る（横は振り向いても収まる広さ）。
// つるす点の高さは、はじめて見たときに holder の中の高さとして覚える（そのあとは骨の動きを見ない：札が行ったり来たりしない）
const LANTERN_WIDE = 1.6;
function addLantern(l, holder, camera) {
  const pv = l.pivot;
  if (!pv.parent) return;
  if (!holder) {
    pv.updateWorldMatrix(true, false);
    _s.setFromMatrixScale(pv.matrixWorld);
    _c.setFromMatrixPosition(pv.matrixWorld);
  } else {
    holder.updateWorldMatrix(true, false);
    if (typeof l.restY !== 'number') {
      pv.updateWorldMatrix(true, false);
      _c.setFromMatrixPosition(pv.matrixWorld);
      _inv2.copy(holder.matrixWorld).invert();
      l.restY = _c.applyMatrix4(_inv2).y;
      // 提灯の大きさ（モデルの座標）を holder の中の大きさへ（体の大きさ MODEL_SCALE など）
      l.restScale = _s.setFromMatrixScale(pv.matrixWorld).y / (_c.setFromMatrixScale(holder.matrixWorld).y || 1);
    }
    _s.setFromMatrixScale(holder.matrixWorld).multiplyScalar(l.restScale);
    _c.set(0, l.restY, 0).applyMatrix4(holder.matrixWorld);
  }
  _c.y -= (l.len * _s.y) / 2;
  const r = newRect();
  if (!rectOf(_c, l.r * _s.x * LANTERN_WIDE, (l.len * _s.y) / 2, camera, r)) nRects--;
}

// 札の下のはし（親の中の高さ）
const anchorOf = (t) => (typeof t.anchorY === 'number' ? t.anchorY : t.baseY - t.sprite.scale.y / 2);

// (x, y)（NDC の中心）・半分の幅 hw・高さ hh の札が、rects のどれかにかかれば、その番号。なければ -1
function hitAt(x, y, hw, hh) {
  for (let i = 0; i < nRects; i++) {
    const p = rects[i];
    if (Math.abs(p.cx - x) < p.hw + hw * (1 + PAD_X) && Math.abs(p.cy - y) < p.hh + hh * (1 + PAD_Y)) return i;
  }
  return -1;
}

// (x, y)・hw・hh の札が、rects にかかる広さの合計（NDC）。よける物（体力バー・冠・提灯）にかかるのは BLOCK_W 倍に数える
// （どうしても重なるなら、札どうしで重なるほうがよい）
const BLOCK_W = 8;
function overlapArea(x, y, hw, hh) {
  let sum = 0;
  for (let i = 0; i < nRects; i++) {
    const p = rects[i];
    const ox = Math.min(x + hw, p.cx + p.hw) - Math.max(x - hw, p.cx - p.hw);
    const oy = Math.min(y + hh, p.cy + p.hh) - Math.max(y - hh, p.cy - p.hh);
    if (ox > 0 && oy > 0) sum += ox * oy * (i < nBlocks ? BLOCK_W : 1);
  }
  return sum;
}

// views：{ tag, holder?, barBg?, mark?, dress?, isGeneral?, isStrategist? } か名札そのもの（createNameTag の戻り値）の並び。
// camera：いまのカメラ。smooth：0..1 で、前のフレームの置き場所から近づける割合（1 ですぐ）。
// opts.viewH：キャンバスの高さ（CSS 画素）。あれば札の大きさを画面の上で一定（opts.px、既定 TAG_PX）にする。なければ sprite.scale のまま。
// 名札の下のはしは tag.anchorY（親の中の高さ。なければ baseY − 高さ/2）
export function layoutTags(views, camera, smooth = 1, opts = {}) {
  if (!camera) return;
  camera.updateMatrixWorld();
  _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  _inv.copy(camera.matrixWorld).invert();
  const P5 = camera.projectionMatrix.elements[5], P0 = camera.projectionMatrix.elements[0];
  const viewH = opts.viewH > 0 ? opts.viewH : 0;
  const ndcH = viewH ? (2 * (opts.px ?? TAG_PX)) / viewH : 0; // 札の高さ（NDC）
  const gap = viewH ? (2 * GAP_PX) / viewH : 0;
  nEntries = 0;
  nRects = 0;
  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    if (!v) continue;
    const t = v.tag !== undefined ? v.tag : v.sprite ? v : null;
    if (v.holder && !v.holder.visible) continue;
    // よける物
    addSprite(v.barBg, camera);
    addSprite(v.mark, camera);
    const lans = v.dress ? v.dress.lanterns : null;
    if (lans) for (let k = 0; k < lans.length; k++) addLantern(lans[k], v.holder ?? null, camera);
    if (!t || !t.sprite) continue;
    const s = t.sprite;
    if (!s.parent || !s.visible) continue;
    const parent = s.parent;
    parent.updateWorldMatrix(true, false);
    _s.setFromMatrixScale(parent.matrixWorld);
    const ps = _s.y || 1;
    const e = newEntry();
    e.t = t; e.ps = ps;
    e.prio = v.isGeneral ? 0 : v.isStrategist ? 1 : 2;
    const aspect = t.aspect || s.scale.y / (s.scale.x || 1);
    // 札の下のはしのワールド位置
    e.at.set(0, anchorOf(t), 0).applyMatrix4(parent.matrixWorld);
    const depth = Math.max(0.01, -_c.copy(e.at).applyMatrix4(_inv).z);
    e.depth = depth;
    // 札の高さ（ワールドの m）。画面で一定の大きさ（限りつき）か、いまの大きさ
    const size = viewH ? Math.min(MAX_M, Math.max(MIN_M, (ndcH * depth) / P5)) : s.scale.y * ps;
    e.size = size;
    e.hh = (size * P5) / depth / 2;
    e.hw = (e.hh / aspect) * (P0 / P5); // NDC の横と縦は、画面の縦横の比だけちがう
    const ctr = _p.copy(e.at).project(camera);
    if (ctr.z > 1 || ctr.z < -1) { nEntries--; continue; }
    e.ax = ctr.x; e.ay = ctr.y;
    // ワールドで上（+Y）へ 1m・カメラの右へ 1m 動かすと、画面でどれだけ動くか
    _p.copy(e.at); _p.y += 1;
    _p.project(camera);
    e.perMy = Math.max(1e-6, _p.y - e.ay);
    e.drift = (_p.x - e.ax) / e.perMy; // まっすぐ上へ動かしたときの、画面の x のずれ（画面の y 1 あたり。遠近で横へ流れる）
    _p.copy(e.at).add(_right);
    e.perMx = Math.max(1e-6, _p.project(camera).x - e.ax);
    e.slot = t.slot | 0;
  }
  // 置く順：将・軍師 → 画面の上（奥）から。数が少ないので挿入ソート（作業用の配列を作らない）
  nBlocks = nRects;
  order.length = nEntries;
  for (let i = 0; i < nEntries; i++) {
    const e = entries[i];
    let j = i - 1;
    while (j >= 0 && (order[j].prio > e.prio || (order[j].prio === e.prio && order[j].ay < e.ay))) { order[j + 1] = order[j]; j--; }
    order[j + 1] = e;
  }
  for (let i = 0; i < nEntries; i++) {
    const e = order[i];
    // 候補：大きさ（ふつう・混んでいるとき）× 横のずらし。それぞれ、かかる物の上へすべらせて、MAX_ROWS 段までに空けば候補
    let best = -1, bx = 0, by = 0, bk = 1, bcost = Infinity;
    for (let kk = 0; kk < (viewH ? 2 : 1); kk++) {
      const k = kk === 0 ? 1 : CROWD;
      const hw = e.hw * k, hh = e.hh * k;
      const y0 = e.ay + gap + hh;
      const cap = y0 + (MAX_ROWS - 1) * 2 * hh * (1 + PAD_Y) + 1e-6; // いちばん上の段の中心
      for (let si = 0; si < SIDE.length; si++) {
        const side = SIDE[si] * 2 * hw;
        const slot = kk * SIDE.length + si;
        let y = y0, x = e.ax + side + e.drift * (y - e.ay);
        for (let guard = 0; guard < 40; guard++) {
          const hi = hitAt(x, y, hw, hh);
          if (hi < 0) break;
          y = rects[hi].cy + rects[hi].hh + hh * (1 + PAD_Y) + 1e-5;
          x = e.ax + side + e.drift * (y - e.ay);
          if (y > cap) break;
        }
        if (y > cap) continue;
        const cost = (y - y0) / (2 * hh) + Math.abs(SIDE[si]) * 2.2 + kk * 1.5 - (slot === e.slot ? 1.5 : 0); // 前と同じ置き場所を選びやすく（行ったり来たりしない）
        if (cost < bcost) { bcost = cost; best = slot; bx = x; by = y; bk = k; }
      }
    }
    if (best < 0) {
      // MAX_ROWS 段までに空きがない：縮めて、段の中でかかりがいちばん少ない所に置く（それより上へは積まない）
      bk = viewH ? CROWD : 1;
      const hw = e.hw * bk, hh = e.hh * bk;
      let least = Infinity;
      for (let si = 0; si < SIDE.length; si++) {
        for (let row = 0; row < MAX_ROWS; row++) {
          const y = e.ay + gap + hh + row * 2 * hh * (1 + PAD_Y);
          const x = e.ax + SIDE[si] * 2 * hw + e.drift * (y - e.ay);
          const o = overlapArea(x, y, hw, hh) + row * 1e-6 + Math.abs(SIDE[si]) * 1e-6;
          if (o < least) { least = o; bx = x; by = y; best = (viewH ? SIDE.length : 0) + si; }
        }
      }
    }
    e.x = bx; e.y = by; e.k = bk; e.slot = best;
    const r = newRect();
    r.cx = bx; r.cy = by; r.hw = e.hw * bk; r.hh = e.hh * bk;
  }
  for (let i = 0; i < nEntries; i++) {
    const e = entries[i];
    const t = e.t;
    const s = t.sprite;
    const moved = t.slot !== e.slot;
    t.slot = e.slot;
    // 画面の置き場所を、ワールドの高さ・横へ（遠近があるので、上へは2回なおす）→ 親の中の m へ
    const dy = e.y - e.ay;
    let w = dy / e.perMy;
    for (let k = 0; k < 2 && dy > 0; k++) {
      _p.copy(e.at); _p.y += w;
      const got = _p.project(camera).y - e.ay;
      if (got > 1e-6) w *= dy / got;
    }
    // 上へ動かすとカメラに近づくので、置いた所の遠さで大きさをなおす（画面の上の大きさを、置き場所を決めたときのままに）
    _p.copy(e.at); _p.y += w;
    const d2 = Math.max(0.01, -_p.applyMatrix4(_inv).z);
    const size = viewH ? e.size * e.k * (d2 / e.depth) : e.size;
    // 横：まっすぐ上の所からのずらし（遠近で 1m の動きが変わるのもなおす）
    const wx = ((e.x - e.ax - e.drift * dy) / e.perMx) * (d2 / e.depth);
    // 親の中の m：札の中心の、下のはし（anchorY）からの高さと、横のずらし
    const ty = w / e.ps, tx = wx / e.ps, ts = size / e.ps;
    // なめらかにするのは置き場所を変えたときだけ（変えた瞬間の見えていた所との差を、少しずつ 0 へ）。
    // 同じ置き場所のまま鬼が動くあいだは、すぐに追う（遅れると、となりの札と重なる）
    if (smooth >= 1 || t.size === 0) { t.ey = 0; t.ex = 0; t.es = 0; } else {
      if (moved) { t.ey = t.shift - ty; t.ex = t.shiftX - tx; t.es = t.size - ts; }
      const keep = 1 - smooth;
      t.ey *= keep; t.ex *= keep; t.es *= keep;
      if (Math.abs(t.ey) + Math.abs(t.ex) + Math.abs(t.es) < 1e-4) { t.ey = 0; t.ex = 0; t.es = 0; }
    }
    t.shift = ty + t.ey;
    t.shiftX = tx + t.ex;
    t.size = ts + t.es;
    if (viewH) s.scale.set(t.size / (t.aspect || 1), t.size, 1);
    s.position.set(_right.x * t.shiftX, anchorOf(t) + t.shift + _right.y * t.shiftX, _right.z * t.shiftX);
  }
}

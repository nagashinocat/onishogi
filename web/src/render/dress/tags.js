// 名札：板に名前を書いたスプライト（木・赤うるし・桜・金箔）と、画面の上で重ならないようにずらす layoutTags。
// 名前はキャンバスの fillText で書く（DOM には入れない）
import * as THREE from 'three';
import { canvasTex, popFont } from './common.js';

const TW = 256, TH = 100;
export const TAG_ASPECT = TH / TW;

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

// tagStyle：null＝木、'tag-urushi' | 'tag-sakura' | 'tag-gold'。大きさは横 1（m）。使う側で scale を変える
export function createNameTag(name, tagStyle = null) {
  const tex = canvasTex(TW, TH, (c, w, h) => drawTag(c, w, h, String(name ?? ''), styleOf(tagStyle)));
  const material = new THREE.SpriteMaterial({ map: tex, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1, TAG_ASPECT, 1);
  sprite.renderOrder = 20;
  return {
    sprite,
    baseY: 0, // 親（鬼の holder）の中での、ずらす前の高さ
    shift: 0, // layoutTags のずらし（上へ、m）
    dispose() {
      sprite.removeFromParent();
      tex.dispose();
      material.dispose();
    },
  };
}

// ---- 名札が画面の上で重ならないようにずらす ----
const _c = new THREE.Vector3(), _p = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3(), _s = new THREE.Vector3();
const scratch = [];

// views：{ tag, holder? } か名札そのもの（createNameTag の戻り値）の並び。camera：いまのカメラ。
// smooth：0..1 で、前のフレームのずらしから近づける割合（1 ですぐ）。
// 下（手前）の名札から順に置き、すでに置いた名札と画面の矩形が重なれば、その上へずらす（上にだけ：体力バーにはかからない）
export function layoutTags(views, camera, smooth = 1) {
  if (!camera) return;
  camera.updateMatrixWorld();
  _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  scratch.length = 0;
  for (const v of views) {
    const t = v && v.tag !== undefined ? v.tag : v;
    if (!t || !t.sprite) continue;
    const s = t.sprite;
    if (!s.parent || !s.visible || (v.holder && !v.holder.visible)) continue;
    const parent = s.parent;
    parent.updateWorldMatrix(true, false);
    _s.setFromMatrixScale(parent.matrixWorld);
    // ずらす前の位置（親の中の baseY）
    _c.set(s.position.x, t.baseY, s.position.z).applyMatrix4(parent.matrixWorld);
    const hw = (s.scale.x * _s.x) / 2, hh = (s.scale.y * _s.y) / 2;
    const ctr = _p.copy(_c).project(camera);
    const cx = ctr.x, cy = ctr.y;
    if (ctr.z > 1 || ctr.z < -1) continue;
    const r = _p.copy(_c).addScaledVector(_right, hw).project(camera).x - cx;
    const top = _p.copy(_c).addScaledVector(_up, hh).project(camera).y - cy;
    // 1m 上げると画面でどれだけ上がるか（親の大きさも入れる）
    const perM = _p.copy(_c).addScaledVector(_up, 1).project(camera).y - cy;
    scratch.push({ t, cx, cy, hw: Math.abs(r), hh: Math.abs(top), perM: Math.max(1e-6, Math.abs(perM)), scaleY: _s.y || 1, target: 0 });
  }
  // 画面の下（手前）から順に
  scratch.sort((a, b) => a.cy - b.cy);
  const placed = [];
  const PAD = 0.12; // 名札の高さに対するすき間
  for (const e of scratch) {
    let y = e.cy;
    for (let guard = 0; guard < 24; guard++) {
      let hit = null;
      for (const p of placed) {
        if (Math.abs(p.cx - e.cx) < p.hw + e.hw && Math.abs(p.y - y) < (p.hh + e.hh) * (1 + PAD)) { hit = p; break; }
      }
      if (!hit) break;
      y = hit.y + (hit.hh + e.hh) * (1 + PAD) + 1e-4;
    }
    placed.push({ cx: e.cx, y, hw: e.hw, hh: e.hh });
    // 画面のずらしを、親の中の高さ（m）へ
    e.target = (y - e.cy) / e.perM / e.scaleY;
  }
  for (const e of scratch) {
    const t = e.t;
    t.shift = smooth >= 1 ? e.target : t.shift + (e.target - t.shift) * smooth;
    if (Math.abs(t.shift - e.target) < 1e-4) t.shift = e.target;
    t.sprite.position.y = t.baseY + t.shift;
  }
}

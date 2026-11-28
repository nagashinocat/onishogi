// 開戦エフェクト：自軍で成立している陣形ボーナス・将ボーナス（見つけてあるものだけ）を、最初の2秒ほどで見せる。
// createOpeningFx(sc, container, viewTeam) -> { start(battle, items, posOf), update(dt), dispose() }
//   start  … 最初の刻みのあとに1回。items は game/openingBonuses.js の openingBonuses の結果。実際に出したもの（将ボーナスが先頭）を返す
//            posOf(id) -> { x, y, scale } その鬼のいまの位置（シミュレーションの座標、補間ずみ）
//   update … 毎フレーム、経った秒数（一時停止中は 0 を渡す → カードも輪も止まる）
// カード（画面の下から1枚ずつ）、鬼の足元の輪（ボーナスの色）、鬼どうしをつなぐ光の線、カードごとに短い音。
// シミュレーションは止めない。タップのじゃまをしない（pointer-events: none）。
import * as THREE from 'three';
import '../ui/openingFx.css';
import { el } from '../ui/dom.js';
import { cardEl } from '../ui/cards.js';
import { cardOf } from '../game/discovery.js';
import { bonusLinks, limitOpeningCards } from '../game/openingBonuses.js';
import { fromSim } from '../game/coords.js';
import { terrainAt } from '../../../src/sim/maps.js';
import { displayToWorld } from './sceneMath.js';
import { HIGH_HEIGHT } from './scene.js';
import { MODEL_SCALE } from './units.js';
import { sfx } from '../audio/sfx.js';

export const OPENING = Object.freeze({
  first: 0.15, // 1枚目が出るまで（秒）
  gap: 0.22, // カードの間隔（多いときは詰める）
  spanMax: 0.9, // 最後のカードが出るまでの上限
  hold: 1.95, // ここから消えはじめる（最後のカードが出てから最低 0.8 秒は見せる）
  fade: 0.3,
  maxCards: 6,
});

const LIFT = 0.07;
const easeOutBack = (p) => { const c = 1.9; const q = p - 1; return 1 + (c + 1) * q * q * q + c * q * q; };
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function lineTexture() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 32;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.38, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(0.62, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createOpeningFx(sc, container, viewTeam = 'red') {
  const group = new THREE.Group();
  sc.scene.add(group);
  const ringGeo = new THREE.RingGeometry(0.48, 0.74, 40).rotateX(-Math.PI / 2);
  const discGeo = new THREE.CircleGeometry(0.5, 32).rotateX(-Math.PI / 2);
  const lineGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); // 長さ = x、幅 = z
  const lineTex = lineTexture();
  const mats = [];
  const mat = (color, opts = {}) => {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, ...opts });
    mats.push(m);
    return m;
  };
  let box = null;
  let entries = [];
  let time = 0;
  let end = 0;
  let running = false;
  let posOf = () => null;
  let map = null;
  const tmp = new THREE.Vector3();
  const gA = new THREE.Vector3(), gB = new THREE.Vector3();

  function ground(p, out = gA) {
    const d = fromSim(viewTeam, p.x, p.y);
    const w = displayToWorld(d.x, d.y);
    const h = map && terrainAt(map, p.x, p.y).high ? HIGH_HEIGHT : 0;
    return out.set(w.x, h + LIFT, w.z);
  }

  function clear() {
    running = false;
    box?.remove();
    box = null;
    for (const e of entries) e.label?.remove();
    for (const c of group.children.slice()) group.remove(c);
    for (const m of mats) m.dispose();
    mats.length = 0;
    entries = [];
  }

  function start(battle, items, getPos) {
    clear();
    const list = limitOpeningCards(items, OPENING.maxCards);
    if (!list.length) return list;
    map = battle.map;
    posOf = getPos;
    time = 0;
    running = true;
    const gap = list.length > 1 ? Math.min(OPENING.gap, OPENING.spanMax / (list.length - 1)) : 0;
    end = Math.max(OPENING.hold, OPENING.first + gap * (list.length - 1) + 0.8) + OPENING.fade;
    const ringsOn = new Map(); // 1体に輪が重なるときは、外へずらす
    box = el('div', 'op-cards');
    container.append(box);
    list.forEach((item, i) => {
      const at = OPENING.first + gap * i;
      const color = new THREE.Color(item.color);
      const card = cardOf(item.kind, item.id);
      const node = el('div', `op-card op-${item.kind}`);
      node.style.setProperty('--glow', item.color);
      if (card) node.append(cardEl(card, { known: true, size: 's' }));
      else node.append(el('div', 'op-name', item.name));
      node.style.opacity = '0';
      box.append(node);
      const groups = item.groups.map((g) => {
        const rings = g.unitIds.map((id) => {
          const ring = new THREE.Mesh(ringGeo, mat(color));
          const disc = new THREE.Mesh(discGeo, mat(color, { blending: THREE.AdditiveBlending }));
          ring.renderOrder = 4; disc.renderOrder = 3;
          group.add(ring, disc);
          const nth = ringsOn.get(id) ?? 0;
          ringsOn.set(id, nth + 1);
          return { id, ring, disc, grow: 1 + 0.3 * nth };
        });
        const holder = g.holderId === null ? -1 : g.unitIds.indexOf(g.holderId);
        const lines = bonusLinks(g.unitIds.map((id) => posOf(id) ?? { x: 0, y: 0 }), holder).map(([a, b]) => {
          // 線は鬼に隠れないよう、いちばん上に描く
          const m = mat(color, { map: lineTex, depthTest: false });
          const core = new THREE.Mesh(lineGeo, mat(0xffffff, { map: lineTex, depthTest: false }));
          core.renderOrder = 7;
          group.add(core);
          const mesh = new THREE.Mesh(lineGeo, m);
          mesh.renderOrder = 6;
          group.add(mesh);
          return { a: g.unitIds[a], b: g.unitIds[b], mesh, core };
        });
        return { rings, lines };
      });
      // 将ボーナスは、将の頭上にも名前を出す
      let label = null;
      if (item.kind === 'generalBonus') {
        label = el('div', 'op-gname', item.name);
        label.style.setProperty('--glow', item.color);
        label.style.opacity = '0';
        container.append(label);
      }
      entries.push({ at, node, groups, label, generalId: item.groups[0]?.unitIds[0], labelRow: list.slice(0, i).filter((x) => x.kind === 'generalBonus').length, sounded: false, index: i });
    });
    update(0);
    return list;
  }

  // 将の頭の上（画面の座標）に名前を置く
  function placeLabel(e, age, out) {
    const u = posOf(e.generalId);
    if (!u) { e.label.style.opacity = '0'; return; }
    const w = ground(u);
    tmp.set(w.x, w.y + 1.9 * MODEL_SCALE * (u.scale ?? 1) + 0.35, w.z).project(sc.camera);
    const cr = sc.renderer.domElement.getBoundingClientRect();
    const br = container.getBoundingClientRect();
    const x = cr.left - br.left + (tmp.x + 1) / 2 * cr.width;
    const y = cr.top - br.top + (1 - tmp.y) / 2 * cr.height - e.labelRow * 26 - Math.min(1, age / 0.4) * 10;
    e.label.style.opacity = String(Math.min(clamp01(age / 0.15), out));
    e.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${0.6 + 0.4 * easeOutBack(clamp01(age / 0.3))})`;
  }

  function update(dt) {
    if (!running) return;
    time += dt;
    const out = clamp01((end - time) / OPENING.fade); // 1 → 0 で消える
    for (const e of entries) {
      const age = time - e.at;
      if (age < 0) continue;
      if (!e.sounded) { e.sounded = true; sfx.play('bonusCard', e.index + 1); }
      // カード：下からぽんっと出る
      const p = clamp01(age / 0.32);
      const k = easeOutBack(p);
      e.node.style.opacity = String(Math.min(clamp01(age / 0.12), out));
      e.node.style.transform = `translateY(${(1 - k) * 46 - (1 - out) * 16}px) scale(${0.55 + 0.45 * k})`;
      if (e.label) placeLabel(e, age, out);
      // 輪と線（鬼について動く）
      const ringK = clamp01(age / 0.28);
      const pulse = 1 + 0.08 * Math.sin((age) * 7);
      const s = (0.3 + 0.75 * easeOutBack(ringK)) * pulse;
      for (const g of e.groups) {
        for (const r of g.rings) {
          const u = posOf(r.id);
          if (!u) { r.ring.visible = r.disc.visible = false; continue; }
          const w = ground(u);
          const us = u.scale ?? 1;
          r.ring.position.copy(w); r.disc.position.copy(w);
          r.ring.scale.setScalar(s * us * r.grow); r.disc.scale.setScalar(s * us);
          r.ring.material.opacity = 0.95 * out * ringK;
          r.disc.material.opacity = 0.35 * out * ringK;
        }
        const lineK = clamp01((age - 0.08) / 0.3);
        for (const l of g.lines) {
          const pa = posOf(l.a), pb = posOf(l.b);
          if (!pa || !pb || lineK <= 0) { l.mesh.visible = l.core.visible = false; continue; }
          l.mesh.visible = l.core.visible = true;
          const a = ground(pa, gA), b = ground(pb, gB);
          const dx = b.x - a.x, dz = b.z - a.z;
          const len = Math.sqrt(dx * dx + dz * dz) * lineK;
          const ang = Math.atan2(dz, dx);
          l.mesh.position.set(a.x + Math.cos(ang) * len / 2, (a.y + b.y) / 2 + 0.01, a.z + Math.sin(ang) * len / 2);
          l.mesh.rotation.y = -ang;
          l.mesh.scale.set(Math.max(0.001, len), 1, 0.62);
          l.core.position.copy(l.mesh.position); l.core.position.y += 0.005;
          l.core.rotation.y = -ang;
          l.core.scale.set(Math.max(0.001, len), 1, 0.2);
          const glow = 0.8 + 0.2 * Math.sin(age * 9);
          l.mesh.material.opacity = glow * out;
          l.core.material.opacity = 0.9 * glow * out;
        }
      }
    }
    if (time >= end) clear();
  }

  function dispose() {
    clear();
    ringGeo.dispose(); discGeo.dispose(); lineGeo.dispose(); lineTex.dispose();
    sc.scene.remove(group);
  }

  return { start, update, dispose, get active() { return running; }, get time() { return running ? time : -1; } };
}

// 戦場の物（橋・門）の3D。両軍から見える（地形なので）。体力のバーも両軍に見せる。
// createMapObjects({ group, worldOf, rand, lacquer }) -> { sync(battle), hit(objectId), find(objectId), update(dt), dispose(), views }
//   worldOf(x, y, lift) … シミュレーションの座標 → ワールド（見ている側の向き）
//   sync … 刻みごとに battle.objects と合わせる。消えた橋・門（落ちた・壊れた）は、その場でくずれる動きを始める
//   hit  … 門・橋が叩かれたとき（ゆれる）
// 橋は落ちると板が川に落ちて沈み、消える（杭の根もとだけ残る）。門は扉が内側へ倒れて、こわれた扉が残る。
import * as THREE from 'three';
import { TEAM_COLORS } from './scene.js';
import { bridgeArch } from './terrainLayout.js';

export const MAP_OBJECT_KINDS = Object.freeze(['bridge', 'gate']);
const BAR = { w: 2.2, h: 0.24 };
const BRIDGE_FALL_SEC = 1.6;
const GATE_FALL_SEC = 0.7;

// 体力のバーを出すか：門はいつも、橋は削られてから
export function showHpBar(o) {
  if (!o || o.hp <= 0) return false;
  return o.kind === 'gate' || o.hp < o.maxHp;
}
export const hpFraction = (o) => Math.max(0, Math.min(1, o.maxHp ? o.hp / o.maxHp : 1));

function barTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 8;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createMapObjects({ group, worldOf, rand = Math.random, lacquer = false }) {
  const disposables = [];
  const keep = (o) => { disposables.push(o); return o; };
  const std = (color, extra = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra }));
  const mats = {
    wood: std(0xc98f55), woodDark: std(0x8f5f33), lacquer: std(0xe0503a), iron: std(0x3a3640, { roughness: 0.6 }),
    roof: std(0x3d4256), plaster: std(0xf4efe4), pile: std(0x5a4632),
  };
  const crest = { red: std(TEAM_COLORS.red), blue: std(TEAM_COLORS.blue) };
  const box = (w, h, d) => keep(new THREE.BoxGeometry(w, h, d));
  const barTex = keep(barTexture());
  const views = new Map(); // id → view

  function makeBar(color) {
    const bg = keep(new THREE.SpriteMaterial({ map: barTex, color: 0x2a2438, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false }));
    const fg = keep(new THREE.SpriteMaterial({ map: barTex, color, depthTest: false, depthWrite: false, toneMapped: false }));
    const back = new THREE.Sprite(bg);
    const fill = new THREE.Sprite(fg);
    back.scale.set(BAR.w + 0.1, BAR.h + 0.1, 1);
    fill.center.set(0, 0.5);
    fill.scale.set(BAR.w, BAR.h, 1);
    fill.position.x = -BAR.w / 2;
    back.renderOrder = fill.renderOrder = 25;
    const g = new THREE.Group();
    g.add(back, fill);
    return { group: g, fill };
  }

  function buildBridge(o) {
    const root = new THREE.Group();
    const c = worldOf(o.x, o.y, 0);
    root.position.set(c.x, 0, c.z);
    const parts = [];
    const len = o.halfT * 2;
    const n = Math.max(4, Math.round(len / 0.42));
    const plankG = box(o.halfW * 2, 0.09, (len / n) * 0.9);
    // 板：橋の y（シミュレーション）にそって並べる。ワールドの z は worldOf から
    for (let i = 0; i < n; i++) {
      const sy = o.y - o.halfT + (i + 0.5) * (len / n);
      const w = worldOf(o.x, sy, 0);
      const m = new THREE.Mesh(plankG, i % 2 ? mats.wood : mats.woodDark);
      m.position.set(w.x - c.x, bridgeArch(o, sy), w.z - c.z);
      m.castShadow = true;
      root.add(m);
      parts.push(m);
    }
    // 欄干：両わきの柱と手すり
    const postG = box(0.12, 0.5, 0.12);
    const railMat = lacquer ? mats.lacquer : mats.woodDark; // 城攻めは朱ぬりの欄干
    const posts = Math.max(3, Math.round(len / 1.2) + 1);
    for (const sx of [-1, 1]) {
      let prev = null;
      for (let i = 0; i < posts; i++) {
        const sy = o.y - o.halfT + (i * len) / (posts - 1);
        const w = worldOf(o.x + sx * (o.halfW - 0.06), sy, 0);
        const p = new THREE.Mesh(postG, railMat);
        p.position.set(w.x - c.x, bridgeArch(o, sy) + 0.27, w.z - c.z);
        root.add(p);
        parts.push(p);
        if (prev) {
          const a = prev.position, b = p.position;
          const dz = b.z - a.z, dy = b.y - a.y;
          const r = new THREE.Mesh(box(0.1, 0.08, Math.sqrt(dz * dz + dy * dy) + 0.1), railMat);
          r.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.22, (a.z + b.z) / 2);
          r.rotation.x = -Math.atan2(dy, dz);
          root.add(r);
          parts.push(r);
        }
        prev = p;
      }
    }
    // 杭（水の中）：くずれても残る
    const pileG = box(0.18, 0.5, 0.18);
    for (const sx of [-1, 1]) for (const sy of [-0.35, 0.35]) {
      const w = worldOf(o.x + sx * (o.halfW - 0.2), o.y + sy * o.halfT, 0);
      const p = new THREE.Mesh(pileG, mats.pile);
      p.position.set(w.x - c.x, -0.05, w.z - c.z);
      root.add(p);
    }
    const bar = makeBar(0xffb347);
    bar.group.position.set(0, 1.35, 0);
    root.add(bar.group);
    group.add(root);
    return { o, kind: 'bridge', root, parts, bar, shake: 0, state: 'up', age: 0 };
  }

  function buildGate(o) {
    const root = new THREE.Group();
    const c = worldOf(o.x, o.y, 0);
    root.position.set(c.x, 0, c.z);
    const W = o.halfW * 2;
    // 門は、持ち主の砦の側へ倒れる（内側）。ワールドで持ち主の砦がどちらか
    const inner = worldOf(o.x, o.y + (o.team === 'red' ? -1 : 1), 0);
    const inward = Math.sign(inner.z - c.z) || 1;
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(box(0.34, 2.3, 0.5), mats.woodDark);
      p.position.set(sx * (o.halfW + 0.05), 1.15, 0);
      p.castShadow = true;
      root.add(p);
    }
    const top = new THREE.Group();
    const lintel = new THREE.Mesh(box(W + 0.7, 0.24, 0.5), mats.woodDark);
    lintel.position.y = 2.2;
    const roof = new THREE.Mesh(box(W + 1.2, 0.22, 1.2), mats.roof);
    roof.position.y = 2.45;
    const ridge = new THREE.Mesh(box(W + 1.2, 0.12, 0.2), mats.iron);
    ridge.position.y = 2.6;
    top.add(lintel, roof, ridge);
    root.add(top);
    // 扉2枚：ちょうつがいは柱のところ。鉄の帯と、軍の色の紋
    const doors = [];
    const bandG = box(o.halfW - 0.08, 0.1, 0.2);
    const leafG = box(o.halfW - 0.06, 1.9, 0.18);
    const crestG = keep(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 16).rotateX(Math.PI / 2));
    for (const sx of [-1, 1]) {
      const hinge = new THREE.Group();
      hinge.position.set(sx * o.halfW, 0, 0);
      const leaf = new THREE.Group();
      leaf.position.x = -sx * o.halfW / 2;
      const body = new THREE.Mesh(leafG, mats.wood);
      body.position.y = 0.95;
      body.castShadow = true;
      leaf.add(body);
      for (const y of [0.35, 1.0, 1.65]) {
        const b = new THREE.Mesh(bandG, mats.iron);
        b.position.y = y;
        leaf.add(b);
      }
      for (const sz of [-1, 1]) {
        const cr = new THREE.Mesh(crestG, crest[o.team] ?? crest.red);
        cr.position.set(-sx * 0.15, 1.3, sz * 0.11);
        leaf.add(cr);
      }
      hinge.add(leaf);
      root.add(hinge);
      doors.push({ hinge, sx });
    }
    const bar = makeBar(TEAM_COLORS[o.team] ?? 0xffffff);
    bar.group.position.set(0, 3.05, 0);
    root.add(bar.group);
    group.add(root);
    return { o, kind: 'gate', root, doors, top, inward, bar, shake: 0, state: 'up', age: 0 };
  }

  function collapse(v) {
    if (v.state !== 'up') return;
    v.state = 'falling';
    v.age = 0;
    v.bar.group.visible = false;
    if (v.kind === 'bridge') {
      // 沈みながら消えるように、この橋だけマテリアルを複製して透かす
      const fade = new Map();
      v.falls = v.parts.map((m) => {
        if (!fade.has(m.material)) { const f = keep(m.material.clone()); f.transparent = true; fade.set(m.material, f); }
        m.material = fade.get(m.material);
        return { m, vy: 0.6 + rand() * 1.2, vx: (rand() - 0.5) * 1.2, rx: (rand() - 0.5) * 5, rz: (rand() - 0.5) * 5, delay: rand() * 0.25 };
      });
      v.fadeMats = [...fade.values()];
    }
  }

  function sync(battle) {
    const list = battle.objects ?? [];
    const alive = new Set();
    for (const o of list) {
      if (!MAP_OBJECT_KINDS.includes(o.kind)) continue;
      alive.add(o.id);
      let v = views.get(o.id);
      if (!v) { v = o.kind === 'bridge' ? buildBridge(o) : buildGate(o); views.set(o.id, v); }
      v.o = o;
      v.bar.group.visible = showHpBar(o);
      const f = hpFraction(o);
      v.bar.fill.scale.x = BAR.w * f;
      if (o.kind === 'gate') {
        // 削られるほど扉がゆがむ
        for (const d of v.doors) d.hinge.rotation.y = d.sx * (1 - f) * 0.22 * v.inward;
      }
    }
    for (const v of views.values()) if (!alive.has(v.o.id) && v.state === 'up') collapse(v);
  }

  function hit(id) {
    const v = views.get(id);
    if (v && v.state === 'up') v.shake = 0.25;
  }

  function update(dt) {
    for (const [id, v] of views) {
      if (v.shake > 0) {
        v.shake = Math.max(0, v.shake - dt);
        const k = v.shake * 0.4;
        v.root.position.x = (v.base ??= v.root.position.x) + Math.sin(v.shake * 90) * k;
      } else if (v.base !== undefined) v.root.position.x = v.base;
      if (v.state !== 'falling') continue;
      v.age += dt;
      if (v.kind === 'bridge') {
        const q = v.age / BRIDGE_FALL_SEC;
        for (const f of v.falls) {
          const t = Math.max(0, v.age - f.delay);
          f.m.position.y += (f.vy - 6 * t) * dt;
          f.m.position.x += f.vx * dt;
          f.m.rotation.x += f.rx * dt * (f.m.position.y > -0.1 ? 1 : 0.2);
          f.m.rotation.z += f.rz * dt * (f.m.position.y > -0.1 ? 1 : 0.2);
          if (f.m.position.y < -0.15) { f.vy *= 0.5; f.m.position.y = Math.max(-0.9, f.m.position.y); }
        }
        for (const m of v.fadeMats) m.opacity = Math.max(0, 1 - Math.max(0, q - 0.45) / 0.55);
        if (q >= 1) {
          for (const f of v.falls) f.m.visible = false;
          v.state = 'gone';
        }
      } else {
        const q = Math.min(1, v.age / GATE_FALL_SEC);
        const e = q * q; // だんだん速く倒れる
        for (const d of v.doors) {
          d.hinge.rotation.y = d.sx * (0.5 + 0.6 * e) * v.inward;
          d.hinge.rotation.x = v.inward * e * 1.45;
          d.hinge.position.y = -0.05 * e;
        }
        v.top.rotation.z = 0.12 * e;
        v.top.position.y = -0.5 * e;
        if (q >= 1) v.state = 'broken';
      }
      if (v.state === 'gone') { group.remove(v.root); views.delete(id); }
    }
  }

  function find(id) { return views.get(id)?.o ?? null; }

  function dispose() {
    for (const v of views.values()) group.remove(v.root);
    views.clear();
    for (const d of disposables) d.dispose();
  }

  return { sync, hit, find, update, dispose, views };
}

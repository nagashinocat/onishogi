// 小物：お面（狐・ひょっとこ）、花、角の飾り（紅白の輪・鈴・桜）、頭の飾り（大輪の花・リボン・笠）、金棒の梅の紋。
// 位置はモデルの座標（骨につけるときに骨の位置を引く）。材質は粘土のつや消し、金は少しつや
import * as THREE from 'three';
import { toon, goldMat } from './common.js';

// 花（桜・梅）。mat を渡すと花びらをその材質で（金の大輪）
export function flowerMesh(color = 0xffb7d0, center = 0xffe066, mat = null) {
  const g = new THREE.Group();
  const petal = new THREE.SphereGeometry(0.05, 12, 8);
  const m = mat ?? toon(color);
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

// ---- お面 ----
function foxMask(gold) {
  const g = new THREE.Group();
  const white = gold ? goldMat() : toon(0xfffaf0);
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
  const black = toon(0x222222);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), black);
    eye.scale.set(1, s > 0 ? 1 : 0.35, 0.5);
    eye.position.set(s * 0.075, 0.05, 0.088);
    g.add(eye);
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.035, 14), toon(0xff8a9a));
    cheek.position.set(s * 0.12, -0.03, 0.068);
    cheek.rotation.y = s * 0.7;
    g.add(cheek);
  }
  const brow = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 12, Math.PI), black);
  brow.position.set(-0.075, 0.11, 0.085);
  g.add(brow);
  return g;
}
// お面：頭の右横（+X）にななめ。髪に少しうめ、赤いひもが頭の後ろへ回る
export function sideMask(fit, look) {
  const m = look.kind === 'hyottoko' ? hyottokoMask() : foxMask(!!look.gold);
  const holder = new THREE.Group();
  holder.add(m);
  m.scale.setScalar(1.45);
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
  holder.position.set(fit.sideX - 0.2, 0.42, 0.26);
  holder.rotation.set(0.05, 0.95, -0.3);
  return holder;
}

// ---- 角の飾り ----
// 角 h の軸と、その高さでの太さ（角の頂点から測る）
function hornAxis(fit, k) {
  const h = fit.horns[k];
  const B0 = new THREE.Vector3(...h.base);
  const ctr = new THREE.Vector3();
  let nc = 0;
  for (const p of fit.hornPts[k]) { const v = new THREE.Vector3(...p); if (v.distanceTo(B0) < 0.4) { ctr.add(v); nc++; } }
  let ax = nc ? ctr.multiplyScalar(1 / nc).sub(B0) : new THREE.Vector3(...h.c).sub(B0);
  if (ax.lengthSq() < 1e-6) ax = new THREE.Vector3(0, 1, 0);
  ax.normalize();
  const radiusAt = (t0) => {
    const rs = [];
    for (const p of fit.hornPts[k]) {
      const v = new THREE.Vector3(...p).sub(B0);
      if (v.length() > 0.4) continue;
      const t = v.dot(ax);
      if (Math.abs(t - t0) < 0.03) rs.push(v.addScaledVector(ax, -t).length());
    }
    rs.sort((x, y) => x - y);
    return rs.length ? Math.min(0.15, rs[Math.floor(rs.length * 0.8)]) : 0.1;
  };
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax);
  return { B0, ax, q, radiusAt };
}
function ringsOn(g, fit, k, rings) {
  const { B0, ax, q, radiusAt } = hornAxis(fit, k);
  for (const [t, m] of rings) {
    const tube = 0.022;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radiusAt(t) * 0.96 + tube * 0.4, tube, 10, 32), m);
    ring.position.copy(B0).addScaledVector(ax, t);
    ring.quaternion.copy(q);
    g.add(ring);
  }
  return { B0, ax, radiusAt };
}
// kouhaku：紅・白・金の輪を両方の角に。bell：赤いひもの輪と金の鈴。sakura：角の根もとに桜
export function hornDeco(fit, look) {
  const g = new THREE.Group();
  const red = toon(0xd8384a), white = toon(0xf6f0e4);
  if (look.kind === 'bell') {
    const gm = goldMat();
    for (const k of [0, 1]) {
      const { B0, ax, radiusAt } = ringsOn(g, fit, k, [[0.03, red]]);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), gm);
      const out = k === 0 ? -1 : 1;
      bell.position.copy(B0).addScaledVector(ax, 0.03).add(new THREE.Vector3(out * (radiusAt(0.03) + 0.03), -0.06, 0.03));
      g.add(bell);
      const slit = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 4, 12), toon(0x5a3a10));
      slit.position.copy(bell.position).add(new THREE.Vector3(0, -0.02, 0.045));
      g.add(slit);
    }
  } else if (look.kind === 'sakura') {
    for (const k of [0, 1]) {
      const bb = new THREE.Vector3(...fit.horns[k].base);
      const s = flowerMesh();
      s.position.copy(bb).add(new THREE.Vector3(-0.02, 0.0, 0.1));
      s.rotation.set(-0.2, k ? 0.25 : -0.25, 0);
      s.scale.setScalar(1.6);
      g.add(s);
      const s2 = flowerMesh(0xffffff, 0xff8fb0);
      s2.position.copy(bb).add(new THREE.Vector3(k ? 0.12 : -0.12, -0.03, 0.1));
      s2.rotation.set(-0.2, k ? 0.7 : -0.7, 0);
      s2.scale.setScalar(1.1);
      g.add(s2);
    }
  } else {
    const gm = goldMat();
    for (const k of [0, 1]) ringsOn(g, fit, k, [[0.02, red], [0.065, white], [0.11, gm]]);
  }
  return g;
}

// ---- 頭の飾り（戦場で見える大きな物）。原点は頭のてっぺん、大きさはモデルの座標 ----
// 大輪の花：てっぺんに大きく。上と前のどちらからも見えるよう、上向きから少し前へ倒す
function bigFlower(look) {
  const g = new THREE.Group();
  const petalMat = look.gold ? goldMat() : toon(look.color);
  const inner = look.gold ? toon(0xfff1c0) : toon(0xffd0e0);
  const center = toon(look.gold ? 0xe8384f : 0xffd23f);
  const petal = new THREE.SphereGeometry(0.1, 14, 10);
  for (let ring = 0; ring < 2; ring++) {
    const n = ring ? 5 : 7, r = ring ? 0.08 : 0.15, m = ring ? inner : petalMat;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.4;
      const p = new THREE.Mesh(petal, m);
      p.position.set(Math.cos(a) * r, Math.sin(a) * r, ring * 0.03);
      p.rotation.z = a;
      p.scale.set(ring ? 0.75 : 1.05, ring ? 0.55 : 0.75, 0.32);
      g.add(p);
    }
  }
  const c = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), center);
  c.position.z = 0.06;
  c.scale.set(1, 1, 0.6);
  g.add(c);
  // 葉っぱ2枚
  const leaf = toon(0x5aa84a);
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(petal, leaf);
    l.position.set(s * 0.2, -0.12, -0.03);
    l.rotation.z = s * 0.6;
    l.scale.set(0.9, 0.45, 0.25);
    g.add(l);
  }
  g.rotation.x = -Math.PI / 2 + 0.55; // 上向きから前へ倒す
  g.position.y = 0.06;
  return { obj: g, height: 0.2 };
}
// リボン：2つの輪と結び目、垂れる2本
function ribbon(look) {
  const g = new THREE.Group();
  const m = toon(look.color, { side: THREE.DoubleSide });
  const dark = toon(new THREE.Color(look.color).multiplyScalar(0.75), { side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.045, 10, 24), m);
    loop.scale.set(1.25, 0.8, 0.55);
    loop.position.set(s * 0.13, 0.02, 0);
    loop.rotation.z = s * 0.25;
    g.add(loop);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.025), dark);
    tail.geometry.translate(0, -0.1, 0);
    tail.position.set(s * 0.03, -0.02, 0.02);
    tail.rotation.z = s * 0.45;
    g.add(tail);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), dark);
  knot.scale.set(1, 0.9, 0.7);
  g.add(knot);
  g.position.y = 0.1;
  g.rotation.x = -0.35;
  return { obj: g, height: 0.22 };
}
// 笠：ちょこんとのせた小さめの菅笠（髪の幅より小さく、提灯ざおに当たらない）＋赤いあごひもの輪
function kasa(look, fit) {
  const g = new THREE.Group();
  const straw = toon(look.color, { side: THREE.DoubleSide });
  const R = Math.min(0.42, (fit.hairMaxX - fit.hairMinX) * 0.42);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(R, R * 0.48, 32, 1, true), straw);
  cone.position.y = R * 0.24;
  g.add(cone);
  // 編み目の輪
  const weave = toon(new THREE.Color(look.color).multiplyScalar(0.72));
  for (const t of [0.35, 0.7]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(R * (1 - t) + 0.006, 0.008, 4, 32), weave);
    r.rotation.x = Math.PI / 2;
    r.position.y = R * 0.48 * t;
    g.add(r);
  }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), weave);
  knob.position.y = R * 0.48;
  g.add(knob);
  const band = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, 0.014, 6, 28), toon(0xd8384a));
  band.rotation.x = Math.PI / 2;
  band.position.y = R * 0.21;
  g.add(band);
  g.rotation.set(-0.12, 0, 0.1);
  g.position.y = -0.04;
  return { obj: g, height: R * 0.45 };
}
// 頭の飾り。戻り値の top はモデルの座標でいちばん上
export function topDeco(fit, look, side) {
  const made = look.kind === 'ribbon' ? ribbon(look) : look.kind === 'kasa' ? kasa(look, fit) : bigFlower(look);
  const holder = new THREE.Group();
  holder.add(made.obj);
  // 髪のてっぺん。リボン・花は提灯ざお（武器と反対の側）をよけて、武器の側へ少し寄せる
  const x = look.kind === 'kasa' ? 0 : 0.12 * side;
  holder.position.set(x, fit.hairTop - 0.06, fit.band.c[2]);
  return { obj: holder, top: fit.hairTop - 0.06 + made.height };
}

// 金棒のこぶに梅の紋（右腕の骨）。こぶの軸は rigConfig の腕の最後のカプセル。金棒でなければ手のあたりに1つ
export function plumStuds(cfg, role) {
  const g = new THREE.Group();
  const last = cfg.armR[role === 'ranged' ? 1 : cfg.armR.length - 1]; // 弓は上の弓幹（最後は矢）
  const [a, b, r, sc = [1, 1, 1]] = last;
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const list = role === 'melee' ? [[0.3, 0.02, 0xe8384f], [0.62, -0.02, 0xffffff], [0.9, 0.0, 0xe8384f]] : [[0.35, 0, 0xe8384f]];
  for (const [t, dx, color] of list) {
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

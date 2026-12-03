// 提灯（見本 v4）：紙の画像を巻いたふくらんだ胴、黒い口、吊り金具、ひも。腰提灯と背中の提灯ざお。
// 提灯は「つるす点」を原点にした子で、描くたびにモデルの下向きに向けなおす（dressup.js の update）
import * as THREE from 'three';
import { bake, canvasTex, fabricNoise, soften, toon, popFont } from './common.js';

const lumOf = (hex) => { const c = new THREE.Color(hex); return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; };

// 紙の画像：地の色 paper、紋（oni｜sakura）は前と後ろ（u=0, 0.5）に刷る。横の線は竹ひごの影。
// R・H は提灯の半径と高さ（紋が丸く見えるよう、画像の上で横をちぢめる）。glow は灯り（emissiveMap）用の明暗
export function lanternPaper(paper, crest, R, H, glow = false) {
  const W = 512, Hp = 256; // 戦場では10画素ほどなので小さめ（10体ぶんでも GPU を食わない）
  const body = soften(paper, 0.12);
  const white = soften('#fbf3e2', 0.04), red = soften('#d8283c', 0.12), ink = '#2a2026';
  const light = lumOf(paper) > 0.75; // 白い紙
  const band = light ? red : white;
  const mark = light ? red : white; // 桜の花びらの色
  const sx = (W / (2 * Math.PI * R * 0.9)) / (Hp / H); // 横の画素 / 縦の画素（1m あたり）
  return canvasTex(W, Hp, (c) => {
    fabricNoise(c, W, Hp, body);
    c.fillStyle = band;
    if (light) {
      c.fillRect(0, 0, W, Hp * 0.14); c.fillRect(0, Hp * 0.86, W, Hp * 0.14);
      c.fillStyle = white; c.fillRect(0, Hp * 0.15, W, Hp * 0.015); c.fillRect(0, Hp * 0.835, W, Hp * 0.015);
    } else {
      c.fillRect(0, Hp * 0.06, W, Hp * 0.05); c.fillRect(0, Hp * 0.89, W, Hp * 0.05);
    }
    const draw = (u) => {
      c.save(); c.translate(u * W, Hp * 0.5); c.scale(sx, 1);
      const r = Hp * 0.3;
      if (crest === 'oni') {
        c.fillStyle = white; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
        c.fillStyle = ink; c.font = popFont(r * 1.5); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('鬼', 0, r * 0.08);
      } else {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
          c.save(); c.rotate(a + Math.PI / 2); c.translate(0, -r * 0.52);
          c.fillStyle = mark; c.beginPath(); c.ellipse(0, 0, r * 0.34, r * 0.5, 0, 0, Math.PI * 2); c.fill();
          // 花びらの先の切れこみ
          c.fillStyle = body; c.beginPath(); c.moveTo(0, -r * 0.3); c.lineTo(-r * 0.1, -r * 0.55); c.lineTo(r * 0.1, -r * 0.55); c.fill();
          c.restore();
        }
        c.fillStyle = light ? white : red; c.beginPath(); c.arc(0, 0, r * 0.16, 0, Math.PI * 2); c.fill();
        c.fillStyle = light ? red : white;
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2 + Math.PI / 5; c.beginPath(); c.arc(Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24, r * 0.035, 0, Math.PI * 2); c.fill(); }
      }
      c.restore();
    };
    for (const u of [0, 0.5, 1]) draw(u);
    c.fillStyle = 'rgba(40,10,10,0.13)';
    for (let k = 1; k < 14; k++) c.fillRect(0, (k / 14) * Hp - 1, W, 2);
    if (glow) {
      // 中の灯り：まん中が明るく、口に近いほど暗い
      const gr = c.createLinearGradient(0, 0, 0, Hp);
      gr.addColorStop(0, '#000'); gr.addColorStop(0.3, '#999'); gr.addColorStop(0.55, '#fff'); gr.addColorStop(0.8, '#888'); gr.addColorStop(1, '#000');
      c.globalCompositeOperation = 'multiply'; c.fillStyle = gr; c.fillRect(0, 0, W, Hp); c.globalCompositeOperation = 'source-over';
    }
  });
}

// 提灯：原点がつるす点（ひもの上のはし）。体は -Y に下がる。動かない部品は材質ごとに1つの形にまとめる
export function lantern(paper, crest, R = 0.12, H = 0.3, cord = 0.08) {
  const g = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x2a2428, roughness: 0.85, metalness: 0 });
  const cm = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, cord, 6), black);
  cm.position.y = -cord / 2;
  g.add(cm);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 6, 14), black);
  hook.position.y = -cord - 0.012;
  g.add(hook);
  const rimH = Math.max(0.03, H * 0.1), rimR = R * 0.6;
  const top = -cord - 0.03;
  const rimTop = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.92, rimR, rimH, 24), black);
  rimTop.position.y = top - rimH / 2;
  g.add(rimTop);
  const lipGeo = new THREE.TorusGeometry(rimR, 0.008, 6, 24);
  const lip = new THREE.Mesh(lipGeo, black);
  lip.rotation.x = Math.PI / 2; lip.position.y = top - rimH;
  g.add(lip);
  // 紙の胴：ふくらんだ丸（竹ひごのでこぼこ入り）
  const bodyH = H - 2 * rimH;
  const y0 = top - rimH;
  const pts = [];
  const N = 56, RIBS = 14; // 竹ひご1本に4つ（戦場で10個描いても軽いように）
  for (let j = 0; j <= N; j++) {
    const v = j / N;
    const base = R * (0.58 + 0.42 * Math.pow(Math.sin(Math.PI * v), 0.7));
    const rib = 1 + 0.018 * Math.cos(2 * Math.PI * v * RIBS);
    pts.push(new THREE.Vector2(base * rib, y0 - bodyH + v * bodyH));
  }
  const gold = lumOf(paper) > 0.45 && new THREE.Color(paper).b < 0.2; // 金の紙は灯りを少し強く
  const paperMat = new THREE.MeshStandardMaterial({
    map: lanternPaper(paper, crest, R, bodyH), roughness: 0.95, metalness: 0,
    emissive: 0xffa050, emissiveMap: lanternPaper(paper, crest, R, bodyH, true), emissiveIntensity: gold ? 0.4 : 0.32,
  });
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 28), paperMat));
  const rimBot = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR * 0.92, rimH, 24), black);
  rimBot.position.y = y0 - bodyH - rimH / 2;
  g.add(rimBot);
  const lip2 = new THREE.Mesh(lipGeo, black);
  lip2.rotation.x = Math.PI / 2; lip2.position.y = y0 - bodyH;
  g.add(lip2);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), black);
  knob.position.y = y0 - bodyH - rimH - 0.012;
  g.add(knob);
  const out = bake(g);
  out.userData.length = cord + 0.03 + H + 0.03;
  return out;
}

// 部品の一覧：{ bone, obj（モデルの座標に置いた物）, hang?: { dir, amp, phase } }。hang は提灯（つるす点が原点）
// (a) 腰提灯：武器を持たない側の腰、少し後ろ。縄の帯に結んだ短いひもで下がる
export function hipLantern(tpl, fit, look) {
  const side = tpl.key.endsWith('balance') ? tpl.cfg.side : -tpl.cfg.side; // 剣と盾は盾が腰をかくすので、剣の側
  const R = 0.13, H = 0.32, cord = 0.09;
  const paper = look.crest === 'sakura' ? 0xf6efe4 : 0xd8342c;
  // 横の少し後ろで、帯から下の出っぱり（腰みの・矢筒）がいちばん少ないところ
  let a = side * 1.85, belt = null, best = Infinity;
  for (const aa of [1.5, 1.7, 1.85, 2.0, 2.2, 2.4].map((x) => x * side)) {
    const b = fit.beltAt(aa);
    if (!b) continue;
    const over = fit.reach(aa, b.p.y - cord - H, b.p.y - 0.05, 0.3) - b.r + Math.abs(aa) * 0.02;
    if (over < best) { best = over; a = aa; belt = b; }
  }
  if (!belt) {
    // 縄の帯が見つからない（代わりの形）：腰の高さで体の外側
    const r = fit.reach(a, -0.6, -0.3) || 0.4;
    belt = { p: new THREE.Vector3(Math.sin(a) * r, -0.45, fit.cz + Math.cos(a) * r), r, bone: 0 };
  }
  const lan = lantern(paper, look.crest, R, H, cord);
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
  const need = fit.reach(a, midY - 0.12, belt.p.y - 0.05, 0.35) + R * 0.95;
  const drop = cord + H * 0.6;
  const dx = Math.min(0.09, Math.max(0, need - belt.r));
  const dir = new THREE.Vector3(0, -drop, 0).addScaledVector(out, dx).normalize();
  lan.rotation.y = a * 0.55; // 紋がななめ前を向く
  const at = belt.p.clone().addScaledVector(out, 0.012);
  lan.position.copy(at);
  knot.position.copy(at);
  knot.lookAt(at.clone().add(out));
  const bone = belt.bone === 0 ? 'root' : 'spine';
  return [{ bone, obj: bake(knot), baked: true }, { bone, obj: lan, hang: { dir, amp: 0.07, phase: a * 3 } }];
}

// 背中の提灯ざおの提灯（半径・高さ・ひも）と、さおの先（つるす点）の髪のてっぺんからの高さ（モデルの座標）。
// 戦場の体力バーは、この高さより上にそろえる（units.js）
const POLE_LR = 0.17, POLE_LH = 0.42, POLE_LC = 0.07;
export const POLE_TIP_ABOVE_HAIR = 0.06 + POLE_LC + 0.03 + POLE_LH + 0.04;

// (b) 背中の提灯ざお：縄の帯の後ろに差した竹ざお。背中に沿って立ち、先は釣りざおのように頭の上へ曲がって提灯を下げる。
// 戻り値の top は提灯のつるす点の高さ（モデルの座標）
export function backPoleLantern(tpl, fit, look) {
  const side = -tpl.cfg.side; // 武器と反対へ少しずらす（お面は +X、頭の後ろで重ならない）
  const px = 0.1 * side;
  const belt = fit.beltAt(Math.PI) || { p: new THREE.Vector3(0, -0.5, fit.cz - 0.4), bone: 0 };
  const yb = belt.p.y - 0.04;
  const zb = (fit.backZ(px, yb) ?? belt.p.z) - 0.035;
  // 背中・髪に当たらない傾き（z は後ろが負）
  const yTop = fit.hairTop + 0.3;
  let slope = 0;
  for (let y = yb + 0.08; y < yTop; y += 0.04) {
    const bz = fit.backZ(px + (y - yb) * 0.05 * side, y, 0.07, 0.03);
    if (bz === null) continue;
    slope = Math.min(slope, (bz - 0.045 - zb) / (y - yb));
  }
  const B = new THREE.Vector3(px, yb - 0.1, zb - slope * 0.1);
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
  const ringQ = pole.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
  for (let t = 0.16; t < 1; t += 0.2) {
    const n = new THREE.Mesh(new THREE.TorusGeometry(0.026 - t * 0.004, 0.007, 6, 14), node);
    n.position.copy(B).addScaledVector(axis, t);
    n.quaternion.copy(ringQ);
    g.add(n);
  }
  // 先：頭の上へ前に曲がる細い竹。提灯は頭の後ろ上にくる
  const LR = POLE_LR, LH = POLE_LH, LC = POLE_LC;
  const tipEnd = new THREE.Vector3(T.x + 0.12 * side, fit.hairTop + POLE_TIP_ABOVE_HAIR, Math.max(T.z + 0.05, -0.12));
  const tipCurve = new THREE.QuadraticBezierCurve3(T.clone(), T.clone().addScaledVector(axis.clone().normalize(), Math.max(0.08, tipEnd.y - T.y + 0.06)), tipEnd);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(tipCurve, 16, 0.016, 8), bamboo));
  const tip = tipCurve.getPoint(1);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), node); cap.position.copy(tip); g.add(cap);
  // 縛り：帯のところと背中のまん中に縄を巻いて、背中を横切るたすきのひもでとめる
  const ropeMat = toon(0xd9c6a0);
  const tieAt = (t) => {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.011, 6, 14), ropeMat);
    r.position.copy(B).addScaledVector(axis, t);
    r.quaternion.copy(ringQ);
    g.add(r);
    return r.position.clone();
  };
  tieAt(0.1);
  const tieY = -0.22;
  const tp = tieAt((tieY - B.y) / axis.y);
  const pts = [];
  for (let x = -0.3; x <= 0.301; x += 0.03) {
    const y = tieY + (x - tp.x) * -0.35 * side;
    const z = fit.backZ(x, y, 0.04, 0.04);
    if (z === null) continue;
    let zz = z - 0.012;
    if (Math.abs(x - tp.x) < 0.06) zz = Math.min(zz, tp.z - 0.04); // さおの後ろを回る
    pts.push(new THREE.Vector3(x, y, zz));
  }
  if (pts.length > 2) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 6), ropeMat));
  const lan = lantern(look.paper, look.crest, LR, LH, LC);
  lan.position.copy(tip);
  return { parts: [{ bone: 'spine', obj: bake(g), baked: true }, { bone: 'spine', obj: lan, hang: { dir: new THREE.Vector3(0, -1, 0), amp: 0.05, phase: side, size: { r: LR, len: lan.userData.length } } }], top: tip.y };
}

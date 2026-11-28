// 計画7の地形の3D：深い川・堀、浅瀬、坂、茂み、城壁、ちょうちん。見た目だけ（シミュレーションには関わらない）。
// scene.js が地形の長方形ごとに addZone を呼び、最後に addLanterns を呼ぶ。形・マテリアル・画像は ctx.geo / ctx.toon / ctx.track で
// 登録して、scene の dispose でまとめて捨てる。InstancedMesh は ctx.instanced に入れる。
// 橋と門は戦いの中で壊れるので、ここではなく mapObjects.js（エフェクト側）で描く。
import * as THREE from 'three';
import { displayToWorld, zoneToDisplay } from './sceneMath.js';
import { toSim, fromSim } from '../game/coords.js';
import { TERRAIN_HEIGHTS, groundHeight } from './terrainLayout.js';
import { addSway } from './atmosphere.js';

const H = TERRAIN_HEIGHTS;

export const TERRAIN_COLORS = Object.freeze({
  deep: 0x2f7fd6, deepCore: 0x1f5fb0, shallow: 0x8fe0ff, pebble: 0xd8d2c4, bank: 0x7fae6a,
  slopeTop: 0xe8cf98, slopeSide: 0xb98a56,
  stone: 0x9aa0b4, stoneDark: 0x7d8398, plaster: 0xf7f3ea, roof: 0x3d4256,
  moatStone: 0xa9a3b4,
  lantern: 0xff8a3c, lanternCap: 0x2a2430, lanternGlow: 0xffc070,
});

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 箱の UV を引きのばして、石の模様が大きさによらず同じ大きさに見えるようにする
function scaleUv(g, su, sv) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

// 高さ h(x, z)（ワールド）の上面と、y=0 までの側面をもつ形。上面は材質 0、側面は材質 1
function heightBlock(cx, cz, w, d, segX, segZ, h) {
  const pos = [], idx = [];
  const groups = [];
  const vert = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };
  const top = [];
  for (let j = 0; j <= segZ; j++) {
    for (let i = 0; i <= segX; i++) {
      const x = cx - w / 2 + (w * i) / segX, z = cz - d / 2 + (d * j) / segZ;
      top.push(vert(x, h(x, z), z));
    }
  }
  const at = (i, j) => top[j * (segX + 1) + i];
  for (let j = 0; j < segZ; j++) for (let i = 0; i < segX; i++) idx.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1));
  groups.push([0, idx.length, 0]);
  const sideStart = idx.length;
  // 側面：4辺
  const edge = (list) => {
    for (let k = 0; k < list.length - 1; k++) {
      const a = list[k], b = list[k + 1];
      const pa = pos.slice(a * 3, a * 3 + 3), pb = pos.slice(b * 3, b * 3 + 3);
      const a0 = vert(pa[0], 0, pa[2]), b0 = vert(pb[0], 0, pb[2]);
      const a1 = vert(...pa), b1 = vert(...pb);
      idx.push(a1, a0, b1, b1, a0, b0, a1, b1, a0, b1, b0, a0); // 両面
    }
  };
  edge([...Array(segX + 1).keys()].map((i) => at(i, 0)));
  edge([...Array(segX + 1).keys()].map((i) => at(i, segZ)));
  edge([...Array(segZ + 1).keys()].map((j) => at(0, j)));
  edge([...Array(segZ + 1).keys()].map((j) => at(segX, j)));
  groups.push([sideStart, idx.length - sideStart, 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  for (const [s, c, m] of groups) g.addGroup(s, c, m);
  g.computeVertexNormals();
  return g;
}

// ctx: { root, map, viewTeam, look, C, toon, geo, track, blob, rnd, instanced, swayUniforms, waterRects }
export function createTerrainBuilder(ctx) {
  const { root, map, viewTeam, look, toon, geo, track, rnd } = ctx;
  const C = { ...TERRAIN_COLORS, ...(look.terrain ?? {}) };
  const castle = map.zones.some((z) => z.type === 'castleWall');
  const bushSpots = [];
  const wallRects = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();

  // ワールドの点 → シミュレーションの座標
  const worldToSim = (wx, wz) => toSim(viewTeam, wx + 10, 20 - wz);

  let stoneTex = null;
  function stonePattern() {
    if (stoneTex) return stoneTex;
    stoneTex = track(canvasTexture(64, 32, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 32);
      g.strokeStyle = 'rgba(70,74,96,0.45)'; g.lineWidth = 2;
      for (let r = 0; r < 4; r++) {
        const y = r * 8;
        g.beginPath(); g.moveTo(0, y); g.lineTo(64, y); g.stroke();
        for (let k = 0; k < 4; k++) {
          const x = (k * 16 + (r % 2) * 8) % 64;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 8); g.stroke();
        }
      }
    }));
    stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
    return stoneTex;
  }

  function water(zone, cx, cz, w, d) {
    const deep = zone.type === 'deep';
    const mat = toon(deep ? C.deep : C.shallow, { transparent: true, opacity: deep ? 0.95 : 0.7, depthWrite: false });
    const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2)), mat);
    m.position.set(cx, 0.03, cz);
    m.renderOrder = 2;
    root.add(m);
    ctx.waterRects.push({ cx, cz, w, d, deep });
    if (deep) {
      // まん中を濃くして深さを出す
      const core = new THREE.Mesh(geo(new THREE.PlaneGeometry(Math.max(0.2, w - 1.0), Math.max(0.2, d * 0.5)).rotateX(-Math.PI / 2)), toon(C.deepCore, { transparent: true, opacity: 0.8, depthWrite: false }));
      core.position.set(cx, 0.035, cz);
      core.renderOrder = 2;
      root.add(core);
      // 岸：堀は石垣のふち、川は草の土手（岸に沿った細い帯）
      const bankMat = castle ? toon(C.moatStone, { map: stonePattern() }) : toon(C.bank);
      const lip = 0.24;
      for (const sz of [-1, 1]) {
        const b = new THREE.Mesh(geo(scaleUv(new THREE.BoxGeometry(w, 0.14, lip), w / 1.6, 0.5)), bankMat);
        b.position.set(cx, 0.07, cz + sz * (d / 2 - lip / 2));
        root.add(b);
      }
      for (const sx of [-1, 1]) {
        const b = new THREE.Mesh(geo(new THREE.BoxGeometry(lip, 0.14, d)), bankMat);
        b.position.set(cx + sx * (w / 2 - lip / 2), 0.07, cz);
        // 戦場の端（x=0 / x=20）の岸は描かない
        if (Math.abs(cx + sx * w / 2) < 9.9) root.add(b);
      }
    } else {
      // 浅瀬：水の下の小石と、渡れる飛び石
      const n = Math.round(w * d * 1.6);
      const pebble = geo(new THREE.SphereGeometry(1, 6, 4).scale(1, 0.4, 1));
      const inst = new THREE.InstancedMesh(pebble, toon(0xffffff), n);
      for (let i = 0; i < n; i++) {
        const k = 0.08 + rnd() * 0.14;
        m4.compose(p.set(cx + (rnd() - 0.5) * (w - 0.3), 0.0, cz + (rnd() - 0.5) * (d - 0.3)), q.identity(), s.set(k * 1.3, k, k));
        inst.setMatrixAt(i, m4);
        inst.setColorAt(i, col.set(i % 3 ? C.pebble : 0xb7c4c8));
      }
      inst.renderOrder = 1;
      ctx.instanced.push(inst);
      root.add(inst);
      // 白いふち（さざ波）
      const edgeMat = toon(0xf0fbff, { transparent: true, opacity: 0.85, depthWrite: false });
      for (const sz of [-1, 1]) {
        const e = new THREE.Mesh(geo(new THREE.PlaneGeometry(w, 0.18).rotateX(-Math.PI / 2)), edgeMat);
        e.position.set(cx, 0.045, cz + sz * d / 2);
        e.renderOrder = 3;
        root.add(e);
      }
    }
  }

  function slope(cx, cz, w, d) {
    const segs = 8;
    const h = (x, z) => {
      const sp = worldToSim(Math.min(cx + w / 2 - 1e-4, Math.max(cx - w / 2 + 1e-4, x)), Math.min(cz + d / 2 - 1e-4, Math.max(cz - d / 2 + 1e-4, z)));
      return Math.max(0.02, groundHeight(map, sp.x, sp.y));
    };
    const g = geo(heightBlock(cx, cz, w, d, segs, segs, h));
    const mesh = new THREE.Mesh(g, [toon(C.slopeTop), toon(C.slopeSide)]);
    mesh.receiveShadow = true;
    root.add(mesh);
    // 段：坂の向きに直角な白い線（上り口とわかるように）
    const stepMat = toon(0xfff3d0);
    const rampAlongZ = Math.abs(h(cx, cz - d / 2 + 0.01) - h(cx, cz + d / 2 - 0.01)) > Math.abs(h(cx - w / 2 + 0.01, cz) - h(cx + w / 2 - 0.01, cz));
    for (let k = 1; k <= 3; k++) {
      const t = k / 4;
      const x = rampAlongZ ? cx : cx - w / 2 + w * t;
      const z = rampAlongZ ? cz - d / 2 + d * t : cz;
      const len = rampAlongZ ? w - 0.4 : d - 0.4;
      const e = new THREE.Mesh(geo(new THREE.PlaneGeometry(rampAlongZ ? len : 0.1, rampAlongZ ? 0.1 : len).rotateX(-Math.PI / 2)), stepMat);
      e.position.set(x, h(x, z) + 0.03, z);
      root.add(e);
    }
  }

  function bush(cx, cz, w, d) {
    const n = Math.max(4, Math.round(w * d * 1.4));
    for (let i = 0; i < n; i++) {
      const x = cx + (rnd() - 0.5) * (w - 0.5), z = cz + (rnd() - 0.5) * (d - 0.5);
      bushSpots.push({ x, z, k: 0.42 + rnd() * 0.25, hue: rnd() });
    }
    ctx.blob(root, cx, cz, w + 0.6, d + 0.6);
  }

  function castleWall(cx, cz, w, d) {
    wallRects.push({ cx, cz, w, d });
    const base = 1.05, plaster = 0.42;
    const stone = new THREE.Mesh(geo(scaleUv(new THREE.BoxGeometry(w, base, d), w / 1.6, base / 0.5)), toon(C.stone, { map: stonePattern() }));
    stone.position.set(cx, base / 2, cz);
    stone.castShadow = true;
    root.add(stone);
    const wall = new THREE.Mesh(geo(new THREE.BoxGeometry(w - 0.08, plaster, d * 0.55)), toon(C.plaster));
    wall.position.set(cx, base + plaster / 2, cz);
    root.add(wall);
    const roof = new THREE.Mesh(geo(new THREE.BoxGeometry(w + 0.06, 0.16, d * 0.9)), toon(C.roof));
    roof.position.set(cx, H.castleWall - 0.08, cz);
    root.add(roof);
    const ridge = new THREE.Mesh(geo(new THREE.BoxGeometry(w + 0.06, 0.08, 0.14)), toon(0x2a2e3e));
    ridge.position.set(cx, H.castleWall + 0.02, cz);
    root.add(ridge);
    ctx.blob(root, cx, cz, w + 0.8, d + 1.2);
  }

  function addZone(zone) {
    const z = zoneToDisplay(viewTeam, zone);
    const a = displayToWorld(z.x0, z.y1);
    const b = displayToWorld(z.x1, z.y0);
    const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, w = b.x - a.x, d = b.z - a.z;
    switch (zone.type) {
      case 'deep': case 'shallow': water(zone, cx, cz, w, d); return true;
      case 'slope': slope(cx, cz, w, d); return true;
      case 'bush': bush(cx, cz, w, d); return true;
      case 'castleWall': castleWall(cx, cz, w, d); return true;
      default: return false;
    }
  }

  const updaters = [];
  function finish() {
    // 茂み：丸い葉のかたまり（1回の描画）。少し揺れて、自軍の鬼のまわりはすかす（敵が隠れるかはシミュレーションが決める）
    if (bushSpots.length) {
      const g = geo(new THREE.IcosahedronGeometry(1, 1).translate(0, 0.55, 0));
      const mat = toon(0xffffff);
      mat.transparent = true; mat.opacity = 0.95; mat.depthWrite = false;
      addSway(mat, ctx.swayUniforms, look.sway * 0.3, 1.5, { reveal: true });
      const inst = new THREE.InstancedMesh(g, mat, bushSpots.length);
      const base = look.bushHue ?? look.leafHue ?? [0.3, 0.05];
      bushSpots.forEach((b, i) => {
        m4.compose(p.set(b.x, 0, b.z), q.setFromAxisAngle(s.set(0, 1, 0), b.hue * 6), s.set(b.k * 1.25, b.k * 1.1, b.k * 1.25));
        inst.setMatrixAt(i, m4);
        inst.setColorAt(i, col.setHSL(base[0] + b.hue * base[1], 0.6, 0.38 + b.hue * 0.1));
      });
      inst.renderOrder = 4;
      inst.castShadow = true;
      ctx.instanced.push(inst);
      root.add(inst);
    }
    if (look.lanterns) addLanterns();
  }

  // ちょうちん：城壁の外側の軒下と、戦場の両脇の柱。本体は2回、光は1回の描画。実際の光源は使わない（軽く）
  function addLanterns() {
    const spots = [];
    for (const r of wallRects) {
      const n = Math.max(1, Math.floor(r.w / 3));
      // 外側（戦場のまん中の側）の面
      const outward = r.cz < 0 ? 1 : -1;
      for (let i = 0; i < n; i++) spots.push({ x: r.cx - r.w / 2 + (i + 0.5) * (r.w / n), y: H.castleWall - 0.42, z: r.cz + outward * (r.d / 2 + 0.18) });
    }
    for (const sy of [10, 20, 30]) for (const sx of [-0.7, 20.7]) {
      const d = fromSim(viewTeam, sx, sy);
      const w = displayToWorld(d.x, d.y);
      spots.push({ x: w.x, y: 1.55, z: w.z, pole: true });
    }
    const bodyG = geo(new THREE.SphereGeometry(1, 12, 8).scale(0.2, 0.27, 0.2));
    const capG = geo(new THREE.CylinderGeometry(0.12, 0.12, 0.07, 10));
    const poleG = geo(new THREE.CylinderGeometry(0.045, 0.06, 1.85, 6).translate(0, 0.92, 0));
    const bodyMat = track(new THREE.MeshBasicMaterial({ color: C.lantern, toneMapped: false }));
    const bodies = new THREE.InstancedMesh(bodyG, bodyMat, spots.length);
    const caps = new THREE.InstancedMesh(capG, toon(C.lanternCap), spots.length * 2);
    const poles = spots.filter((o) => o.pole);
    const poleMesh = new THREE.InstancedMesh(poleG, toon(0x4a3a2e), Math.max(1, poles.length));
    spots.forEach((o, i) => {
      m4.compose(p.set(o.x, o.y, o.z), q.identity(), s.set(1, 1, 1)); bodies.setMatrixAt(i, m4);
      m4.compose(p.set(o.x, o.y + 0.27, o.z), q, s); caps.setMatrixAt(i * 2, m4);
      m4.compose(p.set(o.x, o.y - 0.27, o.z), q, s); caps.setMatrixAt(i * 2 + 1, m4);
    });
    poles.forEach((o, i) => { m4.compose(p.set(o.x, 0, o.z), q.identity(), s.set(1, 1, 1)); poleMesh.setMatrixAt(i, m4); });
    poleMesh.count = poles.length;
    for (const m of [bodies, caps, poleMesh]) { ctx.instanced.push(m); root.add(m); }
    // 光：やわらかい丸を加算で重ねる（ちょうちんのまわりと、下の地面）
    const soft = track(canvasTexture(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    }));
    const glowG = track(new THREE.BufferGeometry());
    glowG.setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap((o) => [o.x, o.y, o.z]), 3));
    const glowMat = track(new THREE.PointsMaterial({ color: C.lanternGlow, map: soft, size: 1.7, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const glow = new THREE.Points(glowG, glowMat);
    glow.renderOrder = 7;
    root.add(glow);
    const poolG = geo(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2));
    const poolMat = track(new THREE.MeshBasicMaterial({ color: C.lanternGlow, map: soft, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const pools = new THREE.InstancedMesh(poolG, poolMat, spots.length);
    spots.forEach((o, i) => { m4.compose(p.set(o.x, 0.05, o.z + (o.pole ? 0 : (o.z > 0 ? 0.6 : -0.6))), q.identity(), s.set(1.5, 1, 1.5)); pools.setMatrixAt(i, m4); });
    pools.renderOrder = 2;
    ctx.instanced.push(pools);
    root.add(pools);
    updaters.push((t) => {
      const f = 0.85 + 0.08 * Math.sin(t * 7.3) + 0.05 * Math.sin(t * 12.1 + 1.3);
      glowMat.opacity = f;
      poolMat.opacity = 0.32 * f;
    });
    ctx.lanternCount = spots.length;
  }

  return { addZone, finish, update: (t) => { for (const u of updaters) u(t); } };
}

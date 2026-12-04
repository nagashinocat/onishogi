// 戦場の3D場面：地形・砦・カメラ・地面ピック。
// 表示の座標は「自分の砦が下」。青の視点では地形と砦を 180° 回して並べる（座標変換は game/coords.js）。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MAPS, FORTS, FORT_RADIUS } from '../../../src/sim/maps.js';
import { displayToWorld, zoneToDisplay, fitCamera, rayToDisplay, FIELD_CORNERS, FIELD } from './sceneMath.js';
import { TERRAIN_HEIGHTS, pickHeight } from './terrainLayout.js';
import { createTerrainBuilder } from './terrainMeshes.js';
import { toSim } from '../game/coords.js';
import { MAP_LOOKS, createAtmosphere, addSway, createSharedUniforms, REVEAL_MAX } from './atmosphere.js';

const FOREST_LEAF_OPACITY = 0.55;

export const TEAM_COLORS = Object.freeze({ red: 0xff6b6b, blue: 0x5a9bff });

const COLORS = {
  sky: 0xbfe6ff,
  outer: 0x7fd6b4,
  ground: 0xa8f08a,
  groundAlt: 0x96e578,
  rock: 0xb8b3c4,
  rockTop: 0xcfcbd8,
  high: 0xa8794a,
  highTop: 0xd2f5a0,
  highEdge: 0xfff8d0,
  trunk: 0x9c6b4a,
  wood: 0xd9a066,
  woodDark: 0xb97d49,
  dirt: 0xe8d4a8,
};

const WALL_HEIGHT = TERRAIN_HEIGHTS.wall;
export const HIGH_HEIGHT = TERRAIN_HEIGHTS.high;

// 絵が毎回同じになるよう、自前の簡単な乱数を使う
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function toonGradient() {
  const data = new Uint8Array([120, 120, 120, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(60,70,50,0.38)');
  grad.addColorStop(1, 'rgba(60,70,50,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function groundTexture(colA, colB) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  const hexA = '#' + colA.toString(16).padStart(6, '0');
  const hexB = '#' + colB.toString(16).padStart(6, '0');
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? hexA : hexB;
    g.fillRect(0, i * 16, 64, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

// pitch：見下ろし角を探す範囲 [最小, 最大]（度）。戦闘画面は sceneMath.js の BATTLE_PITCH
// frame：() => { top, bottom }（画面の高さに対する、上下の帯の割合）。戦闘画面は帯の実際の高さを測って渡す。なければ sceneMath の FRAME
export function createScene(canvas, { mapId, viewTeam = 'red', pitch = undefined, frame = null }) {
  const map = MAPS[mapId];
  if (!map) throw new Error(`unknown map: ${mapId}`);
  // 戦場ごとの見た目（空・光・地面の色）。地形のしくみは変えない
  const look = MAP_LOOKS[mapId] || MAP_LOOKS.heigen;
  const C = { ...COLORS, ground: look.ground.a, groundAlt: look.ground.b, outer: look.ground.outer, dirt: look.ground.dirt };
  for (const k of ['rock', 'rockTop', 'high', 'highTop']) if (look[k] != null) C[k] = look[k];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.sky);
  
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const camera = new THREE.PerspectiveCamera(38, 390 / 844, 0.5, 220);

  scene.add(new THREE.HemisphereLight(look.hemi.sky, look.hemi.ground, look.hemi.intensity));
  const sun = new THREE.DirectionalLight(look.sun.color, look.sun.intensity);
  sun.position.set(...look.sun.pos);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 80 });
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const gradientMap = toonGradient();
  const shadowTex = shadowTexture();
  const disposables = [gradientMap, shadowTex];
  const toon = (color, extra = {}) => {
    const m = new THREE.MeshToonMaterial({ color, gradientMap, ...extra });
    disposables.push(m);
    return m;
  };
  const geo = (g) => { disposables.push(g); return g; };

  // やわらかい丸い影（物の下に敷く）
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  disposables.push(shadowMat);
  const shadowGeo = geo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const instanced = []; // dispose 用
  const blobs = []; // 丸い影はあとで1つの InstancedMesh にまとめる（描画回数を減らす）
  function blob(parent, wx, wz, sx, sz) {
    const o = parent.position; // parent は root か砦グループ(ワールド位置つき)
    blobs.push({ x: wx + o.x, z: wz + o.z, sx, sz });
  }

  const root = new THREE.Group();
  scene.add(root);

  // 地面（まわりの地面は奥で切れて、その先は遠景と空）
  const OUTER_FAR = -23.5, OUTER_NEAR = 70;
  const outer = new THREE.Mesh(geo(new THREE.PlaneGeometry(160, OUTER_NEAR - OUTER_FAR).rotateX(-Math.PI / 2)), toon(C.outer));
  outer.position.set(0, -0.02, (OUTER_NEAR + OUTER_FAR) / 2);
  root.add(outer);
  const gTex = groundTexture(C.ground, C.groundAlt);
  disposables.push(gTex);
  const ground = new THREE.Mesh(
    geo(new RoundedBoxGeometry(FIELD.width, 0.4, FIELD.length, 3, 0.15)),
    [toon(C.dirt), toon(C.dirt), toon(0xffffff, { map: gTex }), toon(C.dirt), toon(C.dirt), toon(C.dirt)],
  );
  ground.position.y = -0.2;
  ground.receiveShadow = true;
  root.add(ground);

  const rockMat = toon(C.rock);
  const rockTopMat = toon(C.rockTop);
  const rnd = lcg(0x0a1c3 + mapId.length);

  // 地形
  const forestRects = [];
  const riverRects = [];
  const swayUniforms = createSharedUniforms(); // 揺れの時刻と、葉をすかす自軍の位置（atmosphere と共有）
  const terrain = createTerrainBuilder({
    root, map, viewTeam, look, toon, geo, rnd, blob, instanced, swayUniforms, waterRects: riverRects,
    track: (o) => { disposables.push(o); return o; },
  });
  const blocked = []; // 草や花を置かない場所（壁・高台・川）
  for (const zone of map.zones) {
    const z = zoneToDisplay(viewTeam, zone);
    const a = displayToWorld(z.x0, z.y1); // 左奥
    const b = displayToWorld(z.x1, z.y0); // 右手前
    const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
    const w = b.x - a.x, d = b.z - a.z;
    if (z.type !== 'forest') blocked.push({ x0: a.x - 0.4, x1: b.x + 0.4, z0: a.z - 0.4, z1: b.z + 0.4 });
    if (z.type === 'wall') {
      const base = new THREE.Mesh(geo(new RoundedBoxGeometry(w - 0.2, WALL_HEIGHT, d - 0.2, 4, 0.7)), rockMat);
      base.position.set(cx, WALL_HEIGHT / 2 - 0.05, cz);
      base.castShadow = true;
      root.add(base);
      const blobGeo = geo(new THREE.IcosahedronGeometry(1, 1));
      const n = Math.max(3, Math.round((w * d) / 14));
      for (let i = 0; i < n; i++) {
        const r = 0.8 + rnd() * 0.9;
        const m = new THREE.Mesh(blobGeo, i % 2 ? rockTopMat : rockMat);
        m.scale.set(r * 1.2, r * 0.8, r);
        m.position.set(cx + (rnd() - 0.5) * (w - 2.4), WALL_HEIGHT - 0.1 + r * 0.3, cz + (rnd() - 0.5) * (d - 2.4));
        m.rotation.y = rnd() * 3;
        root.add(m);
      }
      blob(root, cx, cz, w + 1.6, d + 1.6);
    } else if (z.type === 'high') {
      const base = new THREE.Mesh(geo(new RoundedBoxGeometry(w, HIGH_HEIGHT, d, 4, 0.3)), [
        toon(C.high), toon(C.high), toon(C.highTop), toon(C.high), toon(C.high), toon(C.high),
      ]);
      base.position.set(cx, HIGH_HEIGHT / 2 - 0.05, cz);
      base.castShadow = base.receiveShadow = true;
      root.add(base);
      // 上面のふちの白っぽい縁取り
      const edgeMat = toon(COLORS.highEdge);
      const topY = HIGH_HEIGHT - 0.03;
      const t = 0.16;
      for (const [ew, ed, ex, ez] of [[w - 0.5, t, 0, d / 2 - 0.25], [w - 0.5, t, 0, -d / 2 + 0.25], [t, d - 0.5, w / 2 - 0.25, 0], [t, d - 0.5, -w / 2 + 0.25, 0]]) {
        const e = new THREE.Mesh(geo(new THREE.PlaneGeometry(ew, ed).rotateX(-Math.PI / 2)), edgeMat);
        e.position.set(cx + ex, topY + 0.02, cz + ez);
        root.add(e);
      }
      blob(root, cx, cz, w + 1.4, d + 1.4);
    } else if (terrain.addZone(zone)) {
      // 深い川・浅瀬・坂・茂み・城壁（terrainMeshes.js）
    } else if (z.type === 'forest') {
      forestRects.push({ cx, cz, w, d });
    }
  }

  terrain.finish();

  // 森：円柱＋円錐のインスタンス描画（葉は風で揺れる）
  for (const f of forestRects) {
    const spacing = 2.3;
    const cols = Math.max(1, Math.floor(f.w / spacing));
    const rows = Math.max(1, Math.floor(f.d / spacing));
    const count = cols * rows;
    const trunkGeo = geo(new THREE.CylinderGeometry(0.2, 0.28, 1, 7).translate(0, 0.5, 0));
    const coneGeo = geo(new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0));
    const trunks = new THREE.InstancedMesh(trunkGeo, toon(C.trunk), count);
    // 葉は少し透かす（森の中の自軍の鬼が見えるように。敵が隠れるかどうかはシミュレーションが決める）
    const leafMat = (amp) => { const m = toon(0xffffff); m.transparent = true; m.opacity = FOREST_LEAF_OPACITY; m.depthWrite = false; return addSway(m, swayUniforms, amp, 1, { reveal: true }); };
    const lower = new THREE.InstancedMesh(coneGeo, leafMat(look.sway * 0.25), count);
    const upper = new THREE.InstancedMesh(coneGeo, leafMat(look.sway * 0.35), count);
    lower.renderOrder = upper.renderOrder = 4;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = f.cx - f.w / 2 + (c + 0.5) * (f.w / cols) + (rnd() - 0.5) * 0.9;
        const z = f.cz - f.d / 2 + (r + 0.5) * (f.d / rows) + (rnd() - 0.5) * 0.9;
        const k = 0.95 + rnd() * 0.65;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6);
        m4.compose(p.set(x, 0, z), q, s.set(1, 1.1 * k, 1)); trunks.setMatrixAt(i, m4);
        m4.compose(p.set(x, 0.7 * k, z), q, s.set(1.35 * k, 1.5 * k, 1.35 * k)); lower.setMatrixAt(i, m4);
        m4.compose(p.set(x, 1.7 * k, z), q, s.set(1.0 * k, 1.3 * k, 1.0 * k)); upper.setMatrixAt(i, m4);
        const hue = look.leafHue[0] + rnd() * look.leafHue[1];
        lower.setColorAt(i, col.setHSL(hue, 0.7, 0.45));
        upper.setColorAt(i, col.setHSL(hue + 0.01, 0.7, 0.55));
        blob(root, x, z, 2.4 * k, 2.4 * k);
        i++;
      }
    }
    instanced.push(trunks, lower, upper);
    for (const mesh of [trunks, lower, upper]) { mesh.castShadow = true; mesh.instanceMatrix.needsUpdate = true; root.add(mesh); }
    lower.instanceColor.needsUpdate = true;
    upper.instanceColor.needsUpdate = true;
  }

  // 砦：木の柵・門・旗。表示の下が自分の砦。
  const flags = [];
  const ownTeam = viewTeam === 'blue' ? 'blue' : 'red';
  const enemyTeam = ownTeam === 'red' ? 'blue' : 'red';
  const postGeo = geo(new RoundedBoxGeometry(0.3, 1.1, 0.3, 2, 0.12).translate(0, 0.55, 0));
  const tallGeo = geo(new RoundedBoxGeometry(0.4, 2.0, 0.4, 2, 0.15).translate(0, 1.0, 0));
  function buildFort(team, displayY, facing) {
    const color = TEAM_COLORS[team];
    const c = displayToWorld(FORTS.red.x, displayY);
    const g = new THREE.Group();
    g.position.set(c.x, 0, c.z);
    root.add(g);
    const disc = new THREE.Mesh(geo(new THREE.CylinderGeometry(FORT_RADIUS + 0.7, FORT_RADIUS + 0.8, 0.12, 24)), toon(C.dirt));
    disc.position.y = 0.04;
    g.add(disc);
    const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(FORT_RADIUS + 0.5, 0.07, 6, 28).rotateX(Math.PI / 2)), toon(color));
    ring.position.y = 0.12;
    g.add(ring);
    blob(g, 0, 0, (FORT_RADIUS + 1.4) * 2, (FORT_RADIUS + 1.4) * 2);
    // 柵：円周上の杭。門の向き(facing: +1 なら +Z 側、-1 なら -Z 側)の前面は開ける
    const fenceR = FORT_RADIUS + 0.3;
    const N = 18;
    const posts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const px = Math.cos(a) * fenceR, pz = Math.sin(a) * fenceR;
      if (pz * facing > fenceR * 0.7) continue; // 門のすきま
      posts.push({ px, pz, a });
    }
    const fence = new THREE.InstancedMesh(postGeo, toon(COLORS.wood), posts.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    posts.forEach((o, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -o.a);
      m4.compose(p.set(o.px, 0, o.pz), q, one);
      fence.setMatrixAt(i, m4);
    });
    instanced.push(fence);
    g.add(fence);
    // 門柱と横木
    const gateZ = facing * fenceR * 0.95;
    const gateX = Math.sqrt(Math.max(0, fenceR * fenceR - gateZ * gateZ)) + 0.15;
    for (const sx of [-1, 1]) {
      const t = new THREE.Mesh(tallGeo, toon(COLORS.woodDark));
      t.position.set(sx * gateX, 0, gateZ);
      g.add(t);
    }
    const beam = new THREE.Mesh(geo(new RoundedBoxGeometry(gateX * 2 + 0.6, 0.28, 0.3, 2, 0.1)), toon(COLORS.woodDark));
    beam.position.set(0, 1.8, gateZ);
    g.add(beam);
    // 旗
    const pole = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.05, 0.06, 3.2, 6).translate(0, 1.6, 0)), toon(0xf3ead8));
    g.add(pole);
    const clothGeo = geo(new THREE.PlaneGeometry(1.5, 0.95, 6, 1).translate(0.75, 0, 0));
    const cloth = new THREE.Mesh(clothGeo, toon(color, { side: THREE.DoubleSide }));
    cloth.position.set(0.05, 2.7, 0);
    g.add(cloth);
    const knob = new THREE.Mesh(geo(new THREE.SphereGeometry(0.12, 8, 6)), toon(0xffd76a));
    knob.position.y = 3.25;
    g.add(knob);
    flags.push({ cloth, basePos: Float32Array.from(clothGeo.attributes.position.array) });
  }
  // 手前(表示y=2)は自分、奥(表示y=38)は敵。門は戦場の中央に向ける。
  buildFort(ownTeam, FORTS.red.y, -1);
  buildFort(enemyTeam, FORTS.blue.y, +1);

  // 丸い影をまとめて1回で描く
  if (blobs.length) {
    const bm = new THREE.InstancedMesh(shadowGeo, shadowMat, blobs.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    blobs.forEach((b, i) => {
      m4.compose(p.set(b.x, 0.04, b.z), q, sc.set(b.sx, 1, b.sz));
      bm.setMatrixAt(i, m4);
    });
    bm.renderOrder = 1;
    instanced.push(bm);
    root.add(bm);
  }

  // 空・遠景・草花・水の流れ・舞う粒
  const fortsW = [displayToWorld(FORTS.red.x, FORTS.red.y), displayToWorld(FORTS.red.x, FORTS.blue.y)];
  const isFree = (x, z) => !blocked.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)
    && fortsW.every((f) => (x - f.x) ** 2 + (z - f.z) ** 2 > (FORT_RADIUS + 1.3) ** 2);
  const atmosphere = createAtmosphere({ scene, root, renderer, camera, look, isFree, forestRects, riverRects, uniforms: swayUniforms });

  // 画面に入れる高さ：戦場の四すみの上 FRAME_Y m まで（旗と、鬼の体力バー BAR_Y≈3.6 m・冠・扇 ≈4.1 m と名札の下のほう）。
  // 奥のはしの鬼の印が上の帯の下にもぐらないように
  const FRAME_Y = 5.0;
  const wide = [...FIELD_CORNERS,
    { x: -10, y: FRAME_Y, z: 20 }, { x: 10, y: FRAME_Y, z: 20 }, { x: -10, y: FRAME_Y, z: -20 }, { x: 10, y: FRAME_Y, z: -20 }];

  // キャンバスの大きさが 0 のとき（非表示など）は何もしない
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    const f = frame ? frame(h) : null;
    fitCamera(camera, w / h, wide, { pitchDeg: pitch, ...(f ? { top: f.top, bottom: f.bottom } : {}) }); // 旗の高さまで画面に入れる
  }

  function render(t = 0) {
    atmosphere.update(t);
    terrain.update(t);
    for (const f of flags) {
      const pos = f.cloth.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const bx = f.basePos[i * 3];
        pos.setZ(i, Math.sin(t * 3 + bx * 2.2) * 0.12 * bx);
      }
      pos.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }

  // 森の葉をすかす場所（自軍の鬼のワールド座標 {x, z} の配列）。相手の鬼は渡さないこと（隠れている敵を見せない）
  function setRevealPoints(points = []) {
    const arr = swayUniforms.uReveal.value;
    for (let i = 0; i < REVEAL_MAX; i++) {
      const p = points[i];
      if (p) arr[i].set(p.x, 0, p.z, 1); else arr[i].w = 0;
    }
  }

  // 画面の座標(clientX/Y) -> 地面(y=0)との交点を「表示の座標」で返す。
  // 戦場の外でも切り詰めない（呼び出し側で snapOrder すること）。青で操作するときは、
  // 返った値を game/coords.js の toSim('blue', x, y) でシミュレーションの座標にしてから使う。
  // 地面に当たらない（空）か、キャンバスの大きさが 0 のときは null。
  const heightAt = (x, y) => { const p = toSim(viewTeam, x, y); return pickHeight(map, p.x, p.y); };
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const nx = ((clientX - r.left) / r.width) * 2 - 1;
    const ny = -(((clientY - r.top) / r.height) * 2 - 1);
    const hit = rayToDisplay(camera, nx, ny, heightAt);
    return hit ? { x: hit.x, y: hit.y } : null;
  }

  function dispose() {
    atmosphere.dispose();
    for (const d of disposables) d.dispose();
    for (const f of flags) f.cloth.geometry.dispose();
    for (const m of instanced) m.dispose();
    sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  fitCamera(camera, 390 / 844, wide, { pitchDeg: pitch });
  resize();
  return { scene, camera, renderer, resize, render, pick, dispose, root, setRevealPoints };
}

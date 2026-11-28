// 戦闘のエフェクト：弓の光の筋・斬撃・薬・ゾーン・地面の物・計略・必殺技・吹っ飛ばし技・将のボーナス名。
// createEffects(scene, viewTeam) -> { onEvents(events, battle), update(dt), dispose(), quietBonuses(ids) }
//   onEvents … 刻みごとに、その刻みのイベントと battle を渡す（イベントが空でも毎刻み呼ぶ：ゾーン・地面の物・将のボーナスを合わせるため）
//   update   … 毎フレーム、経った秒数（実時間）を渡す
// 見せてよいもの／いけないもの：相手の落とし穴・相手の将のボーナス名・相手が受けたダメージの数字は出さない。
// 相手の伏兵・奇襲・落とし穴の計略は、場所がわかる絵（土煙・魔法陣）を出さない（帯の名前だけ）。
// 軽く保つため、形・マテリアル・スプライトは使い回し（プール）、粒の数には上限をつける。
import { popChars, prefersReducedMotion } from '../ui/popFont.js';
import * as THREE from 'three';
import { FORTS } from '../../../src/sim/maps.js';
import { groundHeight } from './terrainLayout.js';
import { createMapObjects } from './mapObjects.js';
import { SCHEMES } from '../../../src/sim/schemes.js';
import { ULTIMATES } from '../../../src/sim/ultimates.js';
import { FORMATION_SKILL_NAMES } from '../../../src/sim/formationSkills.js';
import { TICKS_PER_SEC, POTIONS } from '../../../src/sim/constants.js';
import { fromSim } from '../game/coords.js';
import { displayToWorld } from './sceneMath.js';
import { TEAM_COLORS } from './scene.js';
import { MODEL_SCALE } from './units.js';
import { schemeName, bonusName } from '../game/text.js';
import { LOB, POWER_WINDUP, POWER_IMPACT } from '../audio/sfx.js';
import { createPopLimiter, eventPops, POP_LIFE, POP_MAX } from './pops.js';

// 撮影用（開発のみ）：window.__cleanShot が true なら、ポップの文字とボーナス名を出さない（tools/screenshot.mjs --looks）
const cleanShot = () => !!(import.meta.env?.DEV && globalThis.__cleanShot);

const PARTICLE_CAP = 420;
const SPRITE_CAP = 56;
const GROUND_CAP = 28;
const BEAM_CAP = 16;
const ROCK_CAP = 14;
const LABEL_CAP = 5;

const ULTIMATE_BY_ID = Object.fromEntries(Object.values(ULTIMATES).map((u) => [u.id, u]));
const ULTIMATE_LOOK = {
  berserker: { color: 0xff5a3c, flash: 'rgba(255,90,60,0.85)' },
  konoe: { color: 0x7fc0ff, flash: 'rgba(150,200,255,0.85)' },
  hyappatsu: { color: 0xffd86b, flash: 'rgba(255,225,130,0.85)' },
  tenshi: { color: 0xfff1b0, flash: 'rgba(255,250,215,0.9)' },
};
// 相手がやると、場所が見えてしまう計略（帯の名前だけ見せる）
const HIDDEN_FROM_ENEMY = new Set(['otoshiana', 'dokuana', 'kishuu', 'fukuhei']);
const SCHEME_COLOR = {
  kakei: 0xff8a2a, rakuseki: 0xb8a58a, bakudan: 0xff9a30, enmaku: 0xd0d4dc, dokuen: 0xa05ad8, mahi: 0xc9e04a,
  toki: 0xffe27a, otoshiana: 0x9a7048, dokuana: 0x9a5ad0, sakamogi: 0xc98f55, hazeru: 0xff9a30, kagemusha: 0xe8e8ff,
  kishuu: 0xcdb48a, fukuhei: 0x7fc07a, mizuzeme: 0x6ec6ff,
};
const ZONE_LOOK = {
  heal: { color: 0x5ee08a, edge: 0xb8ffcf, alpha: 0.3 },
  fire: { color: 0xff5a1a, edge: 0xffd070, alpha: 0.42 },
  poison: { color: 0x9b59d6, edge: 0xd9a8ff, alpha: 0.34 },
  smoke: { color: 0xc8ccd4, edge: 0xf0f2f6, alpha: 0.4 },
};

const rgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

// 見た目だけの乱数（シミュレーションとは無関係。毎回同じ絵になるよう種を決める）
function makeRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 絵（キャンバスで作る小さな画像） ----
function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function makeTextures() {
  const glow = canvasTex(64, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  const ring = canvasTex(128, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.42, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,1)'); gr.addColorStop(0.85, 'rgba(255,255,255,1)'); gr.addColorStop(0.93, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  const arc = canvasTex(128, (g, s) => {
    // 細い三日月（太さが両端で消える）
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(s * 0.5, s * 0.62, s * 0.42, Math.PI * 1.12, Math.PI * 1.88);
    g.arc(s * 0.5, s * 0.78, s * 0.42, Math.PI * 1.86, Math.PI * 1.14, true);
    g.closePath(); g.fill();
    g.shadowColor = '#fff'; g.shadowBlur = 8; g.fill();
  });
  const star = canvasTex(64, (g, s) => {
    g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 6;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2, r = i % 2 === 0 ? s * 0.46 : s * 0.12;
      g.lineTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r);
    }
    g.closePath(); g.fill();
  });
  // 爆弾：黒い丸・つやと導火線
  const bomb = canvasTex(96, (g, s) => {
    g.fillStyle = '#1c1a24'; g.strokeStyle = '#ffffff'; g.lineWidth = 4;
    g.beginPath(); g.arc(s * 0.46, s * 0.58, s * 0.3, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(s * 0.36, s * 0.47, s * 0.08, s * 0.05, -0.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#6b5a44'; g.fillRect(s * 0.4, s * 0.22, s * 0.12, s * 0.1);
    g.strokeStyle = '#e8d9a8'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(s * 0.46, s * 0.22); g.quadraticCurveTo(s * 0.5, s * 0.1, s * 0.66, s * 0.12); g.stroke();
  });
  // 毒のフラスコ：緑の丸い瓶
  const flask = canvasTex(96, (g, s) => {
    g.strokeStyle = '#ffffff'; g.lineWidth = 4;
    g.fillStyle = '#3fd35a';
    g.beginPath(); g.moveTo(s * 0.4, s * 0.12); g.lineTo(s * 0.4, s * 0.38); g.arc(s * 0.5, s * 0.62, s * 0.27, Math.PI * 1.3, Math.PI * 1.7, true); g.lineTo(s * 0.6, s * 0.12); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#7a5a36'; g.fillRect(s * 0.38, s * 0.06, s * 0.24, s * 0.1);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(s * 0.4, s * 0.62, s * 0.05, s * 0.1, 0.3, 0, Math.PI * 2); g.fill();
  });
  // つむじ風：まん中から外へ巻く、3本のしっぽ（回転斬りの地面の風の輪）
  const swirl = canvasTex(128, (g, s) => {
    g.fillStyle = '#fff';
    for (let k = 0; k < 3; k++) {
      const a0 = (k * Math.PI * 2) / 3;
      for (let j = 0; j <= 24; j++) {
        const q = j / 24, a = a0 + q * 2.1, r = s * (0.22 + 0.24 * q);
        g.globalAlpha = 0.35 + 0.65 * q;
        g.beginPath(); g.arc(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, 2.5 + 7.5 * Math.sin(q * Math.PI), 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 1;
  });
  return { glow, ring, arc, star, bomb, flask, swirl };
}

// ---- 粒（Points 1つで描く。大きさ・色・濃さは粒ごと） ----
function makeParticles(parent, cap, additive, getScale) {
  const pos = new Float32Array(cap * 3), col = new Float32Array(cap * 3), size = new Float32Array(cap), alpha = new Float32Array(cap);
  const vel = new Float32Array(cap * 3), age = new Float32Array(cap), life = new Float32Array(cap).fill(1);
  const s0 = new Float32Array(cap), s1 = new Float32Array(cap), a0 = new Float32Array(cap), grav = new Float32Array(cap), drag = new Float32Array(cap);
  const live = new Uint8Array(cap);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); // 範囲の計算をしない
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 } },
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float uScale;
      void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(size*uScale/max(-mv.z,0.1),160.0); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA;
      void main(){ float d=length(gl_PointCoord-0.5)*2.0; float a=smoothstep(1.0,0.25,d)*vA; if(a<0.01) discard; gl_FragColor=vec4(vC,a); }`,
    transparent: true, depthWrite: false, depthTest: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = additive ? 15 : 14;
  parent.add(points);
  let cursor = 0, active = 0;
  return {
    points,
    // o: { x,y,z, vx,vy,vz, life, size0,size1, color(hex), a, gravity, drag }
    emit(o) {
      const i = cursor; cursor = (cursor + 1) % cap;
      if (!live[i]) active++;
      live[i] = 1; age[i] = 0; life[i] = o.life;
      pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
      vel[i * 3] = o.vx ?? 0; vel[i * 3 + 1] = o.vy ?? 0; vel[i * 3 + 2] = o.vz ?? 0;
      const c = rgb(o.color);
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      s0[i] = o.size0; s1[i] = o.size1 ?? o.size0; a0[i] = o.a ?? 1; grav[i] = o.gravity ?? 0; drag[i] = o.drag ?? 0;
      size[i] = o.size0; alpha[i] = a0[i];
    },
    update(dt) {
      mat.uniforms.uScale.value = getScale();
      if (!active) return;
      for (let i = 0; i < cap; i++) {
        if (!live[i]) continue;
        age[i] += dt;
        const p = age[i] / life[i];
        if (p >= 1) { live[i] = 0; active--; size[i] = 0; alpha[i] = 0; continue; }
        const k = Math.max(0, 1 - drag[i] * dt);
        vel[i * 3] *= k; vel[i * 3 + 1] = vel[i * 3 + 1] * k - grav[i] * dt; vel[i * 3 + 2] *= k;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        size[i] = s0[i] + (s1[i] - s0[i]) * p;
        alpha[i] = a0[i] * Math.min(1, p * 12) * (1 - p);
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.size.needsUpdate = true;
      geo.attributes.alpha.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
    dispose() { parent.remove(points); geo.dispose(); mat.dispose(); },
  };
}

// ---- プール ----
function makePool(cap, create) {
  const free = [], all = [];
  return {
    all,
    get() {
      let it = free.pop();
      if (!it) { if (all.length >= cap) return null; it = create(); all.push(it); }
      it.obj.visible = true;
      return it;
    },
    put(it) { it.obj.visible = false; free.push(it); },
  };
}

// hooks.onPowerImpact(time)：強射の矢が届いたとき（エフェクトの時計の時刻。確認用）
export function createEffects(target, viewTeam = 'red', hooks = {}) {
  const parent = target.isObject3D ? target : target.scene;
  const renderer = target.renderer ?? null;
  const camera = target.camera ?? null;
  const own = viewTeam === 'blue' ? 'blue' : 'red';
  const enemy = own === 'red' ? 'blue' : 'red';
  const rand = makeRand(20261127);
  const group = new THREE.Group();
  group.name = 'effects';
  parent.add(group);
  const tex = makeTextures();
  const sizeV = new THREE.Vector2();
  const getScale = () => {
    if (!renderer || !camera) return 600;
    renderer.getDrawingBufferSize(sizeV);
    return sizeV.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
  };
  const addP = makeParticles(group, PARTICLE_CAP, false, getScale);
  const normP = makeParticles(group, PARTICLE_CAP, false, getScale);
  const disposables = [tex.glow, tex.ring, tex.arc, tex.star, tex.bomb, tex.flask, tex.swirl];

  // スプライト（光・輪・斬撃・星）
  const sprites = makePool(SPRITE_CAP, () => {
    const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
    const obj = new THREE.Sprite(mat);
    obj.renderOrder = 20;
    group.add(obj);
    return { obj, mat };
  });
  // 地面にぺたっと置く輪や光
  const groundGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  disposables.push(groundGeo);
  const grounds = makePool(GROUND_CAP, () => {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
    const obj = new THREE.Mesh(groundGeo, mat);
    obj.renderOrder = 3;
    group.add(obj);
    return { obj, mat };
  });
  // 光の筋
  const beamGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5); // +Z 方向へ伸びる（Object3D.lookAt は +Z を相手へ向ける）
  disposables.push(beamGeo);
  const beams = makePool(BEAM_CAP, () => {
    const obj = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const outer = new THREE.Mesh(beamGeo, outerMat), core = new THREE.Mesh(beamGeo, coreMat);
    outer.renderOrder = core.renderOrder = 16;
    obj.add(outer, core);
    group.add(obj);
    return { obj, outer, core, outerMat, coreMat };
  });
  // 落石
  const rockGeo = new THREE.IcosahedronGeometry(0.3, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8a99, flatShading: true, roughness: 0.9 });
  disposables.push(rockGeo, rockMat);
  const rocks = makePool(ROCK_CAP, () => {
    const obj = new THREE.Mesh(rockGeo, rockMat);
    obj.castShadow = false;
    group.add(obj);
    return { obj };
  });
  // ボーナス名の文字（キャッシュ）
  const labelTex = new Map();
  const labels = makePool(LABEL_CAP, () => {
    const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
    const obj = new THREE.Sprite(mat);
    obj.renderOrder = 30;
    group.add(obj);
    return { obj, mat };
  });
  function textTexture(text) {
    // ポップな字が読めていればそれで（読めていなければ代わりの字。あとで読めたら作りなおす）
    let popReady = false;
    try { popReady = [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Mochiy Pop One' && f.status === 'loaded'); } catch { /* 代わりの字 */ }
    const key = `${popReady ? 'p' : 's'}:${text}`;
    let t = labelTex.get(key);
    if (t) return t;
    const font = `${popReady ? 400 : 700} 34px ${popReady ? '"Mochiy Pop One", ' : ''}system-ui, "Hiragino Sans", "Noto Sans CJK JP", sans-serif`;
    const c = document.createElement('canvas');
    const g0 = c.getContext('2d');
    g0.font = font;
    const w = Math.ceil(g0.measureText(text).width) + 28;
    c.width = w; c.height = 52;
    const g = c.getContext('2d');
    g.font = font;
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(30,30,50,0.62)';
    g.beginPath(); g.roundRect(0, 4, w, 44, 22); g.fill();
    g.lineJoin = 'round';
    g.fillStyle = '#ffe14a'; g.strokeStyle = '#e8455a'; g.lineWidth = 6;
    g.strokeText(text, 14, 27); g.fillText(text, 14, 27);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    t = { tex: tx, aspect: w / 52 };
    labelTex.set(key, t);
    return t;
  }

  // 擬音の文字（ポカッ・ズバッ…）：小さくぽんと出て 0.5 秒で消える。数字は出さない
  const POP_COLOR = { 'ブンッ！': '#3ab8d8', 'ドンッ！': '#e0902a', 'ドーン！': '#f0a800', 'ポカッ': '#ff8a3c', 'ズバッ': '#4ab8ff', 'カン！': '#ffc400', 'ペチッ': '#ff6fa5', 'ドン': '#d4743a', 'ボフン': '#9a8cff', 'キラリン': '#35c98a', 'ポコポコ': '#9b59d6', 'ぷしゅ〜': '#6fa3ff', 'ドボーン！': '#2f86d8', 'バキーン！': '#c0612b' };
  const popTex = new Map();
  const popSprites = makePool(POP_MAX, () => {
    const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
    const obj = new THREE.Sprite(mat);
    obj.renderOrder = 32;
    group.add(obj);
    return { obj, mat };
  });
  const popLimiter = createPopLimiter();
  function popTexture(word) {
    let ready = false;
    try { ready = [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Mochiy Pop One' && f.status === 'loaded'); } catch { /* 代わりの字 */ }
    const key = `${ready ? 'p' : 's'}:${word}`;
    let t = popTex.get(key);
    if (t) return t;
    const font = `${ready ? 400 : 900} 44px ${ready ? '"Mochiy Pop One", ' : ''}system-ui, "Hiragino Maru Gothic ProN", "Noto Sans CJK JP", sans-serif`;
    const c = document.createElement('canvas');
    const g0 = c.getContext('2d');
    g0.font = font;
    const w = Math.ceil(g0.measureText(word).width) + 28;
    c.width = w; c.height = 68;
    const g = c.getContext('2d');
    g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.strokeStyle = '#fff'; g.lineWidth = 17; g.strokeText(word, 14, 36);
    g.strokeStyle = POP_COLOR[word] ?? '#ff8a3c'; g.lineWidth = 10; g.strokeText(word, 14, 36);
    g.fillStyle = '#fff'; g.fillText(word, 12, 36);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    t = { tex: tx, aspect: w / 68 };
    popTex.set(key, t);
    return t;
  }
  function spawnPop(battle, p, byId) {
    if (cleanShot()) return;
    if (p.delay) { laterAt(time + p.delay, () => spawnPop(battle, { ...p, delay: 0 }, byId)); return; } // 強射の字：矢が届くのと同じ時刻
    if (!popLimiter.allow(p.key, effectsClock)) return;
    const it = popSprites.get();
    if (!it) return;
    const t = popTexture(p.word);
    it.mat.map = t.tex; it.mat.opacity = 1; it.mat.needsUpdate = true;
    const u = typeof p.key === 'number' ? byId.get(p.key) : null;
    const lift = p.lift === 'chest' ? (u ? chestLift(u) : 0.9) + 0.35 : p.lift;
    const w = wpos(battle, p.x, p.y, lift);
    const jx = (rand() - 0.5) * 0.5;
    const tilt = (rand() - 0.5) * 0.5;
    it.mat.rotation = tilt;
    const popPx = 26; // 画面での高さ（文字そのものは約18px）：カメラの遠さによらず同じに見せる
    const vh = renderer?.domElement?.clientHeight || 844;
    const fovK = camera ? 2 * Math.tan((camera.fov * Math.PI) / 360) : 0.7;
    let age = 0;
    actors.push({
      update(dt) {
        age += dt;
        const q = age / POP_LIFE;
        if (q >= 1) { popSprites.put(it); return false; }
        const pop = q < 0.2 ? 0.5 + 0.8 * (q / 0.2) : q < 0.35 ? 1.3 - 0.3 * ((q - 0.2) / 0.15) : 1; // ぽんとはずむ
        const dist = camera ? camera.position.distanceTo(it.obj.position) : 30;
        const h = (popPx * dist * fovK) / vh;
        it.obj.scale.set(h * t.aspect * pop, h * pop, 1);
        it.obj.position.set(w.x + jx, w.y + q * 0.9, w.z);
        it.mat.opacity = q > 0.7 ? (1 - q) / 0.3 : 1;
        return true;
      },
    });
  }

  // ---- 座標 ----
  const groundH = (battle, x, y) => (battle && battle.map ? Math.max(0, groundHeight(battle.map, x, y, battle.objects)) : 0);
  function wpos(battle, x, y, lift = 0) {
    const d = fromSim(own, x, y);
    const w = displayToWorld(d.x, d.y);
    return { x: w.x, y: groundH(battle, x, y) + lift, z: w.z };
  }
  const chestLift = (u) => 0.5 * 1.9 * MODEL_SCALE * (u.scale ?? 1);

  // ---- 動くもの（actors） ----
  const actors = [];
  const later = (sec, fn) => { actors.push({ wait: sec, fn }); };
  // エフェクトの時計（time）がこの時刻になったら。強射の矢・字・鬼の吹っ飛び（units.js）・ドーンの音（battle.js）は、みな同じ時刻にそろえる
  const laterAt = (at, fn) => { actors.push({ at, fn }); };
  let time = 0;

  function addSprite({ map = tex.glow, color = 0xffffff, x, y, z, s0 = 1, s1 = 1, sy0, sy1, life = 0.4, op = 1, add = false, rot = 0, rotV = 0, vx = 0, vy = 0, vz = 0, ease = 1 }) {
    const it = sprites.get();
    if (!it) return;
    it.mat.map = map; it.mat.color.setHex(color); it.mat.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
    it.mat.rotation = rot; it.mat.opacity = op; it.mat.needsUpdate = true;
    it.obj.position.set(x, y, z);
    it.obj.scale.set(s0, sy0 ?? s0, 1);
    let age = 0;
    actors.push({
      update(dt) {
        age += dt;
        const p = age / life;
        if (p >= 1) { sprites.put(it); return false; }
        const e = 1 - (1 - p) * (1 - p);
        it.obj.scale.set(s0 + (s1 - s0) * e, (sy0 ?? s0) + ((sy1 ?? s1) - (sy0 ?? s0)) * e, 1);
        it.obj.position.x += vx * dt; it.obj.position.y += vy * dt; it.obj.position.z += vz * dt;
        it.mat.rotation = rot + rotV * age;
        it.mat.opacity = op * Math.pow(1 - p, ease);
        return true;
      },
    });
  }
  // rotY / rotV：地面の上での向き（ラジアン）と回る速さ。vx / vz：地面の上を進む速さ（ワールド m/秒）
  // hold：大きいほど、消える直前まで濃いまま（1 でまっすぐ薄くなる）。onTop：深さを見ずに鬼の上にも描く
  function addGround({ map = tex.ring, color = 0xffffff, x, y, z, r0 = 0.3, r1 = 2, life = 0.5, op = 0.9, add = false, rotY = 0, rotV = 0, vx = 0, vz = 0, hold = 1, onTop = false }) {
    const it = grounds.get();
    if (!it) return;
    // onTop：鬼の体の上にも描く（人ごみの下に隠れないように）。体力バー（10）より下
    it.mat.depthTest = !onTop; it.obj.renderOrder = onTop ? 9 : 3;
    it.mat.map = map; it.mat.color.setHex(color); it.mat.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
    it.mat.opacity = op; it.mat.needsUpdate = true;
    it.obj.position.set(x, y + 0.06, z);
    it.obj.rotation.y = rotY;
    it.obj.scale.set(r0 * 2, 1, r0 * 2);
    let age = 0;
    actors.push({
      update(dt) {
        age += dt;
        const p = age / life;
        if (p >= 1) { grounds.put(it); return false; }
        const r = (r0 + (r1 - r0) * (1 - (1 - p) * (1 - p))) * 2;
        it.obj.scale.set(r, 1, r);
        it.obj.rotation.y = rotY + rotV * age;
        it.obj.position.x += vx * dt; it.obj.position.z += vz * dt;
        it.mat.opacity = op * (1 - (hold === 1 ? p : Math.pow(p, hold)));
        return true;
      },
    });
  }
  // 地面に出る魔法陣：けむり・煙などの前触れ。ゆっくり大きくなる
  function addCastCircle(x, y, z, radius, life, color) {
    addGround({ map: tex.ring, color, x, y, z, r0: radius * 0.15, r1: radius, life, op: 1 });
    addGround({ map: tex.glow, color, x, y, z, r0: radius * 0.2, r1: radius * 0.9, life, op: 0.35 });
  }

  // 粒をまとめて出す
  function burst(p, x, y, z, n, o) {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, sp = (o.speed ?? 2) * (0.35 + rand() * 0.65);
      const up = o.up ?? 0.5;
      const spread = o.spread ?? 0.2;
      p.emit({
        x: x + (rand() - 0.5) * 2 * spread, y: y + (o.lift ?? 0) + rand() * spread, z: z + (rand() - 0.5) * 2 * spread,
        vx: Math.cos(a) * sp, vy: up * (0.4 + rand() * 0.9) * sp, vz: Math.sin(a) * sp,
        life: (o.life ?? 0.6) * (0.7 + rand() * 0.6), size0: o.size0 ?? 0.3, size1: o.size1 ?? 0.1,
        color: Array.isArray(o.color) ? o.color[Math.floor(rand() * o.color.length)] : o.color,
        a: o.a ?? 1, gravity: o.gravity ?? 0, drag: o.drag ?? 1.5,
      });
    }
  }
  // 円盤状に（半径 r の中のあちこちから）
  function areaBurst(p, x, y, z, r, n, o) {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * r;
      burst(p, x + Math.cos(a) * d, y, z + Math.sin(a) * d, 1, o);
    }
  }

  // ---- 弓の光の筋 ----
  function fireBeam(a, b, color) {
    const it = beams.get();
    if (!it) return;
    it.outerMat.color.setHex(color);
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
    it.obj.position.set(a.x, a.y, a.z);
    it.obj.lookAt(b.x, b.y, b.z);
    let age = 0;
    const life = 0.26;
    actors.push({
      update(dt) {
        age += dt;
        const p = age / life;
        if (p >= 1) { beams.put(it); return false; }
        const head = Math.min(1, p / 0.3);            // 先が相手まで伸びる
        const tail = Math.max(0, (p - 0.25) / 0.75);  // そのあと根もとから消える
        const l = len * (head - tail * head);
        const w = 1 - tail * 0.7;
        it.obj.position.set(a.x + dx * tail * head, a.y + dy * tail * head, a.z + dz * tail * head);
        it.outer.scale.set(0.3 * w, 0.3 * w, Math.max(0.001, l));
        it.core.scale.set(0.1 * w, 0.1 * w, Math.max(0.001, l));
        it.outerMat.opacity = 0.95 * (1 - tail);
        it.coreMat.opacity = 1 - tail * 0.6;
        return true;
      },
    });
    // 撃ち出しの光
    addSprite({ color, x: a.x, y: a.y, z: a.z, s0: 0.5, s1: 0.1, life: 0.22, op: 0.9 });
    // 着弾：光の輪・光・火花
    later(0.07, () => {
      addSprite({ map: tex.ring, color, x: b.x, y: b.y, z: b.z, s0: 0.3, s1: 1.5, life: 0.36, op: 1 });
      addSprite({ color: 0xffffff, x: b.x, y: b.y, z: b.z, s0: 0.9, s1: 0.2, life: 0.22, op: 0.9 });
      burst(addP, b.x, b.y, b.z, 6, { speed: 3, up: 0.6, life: 0.4, size0: 0.22, size1: 0.04, color, drag: 3 });
    });
  }

  // ---- 近接の斬撃（白い弧と小さな星） ----
  function slash(p) {
    const rot = (rand() - 0.5) * 1.6;
    addSprite({ map: tex.arc, color: 0xffffff, x: p.x, y: p.y, z: p.z, s0: 1.3, s1: 1.9, life: 0.24, op: 1, rot, add: true });
    for (let i = 0; i < 3; i++) {
      const a = rand() * Math.PI * 2, sp = 1.2 + rand() * 1.2;
      addSprite({ map: tex.star, color: 0xfff6c8, x: p.x, y: p.y, z: p.z, s0: 0.28, s1: 0.1, life: 0.34, op: 1, vx: Math.cos(a) * sp, vy: 0.8 + rand() * 1.0, vz: Math.sin(a) * sp, rotV: 3 });
    }
  }

  // ---- 薬 ----
  function throwPotion(a, b, color, onLand, kind = 'heal') {
    const life = LOB; // 見た目だけの山なり（シミュレーションの時刻は変えない）
    let age = 0;
    const it = sprites.get();
    if (!it) { onLand(); return; }
    const look = kind === 'bomb' ? { map: tex.bomb, s: 2.4 } : kind === 'poison' ? { map: tex.flask, s: 2.4 } : { map: tex.glow, s: 1.0 };
    it.mat.map = look.map; it.mat.color.setHex(kind === 'heal' ? color : 0xffffff); it.mat.blending = THREE.NormalBlending; it.mat.opacity = 1; it.mat.rotation = 0; it.mat.needsUpdate = true;
    it.obj.scale.set(look.s, look.s, 1);
    const arcH = kind === 'heal' ? 1.8 : 2.6;
    actors.push({
      update(dt) {
        age += dt;
        const p = Math.min(1, age / life);
        const x = a.x + (b.x - a.x) * p, y = a.y + (b.y - a.y) * p + Math.sin(p * Math.PI) * arcH, z = a.z + (b.z - a.z) * p;
        it.obj.position.set(x, y, z);
        if (kind !== 'heal') it.mat.rotation = p * Math.PI * 3;
        if (kind === 'bomb') {
          // 導火線の火花
          addSprite({ color: 0xfff2a0, x: x + 0.25, y: y + 0.65, z, s0: 0.9, s1: 0.2, life: 0.12, op: 1, add: true });
          normP.emit({ x, y, z, vy: 0.3, vx: 0, vz: 0, life: 0.5, size0: 0.4, size1: 0.9, color: 0x8a8690, a: 0.5 });
          addP.emit({ x: x + 0.25, y: y + 0.65, z, vy: 0.8, vx: (rand() - 0.5), vz: (rand() - 0.5), life: 0.25, size0: 0.5, size1: 0.03, color: rand() < 0.5 ? 0xffd04a : 0xff7a22, a: 1 });
        } else if (kind === 'poison') {
          addP.emit({ x, y, z, vy: -0.4, life: 0.4, size0: 0.4, size1: 0.05, color: rand() < 0.5 ? 0x7dff6e : 0xc58cff, a: 0.9 });
        } else if (rand() < 0.8) addP.emit({ x, y, z, life: 0.35, size0: 0.4, size1: 0.03, color, a: 0.9 });
        if (p >= 1) { sprites.put(it); onLand(); return false; }
        return true;
      },
    });
  }
  // 回復：薬師のまわりから、ゾーンの方へキラキラの星が飛び散る
  function healSparkles(from, to, radius = 3) {
    later(0.1, () => {
      for (let i = 0; i < 12; i++) {
        const a = rand() * Math.PI * 2, d = radius * (0.75 + rand() * 0.3); // ゾーンのふちへ
        const life = 0.55 + rand() * 0.15;
        const dx = to.x + Math.cos(a) * d - from.x, dz = to.z + Math.sin(a) * d - from.z;
        addSprite({ map: tex.star, color: i % 2 ? 0xfff6a0 : 0xb8ffd0, x: from.x, y: from.y + 0.2, z: from.z, s0: 1.3, s1: 0.4, life, op: 1, add: true, vx: dx / life, vy: 2.2 + rand() * 1.6, vz: dz / life, rotV: 5 });
      }
    });
  }
  function healBurst(p) {
    addGround({ color: 0x7dff9e, x: p.x, y: p.y, z: p.z, r0: 0.4, r1: 3, life: 0.7, op: 0.9 });
    addGround({ map: tex.glow, color: 0x9dffb4, x: p.x, y: p.y, z: p.z, r0: 0.5, r1: 2.6, life: 0.7, op: 0.5 });
    burst(addP, p.x, p.y, p.z, 14, { speed: 1.4, up: 2.2, life: 0.9, size0: 0.22, size1: 0.05, color: [0x9dffb4, 0xe6ffe9], spread: 1.2, drag: 1 });
  }
  function poisonBurst(p, radius = 2.5) {
    addSprite({ map: tex.flask, color: 0xffffff, x: p.x, y: p.y + 0.7, z: p.z, s0: 2.2, s1: 3.6, life: 0.2, op: 0.9, vy: 1 }); // 割れる
    addSprite({ map: tex.glow, color: 0xe0b8ff, x: p.x, y: p.y + 0.5, z: p.z, s0: radius * 0.8, s1: radius * 2.2, life: 0.3, op: 0.9, add: true });
    addGround({ color: 0x7a3fb0, x: p.x, y: p.y, z: p.z, r0: 0.5, r1: radius * 0.95, life: 1.8, op: 0.7 }); // 水たまり
    addGround({ color: 0xd9a8ff, x: p.x, y: p.y, z: p.z, r0: 0.3, r1: radius * 1.15, life: 0.6, op: 1 });
    burst(normP, p.x, p.y, p.z, 30, { speed: 2.6, up: 2.6, life: 1.1, size0: 0.8, size1: 0.2, color: [0x9b59d6, 0xc58cff, 0xe0b8ff, 0x7dff6e], a: 0.95, spread: 0.8, drag: 1.3 });
    // ぽこぽこ泡：水たまりから、少しの間わき出る
    for (let i = 0; i < 9; i++) later(0.08 * i, () => {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * radius * 0.8;
      normP.emit({ x: p.x + Math.cos(a) * d, y: p.y + 0.1, z: p.z + Math.sin(a) * d, vy: 1.0 + rand() * 0.8, vx: 0, vz: 0, life: 0.7, size0: 0.35 + rand() * 0.3, size1: 0.6, color: rand() < 0.5 ? 0xc58cff : 0xe9d0ff, a: 0.95 });
    });
  }
  function bombBurst(p, radius = 1.5) {
    addSprite({ map: tex.glow, color: 0xffffff, x: p.x, y: p.y + 0.6, z: p.z, s0: radius * 2.2, s1: radius * 5, life: 0.2, op: 1, add: true }); // まぶしい閃光
    addSprite({ color: 0xffd98a, x: p.x, y: p.y + 0.6, z: p.z, s0: radius * 1.6, s1: radius * 3.8, life: 0.3, op: 1 });
    addSprite({ color: 0xff8a2a, x: p.x, y: p.y + 0.6, z: p.z, s0: radius * 1.1, s1: radius * 3, life: 0.5, op: 0.95 });
    addGround({ color: 0xffd070, x: p.x, y: p.y, z: p.z, r0: 0.3, r1: radius * 1.5, life: 0.5, op: 1 }); // 実際の範囲の輪
    burst(addP, p.x, p.y, p.z, 30, { speed: 5, up: 1, life: 0.6, size0: 0.7, size1: 0.1, color: [0xff7a22, 0xffb347, 0xffe08a], spread: 0.3, drag: 2.4 });
    for (let i = 0; i < 10; i++) { // もくもくの煙の輪
      const a = (i / 10) * Math.PI * 2;
      normP.emit({ x: p.x + Math.cos(a) * radius * 0.5, y: p.y + 0.5, z: p.z + Math.sin(a) * radius * 0.5, vx: Math.cos(a) * radius * 1.6, vz: Math.sin(a) * radius * 1.6, vy: 0.8, life: 1.0, size0: 0.9, size1: 1.9, color: i % 2 ? 0xd8d4dc : 0x77737d, a: 0.85 });
    }
    burst(normP, p.x, p.y, p.z, 8, { speed: 4, up: 2.4, life: 0.8, size0: 0.28, size1: 0.18, color: [0x2a2630, 0x4a3a2a], a: 1, spread: 0.2, gravity: 9, drag: 0.5 }); // かけら
  }
  function dustPuff(p, radius = 1.2, color = 0xcdb48a, n = 12) {
    burst(normP, p.x, p.y, p.z, n, { speed: 1.6, up: 0.5, life: 0.9, size0: 0.5, size1: 1.2, color: [color, 0xe6d6b0], a: 0.6, spread: radius * 0.5, drag: 1.8, lift: 0.1 });
  }

  // ---- 吹っ飛ばし技（17章）：回転斬りのつむじ風・盾押しの衝撃波・強射の光る太い矢 ----
  // 前の刻みの位置（吹っ飛ぶ前の場所）。鬼ごとに1つの入れ物を使い回す。
  // 覚えるのは自軍の鬼と、その刻みに見えていた敵だけ（見えない敵の隠れた場所＝持ち場や茂みは覚えない：known: false）
  const lastPos = new Map();
  function rememberPositions(battle) {
    for (const u of battle.units) {
      let q = lastPos.get(u.id);
      if (!q) { q = { x: u.x, y: u.y, known: false }; lastPos.set(u.id, q); }
      q.known = seen(u);
      if (q.known) { q.x = u.x; q.y = u.y; }
    }
  }
  // 前の刻みに見えていた場所。見えていなかった鬼は、いま見えている場所（とび出した先）
  const before = (u) => { const q = lastPos.get(u.id); return q && q.known ? q : u; };
  // 当たる前の場所に印を出してよいか：自軍の鬼か、当たる前から見えていた敵（h.seen と、前の刻みに見えていたこと）
  const seenBefore = (t, h) => t.team === own || (h.seen !== false && lastPos.get(t.id)?.known === true);
  // 当たった瞬間の、ぽんとはじける星
  function knockSpark(p, color = 0xfff6c8) {
    addSprite({ map: tex.star, color: 0xffffff, x: p.x, y: p.y, z: p.z, s0: 0.9, s1: 0.3, life: 0.25, op: 1, add: true, rotV: 6 });
    for (let i = 0; i < 4; i++) {
      const a = rand() * Math.PI * 2, sp = 1.4 + rand() * 1.2;
      addSprite({ map: tex.star, color, x: p.x, y: p.y, z: p.z, s0: 0.32, s1: 0.1, life: 0.36, op: 1, vx: Math.cos(a) * sp, vy: 0.8 + rand(), vz: Math.sin(a) * sp, rotV: 4 });
    }
  }
  // 回転斬り：足もとに回るつむじ風の輪、胸の高さで回る白い弧、まわりを回る風の粒。
  // 明るい草の上でも見えるよう、足し算の光ではなく、色のついた絵で描く
  function spinFx(battle, from, hits, byId) {
    const p = wpos(battle, from.x, from.y);
    const c = chestLift(from);
    addGround({ map: tex.swirl, color: 0x1fb4f0, x: p.x, y: p.y, z: p.z, r0: 1.4, r1: 3.1, life: 0.6, op: 0.95, rotY: rand() * 6, rotV: -10, hold: 3, onTop: true });
    addGround({ map: tex.ring, color: 0xffffff, x: p.x, y: p.y, z: p.z, r0: 0.8, r1: 2.8, life: 0.45, op: 1, hold: 2, onTop: true });
    // 胸の高さで回る弧（深さを見ないスプライトなので、人ごみの上に見える）：水色と白
    for (let k = 0; k < 3; k++) {
      addSprite({ map: tex.arc, color: k === 1 ? 0xffffff : 0x5fd2ff, x: p.x, y: p.y + c * (0.7 + 0.3 * k), z: p.z, s0: 2.4, s1: 3.6, life: 0.42, op: 1, rot: (k * Math.PI * 2) / 3, rotV: -15 });
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, r = 0.8 + rand() * 0.2, sp = 3.6 + rand();
      const cx = Math.cos(a), cz = Math.sin(a);
      normP.emit({ x: p.x + cx * r, y: p.y + 0.25 + rand() * c, z: p.z + cz * r, vx: cz * sp + cx * 1.1, vy: 0.3, vz: -cx * sp + cz * 1.1, life: 0.4, size0: 0.45, size1: 0.1, color: i % 2 ? 0xffffff : 0x9fe2ff, a: 0.95, drag: 2.5 });
    }
    for (const h of hits) {
      const t = byId.get(h.to);
      if (!t || !seenBefore(t, h)) continue; // 隠れていた敵が吹っ飛んで見えた：隠れていた場所には出さない
      const q = before(t);
      knockSpark(wpos(battle, q.x, q.y, chestLift(t)));
    }
  }
  // 盾押し：盾のところが光り、前へ走る衝撃波の弧（地面と、盾の前の大きな弧）。押された鬼は土煙を上げて滑る
  function shoveFx(battle, from, hits, byId) {
    const d = from.team === 'red' ? 1 : -1;
    const q0 = before(from);
    const a = wpos(battle, q0.x, q0.y);
    const f = wpos(battle, q0.x, q0.y + d * 1.4);
    const dx = f.x - a.x, dz = f.z - a.z, len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    const rotY = Math.atan2(-ux, -uz); // 弧のふくらみ（板の -Z）を前へ
    const ch = chestLift(from);
    addGround({ map: tex.arc, color: 0xff8a10, x: f.x, y: f.y, z: f.z, r0: 1.4, r1: 2.8, life: 0.45, op: 1, rotY, vx: ux * 4, vz: uz * 4, hold: 3, onTop: true });
    later(0.07, () => addGround({ map: tex.arc, color: 0xffffff, x: f.x, y: f.y, z: f.z, r0: 1.0, r1: 2.3, life: 0.36, op: 1, rotY, vx: ux * 5, vz: uz * 5, hold: 2, onTop: true }));
    // 盾の前の大きな弧：画面の上下で前を向く（自軍は上、敵は下へふくらむ）
    const rot = from.team === own ? 0 : Math.PI;
    addSprite({ map: tex.arc, color: 0xffb020, x: a.x + ux * 1.1, y: a.y + ch, z: a.z + uz * 1.1, s0: 2.0, s1: 3.6, life: 0.38, op: 1, rot, vx: ux * 3, vz: uz * 3 });
    later(0.05, () => addSprite({ map: tex.arc, color: 0xffffff, x: a.x + ux * 1.3, y: a.y + ch * 1.05, z: a.z + uz * 1.3, s0: 1.6, s1: 3.0, life: 0.32, op: 1, rot, vx: ux * 3.5, vz: uz * 3.5 })); // 白いふたご
    addSprite({ map: tex.glow, color: 0xfff0b0, x: a.x + ux * 0.9, y: a.y + ch, z: a.z + uz * 0.9, s0: 1.8, s1: 0.4, life: 0.24, op: 1, add: true });
    addSprite({ map: tex.ring, color: 0xffffff, x: a.x + ux * 0.9, y: a.y + ch, z: a.z + uz * 0.9, s0: 0.4, s1: 2.0, life: 0.3, op: 0.95 });
    dustPuff(a, 0.6, 0xcdb48a, 8);
    for (const h of hits) {
      const t = byId.get(h.to);
      if (!t || !seenBefore(t, h)) continue; // 隠れていた敵が押し出されて見えた：滑ったあとの土煙も出さない
      const q = before(t);
      const s0 = wpos(battle, q.x, q.y), s1 = wpos(battle, t.x, t.y);
      knockSpark({ x: s0.x, y: s0.y + chestLift(t), z: s0.z }, 0xffe7a0);
      for (let i = 0; i < 4; i++) later(i * 0.08, () => {
        const k = 1 - (1 - (i + 1) / 4) * (1 - (i + 1) / 4);
        dustPuff({ x: s0.x + (s1.x - s0.x) * k, y: s0.y + (s1.y - s0.y) * k, z: s0.z + (s1.z - s0.z) * k }, 0.5, 0xcdb48a, 6);
      });
    }
  }
  // 強射の着弾：光の輪・まぶしい光・星
  function powerImpact(b) {
    hooks.onPowerImpact?.(time);
    addSprite({ map: tex.glow, color: 0xffffff, x: b.x, y: b.y, z: b.z, s0: 2.2, s1: 0.6, life: 0.24, op: 1, add: true });
    addSprite({ map: tex.ring, color: 0xffd23f, x: b.x, y: b.y, z: b.z, s0: 0.5, s1: 3, life: 0.42, op: 1 });
    addSprite({ map: tex.ring, color: 0xffffff, x: b.x, y: b.y, z: b.z, s0: 0.3, s1: 1.8, life: 0.3, op: 0.9 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rand() * 0.4, sp = 2.4 + rand() * 1.4;
      addSprite({ map: tex.star, color: i % 2 ? 0xffe27a : 0xffffff, x: b.x, y: b.y, z: b.z, s0: 0.45, s1: 0.12, life: 0.45, op: 1, vx: Math.cos(a) * sp, vy: 1 + rand(), vz: Math.sin(a) * sp, rotV: 5 });
    }
    burst(addP, b.x, b.y, b.z, 14, { speed: 4, up: 0.7, life: 0.45, size0: 0.32, size1: 0.05, color: [0xffd23f, 0xfff1b0, 0xffffff], drag: 3 });
  }
  const trailDot = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0.4, size0: 0.42, size1: 0.05, color: 0xffffff, a: 1, gravity: 0, drag: 2 };
  // 太くて光る矢：先が相手まで伸び（flight 秒）、通ったあとに光の粒を残す
  // 着弾（powerImpact）は powerShotFx が時計の時刻で出す。矢は見た目だけ
  function thickArrow(a, b, flight, startAt = time) {
    const it = beams.get();
    if (!it) return;
    it.outerMat.color.setHex(0xffc83a);
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
    it.obj.position.set(a.x, a.y, a.z);
    it.obj.lookAt(b.x, b.y, b.z);
    const fade = 0.22;
    actors.push({
      update() {
        const age = time - startAt; // 時計の時刻で（矢の先が届くのは startAt + flight、着弾と同じフレーム）
        const head = Math.min(1, age / flight);
        const tail = Math.max(0, (age - flight) / fade);
        if (tail >= 1) { beams.put(it); return false; }
        const l = len * head * (1 - tail);
        it.obj.position.set(a.x + dx * head * tail, a.y + dy * head * tail, a.z + dz * head * tail);
        it.outer.scale.set(0.62 * (1 - tail * 0.5), 0.62 * (1 - tail * 0.5), Math.max(0.001, l));
        it.core.scale.set(0.24, 0.24, Math.max(0.001, l));
        it.outerMat.opacity = 0.95 * (1 - tail);
        it.coreMat.opacity = 1 - tail * 0.7;
        if (head < 1) {
          // 毎フレーム出す粒は、使い回しの入れ物で渡す（emit はその場で写す）
          const o = trailDot;
          o.x = a.x + dx * head; o.y = a.y + dy * head; o.z = a.z + dz * head;
          for (let k = 0; k < 2; k++) {
            o.vx = (rand() - 0.5) * 0.6; o.vy = 0.4 + rand() * 0.4; o.vz = (rand() - 0.5) * 0.6; o.color = k ? 0xffe27a : 0xffffff;
            addP.emit(o);
          }
        }
        return true;
      },
    });
  }
  // 強射：弓が光をためて（POWER_WINDUP 秒、まわりから光の粒が集まる）、太い矢を放つ。見えない弓からなら、当たったところだけ
  function powerShotFx(battle, from, hits, byId, shown) {
    const t = hits.length ? byId.get(hits[0].to) : null;
    const q = t ? (seenBefore(t, hits[0]) ? before(t) : t) : null;
    const b = t ? wpos(battle, q.x, q.y, chestLift(t)) : null;
    if (!shown) { if (b) powerImpact(b); return; }
    const impactAt = time + POWER_IMPACT;
    const a = wpos(battle, from.x, from.y, chestLift(from) * 1.05);
    addSprite({ map: tex.glow, color: 0xffe27a, x: a.x, y: a.y, z: a.z, s0: 0.4, s1: 1.9, life: POWER_WINDUP, op: 0.95, add: true, ease: 0 });
    addGround({ map: tex.ring, color: 0xffd23f, x: a.x, y: groundH(battle, from.x, from.y), z: a.z, r0: 1.5, r1: 0.4, life: POWER_WINDUP, op: 0.9 });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2, r = 1.2 + rand() * 0.3, h = (rand() - 0.3) * 1.2;
      const ox = Math.cos(ang) * r, oz = Math.sin(ang) * r;
      const life = POWER_WINDUP * (0.8 + rand() * 0.2);
      addP.emit({ x: a.x + ox, y: a.y + h, z: a.z + oz, vx: -ox / life, vy: -h / life, vz: -oz / life, life, size0: 0.2, size1: 0.4, color: i % 2 ? 0xffffff : 0xffd23f, a: 1 });
    }
    laterAt(time + POWER_WINDUP, () => {
      addSprite({ map: tex.glow, color: 0xffffff, x: a.x, y: a.y, z: a.z, s0: 1.8, s1: 0.3, life: 0.2, op: 1, add: true }); // 放つ光
      if (b) thickArrow(a, b, POWER_IMPACT - POWER_WINDUP, impactAt - (POWER_IMPACT - POWER_WINDUP));
    });
    if (b) laterAt(impactAt, () => powerImpact(b));
  }
  // e.hits は battleLoop の visibleEvents で選んだもの（見せてよい当たりだけ）。技を出した鬼は自軍か見えている敵のときだけ描く
  function autoSkillFx(battle, e, byId) {
    const from = byId.get(e.unit);
    if (!from) return;
    const hits = Array.isArray(e.hits) ? e.hits : [];
    const shown = from.team === own || (!e.hideCoords && seen(from));
    if (e.skill === 'powerShot') { powerShotFx(battle, from, hits, byId, shown); return; }
    if (shown) {
      if (e.skill === 'spin') spinFx(battle, from, hits, byId);
      else if (e.skill === 'shove') shoveFx(battle, from, hits, byId);
      return;
    }
    // 見えない敵の技：当たった自分の鬼のところだけ
    for (const h of hits) {
      const t = byId.get(h.to);
      if (!t || t.team !== own) continue;
      const q = before(t);
      knockSpark(wpos(battle, q.x, q.y, chestLift(t)));
    }
  }

  // ---- 光の柱（鬨の声・必殺技の、みんなの上の光） ----
  function pillar(battle, u, color) {
    const p = wpos(battle, u.x, u.y);
    addSprite({ color, x: p.x, y: p.y + 1.6, z: p.z, s0: 1.5, s1: 2.0, sy0: 4.2, sy1: 5.6, life: 0.95, op: 1, vy: 0.5 });
    addSprite({ color: 0xffffff, x: p.x, y: p.y + 1.6, z: p.z, s0: 0.6, s1: 0.9, sy0: 3.6, sy1: 5.0, life: 0.8, op: 0.9, vy: 0.5 });
    addGround({ color, x: p.x, y: p.y, z: p.z, r0: 0.3, r1: 1.4, life: 0.8, op: 0.9 });
    burst(addP, p.x, p.y, p.z, 4, { speed: 0.5, up: 3, life: 0.9, size0: 0.2, size1: 0.04, color, spread: 0.5 });
  }

  // ---- 落石 ----
  function rockFall(battle, p, radius) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const ang = rand() * Math.PI * 2, d = Math.sqrt(rand()) * radius;
      const tx = p.x + Math.cos(ang) * d, tz = p.z + Math.sin(ang) * d;
      const delay = rand() * 0.45, fall = 0.5, topY = p.y + 8 + rand() * 3;
      const sc = 0.7 + rand() * 0.9;
      actors.push({
        wait: delay,
        fn: () => {
          const it = rocks.get();
          if (!it) return;
          it.obj.scale.setScalar(sc);
          it.obj.position.set(tx, topY, tz);
          let age = 0, landed = false;
          const sx = rand() * 4, sz = rand() * 4;
          actors.push({
            update(dt) {
              age += dt;
              if (age < fall) {
                const q = age / fall;
                it.obj.position.y = p.y + 0.25 + (topY - p.y - 0.25) * (1 - q * q);
                it.obj.rotation.x = sx * age * 3; it.obj.rotation.z = sz * age * 3;
                return true;
              }
              if (!landed) {
                landed = true;
                it.obj.position.y = p.y + 0.25 * sc;
                dustPuff({ x: tx, y: p.y, z: tz }, 0.6, 0xb8a58a, 6);
                addGround({ color: 0xe6d6b0, x: tx, y: p.y, z: tz, r0: 0.2, r1: 0.9, life: 0.3, op: 0.7 });
              }
              if (age > fall + 0.9) { it.obj.scale.setScalar(Math.max(0.001, sc * (1 - (age - fall - 0.9) / 0.3))); }
              if (age > fall + 1.2) { rocks.put(it); return false; }
              return true;
            },
          });
        },
      });
    }
  }

  // ---- 水攻めの波（川を横切る） ----
  const waveGeo = new THREE.BoxGeometry(1, 1, 1);
  const waveMat = new THREE.MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false });
  disposables.push(waveGeo, waveMat);
  function wave(battle, team) {
    const sx = team === 'red' ? 0 : 20, ex = team === 'red' ? 20 : 0;
    const a = wpos(battle, sx, 20), b = wpos(battle, ex, 20);
    const mesh = new THREE.Mesh(waveGeo, waveMat);
    mesh.scale.set(1.2, 1.1, 3.6);
    mesh.renderOrder = 5;
    group.add(mesh);
    let age = 0;
    const life = 1.3;
    actors.push({
      update(dt) {
        age += dt;
        const p = age / life;
        if (p >= 1) { group.remove(mesh); return false; }
        const x = a.x + (b.x - a.x) * p, z = a.z + (b.z - a.z) * p;
        mesh.position.set(x, 0.5 + Math.sin(age * 12) * 0.08, z);
        mesh.scale.y = 0.9 + 0.3 * Math.sin(Math.min(1, p * 4) * Math.PI / 2);
        if (rand() < 0.9) {
          for (let k = 0; k < 2; k++) {
            normP.emit({ x: x + (rand() - 0.5) * 0.8, y: 1.0, z: z + (rand() - 0.5) * 3.2, vx: (b.x - a.x) / life * 0.4, vy: 1 + rand(), life: 0.5, size0: 0.4, size1: 0.2, color: 0xf2fbff, a: 0.9, gravity: 4 });
          }
        }
        return true;
      },
    });
  }

  // ---- ゾーン ----
  const discGeo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  const edgeGeo = new THREE.RingGeometry(0.84, 1, 56).rotateX(-Math.PI / 2);
  disposables.push(discGeo, edgeGeo);
  const zoneMats = {};
  for (const [kind, look] of Object.entries(ZONE_LOOK)) {
    zoneMats[kind] = {
      disc: new THREE.MeshBasicMaterial({ color: look.color, transparent: true, opacity: look.alpha, depthWrite: false, toneMapped: false }),
      edge: new THREE.MeshBasicMaterial({ color: look.edge, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
    };
    disposables.push(zoneMats[kind].disc, zoneMats[kind].edge);
  }
  const zoneViews = new Map(); // zone オブジェクト -> { group, born, dying, r, kind, x, y, h, acc }
  function syncZones(battle) {
    const seen = new Set(battle.zones);
    for (const z of battle.zones) {
      if (zoneViews.has(z) || !zoneMats[z.kind]) continue;
      const g = new THREE.Group();
      const disc = new THREE.Mesh(discGeo, zoneMats[z.kind].disc);
      const edge = new THREE.Mesh(edgeGeo, zoneMats[z.kind].edge);
      disc.renderOrder = 2; edge.renderOrder = 2;
      g.add(disc, edge);
      const p = wpos(battle, z.x, z.y);
      g.position.set(p.x, p.y + 0.05, p.z);
      g.scale.setScalar(0.01);
      group.add(g);
      zoneViews.set(z, { group: g, born: time, dying: null, r: z.radius, kind: z.kind, wx: p.x, wy: p.y, wz: p.z, acc: 0 });
    }
    for (const [z, v] of zoneViews) if (!seen.has(z) && v.dying === null) v.dying = time;
  }
  function updateZones(dt) {
    for (const [z, v] of zoneViews) {
      let s = v.r;
      if (v.dying !== null) {
        const q = (time - v.dying) / 0.35;
        if (q >= 1) { group.remove(v.group); zoneViews.delete(z); continue; }
        s = v.r * (1 - q * q);
      } else {
        const q = Math.min(1, (time - v.born) / 0.35);
        s = v.r * (1 - (1 - q) * (1 - q));
      }
      v.group.scale.set(s, 1, s);
      if (v.dying !== null) continue;
      // 粒：面積に比例して出す（上限は粒の数の上限で決まる）
      const area = Math.PI * v.r * v.r;
      v.acc += dt * Math.min(40, area * (v.kind === 'smoke' ? 0.9 : v.kind === 'fire' ? 1.3 : 0.8));
      while (v.acc >= 1) {
        v.acc -= 1;
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * v.r * 0.9;
        const x = v.wx + Math.cos(a) * d, zz = v.wz + Math.sin(a) * d;
        if (v.kind === 'heal') addP.emit({ x, y: v.wy + 0.1, z: zz, vy: 0.9 + rand() * 0.7, vx: 0, vz: 0, life: 1.1, size0: 0.2, size1: 0.04, color: rand() < 0.5 ? 0x9dffb4 : 0xe6ffe9, a: 0.9 });
        else if (v.kind === 'fire') {
          addP.emit({ x, y: v.wy + 0.1, z: zz, vy: 1.6 + rand() * 1.4, vx: (rand() - 0.5) * 0.3, vz: (rand() - 0.5) * 0.3, life: 0.75, size0: 0.65, size1: 0.12, color: rand() < 0.5 ? 0xff7a22 : 0xffc04a, a: 0.85 });
          if (rand() < 0.25) normP.emit({ x, y: v.wy + 0.9, z: zz, vy: 1.1, life: 1.4, size0: 0.4, size1: 1.0, color: 0x4a4650, a: 0.45 });
        } else if (v.kind === 'poison') normP.emit({ x, y: v.wy + 0.1, z: zz, vy: 0.5 + rand() * 0.6, life: 1.4, size0: 0.28 + rand() * 0.25, size1: 0.14, color: rand() < 0.5 ? 0x9b59d6 : 0xc58cff, a: 0.85 });
        else normP.emit({ x, y: v.wy + 0.4 + rand() * 0.6, z: zz, vy: 0.25, vx: (rand() - 0.5) * 0.3, life: 2.2, size0: 1.3, size1: 2.2, color: rand() < 0.5 ? 0xcfd3da : 0xe9ecf1, a: 0.5 });
      }
    }
    // ふちと中身を、ゆっくり光らせる
    const pulse = 0.5 + 0.5 * Math.sin(time * 4);
    for (const [kind, m] of Object.entries(zoneMats)) {
      m.disc.opacity = ZONE_LOOK[kind].alpha * (0.82 + 0.18 * pulse);
      m.edge.opacity = 0.75 + 0.25 * pulse;
    }
  }

  // ---- 地面に置くもの ----
  const postGeo = new THREE.BoxGeometry(0.16, 1, 0.16).translate(0, 0.5, 0);
  const railGeo = new THREE.BoxGeometry(1, 0.1, 0.1);
  const poleGeo = new THREE.CylinderGeometry(0.04, 0.05, 1.8, 6).translate(0, 0.9, 0);
  const clothGeo = new THREE.PlaneGeometry(0.95, 0.6, 6, 1).translate(0.475, 0, 0);
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc98f55, roughness: 0.85 });
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x8f5f33, roughness: 0.9 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.7 });
  const clothMats = {
    red: new THREE.MeshBasicMaterial({ color: TEAM_COLORS.red, side: THREE.DoubleSide, toneMapped: false }),
    blue: new THREE.MeshBasicMaterial({ color: TEAM_COLORS.blue, side: THREE.DoubleSide, toneMapped: false }),
  };
  const trapDisc = new THREE.MeshBasicMaterial({ color: 0x5a3d22, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false });
  const trapEdge = new THREE.MeshBasicMaterial({ color: 0xe0c08a, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
  disposables.push(postGeo, railGeo, poleGeo, clothGeo, woodMat, woodDark, poleMat, clothMats.red, clothMats.blue, trapDisc, trapEdge);
  const objViews = new Map();
  // 橋と門（両軍に見える。体力のバーつき）。戦場がわかる最初の onEvents で作る
  let mapObjs = null;
  function ensureMapObjects(battle) {
    if (mapObjs || !(battle.map?.objects?.length)) return mapObjs;
    const worldOf = (x, y, lift = 0) => { const d = fromSim(own, x, y); const w = displayToWorld(d.x, d.y); return { x: w.x, y: lift, z: w.z }; };
    mapObjs = createMapObjects({ group, worldOf, rand, lacquer: battle.map.id === 'shiro' });
    return mapObjs;
  }
  // 大きな知らせの文字（橋が落ちた・門が破られた）：ボーナス名と同じ字で、物の上に少し長く出す
  function noticeLabel(battle, text, x, y, lift) {
    if (cleanShot()) return;
    const it = labels.get();
    if (!it) return;
    const t = textTexture(text);
    it.mat.map = t.tex; it.mat.opacity = 1; it.mat.needsUpdate = true;
    it.obj.renderOrder = 34; // 擬音の字（32）より上：知らせの文字が隠れないように
    // 画面での高さを決めて（カメラの遠さによらず同じ大きさ）、ポップの字より少し大きく
    const NOTICE_PX = 34;
    const vh = renderer?.domElement?.clientHeight || 844;
    const fovK = camera ? 2 * Math.tan((camera.fov * Math.PI) / 360) : 0.7;
    // 端の橋でも字が画面からはみ出さないよう、戦場のまん中へ寄せる
    const p = wpos(battle, x + (10 - x) * 0.5, y, lift);
    let age = 0;
    actors.push({
      update(dt) {
        age += dt;
        const q = age / 2.2;
        if (q >= 1) { labels.put(it); return false; }
        const pop = q < 0.08 ? 0.6 + 0.4 * (q / 0.08) : 1;
        const dist = camera ? camera.position.distanceTo(it.obj.position) : 30;
        const h = (NOTICE_PX * dist * fovK) / vh;
        it.obj.scale.set(h * t.aspect * pop, h * pop, 1);
        it.obj.position.set(p.x, p.y + q * 0.4, p.z);
        it.mat.opacity = q > 0.75 ? (1 - q) / 0.25 : 1;
        return true;
      },
    });
  }
  // 橋が落ちた：水しぶきと波の輪
  function bridgeSplash(p, o) {
    const r = o ? Math.max(o.halfW, o.halfT) : 1.5;
    burst(normP, p.x, p.y, p.z, 26, { speed: 3.2, up: 2.2, life: 0.9, size0: 0.32, size1: 0.12, color: [0xffffff, 0xbfe8ff, 0x7fc8ff], spread: r * 0.6, gravity: 8, drag: 0.4 });
    for (let i = 0; i < 3; i++) later(i * 0.25, () => addGround({ map: tex.ring, color: 0xe6f7ff, x: p.x, y: 0.02, z: p.z, r0: 0.4, r1: r + 1.2 + i * 0.6, life: 0.9, op: 0.9 }));
    dustPuff(p, r, 0xf0fbff, 10);
  }
  // 門が壊れた：木のかけらと土煙
  function gateBurst(p) {
    burst(normP, p.x, p.y + 1, p.z, 22, { speed: 4, up: 1.8, life: 1.0, size0: 0.28, size1: 0.12, color: [0xc98f55, 0x8f5f33, 0x3a3640], spread: 1.2, gravity: 8, drag: 0.4, lift: 0.4 });
    dustPuff(p, 2.2, 0xcdb48a, 16);
    addGround({ color: 0xffe0a0, x: p.x, y: 0, z: p.z, r0: 0.4, r1: 3, life: 0.5, op: 0.8 });
  }

  function buildObject(battle, o) {
    const g = new THREE.Group();
    const p = wpos(battle, o.x, o.y);
    g.position.set(p.x, p.y, p.z);
    let cloth = null;
    if (o.kind === 'fence') {
      const n = Math.max(2, Math.round(o.halfW * 2) + 1);
      for (let i = 0; i < n; i++) {
        const post = new THREE.Mesh(postGeo, woodDark);
        post.position.x = -o.halfW + (2 * o.halfW * i) / (n - 1);
        post.scale.y = 1.0 + (i % 2) * 0.12;
        post.castShadow = true;
        g.add(post);
      }
      for (const y of [0.35, 0.72]) {
        const rail = new THREE.Mesh(railGeo, woodMat);
        rail.scale.x = o.halfW * 2;
        rail.position.y = y;
        g.add(rail);
      }
    } else if (o.kind === 'decoy') {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      g.add(pole);
      // 偽の旗は、だます相手の色（置いた側の反対の色）
      cloth = new THREE.Mesh(clothGeo, clothMats[o.team === 'red' ? 'blue' : 'red']);
      cloth.position.set(0.05, 1.45, 0);
      g.add(cloth);
      addGround({ map: tex.ring, color: 0xdfe6ff, x: p.x, y: p.y, z: p.z, r0: 0.2, r1: 1.0, life: 0.5, op: 0.6 });
    } else if (o.kind === 'trap') {
      const disc = new THREE.Mesh(discGeo, trapDisc);
      const edge = new THREE.Mesh(edgeGeo, trapEdge);
      disc.scale.setScalar(o.radius); edge.scale.setScalar(o.radius);
      disc.position.y = 0.04; edge.position.y = 0.05;
      disc.renderOrder = edge.renderOrder = 1;
      g.add(disc, edge);
    }
    group.add(g);
    return { group: g, cloth, kind: o.kind, phase: rand() * 6 };
  }
  function syncObjects(battle) {
    const list = battle.objects ?? [];
    const seen = new Set(list);
    for (const o of list) {
      if (objViews.has(o)) continue;
      if (o.kind === 'trap' && o.team !== own) continue; // 相手の落とし穴は描かない
      if (o.kind !== 'fence' && o.kind !== 'decoy' && o.kind !== 'trap') continue;
      objViews.set(o, buildObject(battle, o));
    }
    for (const [o, v] of objViews) {
      if (seen.has(o)) continue;
      group.remove(v.group);
      objViews.delete(o);
    }
  }
  function updateObjects() {
    for (const v of objViews.values()) {
      if (!v.cloth) continue;
      const pos = v.cloth.geometry.attributes.position;
      if (!v.base) v.base = Float32Array.from(pos.array);
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(time * 5 + v.phase + v.base[i * 3] * 4) * 0.1 * v.base[i * 3]);
      pos.needsUpdate = true;
    }
  }

  // ---- 画面の上の帯・必殺技の閃光（HTML） ----
  let overlay = null;
  let activeBanners = 0;
  const domCleanup = [];
  function ensureOverlay() {
    const canvas = renderer?.domElement;
    const host = canvas?.parentElement ?? document.body;
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.setAttribute('data-fx-overlay', '');
      overlay.style.cssText = 'position:fixed;pointer-events:none;overflow:hidden;z-index:40;';
      host.appendChild(overlay);
    }
    const r = canvas ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    overlay.style.left = `${r.left}px`; overlay.style.top = `${r.top}px`;
    overlay.style.width = `${r.width}px`; overlay.style.height = `${r.height}px`;
    return overlay;
  }
  function banner(text, team) {
    const ov = ensureOverlay();
    const mine = team === own;
    const el = document.createElement('div');
    el.className = 'fx-banner';
    el.style.top = `${100 + activeBanners * 64}px`;
    // 自軍は黄色い字に赤い縁、敵は薄い桃色の字に紫の縁
    el.style.setProperty('--edge', mine ? '#ffd23f' : '#ff5a5a');
    el.style.setProperty('--fill', mine ? '#ffe14a' : '#ffd6e0');
    el.style.setProperty('--stroke', mine ? '#e8455a' : '#5a2a9a');
    el.style.setProperty('--shade', mine ? '#a82a3a' : '#2e1060');
    if (!mine) {
      const tag = document.createElement('span');
      tag.className = 'fx-banner-tag';
      tag.textContent = '敵';
      el.appendChild(tag);
    }
    const t = document.createElement('span');
    t.className = 'fx-banner-text';
    popChars(t, text, 0.05);
    el.appendChild(t);
    ov.appendChild(el);
    activeBanners++;
    const calm = prefersReducedMotion();
    const anim = el.animate(calm ? [
      { opacity: 0 }, { opacity: 1, offset: 0.14 }, { opacity: 1, offset: 0.82 }, { opacity: 0 },
    ] : [
      { transform: 'translateX(-60%)', opacity: 0 },
      { transform: 'translateX(0)', opacity: 1, offset: 0.14 },
      { transform: 'translateX(0)', opacity: 1, offset: 0.82 },
      { transform: 'translateX(8%)', opacity: 0 },
    ], { duration: 1500, easing: 'ease-out' });
    const done = () => { el.remove(); activeBanners = Math.max(0, activeBanners - 1); };
    anim.onfinish = done;
    anim.oncancel = done;
    domCleanup.push(el);
    return el;
  }
  function ultimateFlash(id, team) {
    const ov = ensureOverlay();
    const look = ULTIMATE_LOOK[id] ?? { flash: 'rgba(255,255,255,0.85)' };
    const flash = document.createElement('div');
    flash.style.cssText = `position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,#fff 0%,${look.flash} 45%,rgba(255,255,255,0) 100%);`;
    ov.appendChild(flash);
    const fa = flash.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' });
    fa.onfinish = fa.oncancel = () => flash.remove();
    const name = ULTIMATE_BY_ID[id]?.name ?? id;
    const big = document.createElement('div');
    big.className = 'fx-ult-name';
    const mine = team === own;
    big.style.setProperty('--fill', mine ? '#fff35a' : '#ffe0e8');
    big.style.setProperty('--stroke', mine ? '#ff5a1f' : '#7a1a9a');
    big.style.setProperty('--shade', mine ? '#a8300a' : '#3a0a5a');
    if (!mine) {
      const sub = document.createElement('span');
      sub.className = 'fx-ult-sub';
      sub.textContent = '敵の必殺技';
      big.appendChild(sub);
    }
    popChars(big, `${name}！`, 0.06);
    ov.appendChild(big);
    const calm = prefersReducedMotion();
    const ba = big.animate(calm ? [
      { opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 1, offset: 0.8 }, { opacity: 0 },
    ] : [
      { transform: 'scale(2.2)', opacity: 0 },
      { transform: 'scale(1)', opacity: 1, offset: 0.18 },
      { transform: 'scale(1.04)', opacity: 1, offset: 0.8 },
      { transform: 'scale(1.1)', opacity: 0 },
    ], { duration: 1700, easing: 'ease-out' });
    ba.onfinish = ba.oncancel = () => big.remove();
    domCleanup.push(flash, big);
  }

  // ---- 将のボーナス名（自軍だけ、発動した瞬間に頭上へ） ----
  let seenBonuses = new Set();
  let effectsClock = 0;
  const bonusShownAt = new Map(); // 同じ名前を続けて出さない（距離で入り切りするボーナス用）
  const BONUS_LABEL_COOLDOWN = 3;
  let labelCount = 0;
  function bonusLabel(battle, general, id) {
    if (cleanShot()) return;
    const it = labels.get();
    if (!it) return;
    const t = textTexture(bonusName(id));
    it.mat.map = t.tex; it.mat.opacity = 1; it.mat.needsUpdate = true;
    it.obj.renderOrder = 30; // 使い回しの札なので、知らせの文字（34）から戻す
    const h = 0.42;
    it.obj.scale.set(h * t.aspect, h, 1);
    const slot = labelCount++ % 3;
    const p = wpos(battle, general.x, general.y, 2.35 * (general.scale ?? 1) + slot * 0.42);
    it.obj.position.set(p.x, p.y, p.z);
    let age = 0;
    actors.push({
      update(dt) {
        age += dt;
        const q = age / 1.7;
        if (q >= 1) { labels.put(it); labelCount = Math.max(0, labelCount - 1); return false; }
        it.obj.position.y = p.y + q * 0.5;
        it.mat.opacity = q < 0.15 ? q / 0.15 : q > 0.7 ? (1 - q) / 0.3 : 1;
        return true;
      },
    });
  }
  function checkBonuses(battle) {
    const g = battle.units.find((u) => u.team === own && u.isGeneral);
    if (!g || !g.alive || !Array.isArray(g.bonuses)) return;
    const now = new Set(g.bonuses);
    for (const id of now) {
      if (seenBonuses.has(id)) continue; // 今ついたものだけ
      if (effectsClock - (bonusShownAt.get(id) ?? -Infinity) < BONUS_LABEL_COOLDOWN) continue;
      bonusShownAt.set(id, effectsClock);
      bonusLabel(battle, g, id);
    }
    seenBonuses = now;
  }

  // ---- イベント ----
  // いま見えている敵の id（onEvents で受けとる。null ならすべて見える）
  let visibleEnemies = null;
  const seen = (u) => u.team === own || !visibleEnemies || visibleEnemies.has(u.id);

  function schemeFire(battle, e) {
    const def = SCHEMES[e.id];
    if (!def) return;
    const mine = e.team === own;
    const color = SCHEME_COLOR[e.id] ?? 0xffffff;
    const p = wpos(battle, e.x, e.y);
    switch (e.id) {
      case 'kakei':
        addSprite({ color: 0xffb04a, x: p.x, y: p.y + 0.8, z: p.z, s0: 2, s1: 6, life: 0.5, op: 0.9 });
        areaBurst(addP, p.x, p.y, p.z, def.radius * 0.8, 20, { speed: 1.2, up: 3.5, life: 0.9, size0: 0.8, size1: 0.15, color: [0xff7a22, 0xffc04a], drag: 0.8 });
        break;
      case 'rakuseki': rockFall(battle, p, def.radius); break;
      case 'bakudan': bombBurst(p, def.radius * 0.6); break;
      case 'enmaku': areaBurst(normP, p.x, p.y, p.z, def.radius * 0.6, 14, { speed: 1.5, up: 0.5, life: 1.6, size0: 1.2, size1: 2.4, color: [0xcfd3da, 0xe9ecf1], a: 0.6, drag: 1 }); break;
      case 'dokuen': areaBurst(normP, p.x, p.y, p.z, def.radius * 0.6, 14, { speed: 1.5, up: 0.7, life: 1.6, size0: 1.1, size1: 2.2, color: [0x9b59d6, 0xc58cff], a: 0.65, drag: 1 }); break;
      case 'mahi':
        areaBurst(normP, p.x, p.y, p.z, def.radius * 0.7, 14, { speed: 1.4, up: 0.6, life: 1.3, size0: 0.9, size1: 1.8, color: [0xc9e04a, 0x9b59d6], a: 0.65, drag: 1 });
        addGround({ color: 0xe8ff6b, x: p.x, y: p.y, z: p.z, r0: 0.4, r1: def.radius, life: 0.6, op: 0.8 });
        break;
      case 'toki':
        for (const u of battle.units) if (u.alive && u.team === e.team && seen(u)) pillar(battle, u, 0xffe27a);
        break;
      case 'otoshiana': case 'dokuana':
        if (mine) { dustPuff(p, 1.2, 0x9a7048, 10); addGround({ color, x: p.x, y: p.y, z: p.z, r0: 0.3, r1: def.effectRadius, life: 0.5, op: 0.6 }); }
        break;
      case 'sakamogi': case 'hazeru':
        dustPuff(p, def.halfW, 0xc98f55, 14);
        burst(normP, p.x, p.y, p.z, 8, { speed: 2, up: 1.5, life: 0.7, size0: 0.2, size1: 0.1, color: 0xc98f55, spread: def.halfW * 0.6, gravity: 6, drag: 0.5 });
        break;
      case 'kagemusha': dustPuff(p, 1, 0xe8e8ff, 10); break;
      case 'kishuu': case 'fukuhei':
        if (mine) areaBurst(normP, p.x, p.y, p.z, def.hiddenRadius, 16, { speed: 1.4, up: 0.7, life: 1.4, size0: 0.9, size1: 1.8, color: [0xcdb48a, 0xe6d6b0], a: 0.6, drag: 1 });
        break;
      case 'mizuzeme': wave(battle, e.team); break;
      default: break;
    }
  }

  // events は見せてよい出来事だけ（battleLoop の shown）。hideCoords: true のものは、敵の場所を使わない（名前・当たったことだけ）。
  // visible：いま見えている敵の id の Set（sim/visibility.js の visibleEnemyIds）。null ならすべて見える
  function onEvents(events, battle, visible = null) {
    if (!battle) return;
    visibleEnemies = visible;
    const byId = new Map();
    for (const u of battle.units) byId.set(u.id, u);
    ensureMapObjects(battle);
    const shownObjects = [...(battle.objects ?? []).filter((o) => o.kind !== 'trap'), ...(mapObjs ? [...mapObjs.views.values()].map((v) => v.o) : [])];
    for (const p of eventPops(events, { own, byId, seen, objects: shownObjects })) spawnPop(battle, p, byId);
    for (const e of events ?? []) {
      switch (e.type) {
        case 'attack': {
          const from = byId.get(e.from);
          if (!from) break;
          let to = null; // 当たった場所（ワールド）
          if (typeof e.to === 'number') {
            const t = byId.get(e.to);
            // 見えない敵（茂み・持ち場・伏兵）に当たった：当たり・矢・斬撃を出さない（隠れた場所が分かってしまう）
            if (t && !seen(t)) break;
            if (t) to = wpos(battle, t.x, t.y, chestLift(t));
          } else if (typeof e.to === 'string' && e.to.startsWith('fort:')) {
            const f = FORTS[e.to.slice(5)];
            if (f) to = wpos(battle, f.x, f.y, 1.1);
          } else if (typeof e.to === 'string' && e.to.startsWith('object:')) {
            const o = (battle.objects ?? []).find((x) => `object:${x.id}` === e.to) ?? mapObjs?.find(Number(e.to.slice(7)));
            if (o) to = wpos(battle, o.x, o.y, o.kind === 'gate' ? 1.0 : 0.6);
            if (o && mapObjs) mapObjs.hit(o.id);
          }
          if (!to) break;
          if (e.hideCoords || !seen(from)) { slash(to); break; } // 見えない敵から：当たったところだけ
          if (from.role === 'ranged') {
            // キューピッド（赤）は桃色、青の弓は水色
            const color = from.team === 'red' ? 0xff7ab8 : 0x7fd4ff;
            const a = wpos(battle, from.x, from.y, chestLift(from) * 1.05);
            fireBeam(a, to, color);
          } else {
            slash(to);
          }
          break;
        }
        case 'kill': {
          const t = byId.get(e.to);
          if (t) {
            const p = wpos(battle, t.x, t.y, chestLift(t));
            burst(addP, p.x, p.y, p.z, 8, { speed: 2.4, up: 1.2, life: 0.6, size0: 0.3, size1: 0.05, color: [0xffffff, 0xfff1b0], drag: 2 });
          }
          break;
        }
        case 'heal-zone': {
          const h = byId.get(e.from);
          const p = wpos(battle, e.x, e.y);
          if (h && seen(h)) { const hp = wpos(battle, h.x, h.y, 1.2); throwPotion(hp, p, 0x7dff9e, () => healBurst(p), 'heal'); healSparkles(hp, p, POTIONS.heal.radius); }
          else healBurst(p);
          break;
        }
        case 'potion': {
          const h = byId.get(e.from);
          const p = wpos(battle, e.x, e.y);
          const poison = e.potion === 'poison';
          const land = () => (poison ? poisonBurst(p, POTIONS.poison.radius) : bombBurst(p, POTIONS.bomb.radius));
          if (h && seen(h)) throwPotion(wpos(battle, h.x, h.y, 1.2), p, poison ? 0xc58cff : 0xffb060, land, poison ? 'poison' : 'bomb');
          else land();
          break;
        }
        case 'scheme-cast': {
          banner(`${schemeName(e.id)}！`, e.team);
          const def = SCHEMES[e.id];
          if (def && !e.hideCoords && (e.team === own || !HIDDEN_FROM_ENEMY.has(e.id)) && Number.isFinite(e.x)) {
            const p = wpos(battle, e.x, e.y);
            const r = def.radius ?? def.effectRadius ?? def.halfW ?? def.hiddenRadius ?? 2;
            addCastCircle(p.x, p.y, p.z, r, Math.max(0.3, def.castTicks / TICKS_PER_SEC), SCHEME_COLOR[e.id] ?? 0xffffff);
          }
          break;
        }
        case 'scheme': if (!e.hideCoords) schemeFire(battle, e); break;
        case 'autoSkill': autoSkillFx(battle, e, byId); break;
        // 陣形技：技の名前の帯だけ（出来事に鬼の id はない）
        case 'formation-skill': banner(`${FORMATION_SKILL_NAMES[e.skill] ?? '陣形技'}！`, e.team); break;
        case 'ultimate': {
          ultimateFlash(e.id, e.team);
          const role = Object.keys(ULTIMATES).find((r) => ULTIMATES[r].id === e.id);
          const color = ULTIMATE_LOOK[e.id]?.color ?? 0xffffff;
          // 敵の軍師がどれかは見せないので、敵はその役職の見えている全員に光を立てる
          if (!e.hideCoords) {
            for (const u of battle.units) {
              if (u.alive && u.team === e.team && u.role === role && (u.team !== own || !u.isStrategist) && seen(u)) pillar(battle, u, color);
            }
          }
          break;
        }
        case 'object': {
          const p = wpos(battle, e.x, e.y);
          if (e.action === 'place') {
            if (e.kind === 'trap' && e.team !== own) break; // 相手の落とし穴の場所は見せない
            if (e.kind === 'fence') dustPuff(p, 2, 0xcdb48a, 8);
          } else if (e.action === 'trigger') {
            dustPuff(p, 1.6, 0x9a7048, 14);
            addGround({ color: 0xffd9a0, x: p.x, y: p.y, z: p.z, r0: 0.3, r1: 2, life: 0.4, op: 0.8 });
          } else if (e.action === 'destroy' && e.kind === 'bridge') {
            bridgeSplash(p, mapObjs?.find(e.id));
            noticeLabel(battle, '橋が落ちた！', e.x, e.y, 3.4); // ポップの字（ドボーン！）より上
          } else if (e.action === 'destroy' && e.kind === 'gate') {
            gateBurst(p);
            noticeLabel(battle, e.team === own ? '門が破られた！' : '門を破った！', e.x, e.y, 5.2); // ポップの字（バキーン！）より上
          } else if (e.action === 'destroy') {
            burst(normP, p.x, p.y, p.z, 14, { speed: 3, up: 1.6, life: 0.8, size0: 0.22, size1: 0.1, color: [0xc98f55, 0x8f5f33], spread: 1.5, gravity: 7, drag: 0.4, lift: 0.4 });
            dustPuff(p, 1.8, 0xcdb48a, 8);
          }
          break;
        }
        default: break;
      }
    }
    syncZones(battle);
    syncObjects(battle);
    mapObjs?.sync(battle);
    checkBonuses(battle);
    rememberPositions(battle);
  }

  function update(dt) {
    effectsClock += dt;
    dt = Math.min(0.1, Math.max(0, dt));
    time += dt;
    for (let i = actors.length - 1; i >= 0; i--) {
      const a = actors[i];
      if (a.fn) { // 待ちのあとに実行（at：時計の時刻、wait：残りの秒）
        const due = a.at !== undefined ? time >= a.at : (a.wait -= dt) <= 0;
        if (due) { actors.splice(i, 1); a.fn(); }
      } else if (!a.update(dt)) actors.splice(i, 1);
    }
    updateZones(dt);
    updateObjects();
    mapObjs?.update(dt);
    addP.update(dt);
    normP.update(dt);
  }

  function dispose() {
    for (const el of domCleanup) el.remove();
    overlay?.remove();
    overlay = null;
    actors.length = 0;
    lastPos.clear();
    for (const v of zoneViews.values()) group.remove(v.group);
    for (const v of objViews.values()) group.remove(v.group);
    zoneViews.clear(); objViews.clear();
    mapObjs?.dispose();
    mapObjs = null;
    for (const p of sprites.all) p.mat.dispose();
    for (const p of grounds.all) p.mat.dispose();
    for (const p of beams.all) { p.outerMat.dispose(); p.coreMat.dispose(); }
    for (const p of labels.all) p.mat.dispose();
    for (const p of popSprites.all) p.mat.dispose();
    for (const t of popTex.values()) t.tex.dispose();
    for (const t of labelTex.values()) t.tex.dispose();
    addP.dispose(); normP.dispose();
    for (const d of disposables) d.dispose();
    parent.remove(group);
  }

  // 開戦エフェクトが大きく出す将ボーナスは、ここでは頭上の小さな名前を出さない（次の onEvents の前に呼ぶ）
  function quietBonuses(ids) {
    for (const id of ids ?? []) seenBonuses.add(id);
  }

  // エフェクトの時計：戦いの速さで進み、1フレーム 0.1 秒まで（止めているあいだは進まない）。吹っ飛ばし技の動き・音はこれに合わせる
  const clock = () => time;
  return { onEvents, update, dispose, group, quietBonuses, clock };
}

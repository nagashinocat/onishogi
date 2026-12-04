// 鬼の表示：モデルの読みこみ、骨入り、位置の補間、向き、大きさ、動き、印、体力バー、倒れたとき。
// シミュレーションの刻みごとに update(前の刻み, 今の刻み, 0..1, その刻みのイベント) を呼ぶ。
import * as THREE from 'three';
import { base64ToArrayBuffer } from './b64.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { FORTS } from '../../../src/sim/maps.js';
import { ULTIMATES } from '../../../src/sim/ultimates.js';
import { fromSim } from '../game/coords.js';
import { displayToWorld } from './sceneMath.js';
import { groundHeight } from './terrainLayout.js';
import { RIG_CONFIG, MODEL_KEYS, fallbackConfig, modelKey } from './rigConfig.js';
import {
  buildRig, rigHandles, applyPose, computePose, makeBottleMaterial, makeFallbackGeometry,
  HIT_SECONDS, DEATH_SECONDS, SPECIAL_SECONDS, KNOCK_SECONDS, actionSeconds,
} from './rig.js';
import { POWER_IMPACT } from '../audio/sfx.js';
import { applyDress, createDressCache, createNameTag, layoutTags, cloneShaded } from './dressup.js';
import { POLE_TIP_ABOVE_HAIR } from './dress/lantern.js';
import { createTagShow, pickNamedUnit } from '../game/nameTags.js';

// モデルの高さ 1.9 → 戦場で約 2.6 m（低めの視点で顔や武器が見えるよう大きめに描く）
export const MODEL_SCALE = 1.35;
// 倒した鬼の大きさ：シミュレーションの scale（1撃破で +8%）のままでは小さな鬼の見た目がほとんど変わらないので、
// 増えた分を GROWTH_DISPLAY_MUL 倍して描く（1撃破で +20%、上限の5撃破で2倍）。大きくなった瞬間は GROW_POP_SECONDS だけ弾ませる
export const GROWTH_DISPLAY_MUL = 2.5;
const GROW_POP_SECONDS = 0.5;
export function growthDisplayScale(simScale) {
  const s = Number.isFinite(simScale) ? simScale : 1;
  return 1 + Math.max(0, s - 1) * GROWTH_DISPLAY_MUL;
}
const VIS_FADE_SECONDS = 0.35; // 敵が見えなくなる・また見えるときの薄くなる時間
const IDLE_FACE_BLEND = 0.85; // 止まっているとき、カメラのほうへ振り向く割合（0..1。1 で真正面）
const FIGURE_H = 1.9 * MODEL_SCALE; // 大きさ1のときの頭のてっぺん（m）
const BADGE = MODEL_SCALE / 0.72; // 体力バー・印・影の大きさ（もとの大きさ 0.72 との比、ゆるめに）
const FEET = 0.95; // モデルの足の高さ（-0.95）を地面に合わせる
const TAG_GAP = 0.04; // 名札と、その下の体力バー・冠とのすき間（m。画面の上のすき間は layoutTags が足す）
const BAR_W = 0.9 * Math.sqrt(BADGE), BAR_H = 0.11 * Math.sqrt(BADGE);
// 体力バーの高さ（大きさ1のときのワールドの m）：すべての鬼（自軍・相手、着せかえのあり・なし）で同じ。
// いちばん高い着せかえ（背中の提灯ざおの先）の上に、すき間をあけて置く。冠・扇はその上、名札はさらに上
export const BAR_Y = FIGURE_H + POLE_TIP_ABOVE_HAIR * MODEL_SCALE + 0.06 + (BAR_H + 0.06) / 2;
const MARK_Y = BAR_Y + 0.32 * Math.sqrt(BADGE); // 冠・扇の中心

// 瓶の色：回復は元の色、毒は緑、火薬は黒っぽく
export const POTION_TINT = Object.freeze({ heal: null, poison: 0x39d353, bomb: 0x2a2630 });

const ROLE_OF_ULTIMATE = Object.fromEntries(Object.entries(ULTIMATES).map(([role, u]) => [u.id, role]));

// 8体のモデルを読む。失敗したものは { fallback: true } の代わり（骨入りのときに簡単な形を作る）
export async function loadOniModels(baseUrl = import.meta.env?.BASE_URL ?? './') {
  const loader = new GLTFLoader();
  const entries = await Promise.all(MODEL_KEYS.map(async (key) => {
    try {
      try {
        return [key, await loader.loadAsync(`${baseUrl}models/${key}.glb`)];
      } catch {
        // .glb を出せないホスト：base64 の .glb.txt を読んで同じように parse する
        const res = await fetch(`${baseUrl}models/${key}.glb.txt`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = base64ToArrayBuffer(await res.text());
        const gltf = await loader.parseAsync(buf, `${baseUrl}models/`);
        return [key, gltf];
      }
    } catch (e) {
      console.warn(`model ${key} failed, using fallback`, e);
      return [key, { fallback: true, scene: null }];
    }
  }));
  return new Map(entries);
}

function fallbackRig(team, role) {
  const cfg = fallbackConfig(role);
  const geometry = makeFallbackGeometry(role, team, cfg);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  return { cfg, root: buildRig(geometry, material, cfg), material };
}

// モデル1体ぶんの骨入りの元（key ごとに1回だけ作って使い回す：形と色の画像はすべての鬼で共有）。
// 読みこみに失敗したモデルや、骨入りで投げたモデルは、簡単な形の代わりにして同じように取っておく
export function riggedTemplate(models, key) {
  let gltf = models.get(key);
  if (!gltf) { gltf = { fallback: true, scene: null }; models.set(key, gltf); }
  gltf.userData ??= {};
  if (gltf.userData.oniRig) return gltf.userData.oniRig;
  const [team, role] = key.split('-');
  let rig = null;
  if (!gltf.fallback && gltf.scene) {
    try {
      let geometry = null, material = null;
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (!geometry && o.isMesh) {
          geometry = o.geometry;
          if (!o.matrixWorld.equals(new THREE.Matrix4())) geometry.applyMatrix4(o.matrixWorld);
          material = o.material;
        }
      });
      if (geometry && material) {
        // 腕を振ると、髪と武器の継ぎ目に穴があく。裏側も描いて、穴の奥が透けて見えないようにする
        material = material.clone();
        material.side = THREE.DoubleSide;
        const cfg = RIG_CONFIG[key];
        rig = { cfg, root: buildRig(geometry, material, cfg), material };
      }
    } catch (e) {
      console.warn(`rig ${key} failed, using fallback`, e);
      rig = null;
    }
  }
  if (!rig) rig = fallbackRig(team, role);
  const potionMaterials = {};
  if (role === 'healer') {
    for (const [p, tint] of Object.entries(POTION_TINT)) potionMaterials[p] = tint === null ? rig.material : makeBottleMaterial(rig.material, tint);
  }
  gltf.userData.oniRig = { key, ...rig, potionMaterials };
  return gltf.userData.oniRig;
}

// 8体ぶんの骨入りの元を先に作っておく（読みこみ画面で呼べば、戦闘の始まりで止まらない）
export function prepareOniTemplates(models) {
  for (const key of MODEL_KEYS) riggedTemplate(models, key);
  return models;
}

// 使い回している形・マテリアル・画像を、いまの renderer から外す（renderer.dispose() の前に呼ぶ）。
// three.js は形などに 'dispose' の受け手を付けたままにするので、外さないと捨てた renderer とキャンバス・画面が
// まるごと残り続ける（戦闘をくり返すとメモリが増える）。外しても元のデータは残り、次の renderer がまた送る
export function releaseTemplatesGpu(models) {
  if (!models) return;
  const items = new Set();
  const addMaterial = (m) => {
    if (!m || items.has(m)) return;
    items.add(m);
    for (const v of Object.values(m)) if (v && v.isTexture) items.add(v);
  };
  for (const gltf of models.values()) {
    const rig = gltf?.userData?.oniRig;
    if (!rig) continue;
    rig.root.traverse((o) => {
      if (o.geometry) items.add(o.geometry);
      if (Array.isArray(o.material)) o.material.forEach(addMaterial); else addMaterial(o.material);
    });
    addMaterial(rig.material);
    for (const m of Object.values(rig.potionMaterials ?? {})) addMaterial(m);
  }
  for (const d of items) d.dispose();
}

// 骨入りの元から1体ぶんを複製（形・マテリアルは共有、骨だけ別）
export function instantiate(template) {
  const object = cloneSkinned(template.root);
  return { object, ...rigHandles(object) };
}

// ---- 頭上の印・体力バー（スプライト） ----

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function drawCrown(g) {
  g.fillStyle = '#ffd23f'; g.strokeStyle = '#8a5a00'; g.lineWidth = 5; g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(10, 54); g.lineTo(6, 16); g.lineTo(22, 34); g.lineTo(32, 8); g.lineTo(42, 34); g.lineTo(58, 16); g.lineTo(54, 54);
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#ff4d6d';
  for (const x of [20, 32, 44]) { g.beginPath(); g.arc(x, 45, 4, 0, Math.PI * 2); g.fill(); }
}

function drawFan(g) {
  g.lineJoin = 'round';
  g.fillStyle = '#fff4dc'; g.strokeStyle = '#5a3a1a'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(32, 56); g.arc(32, 56, 48, Math.PI * 1.18, Math.PI * 1.82); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = '#c08a4a'; g.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    const a = Math.PI * (1.18 + 0.64 * (i / 6));
    g.beginPath(); g.moveTo(32, 56); g.lineTo(32 + Math.cos(a) * 46, 56 + Math.sin(a) * 46); g.stroke();
  }
  g.fillStyle = '#e8384f'; g.beginPath(); g.arc(32, 30, 7, 0, Math.PI * 2); g.fill();
}


// ---- 本体 ----

const lerp = (a, b, t) => a + (b - a) * t;
function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// target が scene.js の createScene の戻り値でも THREE.Scene でもよい（名札のずらしは createScene のカメラで）。
// dress：{ looks: [10]（slot ごとの { 置き場所: 景品の id }）, names: [10], tagsOn }。自軍（viewTeam）の鬼にだけ、
// その鬼の slot 番目の着せかえと名札をつける。相手の鬼にはいつも何もつけない
// 戦場で見える物だけ（髪・提灯ざお・頭の飾り・金の武器の色）。ほかは近くの小窓だけ（法被は戦場では大きな髪に隠れて見えない）
const BATTLE_DRESS = ['hair', 'pole', 'top', 'weapon'];
export function createUnitViews(target, models, battle, viewTeam = 'red', dress = null) {
  const parent = target.isObject3D ? target : target.scene;
  const camera = target.isObject3D ? null : target.camera ?? null;
  const canvas = target.isObject3D ? null : target.renderer?.domElement ?? null;
  const tagOpts = { viewH: 844 }; // layoutTags に渡す（毎フレーム作らない）。viewH はキャンバスの高さ（resize() で読みなおす）
  function resize() { tagOpts.viewH = canvas?.clientHeight || 844; }
  resize();
  // 名札はふだん隠す。タップした鬼と、始まりの名乗りだけ出す（game/nameTags.js）
  const tagShow = createTagShow({ tagsOn: !!dress?.tagsOn });
  let rollPending = false;
  // 名札の時計：実時間で進むが、1フレームで進むのは 0.1 秒まで（読みこみ・シェーダー作りで止まったあいだに名乗りが終わらない）。
  // 戦いの速さ（×2・×3）・一時停止には関わらない
  let tagClock = 0;
  const dressCache = dress ? createDressCache() : null;
  const group = new THREE.Group();
  group.name = 'units';
  parent.add(group);
  const ownTeam = viewTeam === 'blue' ? 'blue' : 'red';
  let revealed = false;

  const textures = [canvasTexture(64, 64, drawCrown), canvasTexture(64, 64, drawFan), canvasTexture(4, 4, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 4, 4); })];
  const [crownTex, fanTex, whiteTex] = textures;
  const crownMat = new THREE.SpriteMaterial({ map: crownTex, depthTest: false });
  const fanMat = new THREE.SpriteMaterial({ map: fanTex, depthTest: false });
  const barBgMat = new THREE.SpriteMaterial({ map: whiteTex, color: 0x2a2a35, depthTest: false });
  const barMats = {
    hi: new THREE.SpriteMaterial({ map: whiteTex, color: 0x5ee06a, depthTest: false }),
    mid: new THREE.SpriteMaterial({ map: whiteTex, color: 0xffd23f, depthTest: false }),
    lo: new THREE.SpriteMaterial({ map: whiteTex, color: 0xff5a5a, depthTest: false }),
  };
  const blobTex = canvasTexture(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(40,50,40,0.42)'); gr.addColorStop(1, 'rgba(40,50,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
  const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shared = [crownMat, fanMat, barBgMat, ...Object.values(barMats), blobMat, blobGeo, ...textures, blobTex];

  const views = new Map();

  // 毎フレーム呼ぶので、結果は使い回しの1つのオブジェクトに入れる（呼んだ側ですぐ読むこと）
  const scratchW = { x: 0, z: 0 };
  function worldOf(x, y) {
    const d = fromSim(ownTeam, x, y);
    const w = displayToWorld(d.x, d.y);
    scratchW.x = w.x; scratchW.z = w.z;
    return scratchW;
  }

  for (const u of battle.units) {
    const key = modelKey(u.team, u.role);
    const tpl = riggedTemplate(models, key);
    const inst = instantiate(tpl);
    const holder = new THREE.Group();
    const body = new THREE.Group();
    holder.add(body);
    inst.object.position.y = FEET;
    body.add(inst.object);
    body.scale.setScalar(MODEL_SCALE);
    const tint = u.role === 'healer' ? POTION_TINT[u.potion] ?? null : null;
    if (u.role === 'healer' && tpl.potionMaterials[u.potion]) inst.mesh.material = tpl.potionMaterials[u.potion];
    const own = u.team === ownTeam;
    // 着せかえ（自軍だけ）。髪の色は薬の材質に差しかえたあとの材質にかける
    const dressed = own && dress ? applyDress(inst, tpl, dress.looks?.[u.slot] ?? {}, { cache: dressCache, only: BATTLE_DRESS }) : null;
    const baseMat = inst.mesh.material;
    const shadow = new THREE.Mesh(blobGeo, blobMat);
    shadow.scale.set(0.95 * BADGE, 1, 0.8 * BADGE);
    shadow.position.y = 0.03;
    shadow.renderOrder = 1;
    holder.add(shadow);
    let mark = null;
    // 自軍の将には冠、軍師には扇。相手の鬼には何もつけない
    if (own && (u.isGeneral || u.isStrategist)) {
      mark = new THREE.Sprite(u.isGeneral ? crownMat : fanMat);
      mark.scale.setScalar(0.5 * Math.sqrt(BADGE));
      mark.position.y = MARK_Y;
      mark.renderOrder = 10;
      holder.add(mark);
    }
    // 体力バー：みな同じ高さ（BAR_Y）
    const barY = BAR_Y;
    const barBg = new THREE.Sprite(barBgMat);
    barBg.center.set(0, 0.5);
    barBg.scale.set(BAR_W + 0.06, BAR_H + 0.06, 1);
    barBg.position.set(-(BAR_W + 0.06) / 2, barY, 0);
    barBg.renderOrder = 10;
    const bar = new THREE.Sprite(barMats.hi);
    bar.center.set(0, 0.5);
    bar.scale.set(BAR_W, BAR_H, 1);
    bar.position.set(-BAR_W / 2, barY, 0);
    bar.renderOrder = 11;
    holder.add(barBg, bar);
    barBg.visible = bar.visible = own;
    // 名札（自軍で、名前があって tagsOn のとき）：体力バー・冠より上（体力バーは提灯より上）
    let tag = null;
    const name = dressed ? dress.names?.[u.slot] : '';
    if (dressed && dress.tagsOn && typeof name === 'string' && name.trim()) {
      // 札の大きさ・置き場所は layoutTags が毎フレーム決める（画面の上でほぼ一定の大きさ）
      tag = createNameTag(name, dress.looks?.[u.slot]?.tag ?? null, { compact: true });
      let below = barY + (BAR_H + 0.06) / 2;
      if (mark) below = Math.max(below, mark.position.y + mark.scale.y * 0.42);
      tag.anchorY = below + TAG_GAP;
      tag.sprite.scale.set(1 / tag.aspect, 1, 1);
      tag.sprite.position.y = tag.anchorY + 0.5;
      tag.sprite.visible = false;
      holder.add(tag.sprite);
    }
    const w = worldOf(u.x, u.y);
    holder.position.set(w.x, 0, w.z);
    group.add(holder);
    views.set(u.id, {
      id: u.id, team: u.team, role: u.role, isStrategist: u.isStrategist, isGeneral: u.isGeneral, own,
      tpl, inst, holder, tint, body, mark, bar, barBg, dress: dressed, tag, baseMat,
      phase: (u.id * 1.618) % (Math.PI * 2),
      heading: u.team === ownTeam ? Math.PI : 0, // 自軍は奥（-Z）、敵は手前（+Z）を向いて始まる
      baseHeading: u.team === ownTeam ? Math.PI : 0, // 最後に動いた・攻撃した向き（止まったときの振り向きの元）
      move: 0, groundY: null,
      action: null, hitAt: -Infinity, skillHitAt: -Infinity, specialAt: null, deathAt: null, gone: false,
      grownScale: u.scale ?? 1, grownAt: -Infinity, // 大きくなった瞬間（弾ませる）
      face: null, faceUntil: -Infinity, fadeMat: null,
      vis: 1, visTarget: 1, lx: u.x, ly: u.y, // 見え方（敵だけ変わる）と、最後に見えた位置
      wx: w.x, wz: w.z,
      px: w.x, pz: w.z, // 描いた位置（吹っ飛ばされる途中は、シミュレーションの位置と違う）
      knockPose: { kind: null, p: 0 },
      knock: null, // 吹っ飛ばされている途中 { kind, t0, dur, ox, oz }（ox, oz は飛びはじめの描いた位置。t0 はエフェクトの時計）
    });
  }

  const tagged = [...views.values()].filter((v) => v.tag);
  const tagScene = tagged.length ? [...views.values()].filter((v) => v.own) : []; // 名札と、名札がよける自軍の体力バー・冠・提灯
  let lastEventTick = -Infinity;
  const prevById = new Map();
  let lastNow = null;

  function startSpecial(v, now) {
    if (v && !v.gone && v.deathAt === null) v.specialAt = now;
  }

  // 吹っ飛ばし技（autoSkill）：e.hits は battleLoop の visibleEvents で選んだもの（見せてよい当たりだけ）なので、そのまま使う。
  // 技を出した鬼は、自軍か見えている敵のときだけ動かす（見えない敵の技は、当たった自分の鬼だけ）。
  // シミュレーションは当てた刻みに一気に飛ばすので、画面は飛びはじめ（いま描いている位置）からなめらかに飛ばす。
  // 強射は、弓が光ってから矢が届くまで（POWER_IMPACT 秒）待って飛ぶ。
  // 技の動き（回る・押す・引きしぼる、吹っ飛ぶ、当たって光る）は、エフェクトの時計（fx：戦いの速さで進む）で数える。
  // 矢・ドーンの字（effects.js）、ドーンの音（battle.js）と同じ時計なので、×2・×3 でも同じときに届き、長さも速さで縮む
  function knockOf(v, kind, t0) {
    v.knock = { kind, t0, dur: KNOCK_SECONDS[kind], ox: v.px, oz: v.pz };
  }
  function autoSkillEvent(e, fx, now, unseen) {
    const v = views.get(e.unit);
    const shown = !!v && (v.own || (!e.hideCoords && !unseen(e.unit)));
    const hits = Array.isArray(e.hits) ? e.hits : [];
    const first = hits.length ? views.get(hits[0].to) : null;
    if (shown && v.deathAt === null) {
      v.action = { role: v.role, start: fx, kind: e.skill, fx: true };
      if (e.skill === 'shove') knockOf(v, 'lunge', fx);
      if (first && e.skill !== 'spin') faceToward(v, first.wx, first.wz, now);
    }
    const delay = e.skill === 'powerShot' && shown ? POWER_IMPACT : 0;
    for (const h of hits) {
      const t = views.get(h.to);
      if (!t || t.gone) continue;
      t.skillHitAt = fx + delay;
      const alive = battle.units.find((x) => x.id === h.to)?.alive;
      if (alive && t.deathAt === null) knockOf(t, e.skill, fx + delay);
    }
  }

  function faceToward(v, wx, wz, now) {
    v.face = { x: wx, z: wz };
    v.faceUntil = now + 0.9;
  }

  // visibleEnemies：いま見えている敵の id（null ならすべて見える）。見えない敵に当たった攻撃は、向きも当たりも動きも出さない
  function handleEvents(events, now, visibleEnemies = null, fxAt = now) {
    if (!events || !events.length) return;
    let maxTick = lastEventTick;
    const unseen = (id) => {
      const t = views.get(id);
      return !!t && !t.own && !revealed && !!visibleEnemies && !visibleEnemies.has(id);
    };
    for (const e of events) {
      if (!(e.tick > lastEventTick)) continue;
      maxTick = Math.max(maxTick, e.tick);
      if (e.type === 'attack' && typeof e.to === 'number' && unseen(e.to)) continue;
      if (e.type === 'attack') {
        const v = views.get(e.from);
        if (v && v.deathAt === null) {
          v.action = { role: v.role, start: now };
          if (typeof e.to === 'number') {
            const t = views.get(e.to);
            if (t) { faceToward(v, t.wx, t.wz, now); t.hitAt = now; }
          } else if (typeof e.to === 'string' && e.to.startsWith('fort:')) {
            const f = FORTS[e.to.slice(5)];
            if (f) { const w = worldOf(f.x, f.y); faceToward(v, w.x, w.z, now); }
          }
        } else if (typeof e.to === 'number') {
          const t = views.get(e.to);
          if (t) t.hitAt = now;
        }
      } else if (e.type === 'autoSkill') {
        autoSkillEvent(e, fxAt, now, unseen);
      } else if (e.type === 'potion' || e.type === 'heal-zone') {
        const v = views.get(e.from);
        if (v && v.deathAt === null) {
          v.action = { role: 'healer', start: now, kind: e.type === 'heal-zone' ? 'heal' : e.potion };
          const w = worldOf(e.x, e.y);
          faceToward(v, w.x, w.z, now);
        }
      } else if (e.type === 'ultimate') {
        // 敵の軍師がどれかは見せない（敵はその役職の全員を動かす）
        const role = ROLE_OF_ULTIMATE[e.id];
        for (const v of views.values()) if (v.team === e.team && v.role === role && (!v.own || !v.isStrategist)) startSpecial(v, now);
      } else if (e.type === 'scheme-cast') {
        // 軍師の詠唱の動きは自軍だけ（敵の軍師がどれかは見せない）
        for (const v of views.values()) if (v.own && v.team === e.team && v.isStrategist) startSpecial(v, now);
      }
    }
    lastEventTick = maxTick;
  }

  // その鬼だけ半透明にできるマテリアルへ差し替える（倒れたとき・敵が見えなくなるとき）。
  // もとは薬の材質・着せかえの材質（v.baseMat）。clone() では塗りかえ（onBeforeCompile）が写らないので、塗りかえごと写す
  function ensureFade(v) {
    if (v.fadeMat) return;
    v.fadeMat = cloneShaded(v.baseMat);
    v.fadeMat.transparent = true;
    v.fadeMat.depthWrite = false;
    v.inst.mesh.material = v.fadeMat;
  }
  function dropFade(v) {
    if (!v.fadeMat) return;
    v.inst.mesh.material = v.baseMat;
    v.fadeMat.dispose();
    v.fadeMat = null;
  }

  function beginDeath(v, now, instant) {
    v.deathAt = instant ? now - DEATH_SECONDS : now;
    v.action = null;
    v.specialAt = null;
    if (v.mark) v.mark.visible = false;
    if (v.tag) v.tag.sprite.visible = false;
    v.bar.visible = v.barBg.visible = false;
    ensureFade(v);
  }

  // visibleEnemies：いま見えている敵の id の Set（sim/visibility.js の visibleEnemyIds）。null ならすべて見える。
  // 見えない敵は薄くして消し、最後に見えた位置に置いたままにする（位置も動きも更新しない）
  // fxNow：エフェクトの時計のいま（effects.clock()）。fxAt：この events が起きたときのエフェクトの時計（ふつうは fx.update の前の値）。
  // 省くと now（テスト・時計を分けない使い方）
  function update(prevSnapshot, currSnapshot, alpha = 1, events = [], now = performance.now() / 1000, visibleEnemies = null, fxNow = now, fxAt = fxNow) {
    const dt = lastNow === null ? 0 : Math.min(0.1, Math.max(0, now - lastNow));
    lastNow = now;
    handleEvents(events, now, visibleEnemies, fxAt);
    prevById.clear();
    for (const p of prevSnapshot || []) prevById.set(p.id, p);
    const a = Math.min(1, Math.max(0, alpha));
    for (const c of currSnapshot || []) {
      const v = views.get(c.id);
      if (!v || v.gone) continue;
      const p = prevById.get(c.id) ?? c;
      // 見え方：敵だけ。倒れた刻みは、その直前の見え方のまま（見えていたなら倒れるところを見せる）
      if (!v.own && c.alive) v.visTarget = !visibleEnemies || visibleEnemies.has(c.id) ? 1 : 0;
      if (revealed) v.visTarget = 1;
      const fade = dt === 0 ? 1 : dt / VIS_FADE_SECONDS;
      v.vis = v.visTarget > v.vis ? Math.min(v.visTarget, v.vis + fade) : Math.max(v.visTarget, v.vis - fade);
      v.holder.visible = v.vis > 0.001;
      const hidden = v.visTarget === 0;
      if (hidden && !v.holder.visible) {
        if (!c.alive) { v.gone = true; dropFade(v); } // 見えないところで倒れた鬼は、そのまま消す
        continue;
      }
      if (!c.alive && v.deathAt === null) beginDeath(v, now, !p.alive);
      // 位置：前と今のあいだを補間（見えなくなっていく敵は、最後に見えた位置のまま）
      const x = hidden ? v.lx : lerp(p.x, c.x, a), y = hidden ? v.ly : lerp(p.y, c.y, a);
      v.lx = x; v.ly = y;
      const w = worldOf(x, y);
      const dx = w.x - v.wx, dz = w.z - v.wz;
      v.wx = w.x; v.wz = w.z;
      // 吹っ飛ばされている途中：飛びはじめの位置から、いまの位置へ（強射は矢が届くまで飛びはじめの位置で待つ）
      let kp = null, drawX = w.x, drawZ = w.z, hop = 0;
      if (v.knock && (hidden || !c.alive)) v.knock = null;
      if (v.knock) {
        const kn = v.knock;
        const q = (fxNow - kn.t0) / kn.dur;
        if (q >= 1) v.knock = null;
        else {
          const e = q <= 0 ? 0 : 1 - (1 - q) * (1 - q);
          drawX = kn.ox + (w.x - kn.ox) * e;
          drawZ = kn.oz + (w.z - kn.oz) * e;
          if (q > 0) {
            kp = v.knockPose; // 使い回し（毎フレーム作らない）
            kp.kind = kn.kind; kp.p = q;
            const H = kn.kind === 'shove' ? 0.12 : kn.kind === 'lunge' ? 0.08 : kn.kind === 'powerShot' ? 1.1 : 0.85;
            hop = H * Math.sin(Math.PI * q);
          }
        }
      }
      v.px = drawX; v.pz = drawZ;
      const knocked = v.knock !== null;
      const moving = !hidden && !knocked && Math.abs(c.x - p.x) + Math.abs(c.y - p.y) > 1e-4 && c.alive;
      const k = 1 - Math.exp(-dt * 8);
      v.move = lerp(v.move, moving ? 1 : 0, dt === 0 ? 1 : k);
      const gy = groundHeight(battle.map, x, y, battle.objects); // 坂はなめらかに、浅瀬は少し沈む、橋の上は橋の高さ
      v.groundY = v.groundY === null ? gy : lerp(v.groundY, gy, 1 - Math.exp(-dt * 10));
      v.holder.position.set(drawX, v.groundY + hop, drawZ);
      // 向き：吹っ飛ばされている途中は飛んできたほう（後ろへ宙返り）→ 攻撃した相手 → 移動の方向
      let want = null;
      const kn = v.knock;
      if (kn && kn.kind !== 'lunge' && (w.x - kn.ox) ** 2 + (w.z - kn.oz) ** 2 > 1e-4) want = Math.atan2(kn.ox - w.x, kn.oz - w.z);
      else if (v.face && now < v.faceUntil) want = Math.atan2(v.face.x - w.x, v.face.z - w.z);
      else if (moving && dx * dx + dz * dz > 1e-8) want = Math.atan2(dx, dz);
      if (want !== null) {
        v.baseHeading = want;
        v.heading = angleLerp(v.heading, want, dt === 0 ? 1 : 1 - Math.exp(-dt * 12));
      } else if (c.alive && !v.action && v.deathAt === null) {
        // 止まっているあいだは、少しだけカメラ（+Z、向き 0）のほうへ振り向いて顔を見せる（見た目だけ）
        const idle = angleLerp(v.baseHeading, 0, IDLE_FACE_BLEND);
        v.heading = angleLerp(v.heading, idle, dt === 0 ? 1 : 1 - Math.exp(-dt * 3));
      }
      v.body.rotation.y = v.heading;
      // 大きさ（倒すほど大きく。大きくなった瞬間は弾ませる）
      if ((c.scale ?? 1) > v.grownScale) { v.grownScale = c.scale; v.grownAt = now; }
      const gp = (now - v.grownAt) / GROW_POP_SECONDS;
      const pop = gp >= 0 && gp < 1 ? 1 + 0.3 * Math.sin(Math.PI * gp) * (1 - gp) : 1;
      v.holder.scale.setScalar(growthDisplayScale(lerp(p.scale ?? 1, c.scale ?? 1, a)) * pop);
      // 体力バー（自軍だけ。相手は reveal() のあと）
      if (v.deathAt === null && (v.own || revealed)) {
        const r = Math.max(0, Math.min(1, c.hp / c.maxHp));
        v.bar.scale.x = BAR_W * r;
        v.bar.material = r > 0.5 ? barMats.hi : r > 0.25 ? barMats.mid : barMats.lo;
        v.bar.visible = v.barBg.visible = true;
      }
      // 動き
      let action = null;
      if (v.action) {
        const ap = ((v.action.fx ? fxNow : now) - v.action.start) / actionSeconds(v.action.role, v.action.kind);
        if (ap >= 1) v.action = null; else action = { role: v.action.role, p: ap, kind: v.action.kind };
      }
      let special = null;
      if (v.specialAt !== null) {
        special = (now - v.specialAt) / SPECIAL_SECONDS;
        if (special >= 1) { v.specialAt = null; special = null; }
      }
      const hit = Math.max(
        now < v.hitAt ? 0 : Math.max(0, 1 - (now - v.hitAt) / HIT_SECONDS),
        fxNow < v.skillHitAt ? 0 : Math.max(0, 1 - (fxNow - v.skillHitAt) / HIT_SECONDS), // 技の当たり（強射は矢が届いてから）
      );
      const death = v.deathAt === null ? null : (now - v.deathAt) / DEATH_SECONDS;
      const pose = computePose({ t: now, phase: v.phase, move: v.move, action, hit, death, special, knock: kp });
      applyPose(v.inst, pose, v.tpl.cfg.side);
      if (v.dress) v.dress.update(now);
      if (death !== null || v.vis < 1) ensureFade(v);
      else dropFade(v);
      if (v.fadeMat) v.fadeMat.opacity = pose.opacity * v.vis;
      if (death !== null && death >= 1) {
        v.gone = true;
        v.holder.visible = false;
        dropFade(v);
      }
    }
    if (tagged.length) updateTags(now, dt);
  }

  // 名札：出す・消す（薄さ）と、出ている札の並べかえ（出ている札がなければ並べかえない）
  function updateTags(_now, dt) {
    tagClock += dt;
    const now = tagClock;
    if (rollPending) {
      rollPending = false;
      tagShow.rollCall(tagged.map((v) => v.id), now);
    }
    if (!tagShow.any(now)) {
      for (const v of tagged) v.tag.sprite.visible = false;
      return;
    }
    for (const v of tagged) {
      const a = v.deathAt === null && !v.gone ? tagShow.alpha(v.id, now) : 0;
      const s = v.tag.sprite;
      if (a > 0 && !s.visible) v.tag.size = 0; // 出たばかりの札は、前の置き場所から動かさずにすぐ置く
      s.visible = a > 0;
      s.material.opacity = a;
    }
    layoutTags(tagScene, camera, dt === 0 ? 1 : 1 - Math.exp(-dt * 16), tagOpts); // 置き場所を変えたときは約 0.2 秒で動く
  }

  // 始まりの名乗り：次の update の時刻から、名前のある札をみな ROLL_CALL 秒出す
  function rollCall() { rollPending = true; }

  // 画面のタップ（clientX, clientY）の近くの、自軍の名前のある鬼の id か null（札はまだ出さない：showName で出す）。
  // 当たりは体だけ：足から頭のてっぺんまでの、画面の上のたて長の楕円（game/nameTags.js の pickNamedUnit）。
  // 体のすぐ横・まわりのタップは今までどおり移動になる。tagsOn が false なら札がないので null
  const _tp = new THREE.Vector3();
  function namedAt(clientX, clientY) {
    if (!tagged.length || !camera || !canvas) return null;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    camera.updateMatrixWorld();
    const cands = [];
    const sx = () => r.left + (_tp.x + 1) / 2 * r.width, sy = () => r.top + (1 - _tp.y) / 2 * r.height;
    for (const v of tagged) {
      const alive = v.deathAt === null && !v.gone && v.holder.visible;
      v.holder.localToWorld(_tp.set(0, 0, 0)).project(camera);
      const fx = sx(), fy = sy();
      v.holder.localToWorld(_tp.set(0, FIGURE_H, 0)).project(camera);
      cands.push({ id: v.id, own: v.own, named: true, alive, fx, fy, hx: sx(), hy: sy() });
    }
    return pickNamedUnit(cands, clientX, clientY);
  }
  // その鬼の札を出す（出ていれば消しはじめる）
  function showName(id) {
    if (id !== null && id !== undefined) tagShow.tap(id, tagClock);
  }
  // 当たりを見て、当たれば札を出す（テスト・開発用の近道）。出した・消した鬼の id か null
  function tapName(clientX, clientY) {
    const id = namedAt(clientX, clientY);
    showName(id);
    return id;
  }

  // 試合が終わったら、相手の体力バーと将の冠も出してよい
  function reveal() {
    revealed = true;
    for (const v of views.values()) {
      if (v.own || !v.isGeneral || v.gone) continue;
      v.mark = new THREE.Sprite(crownMat);
      v.mark.scale.setScalar(0.5 * Math.sqrt(BADGE));
      v.mark.position.y = MARK_Y;
      v.mark.renderOrder = 10;
      v.mark.visible = v.deathAt === null;
      v.holder.add(v.mark);
    }
  }

  function dispose() {
    for (const v of views.values()) {
      dropFade(v);
      if (v.tag) v.tag.dispose();
      if (v.dress) v.dress.dispose(); // 着せかえの材質から、もとの（薬の）材質に戻す
      v.inst.mesh.skeleton.dispose(); // 鬼ごとの骨の行列テクスチャ
    }
    parent.remove(group);
    for (const d of shared) d.dispose();
    if (dressCache) dressCache.dispose();
    views.clear();
  }

  return { update, reveal, dispose, group, views, namedAt, showName, tapName, rollCall, tagShow, resize };
}

// シミュレーションのユニットから、表示に使う項目だけの写しを作る
export function snapshotUnits(units) {
  return units.map((u) => ({
    id: u.id, x: u.x, y: u.y, alive: u.alive, scale: u.scale, role: u.role, team: u.team, potion: u.potion,
    isGeneral: u.isGeneral, isStrategist: u.isStrategist, hp: u.hp, maxHp: u.maxHp,
  }));
}

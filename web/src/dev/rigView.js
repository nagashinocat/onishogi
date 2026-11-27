// 開発用：骨入りと動きの確認。index.html?view=rig&mode=<poses|weights|battle>
//  poses   … 8体を横に並べ、待機・移動・攻撃（ため／打つ）を止めた時刻で描く
//  weights … 頂点を一番強い骨の色で塗る（根=灰 胴=緑 頭=黄 武器側の腕=赤 反対の腕=青）。正面・横・打つ姿勢
//  battle  … 本物の戦闘を進めて、戦場の上で createUnitViews を動かす（&tick=止める刻み）
import * as THREE from 'three';
import { loadOniModels, riggedTemplate, instantiate, createUnitViews, snapshotUnits } from '../render/units.js';
import { applyPose, computePose, weightDebugColors } from '../render/rig.js';
import { MODEL_KEYS } from '../render/rigConfig.js';
import { createScene } from '../render/scene.js';
import { createBattle, stepBattle } from '../../../src/sim/battle.js';
import { presetFormation } from '../../../src/sim/formations.js';
import { TICKS_PER_SEC } from '../../../src/sim/constants.js';

const ORDER = ['red-melee', 'red-balance', 'red-ranged', 'red-healer', 'blue-melee', 'blue-balance', 'blue-ranged', 'blue-healer'];
const STRIKE = { melee: 0.62, balance: 0.45, ranged: 0.5, healer: 0.68 };
const WINDUP = { melee: 0.36, balance: 0.2, ranged: 0.3, healer: 0.3 };

function label(root, text, css) {
  const d = document.createElement('div');
  d.textContent = text;
  d.style.cssText = `position:fixed;font:600 13px system-ui,sans-serif;color:#223;${css}`;
  root.appendChild(d);
}

function stage(root) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  root.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef4f8);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8e4d0, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(2, 5, 6);
  scene.add(sun);
  return { canvas, renderer, scene };
}

let ORDER_USED = ORDER;
function grid(root, models, rows, colW, rowH, setup) {
  const ORDER = ORDER_USED;
  const pick = new URLSearchParams(location.search).get('rows');
  if (pick) rows = pick.split(',').map((i) => rows[Number(i)]);
  const single = ORDER.length === 1; // 1体だけなら、行を横に並べる
  const { renderer, scene } = stage(root);
  const W = (single ? rows.length : ORDER.length) * colW, H = (single ? 1 : rows.length) * rowH;
  const aspect = innerWidth / innerHeight;
  const halfH = Math.max(H / 2, W / 2 / aspect) * 1.02;
  const cam = new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 0.1, 50);
  cam.position.set(0, single ? 0 : 1.2, 12); // 1体のときは真横から（目盛りがずれないように）
  cam.lookAt(0, 0, 0);
  ORDER.forEach((key, c) => {
    rows.forEach((row, r) => {
      const tpl = riggedTemplate(models, key);
      const inst = instantiate(tpl);
      if (single) inst.object.position.set((r - (rows.length - 1) / 2) * colW, 0, 0);
      else inst.object.position.set((c - (ORDER.length - 1) / 2) * colW, (rows.length - 1) / 2 * rowH - r * rowH, 0);
      setup(inst, tpl, key, row);
      scene.add(inst.object);
      if (single) {
        // 目盛り（0.1 ごと、0.5 ごとに濃く）。モデルの座標を読むため
        const g = new THREE.GridHelper(2, 20, 0x99a0aa, 0xcfd6de);
        g.rotation.x = Math.PI / 2;
        g.position.copy(inst.object.position).add(new THREE.Vector3(0, 0, -1.5));
        scene.add(g);
      }
    });
  });
  const halfW = halfH * aspect;
  const at = (x) => ((x + halfW) / (2 * halfW)) * 100;
  if (!single) ORDER.forEach((key, c) => label(root, key, `top:4px;left:${at((c - (ORDER.length - 1) / 2) * colW)}%;transform:translateX(-50%)`));
  else label(root, ORDER[0], 'top:4px;left:50%;transform:translateX(-50%)');
  if (single) rows.forEach((row, r) => label(root, row.name, `top:24px;left:${at((r - (rows.length - 1) / 2) * colW)}%;transform:translateX(-50%)`));
  else rows.forEach((row, r) => label(root, row.name, `left:6px;top:${((r + 0.5) / rows.length) * 100}%`));
  renderer.render(scene, cam);
}

function posesView(root, models, query) {
  // set=2：被弾・倒れる・必殺技
  const rows = query.get('set') === '2' ? [
    { name: '被弾', pose: () => ({ t: 0.9, hit: 1 }) },
    { name: '倒れる', pose: () => ({ t: 0.9, death: 0.42 }) },
    { name: '必殺技', pose: () => ({ t: 0.9, special: 0.22 }) },
  ] : [
    { name: '待機', pose: () => ({ t: 0.9 }) },
    { name: '移動', pose: () => ({ t: 0.18, move: 1 }) },
    { name: '攻撃(ため)', pose: (role) => ({ t: 0.9, action: { role, p: WINDUP[role] } }) },
    { name: '攻撃(打つ)', pose: (role) => ({ t: 0.9, action: { role, p: STRIKE[role] } }) },
  ];
  grid(root, models, rows, 2.2, 2.35, (inst, tpl, key, row) => {
    const role = key.split('-')[1];
    inst.object.rotation.y = 0.75; // 斜め前から（振る動きが見えるように）
    const pose = computePose(row.pose(role));
    applyPose(inst, pose, tpl.cfg.side);
    if (pose.opacity < 1) {
      inst.mesh.material = inst.mesh.material.clone();
      inst.mesh.material.transparent = true;
      inst.mesh.material.opacity = pose.opacity;
    }
  });
}

// 薬師の瓶の色：回復（元の色）・毒（緑）・火薬（黒っぽい）
function potionsView(root, models) {
  const { renderer, scene } = stage(root);
  const keys = ['red-healer', 'blue-healer'];
  const potions = ['heal', 'poison', 'bomb'];
  const aspect = innerWidth / innerHeight;
  const halfH = 1.15;
  const cam = new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 0.1, 50);
  cam.position.set(0, 0.3, 12);
  cam.lookAt(0, 0, 0);
  keys.forEach((key, r) => potions.forEach((p, c) => {
    const tpl = riggedTemplate(models, key);
    const inst = instantiate(tpl);
    inst.mesh.material = tpl.potionMaterials[p];
    inst.object.position.set((r * 3 + c - 2.5) * 1.75 / 1.0 * 0.62, 0, 0);
    inst.object.scale.setScalar(0.62);
    scene.add(inst.object);
    label(root, `${key} ${p}`, `top:6px;left:${(((r * 3 + c - 2.5) * 1.085 + halfH * aspect) / (2 * halfH * aspect)) * 100}%;transform:translateX(-50%)`);
  }));
  renderer.render(scene, cam);
}

function weightsView(root, models) {
  const debugGeos = new Map();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const rows = [
    { name: '絵(正面)', rot: 0, tex: true },
    { name: '正面', rot: 0 },
    { name: '絵(武器側)', rot: null, tex: true },
    { name: '武器側', rot: null },
    { name: '後ろ', rot: Math.PI },
    { name: '打つ(正面)', rot: 0, strike: true },
    { name: '打つ(横)', rot: null, strike: true },
  ];
  grid(root, models, rows, 2.0, 2.0, (inst, tpl, key, row) => {
    inst.object.rotation.y = row.rot === null ? (tpl.cfg.side < 0 ? Math.PI / 2 : -Math.PI / 2) : row.rot;
    if (row.tex) return;
    let g = debugGeos.get(key);
    if (!g) {
      g = inst.mesh.geometry.clone();
      g.setAttribute('color', weightDebugColors(g));
      debugGeos.set(key, g);
    }
    inst.mesh.geometry = g;
    inst.mesh.material = mat;
    // 武器側を正面に向ける（武器が x<0 なら +90° 回す）
    inst.object.rotation.y = row.rot === null ? (tpl.cfg.side < 0 ? Math.PI / 2 : -Math.PI / 2) : row.rot;
    const role = key.split('-')[1];
    if (row.strike) applyPose(inst, computePose({ t: 0.9, action: { role, p: STRIKE[role] } }), tpl.cfg.side);
  });
}

function army(slots, formation, general, strategist, potions) {
  return { slots, formation: presetFormation(formation), general, strategist, schemes: [], potions };
}

function battleView(root, models, query) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  root.appendChild(canvas);
  const viewTeam = query.get('team') === 'blue' ? 'blue' : 'red';
  const sc = createScene(canvas, { mapId: query.get('map') || 'heigen', viewTeam });
  const slots = ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'healer', 'healer'];
  const potions = [null, null, null, null, null, null, null, 'heal', 'poison', 'bomb'];
  const battle = createBattle({
    seed: 7, mapId: query.get('map') || 'heigen',
    red: army(slots, 'gyorin', 2, 9, [...potions.slice(0, 9), null]),
    blue: army(slots, 'houen', 3, null, potions),
  });
  const views = createUnitViews(sc, models, battle, viewTeam);
  const stopAt = Number(query.get('tick') || 0);
  const dt = 1 / TICKS_PER_SEC;
  let prev = snapshotUnits(battle.units);
  let curr = prev;
  let now = 0;
  views.update(prev, curr, 1, [], now);
  // 止める刻みまでは、刻みごとに4回描くつもりで時間を進める
  const step = () => {
    const from = battle.events.length;
    prev = curr;
    stepBattle(battle, { red: battle.tick === 0 ? [{ kind: 'move', x: 10, y: 22 }] : [], blue: [] });
    curr = snapshotUnits(battle.units);
    const evs = battle.events.slice(from);
    for (let i = 1; i <= 4; i++) { now += dt / 4; views.update(prev, curr, i / 4, i === 1 ? evs : [], now); }
  };
  while (battle.tick < stopAt && !battle.result) step();
  sc.resize();
  sc.render(now);
  window.__battle = battle;
  window.__views = views;
  if (query.get('run')) {
    let acc = 0, last = performance.now();
    const loop = (t) => {
      acc += Math.min(0.1, (t - last) / 1000); last = t;
      while (acc >= dt && !battle.result) { const before = battle.events.length; prev = curr; stepBattle(battle, {}); curr = snapshotUnits(battle.units); acc -= dt; pending = battle.events.slice(before); }
      now = t / 1000;
      views.update(prev, curr, acc / dt, pending, now);
      pending = [];
      sc.render(now);
      requestAnimationFrame(loop);
    };
    let pending = [];
    requestAnimationFrame(loop);
  }
}

export async function mount(root, query) {
  const models = await loadOniModels();
  const failed = MODEL_KEYS.filter((k) => models.get(k).fallback);
  if (query.get('fallback')) for (const k of MODEL_KEYS) models.set(k, { fallback: true, scene: null });
  if (failed.length) console.warn('fallback models:', failed.join(','));
  const mode = query.get('mode') || 'poses';
  if (query.get('only')) ORDER_USED = query.get('only').split(',');
  if (mode === 'weights') weightsView(root, models);
  else if (mode === 'battle') battleView(root, models, query);
  else if (mode === 'potions') potionsView(root, models);
  else posesView(root, models, query);
  window.__ready = true;
}

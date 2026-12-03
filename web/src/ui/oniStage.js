// 鬼を1体、大きく見せる3Dの小窓。作戦の着せかえ・福引の当たり・図鑑が同じものを使う。
//   const stage = mountOniStage(container, { key: 'red-melee', looks, name, tagStyle, potion, turn: true });
//   stage.set({ key?, looks?, name?, tagStyle?, potion? });  stage.dispose();
// 光と renderer の作りはタイトルの絵（screens/title.js）にならう。WebGL が使えないときは役職の字の丸い駒を出して止まらない。
// 画面が隠れているとき（document.hidden・窓が見えていない・大きさ0）は描かない。
import * as THREE from 'three';
import './dressup.css';
import { getOniModels, releaseOniModelsGpu } from '../render/modelCache.js';
import { riggedTemplate, instantiate } from '../render/units.js';
import { applyPose, computePose } from '../render/rig.js';
import { applyDress, createDressCache, createNameTag, TAG_ASPECT } from '../render/dressup.js';
import { ROLE_GLYPH } from '../game/text.js';
import { stageFraming, STAGE_FOV } from './stageFraming.js';
export { stageFraming };

const FIGURE_H = 1.9; // モデルの背の高さ（m）。足は -0.95、頭のてっぺんは +0.95
const FEET = 0.95;
const TAG_W = 1.1; // 近くの名札の横（m）。戦場（背の高さの約4割）より大きく、約6割
const TAG_GAP = 0.1;
const START_YAW = 0.45;

// 同時に生きている小窓の数。使い回しのモデルを GPU から外す releaseOniModelsGpu は、
// 「ほかに生きている renderer からも外れる」ので、最後の1つが閉じるときにだけ呼ぶ
let live = 0;

const el = (tag, cls, text) => {
  const d = document.createElement(tag);
  d.className = cls;
  if (text !== undefined) d.textContent = text;
  return d;
};

// 役職の字の丸い駒（作戦画面の駒 .st-piece と同じ見た目）
function createPiece(key) {
  const [team, role] = String(key).split('-');
  const p = el('div', `os-piece os-team-${team === 'blue' ? 'blue' : 'red'} os-role-${role}`);
  p.setAttribute('role', 'img');
  p.setAttribute('aria-label', `${team === 'blue' ? '青' : '赤'}の${ROLE_GLYPH[role] ?? ''}の鬼`);
  p.append(el('span', 'os-piece-glyph', ROLE_GLYPH[role] ?? '?'));
  return p;
}

export function mountOniStage(container, opts = {}) {
  const state = {
    key: opts.key ?? 'red-melee',
    looks: opts.looks ?? {},
    name: opts.name ?? '',
    tagStyle: opts.tagStyle ?? null,
    potion: opts.potion ?? null,
  };
  const turn = opts.turn !== false;
  const paintHappi = !!opts.paintHappi; // 法被を戦場と同じ塗りで見せる（見くらべ用。ふだんは殻）
  const root = el('div', 'os-stage');
  container.appendChild(root);
  live++;

  let disposed = false;
  let gl = null; // { renderer, scene, camera, canvas, cache, models, ... }
  let fallback = null;
  let raf = 0;
  let onScreen = true;
  let yaw = START_YAW;
  let cleanups = [];

  function showFallback() {
    if (fallback || disposed) return;
    fallback = createPiece(state.key);
    root.appendChild(fallback);
  }
  function refreshFallback() {
    if (!fallback) return;
    fallback.remove();
    fallback = null;
    showFallback();
  }

  // ---- 鬼1体（とその着せかえ・名札）の作りなおし ----
  let figure = null; // { inst, dress, tag, tpl }
  function clearFigure() {
    if (!figure) return;
    figure.tag?.dispose();
    figure.dress?.dispose();
    figure.inst.mesh.skeleton?.dispose(); // 骨の画像（boneTexture）は鬼ごとに作られるので、ここで捨てる
    figure.inst.object.removeFromParent();
    figure = null;
  }
  function buildTag() {
    figure.tag?.dispose();
    figure.tag = null;
    const name = String(state.name ?? '');
    if (!name) return;
    const tag = createNameTag(name, state.tagStyle);
    tag.sprite.scale.set(TAG_W, TAG_W * TAG_ASPECT, 1);
    const head = figure.dress.top !== null ? figure.dress.top + FEET : FIGURE_H;
    tag.baseY = head + TAG_GAP + (TAG_W * TAG_ASPECT) / 2;
    tag.sprite.position.set(0, tag.baseY, 0);
    gl.holder.add(tag.sprite);
    figure.tag = tag;
  }
  function frame() {
    const l = state.looks ?? {};
    const f = stageFraming(FIGURE_H, !!l.pole, !!l.top, gl.aspect);
    gl.camera.position.set(0, f.lookY + f.dist * 0.08, f.dist);
    gl.camera.lookAt(0, f.lookY, 0);
  }
  function buildFigure() {
    clearFigure();
    const tpl = riggedTemplate(gl.models, state.key);
    const inst = instantiate(tpl);
    inst.object.position.y = FEET;
    inst.object.rotation.y = yaw;
    gl.holder.add(inst.object);
    if (state.key.endsWith('healer') && state.potion && tpl.potionMaterials?.[state.potion]) {
      inst.mesh.material = tpl.potionMaterials[state.potion]; // 髪の色は差しかえた材質の上にかかる
    }
    const dress = applyDress(inst, tpl, state.looks ?? {}, { cache: gl.cache, paintHappi });
    figure = { inst, dress, tag: null, tpl };
    buildTag();
    frame();
  }

  // ---- 描く ----
  const visible = () => !document.hidden && onScreen && gl.canvas.clientWidth > 0 && gl.canvas.clientHeight > 0;
  function resize() {
    const w = gl.canvas.clientWidth, h = gl.canvas.clientHeight;
    if (!w || !h) return;
    gl.renderer.setSize(w, h, false);
    gl.aspect = w / h;
    gl.camera.aspect = gl.aspect;
    gl.camera.updateProjectionMatrix();
    frame();
  }
  const t0 = performance.now();
  function tick(now) {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    if (!gl || !figure || !visible()) return;
    try {
      const t = (now - t0) / 1000;
      applyPose(figure.inst, computePose({ t }), figure.tpl.cfg.side);
      figure.dress.update(t);
      figure.inst.object.rotation.y = yaw;
      gl.renderer.render(gl.scene, gl.camera);
    } catch (e) {
      // 描けなくなったら止めて、駒に切りかえる（毎フレーム投げ続けない）
      console.warn('oni stage stopped', e);
      cancelAnimationFrame(raf);
      teardownGl();
      showFallback();
    }
  }

  function teardownGl() {
    const g = gl;
    gl = null;
    if (!g) return;
    for (const c of cleanups) c();
    cleanups = [];
    clearFigure();
    g.cache.dispose();
    g.hill.geometry.dispose(); g.hill.material.dispose();
    g.canvas.remove();
    if (live <= 1) releaseOniModelsGpu(); // ほかに生きている小窓がなければ、使い回しのモデルを外す
    g.renderer.dispose();
    g.renderer.forceContextLoss?.();
  }

  function setupGl(models) {
    let renderer;
    const canvas = document.createElement('canvas');
    canvas.className = 'os-canvas';
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch (e) {
      console.warn('oni stage: no WebGL', e);
      showFallback();
      return;
    }
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.NeutralToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff4ee, 0xe8c0c8, 1.35));
    const sun = new THREE.DirectionalLight(0xffe6cc, 1.9);
    sun.position.set(-3, 6, 7);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(STAGE_FOV, 1, 0.1, 50);
    const holder = new THREE.Group();
    scene.add(holder);
    // 足もとの夕焼け色の丸い土
    const hill = new THREE.Mesh(new THREE.CircleGeometry(0.9, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xc99aa2 }));
    hill.position.y = -0.01;
    holder.add(hill);
    root.appendChild(canvas);
    gl = { renderer, scene, camera, canvas, holder, hill, models, cache: createDressCache(), aspect: 1 };
    resize();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);
      cleanups.push(() => ro.disconnect());
    }
    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver((es) => { for (const e of es) onScreen = e.isIntersecting; });
      io.observe(root);
      cleanups.push(() => io.disconnect());
    }
    if (turn) {
      // 指で左右に回す（たてのスクロールはじゃましない）
      canvas.classList.add('turn');
      let drag = null;
      const down = (e) => { drag = { x: e.clientX, yaw }; canvas.setPointerCapture?.(e.pointerId); };
      const move = (e) => { if (drag) yaw = drag.yaw + (e.clientX - drag.x) * 0.012; };
      const up = () => { drag = null; };
      canvas.addEventListener('pointerdown', down);
      canvas.addEventListener('pointermove', move);
      canvas.addEventListener('pointerup', up);
      canvas.addEventListener('pointercancel', up);
      cleanups.push(() => {
        canvas.removeEventListener('pointerdown', down);
        canvas.removeEventListener('pointermove', move);
        canvas.removeEventListener('pointerup', up);
        canvas.removeEventListener('pointercancel', up);
      });
    }
    try {
      buildFigure();
    } catch (e) {
      console.warn('oni stage: build failed', e);
      teardownGl();
      showFallback();
      return;
    }
    raf = requestAnimationFrame(tick);
  }

  try {
    getOniModels().then((models) => {
      if (disposed) return;
      setupGl(models);
    }).catch((e) => {
      console.warn('oni stage: models failed', e);
      showFallback();
    });
  } catch (e) {
    showFallback();
  }

  return {
    set(next = {}) {
      if (disposed) return;
      let rebuild = false, tag = false;
      if (next.key !== undefined && next.key !== state.key) { state.key = next.key; rebuild = true; }
      if (next.looks !== undefined) { state.looks = next.looks ?? {}; rebuild = true; }
      if (next.potion !== undefined && next.potion !== state.potion) { state.potion = next.potion; rebuild = true; }
      if (next.name !== undefined && next.name !== state.name) { state.name = next.name; tag = true; }
      if (next.tagStyle !== undefined && next.tagStyle !== state.tagStyle) { state.tagStyle = next.tagStyle; tag = true; }
      if (fallback) { if (rebuild) refreshFallback(); return; }
      if (!gl) return; // 読みこみ中：状態だけ更新（できあがりで反映される）
      try {
        if (rebuild) buildFigure(); // 古い鬼・着せかえ・名札は buildFigure の先頭で捨てる（置き場 cache は使い回す）
        else if (tag && figure) { buildTag(); frame(); }
      } catch (e) {
        console.warn('oni stage: set failed', e);
        teardownGl();
        showFallback();
      }
    },
    // 開発・確認用：いまの GPU の物の数と、場面の中の数
    debug() {
      return gl ? { geometries: gl.renderer.info.memory.geometries, textures: gl.renderer.info.memory.textures, children: gl.holder.children.length, fallback: false } : { fallback: !!fallback };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      teardownGl();
      live--;
      root.remove();
      fallback = null;
    },
  };
}

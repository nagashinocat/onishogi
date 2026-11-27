// タイトル：ゲーム名「鬼合戦」、小さな3Dの鬼たち、「ひとりで遊ぶ」「作戦コードで対戦」「遊び方」。
// 作戦コードで対戦：作戦コード（またはリンク）を貼って挑戦状を開く／「作戦リンクを作る」。遊び方（Task 10）は仮のシート。
// params: { onReady?（絵が描けたら、または描けなかったら呼ぶ）, notice?（上に出すお知らせ）, sheet?: 'code'（開発・撮影用） }
import * as THREE from 'three';
import '../ui/menu.css';
import { showScreen } from '../router.js';
import { getOniModels } from '../render/modelCache.js';
import { riggedTemplate, instantiate } from '../render/units.js';
import { applyPose, computePose, ACTION_SECONDS } from '../render/rig.js';
import { openSheet as openMenuSheet, button as plainButton } from '../ui/sheet.js';
import { openChallengeFromText, openMakeChallenge } from './challenge.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// 絵の鬼たち：[モデル, x, z, 向き(rad), 攻撃の動きをくり返す間隔(秒)|null, ずれ]
const CAST = [
  ['red-melee', -1.05, 0.45, 0.5, 2.6, 0],
  ['red-healer', -2.25, -0.7, 0.35, null, 1.3],
  ['blue-balance', 1.05, 0.4, -0.5, null, 2.1],
  ['blue-ranged', 2.3, -0.75, -0.4, 3.1, 0.7],
];
const HALF_W = 2.95; // 画面の幅に収める横の半分（m）
const HALF_H = 1.45; // 縦の半分（m）
const LOOK = new THREE.Vector3(0, 0.85, 0);
const VIEW_DIR = new THREE.Vector3(0, 0.2, 1).normalize();

function mountIllustration(canvas, onDone) {
  let raf = 0;
  let renderer = null;
  let disposed = false;
  const disposables = [];
  const finish = (() => { let done = false; return () => { if (!done) { done = true; onDone(); } }; })();

  getOniModels().then((models) => {
    if (disposed) return;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.NeutralToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xdcefd0, 1.35));
    const sun = new THREE.DirectionalLight(0xfff1dc, 1.9);
    sun.position.set(-3, 6, 7);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);

    // 草の丘と、鬼の足もとの丸い影
    const hillGeo = new THREE.CircleGeometry(3.9, 48).rotateX(-Math.PI / 2);
    const hillMat = new THREE.MeshLambertMaterial({ color: 0x9fe68a });
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.scale.set(1, 1, 0.55);
    scene.add(hill);
    const shadowGeo = new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x2a6030, transparent: true, opacity: 0.22, depthWrite: false });
    disposables.push(hillGeo, hillMat, shadowGeo, shadowMat);

    const oni = CAST.map(([key, x, z, rot, every, phase]) => {
      const tpl = riggedTemplate(models, key);
      const inst = instantiate(tpl);
      inst.object.position.set(x, 0.95, z);
      inst.object.rotation.y = rot;
      scene.add(inst.object);
      const sh = new THREE.Mesh(shadowGeo, shadowMat);
      sh.position.set(x, 0.01, z);
      scene.add(sh);
      return { inst, side: tpl.cfg.side, role: key.split('-')[1], every, phase };
    });

    const resize = () => {
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // 鬼たちが幅にも高さにも収まる距離
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const dist = Math.max(HALF_W / (tanV * camera.aspect), HALF_H / tanV);
      camera.position.copy(LOOK).addScaledVector(VIEW_DIR, dist);
      camera.lookAt(LOOK);
    };
    resize();
    globalThis.addEventListener?.('resize', resize);
    disposables.push({ dispose: () => globalThis.removeEventListener?.('resize', resize) });

    const t0 = performance.now();
    const frame = (now) => {
      if (disposed) return;
      raf = requestAnimationFrame(frame);
      try {
        const t = (now - t0) / 1000;
        for (const o of oni) {
          let action = null;
          if (o.every) {
            const k = (t + o.phase) % o.every;
            const len = ACTION_SECONDS[o.role];
            if (k < len) action = { role: o.role, p: k / len };
          }
          applyPose(o.inst, computePose({ t, phase: o.phase, action }), o.side);
        }
        renderer.render(scene, camera);
      } catch (e) {
        // 描けなくなったら止めて、絵を隠す（毎フレーム投げ続けないように）
        cancelAnimationFrame(raf);
        disposed = true;
        console.warn('title illustration stopped', e);
        canvas.classList.add('failed');
      }
    };
    frame(t0);
    finish();
  }).catch((e) => {
    console.warn('title illustration failed', e);
    canvas.classList.add('failed');
    finish();
  });

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    for (const d of disposables) d.dispose();
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}

// 下から出る仮のシート
function openSheet(screen, title, paragraphs) {
  const veil = el('div', 'menu-veil');
  const sheet = el('div', 'menu-sheet');
  sheet.append(el('div', 'menu-sheet-title', title));
  for (const p of paragraphs) sheet.append(el('p', 'menu-sheet-text', p));
  const close = el('button', 'menu-btn primary', '閉じる');
  close.type = 'button';
  const shut = () => { veil.remove(); sheet.remove(); };
  close.addEventListener('click', shut);
  veil.addEventListener('click', shut);
  sheet.append(close);
  screen.append(veil, sheet);
}

// 作戦コードで対戦：受けとったコードを貼る欄と、自分で挑戦状を作るボタン
function openCodeSheet(screen) {
  openMenuSheet(screen, '作戦コードで対戦', (sheet, close) => {
    sheet.classList.add('cd-sheet');
    sheet.append(el('p', 'menu-sheet-text', '友だちからもらった作戦コード（またはリンク）を貼りつけてください。'));
    const input = el('textarea', 'cd-input');
    input.rows = 3;
    input.spellcheck = false;
    input.placeholder = '作戦コード';
    const error = el('div', 'cd-error');
    input.addEventListener('input', () => { error.textContent = ''; });
    const go = plainButton('この挑戦状と戦う', 'menu-btn primary', () => {
      if (!input.value.trim()) { error.textContent = '作戦コードを貼りつけてください'; return; }
      const d = openChallengeFromText(input.value);
      if (!d.ok) error.textContent = 'コードが壊れています。もう一度コピーしてください';
    });
    sheet.append(input, error, go, el('div', 'cd-or', 'または'));
    const make = el('button', 'menu-btn');
    make.type = 'button';
    make.append(el('span', 'menu-btn-main', '作戦リンクを作る'), el('span', 'menu-btn-sub', '自分の軍で挑戦状を作って送る'));
    make.addEventListener('click', () => { close(); openMakeChallenge(screen); });
    sheet.append(make, plainButton('閉じる', 'menu-btn cd-close', close));
  });
}

export function mount(root, params = {}) {
  const screen = el('div', 'menu-screen tt-screen');

  const logo = el('div', 'tt-logo');
  logo.append(el('div', 'tt-kana', 'おにがっせん'), el('h1', 'tt-name', '鬼合戦'), el('div', 'tt-tag', '10体の鬼と、陣形と、計略と。'));

  const art = el('div', 'tt-art');
  const canvas = el('canvas', 'tt-canvas');
  art.append(canvas);

  const menu = el('div', 'tt-menu');
  const button = (text, sub, cls, fn) => {
    const b = el('button', `menu-btn ${cls}`);
    b.type = 'button';
    b.append(el('span', 'menu-btn-main', text));
    if (sub) b.append(el('span', 'menu-btn-sub', sub));
    b.addEventListener('click', fn);
    menu.append(b);
    return b;
  };
  button('ひとりで遊ぶ', '5つの戦場で CPU と合戦', 'primary big', () => showScreen('stageSelect'));
  const openCode = () => openCodeSheet(screen);
  button('作戦コードで対戦', '友だちの作戦と戦う', '', openCode);
  button('遊び方', null, '', () => openSheet(screen, '遊び方', [
    '10体の鬼で軍を作り、陣形・将・軍師・計略を決めて出陣します。',
    '敵の将を討つか、敵の砦を落とせば勝ち。3分たったら、残りの体力が多いほうの勝ちです。',
    '戦場をタップすると、全軍がそこへ向かいます。計略と必殺技は下のボタンから。',
  ]));

  screen.append(logo, art, menu);
  if (params.notice) {
    const n = el('div', 'tt-notice', params.notice);
    n.setAttribute('role', 'alert');
    screen.append(n);
  }
  root.appendChild(screen);
  if (params.sheet === 'code') openCode();
  const stop = mountIllustration(canvas, () => params.onReady?.());
  return () => { stop(); screen.remove(); };
}

// タイトル（メニュー）：小さめのロゴ、3Dの鬼たち、「ひとりで遊ぶ」「果たし状で対戦」「遊び方」「図鑑」「福引」。夕焼けの地に舞う花びら（festival.css）。
// 最初に開いたときはスタートの絵（start.js）のあとにここへ来る。ほかの画面から戻るときはここ。
// 果たし状で対戦：届いた果たし状（作戦コードかリンク）を貼って開く／「果たし状を書く」。遊び方は howto の画面。
// params: { onReady?（絵が描けたら、または描けなかったら呼ぶ）, notice?（上に出すお知らせ）, sheet?: 'code'（開発・撮影用） }
import * as THREE from 'three';
import '../ui/menu.css';
import '../ui/festival.css';
import { mountPetals } from '../ui/petals.js';
import { popChars } from '../ui/popFont.js';
import { showScreen } from '../router.js';
import { getOniModels, releaseOniModelsGpu } from '../render/modelCache.js';
import { riggedTemplate, instantiate } from '../render/units.js';
import { applyPose, computePose, ACTION_SECONDS } from '../render/rig.js';
import { el, openSheet, button as plainButton } from '../ui/sheet.js';
import { openChallengeFromText, openMakeChallenge } from './challenge.js';
import { knownCount } from '../game/discovery.js';
import { decodeErrorText } from '../game/share.js';
import { loadWardrobe } from '../game/wardrobe.js';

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
    scene.add(new THREE.HemisphereLight(0xfff4ee, 0xe8c0c8, 1.35));
    const sun = new THREE.DirectionalLight(0xffe6cc, 1.9);
    sun.position.set(-3, 6, 7);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);

    // 夕焼けの土の丘（花びらの色をまぜた）と、鬼の足もとの丸い影
    const hillGeo = new THREE.CircleGeometry(3.9, 48).rotateX(-Math.PI / 2);
    const hillMat = new THREE.MeshLambertMaterial({ color: 0xc99aa2 });
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.scale.set(1, 1, 0.55);
    scene.add(hill);
    const shadowGeo = new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x5a2a30, transparent: true, opacity: 0.22, depthWrite: false });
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
    if (import.meta.env.DEV) globalThis.__title = { renderer }; // 通しの確認（戻ってきたときにも鬼が描けているか）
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
    if (import.meta.env.DEV && globalThis.__title?.renderer === renderer) globalThis.__title = null;
    if (renderer) {
      releaseOniModelsGpu();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}

// 果たし状で対戦：届いた果たし状（作戦コードかリンク）を貼る欄と、自分で果たし状を書くボタン
function openCodeSheet(screen) {
  openSheet(screen, '果たし状で対戦', (sheet, close) => {
    sheet.classList.add('cd-sheet');
    sheet.append(el('p', 'menu-sheet-text', '届いた果たし状（コードかリンク）を貼る'));
    const input = el('textarea', 'cd-input');
    input.rows = 3;
    input.spellcheck = false;
    input.placeholder = '作戦コード（英数字）かリンク';
    const error = el('div', 'cd-error');
    input.addEventListener('input', () => { error.textContent = ''; });
    const go = plainButton('果たし状を開く', 'menu-btn primary', () => {
      if (!input.value.trim()) { error.textContent = '果たし状のコードかリンクを貼りつけてください'; return; }
      const d = openChallengeFromText(input.value);
      if (!d.ok) error.textContent = decodeErrorText(d.error, '果たし状が読めません。もう一度コピーしてください');
    });
    sheet.append(input, error, go, el('div', 'cd-or', 'または'));
    const make = el('button', 'menu-btn');
    make.type = 'button';
    make.append(el('span', 'menu-btn-main', '果たし状を書く'), el('span', 'menu-btn-sub', '自分の軍で果たし状を書いて友だちに送る'));
    make.addEventListener('click', () => { close(); openMakeChallenge(screen); });
    sheet.append(make, plainButton('閉じる', 'menu-btn cd-close', close));
  });
}

export function mount(root, params = {}) {
  const screen = el('div', 'menu-screen tt-screen fs-screen');
  mountPetals(screen, 8);

  const logo = el('div', 'tt-logo');
  const logoImg = el('img', 'tt-logo-img');
  logoImg.src = 'logo.webp';
  logoImg.alt = '鬼将鬼（おにしょうぎ）';
  logoImg.width = 800; logoImg.height = 278;
  const h1 = el('h1', 'tt-name-sr', '鬼将鬼');
  logo.append(h1, logoImg, el('div', 'tt-tag', '10体の鬼と、陣形と、計略と。'));

  const art = el('div', 'tt-art');
  const castle = el('div', 'tt-castle'); // 鬼たちのうしろに、夕焼けのお城（スタートの絵から切りぬき）
  castle.style.backgroundImage = 'url(castle.webp)'; // ページからの相対（公開先の置き場所によらない）
  art.append(castle);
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
  button('ひとりで遊ぶ', '6つの戦場で CPU と合戦', 'fs-btn big', () => showScreen('stageSelect'));
  const openCode = () => openCodeSheet(screen);
  button('果たし状で対戦', '友だちと作戦で勝負', 'fs-btn red', openCode);
  button('遊び方', '作戦の立てかたと戦いかた', 'fs-btn red', () => showScreen('howto'));
  // 図鑑と福引は横にならべる（小さい画面でも収まるように）。福引には持っている小判の数を小さく
  const n = knownCount();
  const row = el('div', 'tt-row');
  row.append(button('図鑑', `カード ${n.known} / ${n.total}`, 'fs-btn red zukan', () => showScreen('zukan')));
  const fuku = button('福引', null, 'fs-btn red fukubiki', () => showScreen('fukubiki'));
  const purse = el('span', 'menu-btn-sub tt-koban');
  purse.append(el('span', 'tt-koban-coin'), el('span', null, `小判 ${loadWardrobe().koban}`));
  fuku.append(purse);
  row.append(fuku);
  menu.append(row);

  // お知らせ（リンクが壊れていたときなど）はロゴの上に並べる（重ねない）
  if (params.notice) {
    const n = el('div', 'tt-notice fs-notice', params.notice);
    n.setAttribute('role', 'alert');
    screen.append(n);
  }
  screen.append(logo, art, menu);
  root.appendChild(screen);
  if (params.sheet === 'code') openCode();
  const stop = mountIllustration(canvas, () => params.onReady?.());
  return () => { stop(); screen.remove(); };
}

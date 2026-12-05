// 戦闘画面：3D の戦場、上の情報（残り時間・人数・砦）、下の操作（号令・計略の発動・陣形技・必殺技・移動の待ち時間・速さ・一時停止）。
// 計略は試合前に決めた場所で発動する（ボタンだけ。場所のタップはいらない）。自軍の持ち場で待つ鬼の足元に準備中の印、自軍の計略の置き場所の地面に計略のアイコン。
// 相手の優先・号令・計略の場所は出さない（sim/visibility.js）。
// 進行は 1秒に20刻みの固定刻み（requestAnimationFrame で時間をため、刻みのあいだを補間して描く）。
// params: { setup, myTeam, cpu?, cpuScript?, stage?, challenge?, fastForward?, paused?, autoOrders?, onReady?, wardrobe? }
// wardrobe は開発・撮影用（ふだんは端末に保存した名前・着せかえを戦闘の始まりに1回読む）
//   cpu       … { ordersAt(tick) } 相手の指示（シミュレーションの座標）
//   cpuScript … cpu がないときの台本（{ tick, ...order } の配列）
//   fastForward / paused / autoOrders / onReady … 開発・撮影用（autoOrders は自分の指示の台本）
import * as THREE from 'three';
import '../ui/festival.css';
import '../ui/battle.css';
import { showScreen } from '../router.js';
import { createBattleLoop, displayOrder, controlsState } from '../game/battleLoop.js';
import { createCpu } from '../game/cpu.js';
import { fromSim } from '../game/coords.js';
import { orderStatusText, rallyLabel } from '../game/text.js';
import { STANCE_ICONS, STANCE_COLORS } from '../ui/stanceIcons.js';
import { popChars } from '../ui/popFont.js';
import { RALLY_STANCES } from '../../../src/sim/constants.js';
import { createScene, TEAM_COLORS } from '../render/scene.js';
import { groundHeight } from '../render/terrainLayout.js';
import { BATTLE_PITCH, displayToWorld } from '../render/sceneMath.js';
import { createUnitViews, snapshotUnits } from '../render/units.js';
import { createEffects } from '../render/effects.js';
import { getOniModels, releaseOniModelsGpu } from '../render/modelCache.js';
import { visibleEnemyIds } from '../../../src/sim/visibility.js';
import { MOVE_ORDER_COOLDOWN, TICKS_PER_SEC } from '../../../src/sim/constants.js';
import { el } from '../ui/dom.js';
import { discoveriesFromTick, isKnown } from '../game/discovery.js';
import { openingBonuses, knownSnapshot } from '../game/openingBonuses.js';
import { createOpeningFx } from '../render/openingFx.js';
import { createDiscoveryPop } from '../ui/cards.js';
import { cardIconSvg, KIND_COLORS } from '../ui/cardArt.js';
import { ownSchemeMarks } from '../game/schemeMarks.js';
import { sfx, eventSounds, skillSoundPlan, createSkillSoundClock } from '../audio/sfx.js';
import { nextSpeed } from '../game/speed.js';
import { tapAction } from '../game/nameTags.js';
import { music } from '../audio/music.js';
import { loadWardrobe } from '../game/wardrobe.js';

const STEP = 1 / TICKS_PER_SEC;
const MAX_STEPS_PER_FRAME = 8; // 重い端末で遅れがたまり続けないように
const RESULT_DELAY_MS = 2000;
const TAP_SLOP_PX = 14;

const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;


function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// 地面の印：移動指示の行き先（ずっと出す）と、タップした瞬間の波紋
function createMarkers(sc, myTeam, map) {
  const color = TEAM_COLORS[myTeam];
  const group = new THREE.Group();
  sc.scene.add(group);
  const ringGeo = new THREE.RingGeometry(0.55, 0.8, 40).rotateX(-Math.PI / 2);
  const discGeo = new THREE.CircleGeometry(0.55, 32).rotateX(-Math.PI / 2);
  const pinGeo = new THREE.ConeGeometry(0.32, 0.9, 12).rotateX(Math.PI);
  const mk = (c, opacity) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false, toneMapped: false });
  const ringMat = mk(color, 0.95), discMat = mk(0xffffff, 0.35), pinMat = mk(color, 1);
  const way = new THREE.Group();
  const ring = new THREE.Mesh(ringGeo, ringMat);
  const disc = new THREE.Mesh(discGeo, discMat);
  const pin = new THREE.Mesh(pinGeo, pinMat);
  ring.renderOrder = disc.renderOrder = 2;
  way.add(disc, ring, pin);
  way.visible = false;
  group.add(way);
  const ripples = [];
  // 自軍の持ち場で待つ鬼の足元の「準備中」の印（金色の小さな点線の輪）
  const postGeo = new THREE.RingGeometry(0.62, 0.8, 28).rotateX(-Math.PI / 2);
  const postMat = mk(0xffd23f, 1);
  const dotGeo = new THREE.CircleGeometry(0.15, 10).rotateX(-Math.PI / 2);
  const posts = new Map(); // unit id → group
  const disposables = [ringGeo, discGeo, pinGeo, ringMat, discMat, pinMat, postGeo, postMat, dotGeo];
  function postMark() {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(postGeo, postMat);
    ring.renderOrder = 2;
    g.add(ring);
    for (let k = 0; k < 3; k++) {
      const d = new THREE.Mesh(dotGeo, postMat);
      d.renderOrder = 2;
      g.add(d);
    }
    group.add(g);
    return g;
  }
  // list: [{ id, x, y }]（シミュレーションの座標、補間ずみ）。自軍の鬼だけを渡すこと
  function updatePosts(list, now) {
    const keep = new Set();
    for (const u of list) {
      keep.add(u.id);
      let g = posts.get(u.id);
      if (!g) { g = postMark(); posts.set(u.id, g); }
      const p = groundAt(u.x, u.y);
      g.position.set(p.x, p.y + 0.01, p.z);
      g.rotation.y = now * 0.8;
      // 3つの点が輪の上を回る（「…」の待っている感じ）
      g.children.slice(1).forEach((d, k) => {
        const a = (k * 2 * Math.PI) / 3;
        d.position.set(Math.cos(a) * 1.02, 0, Math.sin(a) * 1.02);
        d.scale.setScalar(0.8 + 0.3 * Math.sin(now * 5 + k));
      });
    }
    for (const [id, g] of posts) if (!keep.has(id)) { group.remove(g); posts.delete(id); }
  }

  const groundAt = (simX, simY) => {
    const d = fromSim(myTeam, simX, simY);
    const w = displayToWorld(d.x, d.y);
    const h = Math.max(0, groundHeight(map, simX, simY)); // 坂の上ではその高さ（なめらか）
    return { x: w.x, y: h + 0.06, z: w.z };
  };

  function ripple(simX, simY, c = color) {
    const m = mk(c, 0.9);
    const r = new THREE.Mesh(ringGeo, m);
    const p = groundAt(simX, simY);
    r.position.set(p.x, p.y + 0.02, p.z);
    r.renderOrder = 3;
    group.add(r);
    ripples.push({ mesh: r, mat: m, t: 0 });
  }

  function update(battle, dt, now) {
    const team = battle.teams[myTeam];
    if (Number.isFinite(team.lastMoveOrderTick)) {
      const p = groundAt(team.waypoint.x, team.waypoint.y);
      way.position.set(p.x, p.y, p.z);
      way.visible = true;
      const s = 1 + 0.12 * Math.sin(now * 4);
      ring.scale.set(s, 1, s);
      pin.position.y = 1.5 + 0.25 * Math.sin(now * 3);
    }
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.t += dt;
      const k = r.t / 0.6;
      r.mesh.scale.setScalar(1 + k * 2.2);
      r.mat.opacity = Math.max(0, 0.9 * (1 - k));
      if (k >= 1) { group.remove(r.mesh); r.mat.dispose(); ripples.splice(i, 1); }
    }
  }

  // 自軍の計略の置き場所：作戦画面と同じアイコンを、丸い札にして地面に置く（使った計略はうすく）。
  // list は ownSchemeMarks(battle, myTeam) の結果だけを渡すこと（相手の置き場所は出さない）
  // 地面の色とまぎれないように、計略の色（カードの枠と同じ橙）の輪で囲む
  const schemeGeo = new THREE.CircleGeometry(1.05, 40).rotateX(-Math.PI / 2);
  const schemeRingGeo = new THREE.RingGeometry(1.15, 1.45, 48).rotateX(-Math.PI / 2);
  const schemeRingMat = mk(KIND_COLORS.scheme.frame, 0.95);
  const schemeMarks = new Map(); // 計略の番号 → { mesh, mat, tex, ring }
  let marksDisposed = false;
  disposables.push(schemeGeo, schemeRingGeo, schemeRingMat);
  function schemeTexture(id) {
    const size = 128;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const paint = (img) => {
      if (marksDisposed) return; // 読みこみ前に戦闘が終わったら描かない
      ctx.clearRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 5, 0, Math.PI * 2);
      ctx.fillStyle = KIND_COLORS.scheme.bg;
      ctx.fill();
      ctx.lineWidth = 9;
      ctx.strokeStyle = KIND_COLORS.scheme.frame;
      ctx.stroke();
      if (img) ctx.drawImage(img, size * 0.14, size * 0.14, size * 0.72, size * 0.72);
      tex.needsUpdate = true;
    };
    paint(null);
    const img = new Image();
    img.onload = () => paint(img);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cardIconSvg('scheme', id))}`;
    return tex;
  }
  function updateSchemes(list, now) {
    for (const m of list) {
      let s = schemeMarks.get(m.index);
      if (!s) {
        const tex = schemeTexture(m.id);
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
        const mesh = new THREE.Mesh(schemeGeo, mat);
        mesh.renderOrder = 1;
        const ring = new THREE.Mesh(schemeRingGeo, schemeRingMat.clone());
        ring.renderOrder = 1;
        const p = groundAt(m.x, m.y);
        mesh.position.set(p.x, p.y + 0.02, p.z);
        ring.position.set(p.x, p.y + 0.025, p.z);
        group.add(mesh, ring);
        s = { mesh, mat, tex, ring };
        schemeMarks.set(m.index, s);
      }
      s.mat.opacity = m.used ? 0.35 : 1;
      s.ring.material.opacity = m.used ? 0.25 : 0.75 + 0.25 * Math.sin(now * 3 + m.index);
      s.ring.scale.setScalar(m.used ? 1 : 1 + 0.06 * Math.sin(now * 3 + m.index));
    }
  }

  function dispose() {
    for (const r of ripples) r.mat.dispose();
    for (const d of disposables) d.dispose();
    marksDisposed = true;
    for (const s of schemeMarks.values()) { s.mat.dispose(); s.tex.dispose(); s.ring.material.dispose(); }
    sc.scene.remove(group);
  }

  return { update, ripple, updatePosts, updateSchemes, dispose };
}

// カメラの上下の余白＝帯の実際の高さ（battle.css の --band-top・--band-bottom）。帯の高さを決めるのは CSS の1か所だけ
function bandFrameOf(hud) {
  return (h) => {
    const top = hud.top.getBoundingClientRect().height;
    const bottom = hud.bottom.getBoundingClientRect().height;
    if (!(h > 0) || !(bottom > 0)) return null;
    return { top: Math.min(0.4, top / h), bottom: Math.min(0.45, bottom / h) };
  };
}

function buildHud(root, myTeam) {
  const enemy = myTeam === 'red' ? 'blue' : 'red';
  const top = el('div', 'bt-top');
  const side = (team, label) => {
    const box = el('div', `bt-side bt-side-${team === myTeam ? 'mine' : 'enemy'}`);
    box.style.setProperty('--team', hex(TEAM_COLORS[team]));
    const head = el('div', 'bt-side-head');
    head.append(el('span', 'bt-side-label', label), el('span', 'bt-count'));
    const fort = el('div', 'bt-fort');
    const bar = el('div', 'bt-fort-bar');
    const fill = el('div', 'bt-fort-fill');
    bar.append(fill);
    fort.append(el('span', 'bt-fort-label', '砦'), bar, el('span', 'bt-fort-hp'));
    box.append(head, fort);
    return box;
  };
  const mine = side(myTeam, '自軍');
  const theirs = side(enemy, '敵軍');
  const clock = el('div', 'bt-clock');
  clock.append(el('div', 'bt-clock-label', '残り'), el('div', 'bt-time', '0:00'));
  top.append(mine, clock, theirs);

  const bottom = el('div', 'bt-bottom');
  // 号令：4つのボタン。待ち時間は4つに共通（下のゲージが左から満ちる）
  const rallyRow = el('div', 'bt-rally');
  const rallyBtns = RALLY_STANCES.map((stance) => {
    const b = el('button', `bt-rally-btn stance-${stance}`);
    b.type = 'button';
    b.dataset.stance = stance;
    b.style.setProperty('--stance', STANCE_COLORS[stance]);
    const icon = el('span', 'bt-rally-icon');
    icon.innerHTML = STANCE_ICONS[stance];
    b.append(el('span', 'bt-rally-fill'), icon, el('span', 'bt-rally-text', rallyLabel(stance)));
    rallyRow.append(b);
    return b;
  });
  const actRow = el('div', 'bt-actions');
  const schemesBox = el('div', 'bt-schemes');
  const skillBtn = el('button', 'bt-skill');
  skillBtn.type = 'button';
  skillBtn.append(el('span', 'bt-skill-main', '陣形技'), el('span', 'bt-skill-count'));
  const ultBtn = el('button', 'bt-ult');
  ultBtn.type = 'button';
  actRow.append(schemesBox, skillBtn, ultBtn);
  const ctlRow = el('div', 'bt-controls');
  const moveRow = el('div', 'bt-move');
  const gauge = el('div', 'bt-gauge');
  const gaugeFill = el('div', 'bt-gauge-fill');
  gauge.append(gaugeFill);
  moveRow.append(el('span', 'bt-move-label', '移動'), gauge, el('span', 'bt-move-state'));
  const speedBtn = el('button', 'bt-speed', '×1');
  speedBtn.type = 'button';
  const pauseBtn = el('button', 'bt-pause', '一時停止');
  pauseBtn.type = 'button';
  ctlRow.append(moveRow, speedBtn, pauseBtn);
  bottom.append(rallyRow, actRow, ctlRow);
  // 陣形技のカード（「陣形技」を押すと下の帯の上に並ぶ）
  const skillPanel = el('div', 'bt-skill-panel');

  const toast = el('div', 'bt-toast');
  const loading = el('div', 'bt-loading', '読みこみ中…');
  const pausedVeil = el('div', 'bt-paused', '一時停止中');
  root.append(top, bottom, skillPanel, toast, pausedVeil, loading);
  return {
    top, bottom, toast, loading, pausedVeil, schemesBox, ultBtn, speedBtn, pauseBtn, moveRow, rallyRow, rallyBtns, skillBtn, skillPanel,
    time: clock.querySelector('.bt-time'),
    count: { mine: mine.querySelector('.bt-count'), enemy: theirs.querySelector('.bt-count') },
    fortFill: { mine: mine.querySelector('.bt-fort-fill'), enemy: theirs.querySelector('.bt-fort-fill') },
    fortHp: { mine: mine.querySelector('.bt-fort-hp'), enemy: theirs.querySelector('.bt-fort-hp') },
    gaugeFill, moveState: moveRow.querySelector('.bt-move-state'),
  };
}

export function mount(root, params = {}) {
  const { setup, myTeam: team = 'red' } = params;
  const myTeam = team === 'blue' ? 'blue' : 'red';
  const screen = el('div', 'battle-screen');
  root.appendChild(screen);
  // 戦闘ごとに新しいキャンバス（前の戦闘の WebGL は dispose で失われている）
  const canvas = el('canvas', 'bt-canvas');
  screen.appendChild(canvas);
  const hud = buildHud(screen, myTeam);
  const bandFrame = bandFrameOf(hud);
  // 新しく見つけたカード（この試合）。見つけた瞬間に「新発見！」
  const discovered = [];
  const pop = createDiscoveryPop(screen);
  // 開戦エフェクトに出すのは、開戦前に見つけてあったボーナスだけ（最初の刻みで見つかったものは「新発見！」で出る）
  const knownAtStart = knownSnapshot(isKnown);
  // 自分の鬼の名前と着せかえ（見た目だけ。ステージ・果たし状・試し合戦のどれでも、自軍の slot ごとに）
  const wardrobe = params.wardrobe ?? loadWardrobe();
  const dress = { looks: wardrobe.looks, names: wardrobe.names, tagsOn: wardrobe.tagsOn };

  let disposed = false;
  let raf = 0;
  let resultTimer = 0;
  const cleanups = [];
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); cleanups.push(() => target.removeEventListener(type, fn, opts)); };

  // 失敗したときは、理由と「タイトルへ」を出す（行き止まりにしない）
  function showError(text) {
    hud.loading.replaceChildren(el('div', 'bt-error', text));
    const back = el('button', 'bt-back', 'タイトルへ');
    back.type = 'button';
    back.addEventListener('click', () => showScreen('title'));
    hud.loading.append(back);
    if (!hud.loading.isConnected) screen.append(hud.loading);
  }

  let loop;
  try {
    const cpu = params.cpu ?? createCpu(params.cpuScript ?? params.stage?.script ?? []);
    loop = createBattleLoop({ setup, myTeam, cpu });
  } catch (e) {
    console.error(e);
    showError('戦闘を始められませんでした');
    return () => { disposed = true; screen.remove(); };
  }

  // ページのスクロール・拡大を止める（戦場は指で操作する）。外す処理は unmount でまとめて行う
  const stop = (e) => e.preventDefault();
  on(screen, 'touchmove', stop, { passive: false });
  on(screen, 'contextmenu', stop);
  on(document, 'gesturestart', stop, { passive: false });
  on(screen, 'dblclick', stop);
  const { battle } = loop;
  const autoOrders = params.autoOrders ? createCpu(params.autoOrders) : null;

  let sc = null, units = null, fx = null, markers = null, opening = null;
  let openingDone = false;
  let prev = snapshotUnits(battle.units), curr = prev;
  let acc = 0, last = null, speed = 1, paused = !!params.paused;
  let shotClock = null; // 開発用（撮影）：止められる鬼の動きの時計
  let pendingMove = false;
  let pendingRally = false;
  const pendingSkills = new Set();
  let skillsOpen = false;
  let visibleEnemies = visibleEnemyIds(battle, myTeam); // いま見えている敵の id
  let pendingUltimate = false; // 押した必殺技・計略が次の刻みで処理されるまで、もう一度押しても無視する
  const pendingSchemes = new Set();
  let ending = false;
  let state = controlsState(battle, myTeam);
  let toastTimer = 0;

  function showToast(text) {
    hud.toast.textContent = text;
    hud.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => hud.toast.classList.remove('show'), 1600);
  }

  // ---- 下の操作 ----
  const schemeBtns = state.schemes.map((s) => {
    const b = el('button', 'bt-scheme', s.name);
    b.type = 'button';
    b.addEventListener('click', () => onScheme(s.index));
    hud.schemesBox.append(b);
    return b;
  });
  if (!state.schemes.length) hud.schemesBox.append(el('div', 'bt-none', '計略なし'));
  hud.rallyBtns.forEach((b) => b.addEventListener('click', () => onRally(b.dataset.stance)));
  hud.skillBtn.addEventListener('click', () => setSkillsOpen(!skillsOpen));
  if (state.ultimate) hud.ultBtn.append(el('span', 'bt-ult-sub', '必殺'), el('span', 'bt-ult-name', state.ultimate.name));
  else { hud.ultBtn.textContent = '必殺技なし'; hud.ultBtn.classList.add('none'); }
  hud.ultBtn.addEventListener('click', onUltimate);
  hud.speedBtn.addEventListener('click', () => {
    speed = nextSpeed(speed); // ×1 → ×2 → ×3 → ×1
    hud.speedBtn.textContent = `×${speed}`;
    hud.speedBtn.classList.toggle('fast', speed >= 2);
  });
  hud.pauseBtn.addEventListener('click', () => setPaused(!paused));

  function setPaused(v) {
    paused = v;
    hud.pauseBtn.textContent = paused ? '再開' : '一時停止';
    hud.pausedVeil.classList.toggle('show', paused && !ending);
    pop.setPaused(paused);
    music.duck(paused); // 一時停止中は BGM を小さく
  }

  function canOrder() {
    return sc && !paused && !ending && !battle.result;
  }

  // 計略：試合前に仕掛けた場所で発動する（ボタンだけ）
  function onScheme(i) {
    if (!canOrder()) return;
    const s = state.schemes[i];
    if (pendingSchemes.has(i)) return;
    if (!s.enabled) { showToast(orderStatusText(s.reason)); return; }
    loop.pushOrder({ kind: 'scheme', scheme: i });
    pendingSchemes.add(i);
  }

  // 号令：全軍の優先をしばらく切り替える（待ち時間は4つに共通）
  function onRally(stance) {
    if (!canOrder() || pendingRally) return;
    if (!state.rally.ready) { showToast(orderStatusText('rally-cooldown')); return; }
    loop.pushOrder({ kind: 'rally', stance });
    pendingRally = true;
  }

  // 陣形技：成り立っている陣形ボーナスごとのカード。押すと使い、カードは閉じる
  function setSkillsOpen(v) {
    skillsOpen = !!v && !ending;
    hud.skillBtn.classList.toggle('open', skillsOpen);
    hud.skillPanel.classList.toggle('open', skillsOpen);
    if (skillsOpen) renderSkillPanel();
  }
  const SKILL_STATE_TEXT = { ready: 'つかえる！', used: 'つかった', 'not-active': '陣形がくずれた' };
  let skillPanelKey = '';
  function renderSkillPanel() {
    const list = state.formationSkills;
    const key = list.map((s) => `${s.skill}:${s.status}:${pendingSkills.has(s.skill)}`).join('|');
    if (key === skillPanelKey && hud.skillPanel.childElementCount) return;
    skillPanelKey = key;
    hud.skillPanel.replaceChildren();
    const head = el('div', 'bt-skill-head');
    head.append(el('span', 'bt-skill-title', '陣形技'), el('span', 'bt-skill-note', '陣形ボーナスごとに1回ずつ'));
    const close = el('button', 'bt-skill-close', '閉じる');
    close.type = 'button';
    close.addEventListener('click', () => setSkillsOpen(false));
    head.append(close);
    const row = el('div', 'bt-skill-cards');
    if (list.length === 0) row.append(el('div', 'bt-skill-empty', '成り立っている陣形ボーナスがありません'));
    for (const s of list) {
      const ready = s.status === 'ready' && !pendingSkills.has(s.skill);
      const card = el('button', `bt-skill-card status-${s.status}${ready ? ' ready' : ''}`);
      card.type = 'button';
      card.dataset.skill = s.skill;
      card.append(popChars(el('span', 'bt-skill-name'), s.name, 0.04), el('span', 'bt-skill-from', s.fromName),
        el('span', 'bt-skill-state', SKILL_STATE_TEXT[s.status] ?? ''));
      card.addEventListener('click', () => onSkill(s.skill));
      row.append(card);
    }
    hud.skillPanel.append(head, row);
  }
  function onSkill(skill) {
    if (!canOrder() || pendingSkills.has(skill)) return;
    const s = state.formationSkills.find((x) => x.skill === skill);
    if (!s) return;
    if (s.status !== 'ready') { showToast(orderStatusText(s.status === 'used' ? 'skill-used' : 'not-active')); return; }
    loop.pushOrder({ kind: 'formationSkill', skill });
    pendingSkills.add(skill);
    setSkillsOpen(false);
  }

  function onUltimate() {
    if (!canOrder() || !state.ultimate || pendingUltimate) return;
    if (!state.ultimate.ready) { showToast(orderStatusText(battle.ultimateUsed[myTeam] ? 'ultimate-used' : 'not-enough-alive')); return; }
    loop.pushOrder({ kind: 'ultimate', role: state.ultimate.role });
    pendingUltimate = true;
  }

  // ---- 戦場のタップ ----
  let down = null;
  on(canvas, 'pointerdown', (e) => {
    if (!e.isPrimary) return;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  on(canvas, 'pointercancel', () => { down = null; });
  on(canvas, 'pointerup', (e) => {
    if (!down || e.pointerId !== down.id) return;
    const moved = Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y);
    down = null;
    if (moved <= TAP_SLOP_PX) onTap(e.clientX, e.clientY);
  });

  // 戦場のタップ（game/nameTags.js の tapAction）：カードを閉じる／自軍の名前のある鬼に当たれば名札だけ（移動しない）／
  // それ以外は今までどおり移動の指示。一時停止中・試合のあとも名札は出せる
  function onTap(cx, cy) {
    const named = units ? units.namedAt(cx, cy) : null;
    const act = tapAction({ hitNamed: named !== null, canOrder: canOrder(), skillsOpen });
    if (act === 'close-skills') { setSkillsOpen(false); return; } // 開いたカードは戦場のタップで閉じる
    if (act === 'name') { units.showName(named); return; }
    if (act !== 'order') return;
    const p = sc.pick(cx, cy);
    if (!p || p.x < -1 || p.x > 21 || p.y < -1 || p.y > 41) return; // 戦場の外
    if (!state.move.ready || pendingMove) {
      showToast(orderStatusText('cooldown'));
      hud.moveRow.classList.remove('shake');
      void hud.moveRow.offsetWidth; // アニメーションをやり直す
      hud.moveRow.classList.add('shake');
      return;
    }
    const order = displayOrder(myTeam, 'move', p.x, p.y);
    loop.pushOrder(order);
    pendingMove = true;
    markers.ripple(order.x, order.y);
    sfx.play('tap');
  }

  // ---- 上下の表示 ----
  const shown = {};
  const setText = (key, node, text) => { if (shown[key] !== text) { shown[key] = text; node.textContent = text; } };
  function renderHud() {
    state = controlsState(battle, myTeam);
    setText('time', hud.time, fmtTime(state.timeLeftSec));
    hud.time.classList.toggle('low', state.timeLeftSec <= 30);
    for (const side of ['mine', 'enemy']) {
      setText(`c${side}`, hud.count[side], `鬼 ${state.alive[side]}`);
      setText(`f${side}`, hud.fortHp[side], String(Math.ceil(state.forts[side])));
      hud.fortFill[side].style.width = `${(100 * state.forts[side]) / (state.forts.maxes?.[side] ?? state.forts.max)}%`;
    }
    const ready = state.move.ready && !pendingMove;
    hud.gaugeFill.style.width = `${100 * (pendingMove ? 0 : state.move.fraction)}%`;
    hud.moveRow.classList.toggle('ready', ready);
    const waitSec = Math.ceil(((1 - state.move.fraction) * MOVE_ORDER_COOLDOWN) / TICKS_PER_SEC);
    setText('move', hud.moveState, ready ? 'OK' : `${waitSec}秒`);
    state.schemes.forEach((s, i) => {
      const off = !s.enabled || pendingSchemes.has(i);
      schemeBtns[i].classList.toggle('disabled', off);
      schemeBtns[i].setAttribute('aria-disabled', String(off));
    });
    // 号令：待ち時間のゲージ（4つ共通）と、号令中のボタン
    const rally = state.rally;
    const rallyReady = rally.ready && !pendingRally;
    hud.rallyRow.classList.toggle('ready', rallyReady);
    hud.rallyRow.style.setProperty('--cd', String(pendingRally ? 0 : rally.fraction));
    hud.rallyBtns.forEach((b) => {
      const on = rally.active === b.dataset.stance;
      b.classList.toggle('active', on);
      b.style.setProperty('--left', String(on ? rally.activeFraction : 0));
    });
    // 陣形技：使えるものの数。カードが開いていれば中身も
    const usable = state.formationSkills.filter((x) => x.status === 'ready' && !pendingSkills.has(x.skill)).length;
    setText('skills', hud.skillBtn.querySelector('.bt-skill-count'), state.formationSkills.length ? `${usable}/${state.formationSkills.length}` : 'なし');
    hud.skillBtn.classList.toggle('ready', usable > 0);
    hud.skillBtn.classList.toggle('disabled', usable === 0);
    if (skillsOpen) renderSkillPanel();
    if (state.ultimate) {
      const lit = state.ultimate.ready && !pendingUltimate;
      hud.ultBtn.classList.toggle('ready', lit);
      hud.ultBtn.classList.toggle('disabled', !lit);
    }
  }

  function handleAccepted(accepted) {
    for (const a of accepted) {
      const kind = a.order?.kind;
      if (kind === 'move') pendingMove = false;
      if (kind === 'ultimate') pendingUltimate = false;
      if (kind === 'scheme') pendingSchemes.delete(a.order.scheme);
      if (kind === 'rally') {
        pendingRally = false;
        if (a.status === 'ok') sfx.play('horagai'); // 自軍の号令だけ（accepted は自軍の分だけ。相手の号令は隠す情報）
      }
      if (kind === 'formationSkill') pendingSkills.delete(a.order.skill);
      if (a.status !== 'ok') showToast(orderStatusText(statusKey(kind, a.status)));
    }
  }

  function statusKey(kind, status) {
    if (kind === 'ultimate' && status === 'used') return 'ultimate-used';
    if (kind === 'rally' && status === 'cooldown') return 'rally-cooldown';
    if (kind === 'formationSkill' && status === 'used') return 'skill-used';
    return status;
  }

  // 出来事の音（見せてよい出来事だけ。見えない敵は seen で除く）。砦が壊れたら大きな音
  // 強射のドーンは、矢が届く時刻（エフェクトの時計 fx.clock()。戦いの速さで進む）に予約して鳴らす。溜めの音は速さに合わせて短いもの
  const fortDown = { red: false, blue: false };
  const skillSounds = createSkillSoundClock((name) => sfx.play(name));
  function playSounds(shown) {
    const byId = new Map(battle.units.map((u) => [u.id, u]));
    const seen = (u) => u.team === myTeam || !visibleEnemies || visibleEnemies.has(u.id);
    for (const [name] of eventSounds(shown, { own: myTeam, byId, seen })) {
      for (const [n, delay] of skillSoundPlan(name, speed)) {
        if (delay > 0) skillSounds.add(n, fx.clock() + delay);
        else sfx.play(n);
      }
    }
    for (const t of ['red', 'blue']) {
      if (!fortDown[t] && battle.forts[t].hp <= 0) { fortDown[t] = true; sfx.play('fortCrash'); }
    }
  }

  function stepOnce(collected, silent = false) {
    if (autoOrders) for (const o of autoOrders.ordersAt(battle.tick)) loop.pushOrder(o);
    prev = curr;
    const r = loop.step();
    curr = snapshotUnits(battle.units);
    // 描くのは自軍に見せてよい出来事と、見えている敵だけ（sim/visibility.js）
    visibleEnemies = r.visibleEnemies;
    if (!openingDone) startOpening(silent); // 将ボーナスの名前を開戦エフェクトに任せるため、fx.onEvents より前
    fx.onEvents(r.shown, battle, visibleEnemies);
    if (!silent) playSounds(r.shown);
    if (collected) collected.push(...r.shown);
    handleAccepted(r.accepted);
    try {
      const found = discoveriesFromTick({ events: r.shown, battle, myTeam });
      if (found.length) { discovered.push(...found); pop.push(found); if (!silent) sfx.play('discovery'); }
    } catch (e) {
      console.error(e); // 見つける楽しみがこわれても、戦いは続ける
    }
  }

  // 開戦エフェクト：自軍の陣形ボーナス・将ボーナス（最初の刻みのあと1回。早送りで始めたときは出さない）
  function lerpPos(id) {
    const c = curr.find((u) => u.id === id);
    if (!c || !c.alive) return null;
    const p = prev.find((u) => u.id === id) ?? c;
    const a = battle.result ? 1 : Math.min(1, acc / STEP);
    return { x: p.x + (c.x - p.x) * a, y: p.y + (c.y - p.y) * a, scale: c.scale };
  }
  // 森の葉を、自軍の鬼のまわりだけすかす（相手の鬼は渡さない：隠れている敵は隠れたまま）
  function revealOwn() {
    const pts = [];
    for (const u of curr) {
      if (u.team !== myTeam || !u.alive) continue;
      const p = lerpPos(u.id);
      if (!p) continue;
      const d = fromSim(myTeam, p.x, p.y);
      const w = displayToWorld(d.x, d.y);
      pts.push({ x: w.x, z: w.z });
    }
    sc.setRevealPoints(pts);
  }
  // 自軍の持ち場で待つ鬼（u.post）。相手の鬼の post は読まない（隠す情報）
  function postedOwn() {
    const out = [];
    for (const u of battle.units) {
      if (u.team !== myTeam || !u.alive || !u.post) continue;
      const p = lerpPos(u.id);
      if (p) out.push({ id: u.id, x: p.x, y: p.y });
    }
    return out;
  }
  function startOpening(silent) {
    openingDone = true;
    if (silent) return;
    try {
      const shown = opening.start(battle, openingBonuses({ battle, myTeam, known: knownAtStart }), lerpPos) ?? [];
      fx.quietBonuses(shown.filter((i) => i.kind === 'generalBonus').map((i) => i.id));
    } catch (e) {
      console.error(e); // 演出がこわれても、戦いは続ける
    }
  }

  function finish() {
    if (ending) return;
    ending = true;
    setSkillsOpen(false);
    hud.pausedVeil.classList.remove('show');
    screen.classList.add('ended');
    units.reveal();
    music.duck(false);
    sfx.play(battle.result?.winner === myTeam ? 'win' : 'lose');
    resultTimer = setTimeout(() => {
      if (disposed) return;
      const { fastForward, paused: _p, autoOrders: _a, onReady, kobanGiven: _k, ...rest } = params;
      showScreen('result', { ...rest, result: battle.result, battle, recordedOrders: loop.recordedOrders, setup, myTeam, discovered: [...discovered] });
    }, RESULT_DELAY_MS);
  }

  function frame(t) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const now = t / 1000;
    const dt = last === null ? 0 : Math.min(0.25, Math.max(0, now - last));
    last = now;
    const events = [];
    // 開発用：通しの確認で撮るあいだだけ遅くする（window.__battle.timeScale）
    const devScale = import.meta.env.DEV ? (globalThis.__battle?.timeScale ?? 1) : 1;
    if (!paused && !battle.result) {
      acc += dt * speed * devScale;
      let n = 0;
      while (acc >= STEP && !battle.result) {
        stepOnce(events);
        acc -= STEP;
        if (++n >= MAX_STEPS_PER_FRAME) { acc = 0; break; }
      }
    }
    const alpha = battle.result ? 1 : Math.min(1, acc / STEP);
    // 開発用：撮影のときだけ、鬼の動きの時計も遅くして一時停止で止める（window.__battle.shotClock。ふだんは実時間のまま）
    let tNow = now;
    if (import.meta.env.DEV && globalThis.__battle?.shotClock) {
      shotClock = shotClock === null ? now : shotClock + (paused ? 0 : dt * speed * devScale);
      tNow = shotClock;
    }
    // 吹っ飛ばし技は、矢・字（fx）、鬼の動き（units）、ドーンの音をみなエフェクトの時計で（×2・×3 でもそろう）。
    // この frame の出来事は fx.update の前の時刻に起きたもの（fx.onEvents と同じ）
    const fxAt = fx.clock();
    fx.update(paused ? 0 : dt * speed * devScale);
    units.update(prev, curr, alpha, events, tNow, visibleEnemies, fx.clock(), fxAt);
    skillSounds.flush(fx.clock());
    try {
      opening.update(paused ? 0 : dt * devScale);
    } catch (e) {
      console.error(e); // 演出がこわれても、描画と戦いは続ける
      opening.dispose();
      opening = { update() {}, dispose() {}, start() {} };
    }
    markers.update(battle, dt, tNow);
    markers.updatePosts(postedOwn(), tNow);
    markers.updateSchemes(ownSchemeMarks(battle, myTeam), tNow);
    revealOwn();
    sc.render(tNow);
    renderHud();
    if (battle.result) finish();
  }

  getOniModels().then((models) => {
    if (disposed) return;
    try {
      sc = createScene(canvas, { mapId: battle.map.id, viewTeam: myTeam, pitch: BATTLE_PITCH, frame: bandFrame });
    } catch (e) {
      console.error(e);
      showError('3Dを表示できませんでした');
      return;
    }
    units = createUnitViews(sc, models, battle, myTeam, dress);
    fx = createEffects(sc, myTeam);
    markers = createMarkers(sc, myTeam, battle.map);
    opening = createOpeningFx(sc, screen, myTeam);
    on(window, 'resize', () => { sc.resize(); units.resize(); });
    // 開発・撮影用：指定の刻みまで一気に進める
    const ff = Math.max(0, Math.floor(params.fastForward ?? 0) - battle.tick);
    const evs = [];
    // 動きの時刻は requestAnimationFrame の時刻とつなげる（時刻が戻ると姿勢がこわれる）
    let now = performance.now() / 1000 - ff * STEP;
    while (battle.tick < ff && !battle.result) {
      stepOnce(evs, true); // 早送りの音は鳴らさない
      now += STEP;
      fx.update(STEP);
      units.update(prev, curr, 1, evs.splice(0), now, visibleEnemies);
    }
    units.update(prev, curr, 1, evs, now, visibleEnemies);
    markers.update(battle, 0, now);
    markers.updatePosts(postedOwn(), now);
    markers.updateSchemes(ownSchemeMarks(battle, myTeam), now);
    hud.loading.remove();
    setPaused(paused);
    renderHud();
    sc.resize();
    units.resize(); // 名札の大きさの元（キャンバスの高さ）
    revealOwn();
    sc.render(now);
    units.rollCall(); // 出陣の名乗り：名前のある札をみな少しのあいだ出す
    if (typeof params.onReady === 'function') params.onReady({ loop, scene: sc });
    if (import.meta.env.DEV) globalThis.__battle = { loop, battle, renderer: sc.renderer, opening, units, fx, scene: sc }; // 通しの確認（tools/screenshot.mjs --final）・不具合の調べ（units の見た目の大きさ）用
    raf = requestAnimationFrame(frame);
  }).catch((e) => {
    console.error(e);
    if (!disposed) showError('読みこみに失敗しました');
  });

  return () => {
    disposed = true;
    if (import.meta.env.DEV && globalThis.__battle?.battle === battle) globalThis.__battle = null;
    cancelAnimationFrame(raf);
    clearTimeout(resultTimer);
    clearTimeout(toastTimer);
    pop.dispose();
    for (const c of cleanups) c();
    if (fx) fx.dispose();
    if (opening) opening.dispose();
    if (units) units.dispose();
    if (markers) markers.dispose();
    if (sc) { releaseOniModelsGpu(); sc.dispose(); }
    screen.remove();
  };
}

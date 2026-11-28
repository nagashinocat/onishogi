// 戦闘画面：3D の戦場、上の情報（残り時間・人数・砦）、下の操作（移動の待ち時間・計略・必殺技・速さ・一時停止）。
// 進行は 1秒に20刻みの固定刻み（requestAnimationFrame で時間をため、刻みのあいだを補間して描く）。
// params: { setup, myTeam, cpu?, cpuScript?, stage?, challenge?, fastForward?, paused?, autoOrders?, onReady? }
//   cpu       … { ordersAt(tick) } 相手の指示（シミュレーションの座標）
//   cpuScript … cpu がないときの台本（{ tick, ...order } の配列）
//   fastForward / paused / autoOrders / onReady … 開発・撮影用（autoOrders は自分の指示の台本）
import * as THREE from 'three';
import '../ui/battle.css';
import { showScreen } from '../router.js';
import { createBattleLoop, displayOrder, controlsState } from '../game/battleLoop.js';
import { createCpu } from '../game/cpu.js';
import { fromSim, snapOrder } from '../game/coords.js';
import { orderStatusText } from '../game/text.js';
import { createScene, TEAM_COLORS, HIGH_HEIGHT } from '../render/scene.js';
import { BATTLE_PITCH, displayToWorld } from '../render/sceneMath.js';
import { createUnitViews, snapshotUnits } from '../render/units.js';
import { createEffects } from '../render/effects.js';
import { getOniModels, releaseOniModelsGpu } from '../render/modelCache.js';
import { terrainAt } from '../../../src/sim/maps.js';
import { visibleEnemyIds } from '../../../src/sim/visibility.js';
import { MOVE_ORDER_COOLDOWN, TICKS_PER_SEC } from '../../../src/sim/constants.js';
import { el } from '../ui/dom.js';
import { discoveriesFromTick, isKnown } from '../game/discovery.js';
import { openingBonuses, knownSnapshot } from '../game/openingBonuses.js';
import { createOpeningFx } from '../render/openingFx.js';
import { createDiscoveryPop } from '../ui/cards.js';
import { sfx, eventSounds } from '../audio/sfx.js';
import { music } from '../audio/music.js';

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
  const disposables = [ringGeo, discGeo, pinGeo, ringMat, discMat, pinMat];

  const groundAt = (simX, simY) => {
    const d = fromSim(myTeam, simX, simY);
    const w = displayToWorld(d.x, d.y);
    const h = terrainAt(map, simX, simY).high ? HIGH_HEIGHT : 0;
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

  function dispose() {
    for (const r of ripples) r.mat.dispose();
    for (const d of disposables) d.dispose();
    sc.scene.remove(group);
  }

  return { update, ripple, dispose };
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
  const moveRow = el('div', 'bt-move');
  const gauge = el('div', 'bt-gauge');
  const gaugeFill = el('div', 'bt-gauge-fill');
  gauge.append(gaugeFill);
  moveRow.append(el('span', 'bt-move-label', '移動指示'), gauge, el('span', 'bt-move-state'));
  const actRow = el('div', 'bt-actions');
  const schemesBox = el('div', 'bt-schemes');
  const ultBtn = el('button', 'bt-ult');
  ultBtn.type = 'button';
  actRow.append(schemesBox, ultBtn);
  const ctlRow = el('div', 'bt-controls');
  const hint = el('div', 'bt-hint');
  const speedBtn = el('button', 'bt-speed', '×1');
  speedBtn.type = 'button';
  const pauseBtn = el('button', 'bt-pause', '一時停止');
  pauseBtn.type = 'button';
  ctlRow.append(hint, speedBtn, pauseBtn);
  bottom.append(moveRow, actRow, ctlRow);

  const toast = el('div', 'bt-toast');
  const loading = el('div', 'bt-loading', '読みこみ中…');
  const pausedVeil = el('div', 'bt-paused', '一時停止中');
  root.append(top, bottom, toast, pausedVeil, loading);
  return {
    top, bottom, toast, loading, pausedVeil, schemesBox, ultBtn, speedBtn, pauseBtn, hint, moveRow,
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
  // 新しく見つけたカード（この試合）。見つけた瞬間に「新発見！」
  const discovered = [];
  const pop = createDiscoveryPop(screen);
  // 開戦エフェクトに出すのは、開戦前に見つけてあったボーナスだけ（最初の刻みで見つかったものは「新発見！」で出る）
  const knownAtStart = knownSnapshot(isKnown);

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
  let selected = null; // 場所を選んでいる計略の番号
  let pendingMove = false;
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
  if (state.ultimate) hud.ultBtn.textContent = `必殺 ${state.ultimate.name}`;
  else { hud.ultBtn.textContent = '必殺技なし'; hud.ultBtn.classList.add('none'); }
  hud.ultBtn.addEventListener('click', onUltimate);
  hud.speedBtn.addEventListener('click', () => {
    speed = speed === 1 ? 2 : 1;
    hud.speedBtn.textContent = `×${speed}`;
    hud.speedBtn.classList.toggle('fast', speed === 2);
  });
  hud.pauseBtn.addEventListener('click', () => setPaused(!paused));

  function setPaused(v) {
    paused = v;
    hud.pauseBtn.textContent = paused ? '再開' : '一時停止';
    hud.pausedVeil.classList.toggle('show', paused && !ending);
    pop.setPaused(paused);
    music.duck(paused); // 一時停止中は BGM を小さく
    if (paused) setSelected(null);
  }

  function canOrder() {
    return sc && !paused && !ending && !battle.result;
  }

  function setSelected(i) {
    selected = i;
    schemeBtns.forEach((b, k) => b.classList.toggle('selected', k === i));
    hud.hint.textContent = i === null ? '' : `「${state.schemes[i].name}」の場所をタップ`;
    screen.classList.toggle('targeting', i !== null);
  }

  function onScheme(i) {
    if (!canOrder()) return;
    const s = state.schemes[i];
    if (pendingSchemes.has(i)) return;
    if (!s.enabled) { showToast(orderStatusText(s.reason)); return; }
    if (selected === i) { setSelected(null); return; }
    if (!s.needsTarget) {
      // 場所によらない計略は、軍師の位置でそのまま使う
      const st = battle.units.find((u) => u.team === myTeam && u.isStrategist);
      const p = snapOrder(st.x, st.y);
      loop.pushOrder({ kind: 'scheme', scheme: i, x: p.x, y: p.y });
      pendingSchemes.add(i);
      setSelected(null);
      return;
    }
    setSelected(i);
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

  function onTap(cx, cy) {
    if (!canOrder()) return;
    const p = sc.pick(cx, cy);
    if (!p || p.x < -1 || p.x > 21 || p.y < -1 || p.y > 41) return; // 戦場の外
    if (selected !== null) {
      const order = displayOrder(myTeam, 'scheme', p.x, p.y, { scheme: selected });
      loop.pushOrder(order);
      pendingSchemes.add(selected);
      markers.ripple(order.x, order.y, 0xffd23f);
      sfx.play('tap');
      setSelected(null);
      return;
    }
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
      hud.fortFill[side].style.width = `${(100 * state.forts[side]) / state.forts.max}%`;
    }
    const ready = state.move.ready && !pendingMove;
    hud.gaugeFill.style.width = `${100 * (pendingMove ? 0 : state.move.fraction)}%`;
    hud.moveRow.classList.toggle('ready', ready);
    const waitSec = Math.ceil(((1 - state.move.fraction) * MOVE_ORDER_COOLDOWN) / TICKS_PER_SEC);
    setText('move', hud.moveState, ready ? 'OK' : `${waitSec}秒`);
    state.schemes.forEach((s, i) => {
      schemeBtns[i].classList.toggle('disabled', !s.enabled);
      schemeBtns[i].setAttribute('aria-disabled', String(!s.enabled));
    });
    if (selected !== null && !state.schemes[selected].enabled) setSelected(null);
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
      if (a.status !== 'ok') showToast(orderStatusText(kind === 'ultimate' && a.status === 'used' ? 'ultimate-used' : a.status));
    }
  }

  // 出来事の音（見せてよい出来事だけ。見えない敵は seen で除く）。砦が壊れたら大きな音
  const fortDown = { red: false, blue: false };
  function playSounds(shown) {
    const byId = new Map(battle.units.map((u) => [u.id, u]));
    const seen = (u) => u.team === myTeam || !visibleEnemies || visibleEnemies.has(u.id);
    for (const [name] of eventSounds(shown, { own: myTeam, byId, seen })) sfx.play(name);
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
    setSelected(null);
    hud.pausedVeil.classList.remove('show');
    screen.classList.add('ended');
    units.reveal();
    music.duck(false);
    sfx.play(battle.result?.winner === myTeam ? 'win' : 'lose');
    resultTimer = setTimeout(() => {
      if (disposed) return;
      const { fastForward, paused: _p, autoOrders: _a, onReady, ...rest } = params;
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
    units.update(prev, curr, alpha, events, now, visibleEnemies);
    fx.update(paused ? 0 : dt * speed * devScale);
    try {
      opening.update(paused ? 0 : dt * devScale);
    } catch (e) {
      console.error(e); // 演出がこわれても、描画と戦いは続ける
      opening.dispose();
      opening = { update() {}, dispose() {}, start() {} };
    }
    markers.update(battle, dt, now);
    revealOwn();
    sc.render(now);
    renderHud();
    if (battle.result) finish();
  }

  getOniModels().then((models) => {
    if (disposed) return;
    try {
      sc = createScene(canvas, { mapId: battle.map.id, viewTeam: myTeam, pitch: BATTLE_PITCH });
    } catch (e) {
      console.error(e);
      showError('3Dを表示できませんでした');
      return;
    }
    units = createUnitViews(sc, models, battle, myTeam);
    fx = createEffects(sc, myTeam);
    markers = createMarkers(sc, myTeam, battle.map);
    opening = createOpeningFx(sc, screen, myTeam);
    on(window, 'resize', () => sc.resize());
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
    hud.loading.remove();
    setPaused(paused);
    renderHud();
    sc.resize();
    revealOwn();
    sc.render(now);
    if (typeof params.onReady === 'function') params.onReady({ loop, scene: sc });
    if (import.meta.env.DEV) globalThis.__battle = { loop, battle, renderer: sc.renderer, opening, units, scene: sc }; // 通しの確認（tools/screenshot.mjs --final）・不具合の調べ（units の見た目の大きさ）用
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

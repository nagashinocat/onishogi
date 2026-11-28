// 開発用：エフェクトの確認。index.html?view=fx&mode=<gallery|script>
//  gallery … 鬼を決まった場所に置き、イベント・ゾーン・地面の物を直接入れて、&t=秒 だけ進めた絵を出す（&shot=arrows|potions|zones|schemes|ultimate|bonus、&focus=x,y&zoom=距離）
//  script  … 本物の戦闘（計略・必殺技つき）を &tick=刻み まで進める。&run=1 なら動かし続ける
import * as THREE from 'three';
import { loadOniModels, createUnitViews, snapshotUnits } from '../render/units.js';
import { createScene } from '../render/scene.js';
import { displayToWorld, BATTLE_PITCH } from '../render/sceneMath.js';
import { createEffects } from '../render/effects.js';
import { createBattle, stepBattle } from '../../../src/sim/battle.js';
import { presetFormation } from '../../../src/sim/formations.js';
import { addZone } from '../../../src/sim/zones.js';
import { placeObject } from '../../../src/sim/objects.js';
import { validateArmy } from '../../../src/sim/army.js';
import { TICKS_PER_SEC } from '../../../src/sim/constants.js';

const SLOTS = ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'healer', 'healer'];
const POTIONS = [null, null, null, null, null, null, null, 'heal', 'poison', 'bomb'];
const army = (over = {}) => ({ slots: SLOTS, formation: presetFormation('gyorin'), general: 2, strategist: null, schemes: [], potions: POTIONS, ...over });

function canvasFor(root) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  root.appendChild(canvas);
  return canvas;
}

function focusCamera(sc, battle, query, team) {
  const f = query.get('focus');
  if (!f) return;
  const [x, y] = f.split(',').map(Number);
  const d = team === 'blue' ? { x: 20 - x, y: 40 - y } : { x, y };
  const w = displayToWorld(d.x, d.y);
  const dist = Number(query.get('zoom') || 15);
  const pitch = (Number(query.get('pitch') || 52) * Math.PI) / 180;
  sc.camera.position.set(w.x, Math.sin(pitch) * dist, w.z + Math.cos(pitch) * dist);
  sc.camera.lookAt(w.x, 0, w.z);
  sc.camera.updateMatrixWorld(true);
}

function gallery(sc, models, query) {
  const viewTeam = query.get('team') === 'blue' ? 'blue' : 'red';
  const battle = createBattle({ seed: 7, mapId: query.get('map') || 'heigen', red: army(), blue: army() });
  const U = (team, role, n = 0) => battle.units.filter((u) => u.team === team && u.role === role && !u.isStrategist)[n];
  // 視点の側から見て「自軍＝下」。シミュレーション座標では、赤は下、青は上。見やすいように並べる
  const place = (u, x, y) => { u.x = u.prevX = x; u.y = u.prevY = y; };
  // 全員をいったん端に寄せる
  battle.units.forEach((u, i) => place(u, 1 + (i % 10) * 1.8, u.team === 'red' ? 1 : 39));
  const fx = createEffects(sc, viewTeam);
  const shot = query.get('shot') || 'arrows';
  const ev = [];
  const E = (e) => ev.push({ tick: 1, ...e });
  const tick = 1;

  if (shot === 'arrows') {
    const cup = U('red', 'ranged', 0), cup2 = U('red', 'ranged', 1), arc = U('blue', 'ranged', 0);
    const rm = U('red', 'melee', 0), bb = U('blue', 'balance', 0), bm = U('blue', 'melee', 0), rb = U('red', 'balance', 1);
    place(cup, 6, 14); place(cup2, 11, 13); place(arc, 14, 27); place(bb, 8, 21); place(bm, 12, 20);
    place(rm, 9, 19.6); place(rb, 14, 19);
    E({ type: 'attack', from: cup.id, to: bb.id, amount: 11 });
    E({ type: 'attack', from: cup2.id, to: bm.id, amount: 11 });
    E({ type: 'attack', from: arc.id, to: rb.id, amount: 11 });
    E({ type: 'attack', from: rm.id, to: bb.id, amount: 18 });
    E({ type: 'attack', from: bm.id, to: rb.id, amount: 18 });
  } else if (shot === 'potions') {
    const h = U('red', 'healer', 0), hp = U('red', 'healer', 1), hb = U('red', 'healer', 2);
    place(h, 6, 12); place(hp, 10, 12); place(hb, 14, 12);
    place(U('red', 'melee', 0), 6.5, 15); place(U('blue', 'melee', 0), 10, 18); place(U('blue', 'balance', 0), 14, 18.5);
    addZone(battle, { kind: 'heal', team: 'red', x: 6, y: 16, radius: 3, untilTick: 900 });
    E({ type: 'heal-zone', from: h.id, x: 6, y: 16 });
    E({ type: 'potion', from: hp.id, potion: 'poison', x: 10, y: 18 });
    E({ type: 'potion', from: hb.id, potion: 'bomb', x: 14, y: 18.5 });
  } else if (shot === 'zones') {
    const spots = [['heal', 5, 10, 3, 'red'], ['fire', 15, 10, 4, 'red'], ['poison', 5, 20, 2.5, 'blue'], ['smoke', 15, 20, 4, 'red']];
    for (const [kind, x, y, radius, team] of spots) addZone(battle, { kind, team, x, y, radius, untilTick: 9000, dps: 4 });
    placeObject(battle, { kind: 'fence', team: 'red', x: 6, y: 28, halfW: 3, halfT: 0.3, hp: 150 });
    placeObject(battle, { kind: 'decoy', team: 'red', x: 14, y: 28, radius: 10, untilTick: 9000 });
    placeObject(battle, { kind: 'trap', team: 'red', x: 6, y: 33, radius: 1.5, effectRadius: 2, damage: 20, rootTicks: 100 });
    placeObject(battle, { kind: 'trap', team: 'blue', x: 14, y: 33, radius: 1.5, effectRadius: 2, damage: 20, rootTicks: 100 }); // 見えてはいけない
    placeObject(battle, { kind: 'fence', team: 'blue', x: 10, y: 5, halfW: 3, halfT: 0.3, hp: 150 });
    place(U('red', 'melee', 0), 7, 10); place(U('blue', 'melee', 0), 14, 11); place(U('blue', 'balance', 0), 5, 20);
    battle.events.length = 0;
  } else if (shot === 'schemes') {
    const toki = U('red', 'balance', 1);
    place(U('red', 'melee', 0), 6, 14); place(U('red', 'melee', 1), 8, 14); place(toki, 10, 13); place(U('red', 'ranged', 0), 12, 13);
    place(U('blue', 'melee', 0), 14, 24); place(U('blue', 'balance', 0), 15, 26);
    E({ type: 'scheme-cast', team: 'red', id: 'kakei', x: 10, y: 22 });
    E({ type: 'scheme-cast', team: 'blue', id: 'rakuseki', x: 5, y: 15 });
    E({ type: 'scheme-cast', team: 'blue', id: 'otoshiana', x: 15, y: 12 });
    E({ type: 'scheme', team: 'red', id: 'rakuseki', x: 14, y: 24 });
    E({ type: 'scheme', team: 'red', id: 'toki', x: 10, y: 13 });
    E({ type: 'scheme', team: 'red', id: 'kakei', x: 6, y: 24 });
    E({ type: 'scheme', team: 'red', id: 'bakudan', x: 10, y: 24 });
    addZone(battle, { kind: 'fire', team: 'red', x: 6, y: 24, radius: 4, untilTick: 9000, dps: 8 });
  } else if (shot === 'ultimate') {
    battle.units.forEach((u, i) => { if (u.team === 'red') place(u, 4 + (i % 5) * 3, 10 + Math.floor(i / 5) * 3); });
    E({ type: 'ultimate', team: 'red', id: query.get('id') || 'berserker' });
  } else if (shot === 'bonus') {
    const g = battle.units.find((u) => u.team === 'red' && u.isGeneral);
    place(g, 10, 12);
    g.bonuses = ['ikki', 'yuumou'];
  }
  battle.events.push(...ev);

  const views = createUnitViews(sc, models, battle, viewTeam);
  const snap = snapshotUnits(battle.units);
  views.update(snap, snap, 1, [], 0);
  // 将のボーナスは、いまのボーナスと比べるので、先に空の状態を見せてから変える
  if (shot === 'bonus') { const g = battle.units.find((u) => u.team === 'red' && u.isGeneral); const b = g.bonuses; g.bonuses = []; fx.onEvents([], battle); g.bonuses = b; }
  fx.onEvents(ev, battle);
  views.update(snap, snap, 1, ev, 0.5);
  sc.resize();
  focusCamera(sc, battle, query, viewTeam);
  const target = Number(query.get('t') || 0.15);
  const step = 1 / 60;
  let t = 0;
  while (t < target - 1e-9) { fx.update(step); t += step; views.update(snap, snap, 1, [], 0.5 + t); }
  sc.render(0.5 + t);
  // 帯・閃光（HTML のアニメーション）も、撮る時刻（&dom=ミリ秒）で止める
  const dom = Number(query.get('dom') || 450);
  for (const a of document.getAnimations()) { a.pause(); a.currentTime = dom; }
  window.__fx = fx;
}

function script(sc, models, query) {
  const viewTeam = query.get('team') === 'blue' ? 'blue' : 'red';
  const redSlots = ['melee', 'melee', 'melee', 'melee', 'melee', 'melee', 'balance', 'ranged', 'healer', 'healer'];
  const red = {
    slots: redSlots, formation: presetFormation('gyorin'), general: 6, strategist: 9,
    schemes: [{ id: 'rakuseki', slots: [0, 1], at: { dx: 0, dy: 19 } }, { id: 'toki', slots: [6, 8], at: { dx: 0, dy: 12 } }],
    potions: redSlots.map((r, i) => (r === 'healer' && i !== 9 ? 'heal' : null)),
  };
  const blue = army({ formation: presetFormation('houen') });
  for (const [n, a] of [['red', red], ['blue', blue]]) {
    const v = validateArmy(a);
    if (!v.ok) console.error('army', n, v.errors);
  }
  const battle = createBattle({ seed: 11, mapId: query.get('map') || 'heigen', red, blue });
  const fx = createEffects(sc, viewTeam);
  const views = createUnitViews(sc, models, battle, viewTeam);
  const orders = {
    1: { red: [{ kind: 'move', x: 10, y: 22 }], blue: [{ kind: 'move', x: 10, y: 18 }] },
    40: { red: [{ kind: 'scheme', scheme: 0, x: 10, y: 19 }] },
    70: { red: [{ kind: 'scheme', scheme: 1, x: 10, y: 12 }] },
    110: { red: [{ kind: 'ultimate', role: 'melee' }] },
  };
  const dt = 1 / TICKS_PER_SEC;
  let prev = snapshotUnits(battle.units), curr = prev, now = 0;
  const step = () => {
    const from = battle.events.length;
    prev = curr;
    stepBattle(battle, orders[battle.tick] ?? {});
    curr = snapshotUnits(battle.units);
    const evs = battle.events.slice(from);
    fx.onEvents(evs, battle);
    for (let i = 1; i <= 4; i++) { now += dt / 4; fx.update(dt / 4); views.update(prev, curr, i / 4, i === 1 ? evs : [], now); }
    return evs;
  };
  const stopAt = Number(query.get('tick') || 0);
  while (battle.tick < stopAt && !battle.result) step();
  sc.resize();
  focusCamera(sc, battle, query, viewTeam);
  sc.render(now);
  window.__battle = battle;
  window.__fx = fx;
  if (query.get('run')) {
    let acc = 0, last = performance.now();
    const loop = (t) => {
      acc += Math.min(0.1, (t - last) / 1000); last = t;
      let pending = [];
      while (acc >= dt && !battle.result) { const b = battle.events.length; prev = curr; stepBattle(battle, orders[battle.tick] ?? {}); curr = snapshotUnits(battle.units); acc -= dt; pending = battle.events.slice(b); fx.onEvents(pending, battle); }
      now = t / 1000;
      fx.update(Math.min(0.1, (t - (loop.l ?? t)) / 1000)); loop.l = t;
      views.update(prev, curr, acc / dt, pending, now);
      sc.render(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

export async function mount(root, query) {
  const models = await loadOniModels();
  const canvas = canvasFor(root);
  const viewTeam = query.get('team') === 'blue' ? 'blue' : 'red';
  const sc = createScene(canvas, { mapId: query.get('map') || 'heigen', viewTeam, pitch: query.get('real') ? BATTLE_PITCH : undefined }); // &real=1：戦闘画面と同じカメラ
  if ((query.get('mode') || 'gallery') === 'script') script(sc, models, query);
  else gallery(sc, models, query);
  window.__ready = true;
}

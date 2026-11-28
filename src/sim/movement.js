// 移動・移動指示・壁の回避。決定性のため + - * / と Math.sqrt/min/max/abs/floor だけを使う。

import { GRID_TIE_EPS, KNOCKBACK_STEP, MOVE_ORDER_COOLDOWN, ROUTE_ARRIVE_DIST, ROUTE_STALL_TICKS, UNIT_RADIUS } from './constants.js';
import { passableFor, terrainAt } from './maps.js';
import { formationOffset } from './formations.js';
import { fenceBlocks } from './objects.js';

// TeamState = { waypoint: {x, y}, lastMoveOrderTick: number }（最初は -Infinity）
export function applyMoveOrder(teamState, order, tick) {
  if (tick - teamState.lastMoveOrderTick < MOVE_ORDER_COOLDOWN) return false;
  teamState.waypoint = { x: order.x, y: order.y };
  teamState.lastMoveOrderTick = tick;
  return true;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// 中心 c からのずれ d を 1/256 m の格子へ、符号について対称に丸める（赤と青で同じ丸めになる）
const GRID = 256;
// 格子の目盛り a（|ずれ| × GRID）が整数か半分（x.5）に GRID_TIE_EPS より近ければ、その値ちょうどに直す。
// 赤と青の座標は浮動小数の丸めで1ulpずれることがあり、ちょうど x.5 の点では floor(a + 0.5) が赤青で分かれてしまうため
const tidyGrid = (a) => {
  const h = Math.floor(a * 2 + 0.5) / 2;
  return Math.abs(a - h) < GRID_TIE_EPS ? h : a;
};
export const snapOffset = (d) => {
  const q = Math.floor(tidyGrid(Math.abs(d) * GRID) + 0.5) / GRID;
  return d < 0 ? -q : q;
};
const snap = (v, c) => c + snapOffset(v - c);

// 指示の座標などを戦場の中心について点対称な格子へ丸める
export function snapPoint(map, x, y) {
  return { x: snap(x, map.width / 2), y: snap(y, map.length / 2) };
}

// 壁の中なら同じ y で横に探す刻み（2進で割り切れる数なので、赤と青でぴったり同じ点が出る）
const WALL_SEARCH_STEP = 1 / 32;

// 通れるかは、点対称な格子へ丸めた点で判定する。赤と青で座標が1ulpずれていても、
// 壁や戦場の端（0 と 20 では浮動小数の細かさが違う）で判定が分かれないように。
// 壁の端は格子の上にあるので、丸めた点が壁の外なら元の点も壁の外。戦場の外へのはみ出しは clamp で戻す。
// 深い川は橋の上だけ、敵の門（壊れていない）は通れない（maps.js の passableFor）
export function passableSnapped(map, x, y, objects = null, team = 'red') {
  return passableFor(map, objects, snap(x, map.width / 2), snap(y, map.length / 2), team);
}

// 柵：入ろうとする点が柵の中なら通れない（いま柵の中にいるなら、その柵からは出られる）。これも格子に丸めた点で判定する。
function fenceFree(map, objects, x, y, fromX, fromY) {
  if (!objects || objects.length === 0) return true;
  const cx = map.width / 2;
  const cy = map.length / 2;
  return !fenceBlocks(objects, snap(x, cx), snap(y, cy), snap(fromX, cx), snap(fromY, cy));
}

export function desiredPoint(unit, teamState, formation, map, objects = null) {
  const o = formationOffset(unit.team, formation, unit.slot);
  // 中心からのずれで計算する：青は赤のずれのちょうど符号反転になる
  const cx = map.width / 2;
  const cy = map.length / 2;
  const x = cx + snapOffset(clamp((teamState.waypoint.x - cx) + o.dx, -cx, cx));
  const y = cy + snapOffset(clamp((teamState.waypoint.y - cy) + o.dy, -cy, cy));
  return { x: nearestPassableX(map, x, y, unit.team, objects), y };
}

// 同じ y で通れるいちばん近い x（その点が通れるならそのまま）。同じ近さなら赤は小さい x、青は大きい x（点対称にするため）。
// objects を渡すと、橋の上は通れる・敵の門は通れないとして探す。見つからなければ x のまま
export function nearestPassableX(map, x, y, team, objects = null) {
  const pass = (px) => passableFor(map, objects, px, y, team);
  if (pass(x)) return x;
  const n = Math.floor(map.width / WALL_SEARCH_STEP) + 1;
  for (let i = 1; i <= n; i++) {
    const l = x - i * WALL_SEARCH_STEP;
    const r = x + i * WALL_SEARCH_STEP;
    const lok = l >= 0 && pass(l);
    const rok = r <= map.width && pass(r);
    if (team === 'red') {
      if (lok) return l;
      if (rok) return r;
    } else {
      if (rok) return r;
      if (lok) return l;
    }
  }
  return x;
}

// 寄り道（route）の先頭。0.3m 以内に着いたら外して次へ。なければ null
export function currentRouteTarget(unit) {
  const route = unit.route;
  while (route && route.length > 0) {
    const dx = route[0].x - unit.x;
    const dy = route[0].y - unit.y;
    if (Math.sqrt(dx * dx + dy * dy) > ROUTE_ARRIVE_DIST) return route[0];
    route.shift();
  }
  return null;
}

// 動いたあとに呼ぶ：寄り道の先頭へ ROUTE_STALL_TICKS 刻み近づけなければ、その点を飛ばす（壁の向こうで固まらないため）。
// 縛られている・詠唱中の刻みは数えない。
export function trackRouteProgress(unit, tick) {
  const head = unit.route && unit.route[0];
  if (!head) { unit.routeProg = null; return; }
  const dx = head.x - unit.x;
  const dy = head.y - unit.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const pr = unit.routeProg;
  if (!pr || pr.head !== head || d < pr.best - 0.01) { unit.routeProg = { head, best: d, stall: 0 }; return; }
  if (unit.rooted || unit.busyUntil > tick) return;
  pr.stall++;
  if (pr.stall >= ROUTE_STALL_TICKS) { unit.route.shift(); unit.routeProg = null; }
}

export function moveToward(unit, point, map, dt, tick, stopDist = 0, objects = []) {
  if (!unit.alive || unit.busyUntil > tick || unit.rooted) return;
  const dx = point.x - unit.x;
  const dy = point.y - unit.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist <= stopDist) return;
  const mul = terrainAt(map, unit.x, unit.y).speedMul * (unit.speedMul ?? 1);
  const step = Math.min(unit.speed * mul * dt, dist - stopDist);
  if (step <= 0) return;
  const ok = (x, y) => passableSnapped(map, x, y, objects, unit.team) && fenceFree(map, objects, x, y, unit.x, unit.y);
  const put = (x, y) => { unit.x = clamp(x, 0, map.width); unit.y = clamp(y, 0, map.length); };
  // まず斜めにそのまま、だめなら y だけ、それもだめなら x だけ
  const nx = unit.x + (dx / dist) * step;
  const ny = unit.y + (dy / dist) * step;
  if (ok(nx, ny)) { put(nx, ny); return; }
  if (dy !== 0) {
    const sy = unit.y + (dy > 0 ? 1 : -1) * Math.min(step, Math.abs(dy));
    if (ok(unit.x, sy)) { put(unit.x, sy); return; }
  }
  if (dx !== 0) {
    const sx = unit.x + (dx > 0 ? 1 : -1) * Math.min(step, Math.abs(dx));
    if (ok(sx, unit.y)) put(sx, unit.y);
  }
}

// 全員同時に押し離す：先に全組の押し量を（離れる前の位置で）出して足し合わせ、まとめて当てる。
export function separate(units, map, objects = []) {
  const list = units.filter((u) => u.alive).sort((a, b) => a.id - b.id);
  const push = list.map(() => ({ x: 0, y: 0 }));
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const min = UNIT_RADIUS * a.scale + UNIT_RADIUS * b.scale;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= min) continue;
      const p = (min - d) / 2;
      // ぴったり重なったら x 方向へ。赤の組は小さい id を -x、青の組は +x（点対称にするため）
      let ux = a.team === 'blue' && b.team === 'blue' ? -1 : 1;
      let uy = 0;
      if (d > 0) { ux = dx / d; uy = dy / d; }
      push[i].x -= ux * p; push[i].y -= uy * p;
      push[j].x += ux * p; push[j].y += uy * p;
    }
  }
  for (let i = 0; i < list.length; i++) {
    const u = list[i];
    if (push[i].x === 0 && push[i].y === 0) continue;
    const x = u.x + push[i].x;
    const y = u.y + push[i].y;
    if (passableSnapped(map, x, y, objects, u.team) && fenceFree(map, objects, x, y, u.x, u.y)) {
      u.x = clamp(x, 0, map.width); u.y = clamp(y, 0, map.length);
    }
  }
}

// 戦場の中心について点対称に 1/256 m の格子へ丸める（浮動小数の誤差で赤青の対称が崩れないように）。
// いちばん近い格子点が壁の中なら、中心からのずれの絶対値で決まる反対側の格子点を試す（赤青で同じ選び方になる）。
const gridCandidates = (v, c) => {
  const d = v - c;
  const a = tidyGrid(Math.abs(d) * GRID);
  const lo = Math.floor(a);
  const near = Math.floor(a + 0.5);
  const s = d < 0 ? -1 : 1;
  const out = [c + (s * near) / GRID];
  if (a !== lo) out.push(c + (s * (near === lo ? lo + 1 : lo)) / GRID);
  return out;
};
export function quantizePositions(units, map, objects = null) {
  const cx = map.width / 2;
  const cy = map.length / 2;
  for (const u of units) {
    const xs = gridCandidates(u.x, cx);
    const ys = gridCandidates(u.y, cy);
    const tries = [[xs[0], ys[0]], [xs[1], ys[0]], [xs[0], ys[1]], [xs[1], ys[1]]];
    for (const [x, y] of tries) {
      if (x === undefined || y === undefined) continue;
      if (passableFor(map, objects, x, y, u.team)) { u.x = x; u.y = y; break; }
    }
  }
}

// 中心 (fromX, fromY) から外向きに dist だけ吹き飛ばす。0.25m 刻みで、通れない場所の手前で止まる。
// 中心ぴったりなら、赤は -y、青は +y（点対称）。最後に snapPoint でそろえる。
// 壁だけが相手なので、ほかのユニットの位置には左右されない（全員を同時に飛ばすのと同じ）。
// (ax, ay) から (bx, by) へのまっすぐな線が、team の鬼にとって通れるか（吹っ飛ばしと同じ判定：KNOCKBACK_STEP ごとの点を
// 格子に丸めて、崖・城壁・深い川・閉じた敵の門・柵を見る。始まりの点は見ない）。回転斬り・盾押しが壁ごしに当たらないため（autoSkills.js）
export function lineClear(map, objects, team, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d === 0) return true;
  let x = ax;
  let y = ay;
  for (let moved = 0; moved < d;) {
    moved = Math.min(moved + KNOCKBACK_STEP, d);
    const nx = ax + (dx * moved) / d;
    const ny = ay + (dy * moved) / d;
    if (!passableSnapped(map, nx, ny, objects, team) || !fenceFree(map, objects, nx, ny, x, y)) return false;
    x = nx;
    y = ny;
  }
  return true;
}

export function knockback(unit, fromX, fromY, dist, map, objects = []) {
  const dx = unit.x - fromX;
  const dy = unit.y - fromY;
  const d = Math.sqrt(dx * dx + dy * dy);
  let ux = 0;
  let uy = unit.team === 'red' ? -1 : 1;
  if (d > 0) { ux = dx / d; uy = dy / d; }
  const x0 = unit.x;
  const y0 = unit.y;
  let x = x0;
  let y = y0;
  let moved = 0;
  while (moved < dist) {
    const step = Math.min(KNOCKBACK_STEP, dist - moved);
    const nx = x0 + ux * (moved + step);
    const ny = y0 + uy * (moved + step);
    if (!passableSnapped(map, nx, ny, objects, unit.team) || !fenceFree(map, objects, nx, ny, x, y)) break;
    x = nx;
    y = ny;
    moved += step;
  }
  const p = snapPoint(map, clamp(x, 0, map.width), clamp(y, 0, map.length));
  unit.x = p.x;
  unit.y = p.y;
}

// 移動・移動指示・壁の回避。決定性のため + - * / と Math.sqrt/min/max/abs/floor だけを使う。

import { MOVE_ORDER_COOLDOWN, UNIT_RADIUS } from './constants.js';
import { terrainAt } from './maps.js';
import { formationOffset } from './formations.js';

// TeamState = { waypoint: {x, y}, lastMoveOrderTick: number }（最初は -Infinity）
export function applyMoveOrder(teamState, order, tick) {
  if (tick - teamState.lastMoveOrderTick < MOVE_ORDER_COOLDOWN) return false;
  teamState.waypoint = { x: order.x, y: order.y };
  teamState.lastMoveOrderTick = tick;
  return true;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function desiredPoint(unit, teamState, formation, map) {
  const o = formationOffset(unit.team, formation, unit.slot);
  const x = clamp(teamState.waypoint.x + o.dx, 0, map.width);
  const y = clamp(teamState.waypoint.y + o.dy, 0, map.length);
  if (terrainAt(map, x, y).passable) return { x, y };
  // 同じ y で通れるいちばん近い x（同じ近さなら小さい x）
  const STEP = 0.05;
  const n = Math.floor(map.width / STEP) + 1;
  for (let i = 1; i <= n; i++) {
    const l = x - i * STEP;
    const r = x + i * STEP;
    const lok = l >= 0 && terrainAt(map, l, y).passable;
    const rok = r <= map.width && terrainAt(map, r, y).passable;
    // 同じ近さなら赤は小さい x、青は大きい x（点対称にするため）
    if (unit.team === 'red') {
      if (lok) return { x: l, y };
      if (rok) return { x: r, y };
    } else {
      if (rok) return { x: r, y };
      if (lok) return { x: l, y };
    }
  }
  return { x, y };
}

export function moveToward(unit, point, map, dt, tick, stopDist = 0) {
  if (!unit.alive || unit.busyUntil > tick) return;
  const dx = point.x - unit.x;
  const dy = point.y - unit.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist <= stopDist) return;
  const mul = terrainAt(map, unit.x, unit.y).speedMul * (unit.slowUntil > tick ? 0.5 : 1);
  const step = Math.min(unit.speed * mul * dt, dist - stopDist);
  if (step <= 0) return;
  const ok = (x, y) => terrainAt(map, x, y).passable;
  // まず斜めにそのまま、だめなら y だけ、それもだめなら x だけ
  const nx = unit.x + (dx / dist) * step;
  const ny = unit.y + (dy / dist) * step;
  if (ok(nx, ny)) { unit.x = nx; unit.y = ny; return; }
  if (dy !== 0) {
    const sy = unit.y + (dy > 0 ? 1 : -1) * Math.min(step, Math.abs(dy));
    if (ok(unit.x, sy)) { unit.y = sy; return; }
  }
  if (dx !== 0) {
    const sx = unit.x + (dx > 0 ? 1 : -1) * Math.min(step, Math.abs(dx));
    if (ok(sx, unit.y)) unit.x = sx;
  }
}

// 全員同時に押し離す：先に全組の押し量を（離れる前の位置で）出して足し合わせ、まとめて当てる。
export function separate(units, map) {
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
      let ux = 1;
      let uy = 0;
      if (d > 0) { ux = dx / d; uy = dy / d; }
      push[i].x -= ux * p; push[i].y -= uy * p;
      push[j].x += ux * p; push[j].y += uy * p;
    }
  }
  for (let i = 0; i < list.length; i++) {
    const u = list[i];
    if (push[i].x === 0 && push[i].y === 0) continue;
    if (terrainAt(map, u.x + push[i].x, u.y + push[i].y).passable) {
      u.x += push[i].x; u.y += push[i].y;
    }
  }
}

// 戦場の中心 (10,20) について点対称に 1/256 m の格子へ丸める（浮動小数の誤差で赤青の対称が崩れないように）
const quant = (v, c) => {
  const d = v - c;
  const q = Math.floor(Math.abs(d) * 256 + 0.5) / 256;
  return d < 0 ? c - q : c + q;
};
export function quantizePositions(units, map) {
  for (const u of units) {
    const x = quant(u.x, 10);
    const y = quant(u.y, 20);
    if (terrainAt(map, x, y).passable) { u.x = x; u.y = y; }
  }
}

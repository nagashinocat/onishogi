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
    if (l >= 0 && terrainAt(map, l, y).passable) return { x: l, y };
    const r = x + i * STEP;
    if (r <= map.width && terrainAt(map, r, y).passable) return { x: r, y };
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

export function separate(units, map) {
  const list = units.filter((u) => u.alive).sort((a, b) => a.id - b.id);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const min = UNIT_RADIUS * a.scale + UNIT_RADIUS * b.scale;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= min) continue;
      const push = (min - d) / 2;
      let ux = 1;
      let uy = 0;
      if (d > 0) { ux = dx / d; uy = dy / d; }
      if (terrainAt(map, a.x - ux * push, a.y - uy * push).passable) {
        a.x -= ux * push; a.y -= uy * push;
      }
      if (terrainAt(map, b.x + ux * push, b.y + uy * push).passable) {
        b.x += ux * push; b.y += uy * push;
      }
    }
  }
}

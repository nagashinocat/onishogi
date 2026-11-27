// 5つの戦場と地形の問い合わせ。座標の単位はメートル。
// 戦場は (10,20) について点対称（赤と青で公平）。赤は y が小さい側、青は y が大きい側。

// MapId = 'heigen' | 'tanimichi' | 'takadai' | 'mori' | 'kawa'

import { deepFreeze } from './constants.js';

export const FORT_RADIUS = 1.5;

export const FORTS = deepFreeze({
  red: { x: 10, y: 2 },
  blue: { x: 10, y: 38 },
});

export const MAPS = deepFreeze({
  heigen: {
    id: 'heigen',
    name: '平原',
    width: 20,
    length: 40,
    zones: [],
  },
  tanimichi: {
    id: 'tanimichi',
    name: '谷道',
    width: 20,
    length: 40,
    zones: [
      { type: 'wall', x0: 0, y0: 14, x1: 7, y1: 26 },
      { type: 'wall', x0: 13, y0: 14, x1: 20, y1: 26 },
    ],
  },
  takadai: {
    id: 'takadai',
    name: '高台',
    width: 20,
    length: 40,
    zones: [
      { type: 'high', x0: 2, y0: 13, x1: 8, y1: 17 },
      { type: 'high', x0: 12, y0: 23, x1: 18, y1: 27 },
    ],
  },
  mori: {
    id: 'mori',
    name: '森',
    width: 20,
    length: 40,
    zones: [
      { type: 'forest', x0: 0, y0: 14, x1: 20, y1: 26 },
    ],
  },
  kawa: {
    id: 'kawa',
    name: '川',
    width: 20,
    length: 40,
    zones: [
      { type: 'river', x0: 0, y0: 18.5, x1: 20, y1: 21.5, speedMul: 0.5 },
    ],
  },
});

// 戦場の外は speedMul 0（進めない）として返す。
export function terrainAt(map, x, y) {
  if (x < 0 || x > map.width || y < 0 || y > map.length) {
    return { passable: false, speedMul: 0, high: false, forest: false };
  }
  const t = { passable: true, speedMul: 1, high: false, forest: false };
  for (const z of map.zones) {
    if (!(z.x0 <= x && x <= z.x1 && z.y0 <= y && y <= z.y1)) continue;
    if (z.type === 'wall') t.passable = false;
    else if (z.type === 'high') t.high = true;
    else if (z.type === 'forest') t.forest = true;
    else if (z.type === 'river') t.speedMul = z.speedMul;
  }
  return t;
}

// 壁（通れない長方形）までの最短距離。壁がなければ Infinity
export function distanceToWall(map, x, y) {
  let best = Infinity;
  for (const z of map.zones) {
    if (z.type !== 'wall') continue;
    const dx = Math.max(z.x0 - x, 0, x - z.x1);
    const dy = Math.max(z.y0 - y, 0, y - z.y1);
    best = Math.min(best, Math.sqrt(dx * dx + dy * dy));
  }
  return best;
}

// 川の中か
export function inRiver(map, x, y) {
  return map.zones.some((z) => z.type === 'river' && z.x0 <= x && x <= z.x1 && z.y0 <= y && y <= z.y1);
}

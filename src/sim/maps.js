// 6つの戦場と地形の問い合わせ。座標の単位はメートル。
// 戦場は (10,20) について点対称（赤と青で公平）。赤は y が小さい側、青は y が大きい側。
//
// 地形（zones の type）：
//   'wall'       崖・岩（通れない）
//   'castleWall' 城壁（通れない）
//   'deep'       深い川・堀（通れない。橋がかかっているところだけ通れる）
//   'shallow'    浅瀬（通れるが遅い：speedMul）
//   'high'       高台（遠距離の射程が伸びる。高いところから低いところへの攻撃は強い）
//   'slope'      坂（高台への上り口。high と同じ扱いで、通れる）
//   'forest'     森（射程が縮み、中の敵は近くからしか見えない）
//   'bush'       茂み（中の鬼は近くからしか見えない。射程は縮まない）
// 戦場の物（objects）：開戦時に battle.objects へ置かれる。両軍から見える（地形なので）。体力は TERRAIN_RULES
//   { kind: 'bridge', x, y, halfW, halfT }        橋：深い川の上を通れるようにする。爆弾・落石・火計で落ちる
//   { kind: 'gate', team, x, y, halfW, halfT }    門：持ち主の軍だけが通れる。敵に叩かれて壊れると、だれでも通れる

// MapId = 'heigen' | 'tanimichi' | 'takadai' | 'mori' | 'kawa' | 'shiro'

import { deepFreeze } from './constants.js';

export const FORT_RADIUS = 1.5;

export const FORTS = deepFreeze({
  red: { x: 10, y: 2 },
  blue: { x: 10, y: 38 },
});

// 通れない地形
export const BLOCKING_TYPES = deepFreeze(['wall', 'castleWall', 'deep']);

export const MAPS = deepFreeze({
  // 茂み・小さな丘
  heigen: {
    id: 'heigen',
    name: '平原',
    width: 20,
    length: 40,
    zones: [
      { type: 'high', x0: 3, y0: 17, x1: 6, y1: 19.5 },
      { type: 'slope', x0: 3, y0: 16, x1: 6, y1: 17 },
      { type: 'high', x0: 14, y0: 20.5, x1: 17, y1: 23 },
      { type: 'slope', x0: 14, y0: 23, x1: 17, y1: 24 },
      { type: 'bush', x0: 1, y0: 13, x1: 3, y1: 15 },
      { type: 'bush', x0: 17, y0: 25, x1: 19, y1: 27 },
      { type: 'bush', x0: 15.5, y0: 15.5, x1: 17.5, y1: 17.5 },
      { type: 'bush', x0: 2.5, y0: 22.5, x1: 4.5, y1: 24.5 },
    ],
    objects: [],
  },
  // 狭い山道・崖・落石の名所（岩が張り出して、道がさらに狭くなる）
  tanimichi: {
    id: 'tanimichi',
    name: '谷道',
    width: 20,
    length: 40,
    zones: [
      { type: 'wall', x0: 0, y0: 14, x1: 7, y1: 26 },
      { type: 'wall', x0: 13, y0: 14, x1: 20, y1: 26 },
      { type: 'wall', x0: 7, y0: 17, x1: 8.5, y1: 19 },
      { type: 'wall', x0: 11.5, y0: 21, x1: 13, y1: 23 },
    ],
    objects: [],
  },
  // 坂のある高台：まわりは崖で、自軍の側の坂からだけ上れる
  takadai: {
    id: 'takadai',
    name: '高台',
    width: 20,
    length: 40,
    zones: [
      { type: 'high', x0: 0, y0: 12.5, x1: 8, y1: 18 },
      { type: 'slope', x0: 0, y0: 10.5, x1: 8, y1: 12.5 },
      { type: 'wall', x0: 8, y0: 12.5, x1: 8.5, y1: 18.5 },
      { type: 'wall', x0: 0, y0: 18, x1: 8.5, y1: 18.5 },
      { type: 'high', x0: 12, y0: 22, x1: 20, y1: 27.5 },
      { type: 'slope', x0: 12, y0: 27.5, x1: 20, y1: 29.5 },
      { type: 'wall', x0: 11.5, y0: 21.5, x1: 12, y1: 27.5 },
      { type: 'wall', x0: 11.5, y0: 21.5, x1: 20, y1: 22 },
    ],
    objects: [],
  },
  // 茂み・木立・獣道（森を縦に抜ける、木のない細い道が左右に1本ずつ）
  mori: {
    id: 'mori',
    name: '森',
    width: 20,
    length: 40,
    zones: [
      { type: 'forest', x0: 0, y0: 13, x1: 5, y1: 27 },
      { type: 'forest', x0: 7, y0: 13, x1: 13, y1: 27 },
      { type: 'forest', x0: 15, y0: 13, x1: 20, y1: 27 },
      { type: 'bush', x0: 3, y0: 10, x1: 5, y1: 12 },
      { type: 'bush', x0: 15, y0: 28, x1: 17, y1: 30 },
      { type: 'bush', x0: 14, y0: 10, x1: 16, y1: 12 },
      { type: 'bush', x0: 4, y0: 28, x1: 6, y1: 30 },
    ],
    objects: [],
  },
  // 深い川・橋2本・浅瀬（まん中は浅瀬で渡れるが遅い）
  kawa: {
    id: 'kawa',
    name: '川',
    width: 20,
    length: 40,
    zones: [
      { type: 'deep', x0: 0, y0: 18.5, x1: 8, y1: 21.5 },
      { type: 'deep', x0: 12, y0: 18.5, x1: 20, y1: 21.5 },
      { type: 'shallow', x0: 8, y0: 18.5, x1: 12, y1: 21.5, speedMul: 0.5 },
    ],
    objects: [
      { kind: 'bridge', x: 4, y: 20, halfW: 1, halfT: 2 },
      { kind: 'bridge', x: 16, y: 20, halfW: 1, halfT: 2 },
    ],
  },
  // 城壁と門・堀・橋：両軍の砦は城壁の中。門の前の堀に橋がかかる（堀の両端は地面で、回りこめる）
  shiro: {
    id: 'shiro',
    name: '城攻め',
    width: 20,
    length: 40,
    zones: [
      { type: 'castleWall', x0: 0, y0: 12.5, x1: 8.5, y1: 13.5 },
      { type: 'castleWall', x0: 11.5, y0: 12.5, x1: 20, y1: 13.5 },
      { type: 'castleWall', x0: 11.5, y0: 26.5, x1: 20, y1: 27.5 },
      { type: 'castleWall', x0: 0, y0: 26.5, x1: 8.5, y1: 27.5 },
      { type: 'deep', x0: 2, y0: 14.5, x1: 18, y1: 16 },
      { type: 'deep', x0: 2, y0: 24, x1: 18, y1: 25.5 },
    ],
    objects: [
      { kind: 'gate', team: 'red', x: 10, y: 13, halfW: 1.5, halfT: 0.5 },
      { kind: 'gate', team: 'blue', x: 10, y: 27, halfW: 1.5, halfT: 0.5 },
      { kind: 'bridge', x: 10, y: 15.25, halfW: 1.5, halfT: 1.25 },
      { kind: 'bridge', x: 10, y: 24.75, halfW: 1.5, halfT: 1.25 },
    ],
  },
});

const OUTSIDE = Object.freeze({
  passable: false, speedMul: 0, high: false, forest: false, bush: false, deep: false, shallow: false, slope: false,
});

// 地形だけの問い合わせ（橋・門は見ない。それは passableFor）。戦場の外は speedMul 0（進めない）として返す。ゾーンの端は含む
export function terrainAt(map, x, y) {
  if (x < 0 || x > map.width || y < 0 || y > map.length) return { ...OUTSIDE };
  const t = { passable: true, speedMul: 1, high: false, forest: false, bush: false, deep: false, shallow: false, slope: false };
  for (const z of map.zones) {
    if (!(z.x0 <= x && x <= z.x1 && z.y0 <= y && y <= z.y1)) continue;
    if (z.type === 'wall' || z.type === 'castleWall') t.passable = false;
    else if (z.type === 'deep') { t.passable = false; t.deep = true; }
    else if (z.type === 'high') t.high = true;
    else if (z.type === 'slope') { t.high = true; t.slope = true; }
    else if (z.type === 'forest') t.forest = true;
    else if (z.type === 'bush') t.bush = true;
    else if (z.type === 'shallow') { t.shallow = true; t.speedMul = z.speedMul; }
  }
  return t;
}

// 物の長方形の中か（端は含む）
export const objectContains = (o, x, y) => Math.abs(x - o.x) <= o.halfW && Math.abs(y - o.y) <= o.halfT;

// 落ちていない橋がかかっている点か
export const onBridge = (objects, x, y) => objects.some((o) => o.kind === 'bridge' && o.hp > 0 && objectContains(o, x, y));

// 壊れていない敵の門の中か（team から見て）
export const inEnemyGate = (objects, x, y, team) =>
  objects.some((o) => o.kind === 'gate' && o.hp > 0 && o.team !== team && objectContains(o, x, y));

// team の鬼が (x, y) に立てるか：地形が通れる（深い川は橋の上なら通れる）、かつ敵の門の中でない。柵はここでは見ない
export function passableFor(map, objects, x, y, team) {
  const t = terrainAt(map, x, y);
  if (!t.passable) {
    if (!t.deep || !objects || !onBridge(objects, x, y)) return false;
    // 深い川の上でも、崖・城壁が重なっていれば通れない
    for (const z of map.zones) {
      if ((z.type === 'wall' || z.type === 'castleWall') && z.x0 <= x && x <= z.x1 && z.y0 <= y && y <= z.y1) return false;
    }
  }
  return !objects || !inEnemyGate(objects, x, y, team);
}

// 壁（崖・城壁：通れない長方形）までの最短距離。壁がなければ Infinity
export function distanceToWall(map, x, y) {
  let best = Infinity;
  for (const z of map.zones) {
    if (z.type !== 'wall' && z.type !== 'castleWall') continue;
    const dx = Math.max(z.x0 - x, 0, x - z.x1);
    const dy = Math.max(z.y0 - y, 0, y - z.y1);
    best = Math.min(best, Math.sqrt(dx * dx + dy * dy));
  }
  return best;
}

// 浅瀬（渡れる川）の中か。深い川の中には鬼は立てない
export function inRiver(map, x, y) {
  return map.zones.some((z) => z.type === 'shallow' && z.x0 <= x && x <= z.x1 && z.y0 <= y && y <= z.y1);
}

// (x, y) にいちばん近い、ok(x, y) が真の点（step m 格子。外へ広がる正方形の輪で探す）。
// 同じ近さなら、team の向きで y、つぎに x の小さいほう（赤の向きで決めて、青はその点対称になる）。
// (x, y) が ok ならそのまま。見つからなければ (x, y)
export function nearestPoint(map, team, x, y, step, ok) {
  if (ok(x, y)) return { x, y };
  const red = team === 'red';
  const fx = red ? x : map.width - x;
  const fy = red ? y : map.length - y;
  const maxK = Math.floor(Math.max(map.width, map.length) / step) + 1;
  let best = null;
  let bestD = Infinity;
  for (let k = 1; k <= maxK && k * k <= bestD; k++) {
    for (let j = -k; j <= k; j++) {
      const edge = j === -k || j === k;
      for (let i = -k; i <= k; i += edge ? 1 : 2 * k) {
        const d = i * i + j * j;
        if (d > bestD) continue;
        const px = fx + i * step;
        const py = fy + j * step;
        if (px < 0 || px > map.width || py < 0 || py > map.length) continue;
        const wx = red ? px : map.width - px;
        const wy = red ? py : map.length - py;
        if (!ok(wx, wy)) continue;
        if (d < bestD || j < best.j || (j === best.j && i < best.i)) { best = { x: wx, y: wy, i, j }; bestD = d; }
      }
    }
  }
  return best ? { x: best.x, y: best.y } : { x, y };
}

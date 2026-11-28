// 地形の見た目の決まり（three.js なし）：場所の高さ、坂の向き、小さな地図の色と形。
// 座標はシミュレーションの座標（x 0〜20、y 0〜40）。表示の向き（自分の砦が下）は呼ぶ側か fromSim で合わせる。
import { MAPS } from '../../../src/sim/maps.js';
import { fromSim } from '../game/coords.js';

export const TERRAIN_HEIGHTS = Object.freeze({
  high: 1.2,        // 高台の上
  wall: 2.4,        // 崖・岩
  castleWall: 1.7,  // 城壁（石垣＋白壁＋瓦）。低めにして、うしろの鬼の頭が見えるように
  shallow: -0.1,    // 浅瀬：少し沈んで、水につかって見える
  bridgeTop: 0.32,  // 橋のまん中の高さ（太鼓橋のように少し反る）
  bridgeEnd: 0.1,   // 橋の両端の高さ
});

// 小さな地図の色（作戦画面・ステージ選択）
export const MINI_FILL = Object.freeze({
  wall: '#b8b3c4',
  castleWall: '#f4f0e6',
  deep: '#3f86d8',
  shallow: '#9ee0ff',
  high: '#e2c79a',
  slope: '#ecd8b0',
  forest: '#4fb86a',
  bush: '#7fcf68',
  bridge: '#c98f55',
  gateRed: '#ff6b6b',
  gateBlue: '#5a9bff',
});
// 描く順（下から）：水 → 坂・高台 → 茂み・森 → 崖・城壁 → 橋 → 門
const ZONE_ORDER = ['shallow', 'deep', 'slope', 'high', 'bush', 'forest', 'wall', 'castleWall'];

const EPS = 1e-6;
const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > EPS;

// 坂がどちらへ上がるか：となりの高台の側。{ axis: 'x'|'y', dir: +1|-1 }（となりに高台がなければ null）
export function slopeRamp(map, z) {
  for (const h of map.zones) {
    if (h.type !== 'high') continue;
    if (overlap(z.x0, z.x1, h.x0, h.x1)) {
      if (Math.abs(h.y0 - z.y1) < EPS) return { axis: 'y', dir: 1 };
      if (Math.abs(h.y1 - z.y0) < EPS) return { axis: 'y', dir: -1 };
    }
    if (overlap(z.y0, z.y1, h.y0, h.y1)) {
      if (Math.abs(h.x0 - z.x1) < EPS) return { axis: 'x', dir: 1 };
      if (Math.abs(h.x1 - z.x0) < EPS) return { axis: 'x', dir: -1 };
    }
  }
  return null;
}

// 坂の中の点の高さ（0〜高台の高さ）
function slopeHeight(map, z, x, y) {
  const r = slopeRamp(map, z);
  if (!r) return TERRAIN_HEIGHTS.high;
  const [v, a, b] = r.axis === 'y' ? [y, z.y0, z.y1] : [x, z.x0, z.x1];
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return TERRAIN_HEIGHTS.high * (r.dir > 0 ? t : 1 - t);
}

// 橋の板の高さ（y 方向に渡る。まん中がいちばん高い）
export function bridgeArch(o, y) {
  const q = Math.min(1, Math.abs(y - o.y) / o.halfT);
  return TERRAIN_HEIGHTS.bridgeEnd + (TERRAIN_HEIGHTS.bridgeTop - TERRAIN_HEIGHTS.bridgeEnd) * (1 - q * q);
}

// 鬼が立つ地面の高さ。objects（battle.objects）を渡すと、落ちていない橋の上は橋の高さ
export function groundHeight(map, x, y, objects = null) {
  if (objects) {
    for (const o of objects) {
      if (o.kind === 'bridge' && o.hp > 0 && Math.abs(x - o.x) <= o.halfW && Math.abs(y - o.y) <= o.halfT) return bridgeArch(o, y);
    }
  }
  let h = 0;
  let slope = null;
  for (const z of map.zones) {
    if (!(z.x0 <= x && x <= z.x1 && z.y0 <= y && y <= z.y1)) continue;
    if (z.type === 'high') h = Math.max(h, TERRAIN_HEIGHTS.high);
    else if (z.type === 'slope') slope = z;
    else if (z.type === 'shallow' && h === 0) h = TERRAIN_HEIGHTS.shallow;
  }
  if (slope && h < TERRAIN_HEIGHTS.high) return slopeHeight(map, slope, x, y);
  return h;
}

// タップの当たり（地面の高さに、崖・城壁の上面も含める）
export function pickHeight(map, x, y) {
  let h = Math.max(0, groundHeight(map, x, y));
  for (const z of map.zones) {
    if (!(z.x0 <= x && x <= z.x1 && z.y0 <= y && y <= z.y1)) continue;
    if (z.type === 'wall') h = Math.max(h, TERRAIN_HEIGHTS.wall);
    else if (z.type === 'castleWall') h = Math.max(h, TERRAIN_HEIGHTS.castleWall);
  }
  return h;
}

// 小さな地図に描く長方形（SVG の座標：x 0〜20、y 0〜40 で上が 0、自分の砦が下）。描く順に並ぶ
export function miniTerrainShapes(mapId, myTeam) {
  const map = MAPS[mapId];
  const box = (x0, y0, x1, y1) => {
    const a = fromSim(myTeam, x0, y0);
    const b = fromSim(myTeam, x1, y1);
    return { x: Math.min(a.x, b.x), y: 40 - Math.max(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  };
  const out = [];
  for (const type of ZONE_ORDER) {
    for (const z of map.zones) if (z.type === type) out.push({ kind: type, fill: MINI_FILL[type], ...box(z.x0, z.y0, z.x1, z.y1) });
  }
  for (const o of map.objects ?? []) {
    if (o.kind !== 'bridge') continue;
    out.push({ kind: 'bridge', fill: MINI_FILL.bridge, ...box(o.x - o.halfW, o.y - o.halfT, o.x + o.halfW, o.y + o.halfT) });
  }
  for (const o of map.objects ?? []) {
    if (o.kind !== 'gate') continue;
    out.push({ kind: 'gate', team: o.team, fill: o.team === 'red' ? MINI_FILL.gateRed : MINI_FILL.gateBlue, ...box(o.x - o.halfW, o.y - o.halfT, o.x + o.halfW, o.y + o.halfT) });
  }
  return out;
}

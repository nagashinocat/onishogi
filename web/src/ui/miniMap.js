// 戦場の小さな地図（SVG、自分の砦が下）。作戦画面とステージ選択で使う。
import { fromSim } from '../game/coords.js';
import { FORMATION_AREA, ANCHOR_FORWARD } from '../../../src/sim/formations.js';
import { MAPS, FORTS } from '../../../src/sim/maps.js';

// 戦場の小さな地図（自分の砦が下）。自軍の配置エリアを点線で示す
export function miniMap(mapId, myTeam, cls = 'st-minimap') {
  const map = MAPS[mapId];
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-0.5 -0.5 21 41');
  svg.setAttribute('class', cls);
  const add = (tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    svg.appendChild(e);
    return e;
  };
  // シミュレーションの長方形 → 画面（表示の y は上が 0）
  const rect = (x0, y0, x1, y1, attrs) => {
    const a = fromSim(myTeam, x0, y0);
    const b = fromSim(myTeam, x1, y1);
    return add('rect', {
      x: Math.min(a.x, b.x), y: 40 - Math.max(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y), ...attrs,
    });
  };
  add('rect', { x: 0, y: 0, width: 20, height: 40, rx: 1.2, fill: '#a8f08a' });
  const fill = { wall: '#b8b3c4', high: '#e2c79a', forest: '#4fb86a', river: '#6ec6ff' };
  for (const z of map.zones) rect(z.x0, z.y0, z.x1, z.y1, { fill: fill[z.type] ?? '#ccc' });
  const enemy = myTeam === 'red' ? 'blue' : 'red';
  for (const t of [myTeam, enemy]) {
    const p = fromSim(myTeam, FORTS[t].x, FORTS[t].y);
    add('circle', { cx: p.x, cy: 40 - p.y, r: 1.6, fill: t === 'red' ? '#ff6b6b' : '#5a9bff', stroke: '#fff', 'stroke-width': 0.5 });
  }
  // 自軍の配置エリア（赤なら砦の前 6m を中心に）
  const { maxAbsDx, minDy, maxDy } = FORMATION_AREA;
  const cy = FORTS.red.y + ANCHOR_FORWARD;
  const area = myTeam === 'red'
    ? [10 - maxAbsDx, cy + minDy, 10 + maxAbsDx, cy + maxDy]
    : [10 - maxAbsDx, 40 - cy - maxDy, 10 + maxAbsDx, 40 - cy - minDy];
  rect(...area, { fill: '#ffffff55', stroke: myTeam === 'red' ? '#e04848' : '#3a7be0', 'stroke-width': 0.5, 'stroke-dasharray': '1 0.6' });
  return svg;
}

// 戦場の小さな地図（SVG、自分の砦が下）。作戦画面とステージ選択で使う。
// 作戦画面では、計略を仕掛ける場所のアイコンを出し、タップで場所を決められる（opts.schemes・opts.onTap）。
import { fromSim } from '../game/coords.js';
import { FORMATION_AREA, ANCHOR_FORWARD } from '../../../src/sim/formations.js';
import { MAPS, FORTS } from '../../../src/sim/maps.js';
import { SCHEMES, schemePlace } from '../../../src/sim/schemes.js';
import { cardIconSvg } from './cardArt.js';
import { miniTerrainShapes } from '../render/terrainLayout.js';

const NS = 'http://www.w3.org/2000/svg';

// 自軍から見た at（{ dx, dy }）→ 地図の上の点（表示の y は上が 0）。
// シミュレーションが通れる点へ寄せたあとの場所を出す（赤の向きで求めれば、青でも自軍から見て同じ点）
export function atToMap(mapId, at) {
  const p = schemePlace(MAPS[mapId], 'red', at);
  return { x: p.x, y: 40 - p.y };
}
// 地図の上の点 → 自軍から見た at（丸めは strategyModel.setSchemeAt がする）
export const mapToAt = (x, y) => ({ dx: x - 10, dy: 40 - y });

// 計略の効きめの広さ（地図に薄く出す）：{ r } か { halfW, halfT }（柵）
function schemeShape(id) {
  const d = SCHEMES[id];
  if (!d) return null;
  if (d.halfW) return { halfW: d.halfW, halfT: Math.max(0.4, d.halfT) };
  const r = d.radius ?? d.effectRadius ?? d.hiddenRadius;
  return r ? { r } : null;
}

// 戦場の小さな地図（自分の砦が下）。自軍の配置エリアを点線で示す。
// opts.schemes: [{ id, at, active }] … 場所のアイコン（active は光らせ、効きめの広さも出す）
// opts.onTap(at) … 地図をタップした場所（自軍から見た at）
export function miniMap(mapId, myTeam, cls = 'st-minimap', opts = {}) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-0.5 -0.5 21 41');
  svg.setAttribute('class', cls);
  const add = (tag, attrs, parent = svg) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent.appendChild(e);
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
  // 地形（深い川・浅瀬・坂・高台・茂み・森・崖・城壁）と、橋・門（門は軍の色）
  for (const s of miniTerrainShapes(mapId, myTeam)) {
    const attrs = { x: s.x, y: s.y, width: s.w, height: s.h, fill: s.fill, 'data-terrain': s.kind };
    if (s.kind === 'bush') Object.assign(attrs, { rx: 0.7 });
    if (s.kind === 'bridge' || s.kind === 'gate') Object.assign(attrs, { stroke: '#5a3d22', 'stroke-width': 0.2 });
    if (s.kind === 'castleWall') Object.assign(attrs, { stroke: '#6b6474', 'stroke-width': 0.2 });
    add('rect', attrs);
  }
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

  // 計略の場所（自軍のものだけ。相手の場所は渡さないこと）
  for (const s of opts.schemes ?? []) {
    if (!s.at) continue;
    const p = atToMap(mapId, s.at);
    const g = add('g', { class: `mm-scheme${s.active ? ' active' : ''}`, 'data-scheme': s.id });
    const shape = s.active ? schemeShape(s.id) : null;
    const look = { fill: '#ffd23f55', stroke: '#ff7a45', 'stroke-width': 0.25, 'stroke-dasharray': '0.6 0.4' };
    if (shape?.r) add('circle', { cx: p.x, cy: p.y, r: shape.r, ...look }, g);
    if (shape?.halfW) add('rect', { x: p.x - shape.halfW, y: p.y - shape.halfT, width: shape.halfW * 2, height: shape.halfT * 2, ...look }, g);
    const size = s.active ? 2.8 : 2.6;
    add('circle', { cx: p.x, cy: p.y, r: size / 2 + 0.25, fill: s.active ? '#ffd23f' : '#fff3c4', stroke: '#ff7a45', 'stroke-width': 0.35 }, g);
    const holder = add('g', {}, g);
    holder.innerHTML = cardIconSvg('scheme', s.id);
    const icon = holder.firstElementChild;
    if (icon) {
      icon.setAttribute('x', p.x - size / 2);
      icon.setAttribute('y', p.y - size / 2);
      icon.setAttribute('width', size);
      icon.setAttribute('height', size);
    }
  }

  if (typeof opts.onTap === 'function') {
    svg.classList.add('tappable');
    svg.addEventListener('click', (e) => {
      const m = svg.getScreenCTM();
      if (!m) return;
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const q = pt.matrixTransform(m.inverse());
      if (q.x < -0.5 || q.x > 20.5 || q.y < -0.5 || q.y > 40.5) return;
      opts.onTap(mapToAt(Math.min(20, Math.max(0, q.x)), Math.min(40, Math.max(0, q.y))));
    });
  }
  return svg;
}

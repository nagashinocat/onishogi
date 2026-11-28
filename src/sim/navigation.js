// 道さがし：まっすぐ行けない（崖・城壁・深い川・壊れていない敵の門が間にある）ときだけ、格子の上で回り道を探す。
//
// 赤と青の公平さ：計算はすべて「その軍の向き」（赤はそのまま、青は (W−x, L−y)）で行う。戦場は点対称で、
// 鏡写しの戦闘なら青の向きで見た状態は赤の向きで見た状態とぴったり同じになるので、答えもぴったり鏡写しになる。
// 格子の点は整数（NAV.cell m 間隔）なので、向きの変換で値が変わらない。
// 決定性のため + - * / と Math.floor/min/max/abs だけを使う。
//
// 戦場の状態（橋が落ちた・門が壊れた）が変わったら battle.navVersion を1つ増やす（objects.js）。格子のつながりと
// 距離の表は版ごとに作り直す。

import { NAV } from './constants.js';
import { BLOCKING_TYPES, passableFor, inEnemyGate } from './maps.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const BLOCKED = 0;
const FREE = 1;
const GATE = 2;

const frameX = (map, team, x) => (team === 'red' ? x : map.width - x);
const frameY = (map, team, y) => (team === 'red' ? y : map.length - y);
const frameRect = (map, team, r) => (team === 'red'
  ? { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 }
  : { x0: map.width - r.x1, y0: map.length - r.y1, x1: map.width - r.x0, y1: map.length - r.y0 });
const objRect = (o) => ({ x0: o.x - o.halfW, y0: o.y - o.halfT, x1: o.x + o.halfW, y1: o.y + o.halfT });

// 線分 a→b のうち長方形（端を含む）の中にある t の区間 [t0, t1]。交わらなければ null
function segRect(ax, ay, bx, by, r) {
  let t0 = 0;
  let t1 = 1;
  for (const [a, b, lo, hi] of [[ax, bx, r.x0, r.x1], [ay, by, r.y0, r.y1]]) {
    const d = b - a;
    if (d === 0) {
      if (a < lo || a > hi) return null;
      continue;
    }
    let u = (lo - a) / d;
    let v = (hi - a) / d;
    if (u > v) { const w = u; u = v; v = w; }
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}

// 線分が、ふさぐ長方形 b（穴＝橋の上は通れる）の通れない部分に触れるか
function hitsBlocker(ax, ay, bx, by, b) {
  const iv = segRect(ax, ay, bx, by, b);
  if (!iv) return false;
  if (b.holes.length === 0) return true;
  const hs = [];
  for (const h of b.holes) {
    const hv = segRect(ax, ay, bx, by, h);
    if (hv) hs.push(hv);
  }
  hs.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  // [iv0, iv1] がすべて穴でおおわれていれば通れる（cur まではおおわれている）
  let cur = iv[0];
  for (const [s, e] of hs) {
    if (e < cur) continue;
    if (s > cur) return true;
    cur = e;
    if (cur >= iv[1]) return false;
  }
  return true;
}

// その軍の向きで見た「ふさぐもの」：地形（深い川は落ちていない橋が穴）と、壊れていない敵の門（gate: 門の物）
function blockersOf(battle, team) {
  const { map } = battle;
  const objects = battle.objects ?? [];
  const bridges = objects.filter((o) => o.kind === 'bridge' && o.hp > 0).map((o) => frameRect(map, team, objRect(o)));
  const out = [];
  for (const z of map.zones) {
    if (!BLOCKING_TYPES.includes(z.type)) continue;
    out.push({ ...frameRect(map, team, z), holes: z.type === 'deep' ? bridges : [], gate: null });
  }
  for (const o of objects) {
    if (o.kind === 'gate' && o.hp > 0 && o.team !== team) out.push({ ...frameRect(map, team, objRect(o)), holes: [], gate: o });
  }
  return out;
}

// 版ごとの入れもの：battle.nav = { version, teams: { red, blue } }、teams[t] = { blockers, edges, fields }
function navOf(battle, team) {
  const version = battle.navVersion ?? 0;
  if (!battle.nav || battle.nav.version !== version) battle.nav = { version, teams: {} };
  let t = battle.nav.teams[team];
  if (!t) {
    const blockers = blockersOf(battle, team);
    t = { blockers, edges: null, fields: new Map() };
    battle.nav.teams[team] = t;
  }
  return t;
}

// 線分（その軍の向き）の通りぬけ：FREE（何にも触れない）、GATE（敵の門にだけ触れる）、BLOCKED
function classify(blockers, ax, ay, bx, by) {
  let gate = false;
  for (const b of blockers) {
    if (!hitsBlocker(ax, ay, bx, by, b)) continue;
    if (!b.gate) return BLOCKED;
    gate = true;
  }
  return gate ? GATE : FREE;
}

// 格子の大きさ（点の数）
const dims = (map) => {
  const nx = Math.floor(map.width / NAV.cell) + 1;
  const ny = Math.floor(map.length / NAV.cell) + 1;
  return { nx, ny };
};

// 格子のつながり：edges[n * 8 + d] = BLOCKED | FREE | GATE
function edgesOf(battle, team, t) {
  if (t.edges) return t.edges;
  const { map } = battle;
  const { nx, ny } = dims(map);
  const c = NAV.cell;
  const edges = new Int8Array(nx * ny * 8);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const n = j * nx + i;
      DIRS.forEach(([di, dj], d) => {
        const i2 = i + di;
        const j2 = j + dj;
        if (i2 < 0 || i2 >= nx || j2 < 0 || j2 >= ny) return;
        edges[n * 8 + d] = classify(t.blockers, i * c, j * c, i2 * c, j2 * c);
      });
    }
  }
  t.edges = edges;
  return edges;
}

const stepCost = (d, kind) => (d < 4 ? NAV.orthCost : NAV.diagCost) + (kind === GATE ? NAV.gateCost : 0);

// 2分ヒープ（重さ、点の番号の小さい順）
function heapPush(h, c, n) {
  h.push([c, n]);
  let k = h.length - 1;
  while (k > 0) {
    const p = Math.floor((k - 1) / 2);
    if (h[p][0] < h[k][0] || (h[p][0] === h[k][0] && h[p][1] < h[k][1])) break;
    const w = h[p]; h[p] = h[k]; h[k] = w;
    k = p;
  }
}
function heapPop(h) {
  const top = h[0];
  const last = h.pop();
  if (h.length > 0) {
    h[0] = last;
    let k = 0;
    for (;;) {
      const l = 2 * k + 1;
      const r = l + 1;
      let m = k;
      const less = (a, b) => h[a][0] < h[b][0] || (h[a][0] === h[b][0] && h[a][1] < h[b][1]);
      if (l < h.length && less(l, m)) m = l;
      if (r < h.length && less(r, m)) m = r;
      if (m === k) break;
      const w = h[m]; h[m] = h[k]; h[k] = w;
      k = m;
    }
  }
  return top;
}

// goal の点から全部の点への重さ（たどり着けない点は Infinity）
function fieldOf(battle, team, t, goal) {
  const hit = t.fields.get(goal);
  if (hit) return hit;
  const { nx, ny } = dims(battle.map);
  const edges = edgesOf(battle, team, t);
  const cost = new Float64Array(nx * ny).fill(Infinity);
  cost[goal] = 0;
  const h = [[0, goal]];
  while (h.length > 0) {
    const [c, n] = heapPop(h);
    if (c > cost[n]) continue;
    const i = n % nx;
    const j = (n - i) / nx;
    for (let d = 0; d < 8; d++) {
      const kind = edges[n * 8 + d];
      if (kind === BLOCKED) continue;
      const m = (j + DIRS[d][1]) * nx + (i + DIRS[d][0]);
      const nc = c + stepCost(d, kind);
      if (nc < cost[m]) { cost[m] = nc; heapPush(h, nc, m); }
    }
  }
  t.fields.set(goal, cost);
  return cost;
}

// 点 (fx, fy)（その軍の向き）にいちばん近い、立てる格子点（同じ近さなら番号の小さいほう）。門の中の点もよい
function goalNode(battle, team, fx, fy) {
  const { map } = battle;
  const { nx, ny } = dims(map);
  const c = NAV.cell;
  const gi = Math.min(nx - 1, Math.max(0, Math.floor(fx / c + 0.5)));
  const gj = Math.min(ny - 1, Math.max(0, Math.floor(fy / c + 0.5)));
  const objects = battle.objects ?? [];
  const ok = (i, j) => {
    const x = frameX(map, team, i * c);
    const y = frameY(map, team, j * c);
    return passableFor(map, objects, x, y, team) || inEnemyGate(objects, x, y, team);
  };
  let best = -1;
  let bestD = Infinity;
  const maxK = Math.max(nx, ny);
  for (let k = 0; k <= maxK && k * k <= bestD; k++) {
    for (let j = gj - k; j <= gj + k; j++) {
      for (let i = gi - k; i <= gi + k; i++) {
        if (Math.max(Math.abs(i - gi), Math.abs(j - gj)) !== k) continue;
        if (i < 0 || i >= nx || j < 0 || j >= ny) continue;
        const dx = i * c - fx;
        const dy = j * c - fy;
        const d = dx * dx + dy * dy;
        const n = j * nx + i;
        if (d > bestD || (d === bestD && n > best) || !ok(i, j)) continue;
        best = n;
        bestD = d;
      }
    }
  }
  return best;
}

// 門を通る線分なら、その門（いちばん近いもの、同じなら id の小さいほう）
function gateOn(blockers, ax, ay, bx, by) {
  let best = null;
  let bestT = Infinity;
  for (const b of blockers) {
    if (!b.gate) continue;
    const iv = segRect(ax, ay, bx, by, b);
    if (!iv) continue;
    if (iv[0] < bestT || (iv[0] === bestT && b.gate.id < best.id)) { best = b.gate; bestT = iv[0]; }
  }
  return best;
}

// unit が point へ向かうとき、どこへ進めばよいか。
//   null：まっすぐ（ふつうの moveToward で point へ）
//   { x, y }：回り道の途中の点（止まる距離 0 で向かう）
//   { x, y, gate }：敵の門が道をふさいでいる。門の中心へ向かい（門の手前で止まる）、門を叩いて壊す
// stop：point からこの距離まで来ていれば動かない（まっすぐ）
export function routeAround(battle, unit, point, stop = 0) {
  const { map } = battle;
  const team = unit.team;
  const t = navOf(battle, team);
  if (t.blockers.length === 0) return null;
  const ux = frameX(map, team, unit.x);
  const uy = frameY(map, team, unit.y);
  const px = frameX(map, team, point.x);
  const py = frameY(map, team, point.y);
  const ddx = px - ux;
  const ddy = py - uy;
  if (ddx * ddx + ddy * ddy <= stop * stop) return null;
  if (classify(t.blockers, ux, uy, px, py) === FREE) return null;

  const goal = goalNode(battle, team, px, py);
  if (goal < 0) return null;
  const cost = fieldOf(battle, team, t, goal);
  const { nx, ny } = dims(map);
  const c = NAV.cell;
  const edges = edgesOf(battle, team, t);

  // 出発の点：まわり 4×4 の格子点のうち、まっすぐ行ける（または門だけを通る）点で、重さがいちばん小さいもの
  const fi = Math.floor(ux / c);
  const fj = Math.floor(uy / c);
  let start = -1;
  let startCost = Infinity;
  let startGate = false;
  for (let j = fj - 1; j <= fj + 2; j++) {
    for (let i = fi - 1; i <= fi + 2; i++) {
      if (i < 0 || i >= nx || j < 0 || j >= ny) continue;
      const n = j * nx + i;
      if (cost[n] === Infinity) continue;
      const kind = classify(t.blockers, ux, uy, i * c, j * c);
      if (kind === BLOCKED) continue;
      const sc = cost[n] + (kind === GATE ? NAV.gateCost : 0);
      if (sc < startCost || (sc === startCost && n < start)) { start = n; startCost = sc; startGate = kind === GATE; }
    }
  }
  if (start < 0) return null;
  const nodeXY = (n) => {
    const i = n % nx;
    return [i * c, ((n - i) / nx) * c];
  };
  const toWorld = (fx2, fy2) => ({ x: frameX(map, team, fx2), y: frameY(map, team, fy2) });
  if (startGate) {
    const [sx, sy] = nodeXY(start);
    const g = gateOn(t.blockers, ux, uy, sx, sy);
    return { x: g.x, y: g.y, gate: g };
  }

  // 重さの下る向きへ lookahead 点までたどる。敵の門を通る一歩があれば、そこで止める
  const path = [start];
  let cur = start;
  let gateStep = null;
  for (let k = 0; k < NAV.lookahead && cur !== goal; k++) {
    const i = cur % nx;
    const j = (cur - i) / nx;
    let next = -1;
    let nextKind = BLOCKED;
    let best = Infinity;
    for (let d = 0; d < 8; d++) {
      const kind = edges[cur * 8 + d];
      if (kind === BLOCKED) continue;
      const m = (j + DIRS[d][1]) * nx + (i + DIRS[d][0]);
      const v = cost[m] + stepCost(d, kind);
      if (v < best) { best = v; next = m; nextKind = kind; }
    }
    if (next < 0 || !(cost[next] < cost[cur])) break;
    if (nextKind === GATE) { gateStep = [cur, next]; break; }
    path.push(next);
    cur = next;
  }

  // 道の点のうち、いちばん先のまっすぐ行ける点へ
  for (let k = path.length - 1; k >= 0; k--) {
    const [fx2, fy2] = nodeXY(path[k]);
    if (classify(t.blockers, ux, uy, fx2, fy2) !== FREE) continue;
    if (k === path.length - 1 && gateStep) {
      const [ax, ay] = nodeXY(gateStep[0]);
      const [bx, by] = nodeXY(gateStep[1]);
      const g = gateOn(t.blockers, ax, ay, bx, by);
      return { x: g.x, y: g.y, gate: g };
    }
    return toWorld(fx2, fy2);
  }
  return toWorld(...nodeXY(start));
}

// 試験・画面用：team の鬼が from から to へ（門を壊さずに）たどり着けるか
export function reachable(battle, team, from, to) {
  const { map } = battle;
  const t = navOf(battle, team);
  const goal = goalNode(battle, team, frameX(map, team, to.x), frameY(map, team, to.y));
  const s = goalNode(battle, team, frameX(map, team, from.x), frameY(map, team, from.y));
  if (goal < 0 || s < 0) return false;
  return fieldOf(battle, team, t, goal)[s] < NAV.gateCost;
}

// テスト用の補助：軍に薬を足す（ヒーラー（軍師を除く）の slot は 'heal'、それ以外は null）
import { RALLY_STANCES, ROLES, STANCES } from '../src/sim/constants.js';
import { FORMATION_AREA, FORMATION_PRESETS, presetFormation } from '../src/sim/formations.js';
import { SCHEMES } from '../src/sim/schemes.js';
import { ultimateRole } from '../src/sim/ultimates.js';
import { validateArmy } from '../src/sim/army.js';
import { initFormationBonuses } from '../src/sim/formationBonuses.js';
import { qualifyingFormationTypes } from '../src/sim/formationTypes.js';

// 仕掛ける場所：赤の向きの戦場の点 (x, y) を、自軍から見た at（{ dx, dy }）にする。青にも同じ軍を使えば点対称の場所になる
export const atOf = (x, y) => ({ dx: x - 10, dy: y });

// 試験用：作ったあとの戦闘で、計略 i を仕掛けた場所を (x, y) に置きかえる（持ち場へ向かう担当の道もそこへ）
export function placeAt(b, team, i, x, y) {
  b.schemePlaces[team][i] = { x, y };
  for (const u of b.units) {
    if (u.team !== team || !u.post || u.post.scheme !== i) continue;
    u.route = [{ x, y }];
    u.routeProg = null;
  }
}

export function withPotions(army) {
  return {
    ...army,
    potions: army.slots.map((r, i) => (r === 'healer' && army.strategist !== i ? 'heal' : null)),
  };
}

// ---- 鏡写しのファズ用：乱数（createRng）から、新しいルールをすべて混ぜた軍と指示を作る ----

const pick = (rng, xs) => xs[rng.int(xs.length)];
function shuffle(rng, xs) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// 自作の陣形：1/4 m 格子の上に、間隔 0.8 m 以上で10点。隣り合う点（ボーナスが成り立ちやすい）を多めにし、
// ときどき役職に合わせた型（将・ヒーラーの前後左右にバランス＝ファランクス、近接4体の横一列＝槍衾）を先に置く
function customFormation(rng, slots, general) {
  const { maxAbsDx, minDy, maxDy, minGap } = FORMATION_AREA;
  const at = Array(10).fill(null);
  const placed = () => at.filter((p) => p !== null);
  const okPt = (p) => Math.abs(p.dx) <= maxAbsDx && p.dy >= minDy && p.dy <= maxDy
    && placed().every((q) => (q.dx - p.dx) * (q.dx - p.dx) + (q.dy - p.dy) * (q.dy - p.dy) >= minGap * minGap);
  const ofRole = (role) => slots.map((_, i) => i).filter((i) => slots[i] === role && at[i] === null && i !== general);
  const balances = ofRole('balance');
  if (balances.length >= 4 && rng.int(2) === 0) {
    const healers = ofRole('healer');
    const center = healers.length > 0 && rng.int(2) === 0 ? healers[0] : general;
    at[center] = { dx: 0, dy: 0 };
    [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([dx, dy], k) => { at[balances[k]] = { dx, dy }; });
  }
  const melees = ofRole('melee');
  if (melees.length >= 4 && rng.int(2) === 0) {
    melees.slice(0, 4).forEach((i, k) => { at[i] = { dx: 2 + k, dy: 3.5 }; });
  }
  for (const i of shuffle(rng, at.map((_, j) => j).filter((j) => at[j] === null))) {
    for (let guard = 0; guard < 400 && at[i] === null; guard++) {
      let p;
      const ps = placed();
      if (ps.length > 0 && rng.int(3) > 0) {
        const b = pick(rng, ps);
        const [sx, sy] = pick(rng, [[1, 0], [-1, 0], [0, 1], [0, -1], [1.25, 0], [0, 1.25], [7, 0], [-7, 0]]);
        p = { dx: b.dx + sx, dy: b.dy + sy };
      } else {
        p = { dx: rng.int(57) / 4 - 7, dy: rng.int(33) / 4 - 4 };
      }
      if (okPt(p)) at[i] = p;
    }
    for (let dy = minDy; at[i] === null && dy <= maxDy; dy += 1) {
      for (let dx = -maxAbsDx; at[i] === null && dx <= maxAbsDx; dx += 1) if (okPt({ dx, dy })) at[i] = { dx, dy };
    }
  }
  return { name: `自作${rng.int(100)}`, offsets: at };
}

const potionKey = (slots, potions, i) => (slots[i] === 'healer' ? potions[i] : slots[i]);

// 計略を作れるものから最大3つ（作る順も乱数）。軍師と使用済みの slot は使わない
// prefer に挙げた計略は先に試す（たとえば川の戦場の水攻め）
function randomSchemes(rng, slots, potions, strategist, prefer) {
  const used = new Set([strategist]);
  const out = [];
  const ids = [...prefer, ...shuffle(rng, Object.keys(SCHEMES).filter((id) => !prefer.includes(id)))];
  for (const id of ids) {
    if (out.length >= 3) break;
    if (!prefer.includes(id) && rng.int(4) === 0) continue;
    const req = SCHEMES[id].req;
    const take = [];
    const free = shuffle(rng, slots.map((_, i) => i).filter((i) => !used.has(i)));
    let ok = true;
    for (const k of Object.keys(req)) {
      if (k === 'any') continue;
      const cand = free.filter((i) => !take.includes(i) && potionKey(slots, potions, i) === k);
      if (cand.length < req[k]) { ok = false; break; }
      take.push(...cand.slice(0, req[k]));
    }
    if (!ok) continue;
    if (req.any) {
      const cand = free.filter((i) => !take.includes(i) && potionKey(slots, potions, i) !== null);
      if (cand.length < req.any) continue;
      take.push(...cand.slice(0, req.any));
    }
    for (const i of take) used.add(i);
    // 仕掛ける場所：1/4 m 刻み。ときどき戦場の端・壁ぎわ
    const at = rng.int(3) === 0 ? atOf(pick(rng, EDGE_X), pick(rng, EDGE_Y)) : { dx: rng.int(81) / 4 - 10, dy: rng.int(161) / 4 };
    out.push({ id, slots: take.sort((a, b) => a - b), at });
  }
  return out;
}

// 薬・計略・陣形・将・軍師まで乱数で選んだ軍（validateArmy を通るもの）。opts.prefer：先に試す計略の id
export function fuzzArmy(rng, opts = {}) {
  const prefer = opts.prefer ?? [];
  for (;;) {
    // 必殺技が使える編成（同じ役職6〜8体）を多めに混ぜる
    let slots;
    if (rng.int(2) === 0) {
      const main = pick(rng, ROLES);
      const n = 6 + rng.int(3);
      slots = shuffle(rng, [...Array(n).fill(main), ...Array.from({ length: 10 - n }, () => pick(rng, ROLES))]);
    } else {
      slots = Array.from({ length: 10 }, () => pick(rng, ROLES));
    }
    const nonHealer = slots.map((_, i) => i).filter((i) => slots[i] !== 'healer');
    if (nonHealer.length === 0) continue;
    const general = pick(rng, nonHealer);
    const others = slots.map((_, i) => i).filter((i) => i !== general);
    const strategist = rng.int(4) === 0 ? null : pick(rng, others);
    let poison = 0;
    let bomb = 0;
    const potions = slots.map((r, i) => {
      if (r !== 'healer' || i === strategist) return null;
      const opts = ['heal', 'heal'];
      if (poison === 0) opts.push('poison', 'poison');
      if (bomb === 0) opts.push('bomb', 'bomb');
      const p = pick(rng, opts);
      if (p === 'poison') poison++;
      if (p === 'bomb') bomb++;
      return p;
    });
    const formation = rng.int(3) === 0 ? customFormation(rng, slots, general) : presetFormation(pick(rng, Object.keys(FORMATION_PRESETS)));
    const schemes = strategist === null ? [] : randomSchemes(rng, slots, potions, strategist, prefer);
    const army = { slots, formation, general, strategist, potions, schemes };
    // 動きの優先：ときどき省略（すべて auto）、ときどき全員同じ、ほかはばらばら
    const st = rng.int(4);
    if (st === 1) army.stances = Array(10).fill(pick(rng, STANCES));
    else if (st > 1) army.stances = Array.from({ length: 10 }, () => pick(rng, STANCES));
    if (!validateArmy(army).ok) continue;
    // 陣形の型（自分で並べた陣形だけ）：そろっている型から、陣形の名前の数で選ぶ（乱数を引かないので、ほかの組は変わらない）。
    // 数が型の数と同じなら型なし
    const types = qualifyingFormationTypes(army);
    const k = Number(formation.name.slice(2)) % (types.length + 1);
    if (types.length > 0 && k < types.length) army.formationType = types[k];
    if (validateArmy(army).ok) return army;
  }
}

// 移動・計略・必殺技の指示（赤の向き）。座標は 1/4 m 刻みで壁ぎわ・戦場の端・川も混ぜる
const EDGE_X = [0, 0.25, 6.75, 7, 7.25, 10, 12.75, 13, 13.25, 19.75, 20];
const EDGE_Y = [0, 12, 14, 18.5, 19, 20, 21, 21.5, 26, 28, 40];
export function fuzzOrders(rng, army, maxTick) {
  const cx = () => (rng.int(2) === 0 ? pick(rng, EDGE_X) : rng.int(81) / 4);
  const cy = () => (rng.int(3) === 0 ? pick(rng, EDGE_Y) : rng.int(161) / 4);
  const orders = [];
  let t = rng.int(30);
  while (t < maxTick) {
    orders.push({ tick: t, kind: 'move', x: cx(), y: cy() });
    t += 150 + rng.int(300);
  }
  army.schemes.forEach((s, i) => {
    const n = 1 + rng.int(2); // 2回目は 'used' になるはず
    for (let k = 0; k < n; k++) orders.push({ tick: rng.int(Math.min(maxTick, 900)), kind: 'scheme', scheme: i, x: cx(), y: cy() });
  });
  const role = ultimateRole(army);
  if (role !== null || rng.int(3) === 0) {
    const n = 1 + rng.int(2);
    for (let k = 0; k < n; k++) {
      const r = role !== null && rng.int(5) > 0 ? role : pick(rng, ROLES);
      orders.push({ tick: rng.int(Math.min(maxTick, 1000)), kind: 'ultimate', role: r });
    }
  }
  // 号令（待ち時間中の 'cooldown'、知らない優先の 'bad-order' も混ぜる）
  for (let k = rng.int(5); k > 0; k--) {
    const stance = rng.int(8) === 0 ? 'auto' : pick(rng, RALLY_STANCES);
    orders.push({ tick: rng.int(maxTick), kind: 'rally', stance });
  }
  // 陣形技：成り立つ陣形ボーナスの技を多めに（陣形がくずれる前の早い刻みも混ぜる）。成り立たない技・知らない技も少し
  const own = [...new Set(initFormationBonuses(army).map((fb) => fb.id))];
  const others = ['tatemusou', 'phalanx', 'twoman', 'yarabusuma', 'yumishu', 'teppeki', 'ittoppa', 'yuugeki', 'preset:gyorin', 'preset:houen'];
  for (let k = rng.int(6); k > 0; k--) {
    const r = rng.int(10);
    const id = own.length > 0 && r < 8 ? pick(rng, own) : r === 9 ? 'dragon' : pick(rng, others);
    const tick = rng.int(2) === 0 ? rng.int(80) : rng.int(maxTick);
    orders.push({ tick, kind: 'formationSkill', skill: id });
  }
  return orders.sort((a, b) => a.tick - b.tick);
}

// 座標のない指示（必殺技・号令・陣形技）はそのまま
const NO_COORDS = ['ultimate', 'rally', 'formationSkill'];
export const mirrorOrders = (os) => os.map((o) => (NO_COORDS.includes(o.kind) ? { ...o } : { ...o, x: 20 - o.x, y: 40 - o.y }));


// 吹っ飛ばし技（autoSkills.js）を出さないようにする：ほかの決まりだけを確かめるテスト用（技との組み合わせは autoSkills.test.js と鏡写しのファズ）
export function noAutoSkills(b) {
  for (const u of b.units) u.autoSkillReadyAt = Infinity;
  return b;
}

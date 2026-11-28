// 陣形ボーナス：陣形のずれ（自軍から見た向き。前が +dy）と役職で判定し、戦闘中は成立しているあいだ効果を掛ける。

import { FORMATION_BONUS_EFFECTS as V, FORMATION_BONUS_RULES as R } from './constants.js';
import { FORMATION_PRESETS } from './formations.js';
import { addEffect } from './modifiers.js';

const EPS = 1e-9;
const le = (a, b) => a <= b + EPS;
const dist = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

// 同じ key（anchor 基準で tol 以内）どうしを束ねる。key の降順（前から）なら desc
function cluster(items, key, tol, desc) {
  const sorted = [...items].sort((a, b) => (desc ? key(b) - key(a) : key(a) - key(b)) || a.slot - b.slot);
  const groups = [];
  const used = new Set();
  for (const a of sorted) {
    if (used.has(a.slot)) continue;
    const g = sorted.filter((b) => !used.has(b.slot) && le(Math.abs(key(b) - key(a)), tol));
    for (const b of g) used.add(b.slot);
    groups.push(g);
  }
  return groups;
}

// key の昇順に並べ、隣との距離が adjacent を超えたところで切る
function chains(group, key) {
  const sorted = [...group].sort((a, b) => key(a) - key(b) || a.slot - b.slot);
  const out = [];
  let cur = [];
  for (const p of sorted) {
    if (cur.length > 0 && !le(dist(p, cur[cur.length - 1]), R.adjacent)) {
      out.push(cur);
      cur = [];
    }
    cur.push(p);
  }
  if (cur.length > 0) out.push(cur);
  return out;
}

const ascending = (ps) => ps.map((p) => p.slot).sort((a, b) => a - b);

export const FORMATION_BONUS_NAMES = {
  tatemusou: '盾無双', phalanx: 'ファランクス', twoman: 'ツーマンセル', yarabusuma: '槍衾',
  yumishu: '弓衆', teppeki: '鉄壁', ittoppa: '一点突破', yuugeki: '遊撃',
};

// army.formation.offsets と役職から成立するボーナスを返す（{ id, name, slots }[]）。軍師は戦力に数えない（ファランクスの守られる側だけ）
export function detectFormationBonuses(army) {
  const pts = army.formation.offsets.map((o, slot) => ({ slot, x: o.dx, y: o.dy, role: army.slots[slot] }));
  const fighters = pts.filter((p) => p.slot !== army.strategist);
  const out = [];
  const add = (id, slots) => out.push({ id, name: FORMATION_BONUS_NAMES[id], slots });
  const ofRole = (role, ps = fighters) => ps.filter((p) => p.role === role);

  // 盾無双：いちばん前の列にバランス3体以上
  const front = cluster(pts, (p) => p.y, R.rowTol, true)[0];
  const shields = ofRole('balance', front);
  if (shields.length >= R.tatemusouCount) add('tatemusou', ascending(shields));

  // ファランクス
  const balances = ofRole('balance');
  for (const P of pts) {
    if (!(P.slot === army.general || P.slot === army.strategist || P.role === 'healer')) continue;
    const others = balances.filter((b) => b.slot !== P.slot);
    const inBand = (v) => le(R.phalanxNear, v) && le(v, R.phalanxFar);
    const side = (v) => le(Math.abs(v), R.phalanxSide);
    const tests = [ // 前、後ろ、右、左
      (dx, dy) => inBand(dy) && side(dx), (dx, dy) => inBand(-dy) && side(dx),
      (dx, dy) => inBand(dx) && side(dy), (dx, dy) => inBand(-dx) && side(dy),
    ];
    const cands = tests.map((t) => others.filter((b) => t(b.x - P.x, b.y - P.y)));
    // 4方向に別々のバランスを当てる（slot の小さい順に試す最初の割り当て）
    const assign = (d, used) => {
      if (d === 4) return [];
      for (const b of cands[d]) {
        if (used.includes(b.slot)) continue;
        const rest = assign(d + 1, [...used, b.slot]);
        if (rest) return [b.slot, ...rest];
      }
      return null;
    };
    const dirs = assign(0, []);
    if (dirs) add('phalanx', [P.slot, ...dirs]);
  }

  // ツーマンセル：ヒーラー以外の同じ役職の2体が隣り合う（slot の小さい順に組む）
  const paired = new Set();
  for (const a of fighters) {
    if (a.role === 'healer' || paired.has(a.slot)) continue;
    const b = fighters.find((c) => c.slot > a.slot && !paired.has(c.slot) && c.role === a.role && le(dist(a, c), R.adjacent));
    if (!b) continue;
    paired.add(a.slot);
    paired.add(b.slot);
    add('twoman', [a.slot, b.slot]);
  }

  // 槍衾：近接が同じ列で、隣との間隔がすべて近い
  for (const row of cluster(ofRole('melee'), (p) => p.y, R.rowTol, true)) {
    for (const ch of chains(row, (p) => p.x)) if (ch.length >= R.yarabusumaCount) add('yarabusuma', ascending(ch));
  }

  // 弓衆：後ろ側（dy < 0）の列に弓
  for (const row of cluster(ofRole('ranged').filter((p) => p.y < 0), (p) => p.y, R.rowTol, true)) {
    if (row.length >= R.yumishuCount) add('yumishu', ascending(row));
  }

  // 鉄壁：ヒーラーのすぐ前にバランス
  for (const h of ofRole('healer')) {
    const b = balances.find((c) => le(Math.abs(c.x - h.x), R.teppekiDx) && le(R.teppekiNear, c.y - h.y) && le(c.y - h.y, R.teppekiFar));
    if (b) add('teppeki', [h.slot, b.slot]);
  }

  // 一点突破：近接が同じ dx に縦に並ぶ
  for (const col of cluster(ofRole('melee'), (p) => p.x, R.colTol, false)) {
    for (const ch of chains(col, (p) => p.y)) if (ch.length >= R.ittoppaCount) add('ittoppa', ascending(ch));
  }

  // 遊撃：横に大きく離れた近接で、近くにほかの鬼がいない
  for (const m of ofRole('melee')) {
    if (!le(R.yuugekiDx, Math.abs(m.x))) continue;
    if (pts.every((o) => o.slot === m.slot || !le(dist(m, o), R.yuugekiAlone))) add('yuugeki', [m.slot]);
  }

  // 型どおりの陣形
  const key = (ps) => ps.map((p) => `${p.x},${p.y}`).sort().join('|');
  const mine = key(pts);
  for (const preset of Object.values(FORMATION_PRESETS)) {
    if (key(preset.offsets.map((o) => ({ x: o.dx, y: o.dy }))) === mine) {
      out.push({ id: `preset:${preset.id}`, name: `型どおりの${preset.name}`, slots: pts.map((p) => p.slot) });
    }
  }
  return out;
}

// 試合開始時：判定して、開始時の最大距離（維持の目安）を覚える。ずれから測るので赤と青で同じ値になる
export function initFormationBonuses(army) {
  return detectFormationBonuses(army).map((fb) => {
    const us = fb.slots.map((s) => ({ x: army.formation.offsets[s].dx, y: army.formation.offsets[s].dy }));
    let spread = 0;
    for (const a of us) for (const b of us) spread = Math.max(spread, dist(a, b));
    return { ...fb, startSpread: spread };
  });
}

// 効果の表。who: 'slots' = 全員、'first' = 先頭の slot だけ、関数 = 全員から選ぶ
const isRole = (role) => (u) => u.role === role;
const ALL = () => true;
const EFFECTS = {
  tatemusou: [{ kind: 'taken', value: V.tatemusou, who: 'slots' }],
  phalanx: [{ kind: 'rangedTaken', value: V.phalanx, who: 'first' }],
  twoman: [{ kind: 'atk', value: V.twoman, who: 'slots' }],
  yarabusuma: [{ kind: 'firstHit', value: V.yarabusuma, who: 'slots', once: true }],
  yumishu: [{ kind: 'range', value: V.yumishu, who: 'slots' }],
  teppeki: [{ kind: 'heal', value: V.teppeki, who: 'first' }],
  ittoppa: [{ kind: 'speed', value: V.ittoppa, who: 'slots' }],
  yuugeki: [{ kind: 'speed', value: V.yuugeki, who: 'slots' }],
  'preset:gyorin': [{ kind: 'atk', value: V['preset:gyorin'], who: isRole('melee') }],
  'preset:kakuyoku': [{ kind: 'range', value: V['preset:kakuyoku'], who: isRole('ranged') }],
  'preset:engetsu': [{ kind: 'taken', value: V['preset:engetsu'], who: (u) => u.isGeneral }],
  'preset:hoshi': [{ kind: 'speed', value: V['preset:hoshi'], who: ALL }],
  'preset:houen': [{ kind: 'taken', value: V['preset:houen'], who: ALL }],
  'preset:gankou': [{ kind: 'atk', value: V['preset:gankou'], who: isRole('ranged') }],
  'preset:chouda': [{ kind: 'taken', value: V['preset:chouda'], who: isRole('balance') }],
  'preset:kouyaku': [{ kind: 'heal', value: V['preset:kouyaku'], who: isRole('healer') }],
};

// 成り立っているか（mine は同じ軍の鬼）。陣形技（formationSkills.js）も使う
export function isActive(fb, mine) {
  if (fb.id.startsWith('preset:')) return mine.filter((u) => u.alive).length >= R.presetMinAlive;
  const us = fb.slots.map((s) => mine.find((u) => u.slot === s));
  if (!us.every((u) => u && u.alive)) return false;
  let spread = 0;
  for (const a of us) for (const b of us) spread = Math.max(spread, dist(a, b));
  return spread <= fb.startSpread + R.spreadSlack + EPS;
}

// 修正値フェーズ：成立中のボーナスを、この刻みだけの効果として付ける。ツーマンセルの2体目は相方を追う
export function applyFormationBonuses(battle) {
  const { tick, units } = battle;
  for (const team of ['red', 'blue']) {
    const mine = units.filter((u) => u.team === team);
    for (const fb of battle.formationBonuses?.[team] ?? []) {
      if (!isActive(fb, mine)) continue;
      const bySlot = (s) => mine.find((u) => u.slot === s);
      for (const rule of EFFECTS[fb.id] ?? []) {
        let targets;
        if (rule.who === 'slots') targets = fb.slots.map(bySlot);
        else if (rule.who === 'first') targets = [bySlot(fb.slots[0])];
        else targets = mine.filter(rule.who);
        for (const u of targets) {
          if (!u.alive || (rule.once && u.lastDamageDealtAt !== -Infinity)) continue;
          addEffect(u, rule.kind, rule.value, tick + 1, `fb:${fb.id}`);
        }
      }
      if (fb.id === 'twoman') bySlot(fb.slots[1]).followId = bySlot(fb.slots[0]).id;
    }
  }
}

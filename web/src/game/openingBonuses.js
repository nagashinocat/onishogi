// 開戦エフェクトに出すボーナス（画面なし）。自軍で成立していて、見つけてある（基本の）ものだけ。
//   openingBonuses({ battle, myTeam, known }) … 最初の刻みのあとに呼ぶ。
//     -> [{ kind: 'formationBonus'|'generalBonus', id, name, color, groups: [{ unitIds, holderId }] }]
//     陣形ボーナスは id ごとに1枚（ツーマンセルが3組なら groups が3つ）、将ボーナスは最後。
//     holderId … 守られる側の鬼（ファランクス・鉄壁の slots[0]、将ボーナスの将）。線はそこから放射状に引く
//     陣形の型（自分で並べた陣形で選んだ型。kind 'formationBonus'、id 'type:<型>'）は陣形ボーナスの先頭。
//     groups は条件に数えた鬼（鉄壁の陣は守りの優先の鬼、ほかはその役職の鬼）で、生きているもの
//   相手のボーナスは見ない（相手の陣形の型も。visibility.js の決まり）。見つけていないボーナスは出さない（見つけるのは発動したときの「新発見！」のまま）
//   bonusLinks(points, holderIndex) … 鬼どうしをつなぐ線（holderIndex >= 0 なら放射状、ほかは近い順の木）
//   knownSnapshot(isKnown) … 開戦前の「見つけた記録」を写しておく（最初の刻みで見つかったものは「新発見！」に任せる）
import { FORMATION_BONUS_NAMES } from '../../../src/sim/formationBonuses.js';
import { BONUSES } from '../../../src/sim/bonuses.js';
import { activeFormationBonusIds, CARD_CATALOG } from './discovery.js';
import { FORMATION_TYPE_NAMES, formationTypeOf } from '../../../src/sim/formationTypes.js';
import { resolveStance } from '../../../src/sim/stances.js';

export const OPENING_COLORS = Object.freeze({
  tatemusou: '#4aa8ff', phalanx: '#38e0e0', twoman: '#ff6fb5', yarabusuma: '#ff7a3a',
  yumishu: '#c6e84a', teppeki: '#4fe08a', ittoppa: '#ff4f5e', yuugeki: '#b98aff',
  preset: '#fff1a0', type: '#ff9ad5', general: '#ffd23f',
});
const HELD = new Set(['phalanx', 'teppeki']);

const colorOf = (id) => OPENING_COLORS[id.startsWith('preset:') ? 'preset' : id.startsWith('type:') ? 'type' : id] ?? OPENING_COLORS.preset;
const TYPE_ROLE = { mouko: 'melee', kongou: 'balance', jiu: 'healer', takanome: 'ranged' };
const GUARD = new Set(['guardFort', 'guardAlly']);

// 自軍の陣形の型の1枚（なければ null）。数えた鬼をつなぐ
function typeItem(battle, myTeam, mine, known) {
  const type = formationTypeOf(battle.armies?.[myTeam]);
  if (!type || !known('formationBonus', `type:${type}`)) return null;
  const army = battle.armies[myTeam];
  const counted = (u) => (type === 'tekiheki'
    ? GUARD.has(resolveStance(u, army, battle.teams?.[myTeam], battle.tick))
    : u.role === TYPE_ROLE[type]);
  const us = mine.filter((u) => u.alive && counted(u));
  if (us.length === 0) return null;
  return {
    kind: 'formationBonus', id: `type:${type}`, name: FORMATION_TYPE_NAMES[type], color: colorOf(`type:${type}`),
    groups: [{ unitIds: us.map((u) => u.id), holderId: null }],
  };
}

export function openingBonuses({ battle, myTeam, known }) {
  const mine = battle.units.filter((u) => u.team === myTeam);
  const bySlot = (s) => mine.find((u) => u.slot === s);
  const active = new Set(activeFormationBonusIds(battle, myTeam));
  const out = [];
  const byId = new Map();
  const ti = typeItem(battle, myTeam, mine, known);
  if (ti) out.push(ti);
  for (const fb of battle.formationBonuses?.[myTeam] ?? []) {
    if (!active.has(fb.id) || !known('formationBonus', fb.id)) continue;
    const us = fb.slots.map(bySlot);
    if (!us.every((u) => u && u.alive)) continue;
    let item = byId.get(fb.id);
    if (!item) {
      item = { kind: 'formationBonus', id: fb.id, name: fb.name ?? FORMATION_BONUS_NAMES[fb.id] ?? fb.id, color: colorOf(fb.id), groups: [] };
      byId.set(fb.id, item);
      out.push(item);
    }
    item.groups.push({ unitIds: us.map((u) => u.id), holderId: HELD.has(fb.id) ? us[0].id : null });
  }
  const g = mine.find((u) => u.isGeneral && u.alive);
  for (const id of g?.bonuses ?? []) {
    if (!known('generalBonus', id)) continue;
    out.push({ kind: 'generalBonus', id, name: BONUSES[id]?.name ?? id, color: OPENING_COLORS.general, groups: [{ unitIds: [g.id], holderId: g.id }] });
  }
  return out;
}

export function bonusLinks(points, holderIndex = -1) {
  const n = points.length;
  if (n < 2) return [];
  if (holderIndex >= 0) return points.map((_, i) => i).filter((i) => i !== holderIndex).map((i) => [holderIndex, i]);
  const d2 = (a, b) => (points[a].x - points[b].x) ** 2 + (points[a].y - points[b].y) ** 2;
  const inTree = [0];
  const links = [];
  while (inTree.length < n) {
    let best = null;
    for (const a of inTree) {
      for (let b = 0; b < n; b++) {
        if (inTree.includes(b)) continue;
        const d = d2(a, b);
        if (!best || d < best.d) best = { a, b, d };
      }
    }
    links.push([best.a, best.b]);
    inTree.push(best.b);
  }
  return links;
}

export function knownSnapshot(isKnown) {
  const keys = new Set(CARD_CATALOG.filter((c) => isKnown(c.kind, c.id)).map((c) => `${c.kind}:${c.id}`));
  return (kind, id) => keys.has(`${kind}:${id}`);
}

// 出すカードを max 枚までに絞る。将ボーナスは必ず残し（先頭）、陣形ボーナスだけを削る
export function limitOpeningCards(items, max) {
  const general = (items ?? []).filter((i) => i.kind === 'generalBonus');
  const formation = (items ?? []).filter((i) => i.kind !== 'generalBonus');
  return [...general, ...formation.slice(0, Math.max(0, max - general.length))];
}

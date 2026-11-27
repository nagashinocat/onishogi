// 将の名前つきボーナス。毎刻み計算しなおす。

import { BONUS_RULES, deepFreeze } from './constants.js';
import { terrainAt } from './maps.js';

export const BONUSES = deepFreeze({
  kogun: { id: 'kogun', name: '孤軍奮闘', atkMul: 1.2, takenMul: 1 },
  ikki: { id: 'ikki', name: '一騎当千', atkMul: 1.2, takenMul: 1 },
  yuumou: { id: 'yuumou', name: '勇猛果敢', atkMul: 1, takenMul: 0.8 },
  fukuhei: { id: 'fukuhei', name: '伏兵', atkMul: 1.5, takenMul: 1 },
  shikaku: { id: 'shikaku', name: '刺客', atkMul: 1.2, takenMul: 1 },
});

const dist = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

export function bonusAtkMul(unit) {
  let m = 1;
  for (const id of unit.bonuses) m *= BONUSES[id].atkMul;
  return m;
}

export function bonusTakenMul(unit) {
  let m = 1;
  for (const id of unit.bonuses) m *= BONUSES[id].takenMul;
  return m;
}

export function computeBonuses(general, allies, enemies, map, tick) {
  const ids = [];
  if (general.alive) {
    const lone = !allies.some((u) => u.alive && u !== general && dist(u, general) <= BONUS_RULES.loneRadius);
    if (general.role === 'ranged' && lone) ids.push('kogun');
    if (general.role === 'melee' && lone) ids.push('ikki');
    if (general.role === 'balance' && enemies.some((u) => u.alive && dist(u, general) <= BONUS_RULES.nearEnemyRadius)) ids.push('yuumou');
    if (terrainAt(map, general.x, general.y).forest && tick - general.lastDamageDealtAt >= BONUS_RULES.ambushIdleTicks) ids.push('fukuhei');
    const deep = general.team === 'red' ? general.y > BONUS_RULES.assassinRedY : general.y < BONUS_RULES.assassinBlueY;
    if (deep) ids.push('shikaku');
  }
  general.bonuses = ids;
  general.atkMul = bonusAtkMul(general);
  general.takenMul = bonusTakenMul(general);
  return ids;
}

// 将の名前つきボーナス。毎刻み計算しなおす。

import { BONUS_RULES, deepFreeze } from './constants.js';
import { distanceToWall, inRiver, terrainAt } from './maps.js';

export const BONUSES = deepFreeze({
  kogun: { id: 'kogun', name: '孤軍奮闘', atkMul: 1.2, takenMul: 1 },
  ikki: { id: 'ikki', name: '一騎当千', atkMul: 1.2, takenMul: 1 },
  yuumou: { id: 'yuumou', name: '勇猛果敢', atkMul: 1, takenMul: 0.8 },
  senpuku: { id: 'senpuku', name: '潜伏', atkMul: 1.5, takenMul: 1 },
  shikaku: { id: 'shikaku', name: '刺客', atkMul: 1.2, takenMul: 1 },
  ichibanyari: { id: 'ichibanyari', name: '一番槍', atkMul: 1.3, takenMul: 1 },
  jintou: { id: 'jintou', name: '陣頭指揮', atkMul: 1, takenMul: 1, allyAtkMul: BONUS_RULES.commandAtkMul }, // allyAtkMul は近くの味方（将以外）に掛ける
  shishi: { id: 'shishi', name: '獅子奮迅', atkMul: 1, takenMul: 1, attackRateMul: 1.3 },
  hitonowa: { id: 'hitonowa', name: '人の和', atkMul: 1, takenMul: 0.85 },
  niou: { id: 'niou', name: '仁王立ち', atkMul: 1, takenMul: 0.75 },
  chinori: { id: 'chinori', name: '地の利', atkMul: 1, takenMul: 1, rangeMul: 1.2 },
  kyuso: { id: 'kyuso', name: '窮鼠猫を噛む', atkMul: 1.4, takenMul: 1 },
  haisui: { id: 'haisui', name: '背水の陣', atkMul: 1, takenMul: 0.8 },
  toka: { id: 'toka', name: '渡河の勇', atkMul: 1, takenMul: 1, speedMul: 2 }, // 川の0.5と掛けて1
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

const bonusMul = (unit, field) => {
  let m = 1;
  for (const id of unit.bonuses) m *= BONUSES[id][field] ?? 1;
  return m;
};

// 前へ進んだ度合い（赤は y、青は 40-y）。map.length が戦場の長さ
const progress = (u, map) => (u.team === 'red' ? u.y : map.length - u.y);

// ctx = { firstStrike }（battle.firstStrike）。allies に将が入っていてもよい。
// 将自身の倍率は作りなおし（修正値フェーズの先頭で初期化済み）、陣頭指揮は近くの味方の atkMul に掛ける。
export function computeBonuses(general, allies, enemies, map, tick, ctx = {}) {
  const ids = [];
  if (general.alive) {
    const mates = allies.filter((u) => u.alive && u !== general);
    const lone = !mates.some((u) => dist(u, general) <= BONUS_RULES.loneRadius);
    if (general.role === 'ranged' && lone) ids.push('kogun');
    if (general.role === 'melee' && lone) ids.push('ikki');
    if (general.role === 'balance' && enemies.some((u) => u.alive && dist(u, general) <= BONUS_RULES.nearEnemyRadius)) ids.push('yuumou');
    if (terrainAt(map, general.x, general.y).forest && tick - general.lastDamageDealtAt >= BONUS_RULES.ambushIdleTicks) ids.push('senpuku');
    const deep = general.team === 'red' ? general.y > BONUS_RULES.assassinRedY : general.y < BONUS_RULES.assassinBlueY;
    if (deep) ids.push('shikaku');

    const fs = ctx.firstStrike;
    if (fs && fs.unitId === general.id && tick - fs.tick <= BONUS_RULES.firstStrikeTicks) ids.push('ichibanyari');
    // いちばん前（同じなら将を優先）
    const gp = progress(general, map);
    const front = !mates.some((u) => progress(u, map) > gp);
    if (front) ids.push('jintou');
    if (general.kills >= BONUS_RULES.frenzyKills) ids.push('shishi');
    if (mates.filter((u) => dist(u, general) <= BONUS_RULES.unityRadius).length >= BONUS_RULES.unityCount) ids.push('hitonowa');
    const px = general.prevX ?? general.x;
    const py = general.prevY ?? general.y;
    const stillness = dist({ x: px, y: py }, general) < BONUS_RULES.guardMoveEps;
    if (general.role === 'balance' && stillness && distanceToWall(map, general.x, general.y) <= BONUS_RULES.guardWallDist) ids.push('niou');
    if (general.role === 'ranged' && terrainAt(map, general.x, general.y).high) ids.push('chinori');
    if (general.hp < general.maxHp * BONUS_RULES.desperateHpRatio) ids.push('kyuso');
    if (mates.length <= BONUS_RULES.lastStandAllies) ids.push('haisui');
    if (inRiver(map, general.x, general.y)) ids.push('toka');

    if (ids.includes('jintou')) {
      for (const u of mates) {
        if (dist(u, general) <= BONUS_RULES.commandRadius) u.atkMul = (u.atkMul ?? 1) * BONUSES.jintou.allyAtkMul;
      }
    }
  }
  general.bonuses = ids;
  general.atkMul = bonusAtkMul(general);
  general.takenMul = bonusTakenMul(general);
  general.attackRateMul = bonusMul(general, 'attackRateMul');
  general.rangeMul = bonusMul(general, 'rangeMul');
  general.speedMul = bonusMul(general, 'speedMul');
  return ids;
}

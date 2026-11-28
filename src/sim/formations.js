// 陣形：名前つき陣形8つと初期配置。
import { ROLE_STATS, STRATEGIST_STATS, deepFreeze, GENERAL_HP_MUL } from './constants.js';
import { FORTS } from './maps.js';

// 陣形の配置エリア（自陣の前向きを +dy とする）
export const FORMATION_AREA = deepFreeze({ maxAbsDx: 7, minDy: -4, maxDy: 4, minGap: 0.8 });

export const FORMATION_PRESETS = deepFreeze({
  // 魚鱗：先頭が前（+dy）に突き出す三角形
  gyorin: {
    id: 'gyorin',
    name: '魚鱗',
    offsets: [
      { dx: 0, dy: 4 },
      { dx: -0.75, dy: 2.5 }, { dx: 0.75, dy: 2.5 },
      { dx: -1.5, dy: 1 }, { dx: 0, dy: 1 }, { dx: 1.5, dy: 1 },
      { dx: -2.25, dy: -0.5 }, { dx: -0.75, dy: -0.5 }, { dx: 0.75, dy: -0.5 }, { dx: 2.25, dy: -0.5 },
    ],
  },
  // 鶴翼：中央が後ろに引き、両翼が前へ開くV字
  kakuyoku: {
    id: 'kakuyoku',
    name: '鶴翼',
    offsets: [
      { dx: 0, dy: -4 }, { dx: 0, dy: -2.5 },
      { dx: -1.5, dy: -1 }, { dx: 1.5, dy: -1 },
      { dx: -3, dy: 0.5 }, { dx: 3, dy: 0.5 },
      { dx: -4.5, dy: 2 }, { dx: 4.5, dy: 2 },
      { dx: -6, dy: 3.5 }, { dx: 6, dy: 3.5 },
    ],
  },
  // 偃月：前へふくらむ三日月の弧
  engetsu: {
    id: 'engetsu',
    name: '偃月',
    offsets: [
      { dx: 0, dy: 3.5 },
      { dx: -1.5, dy: 3 }, { dx: 1.5, dy: 3 },
      { dx: -3, dy: 2 }, { dx: 3, dy: 2 },
      { dx: -4.5, dy: 0.5 }, { dx: 4.5, dy: 0.5 },
      { dx: -5.5, dy: -1.5 }, { dx: 5.5, dy: -1.5 },
      { dx: 0, dy: 1 },
    ],
  },
  // 鋒矢：矢じりと矢柄。先端が鋭く、後ろに細い列が続く
  hoshi: {
    id: 'hoshi',
    name: '鋒矢',
    offsets: [
      { dx: 0, dy: 4 },
      { dx: -0.9, dy: 2.8 }, { dx: 0.9, dy: 2.8 },
      { dx: -1.8, dy: 1.6 }, { dx: 0, dy: 1.6 }, { dx: 1.8, dy: 1.6 },
      { dx: 0, dy: 0.4 }, { dx: 0, dy: -0.8 }, { dx: 0, dy: -2 }, { dx: 0, dy: -3.2 },
    ],
  },
  // 方円：円形（半径3の円周に10体）
  houen: {
    id: 'houen',
    name: '方円',
    offsets: [
      { dx: 3, dy: 0 }, { dx: 2.43, dy: 1.76 }, { dx: 0.93, dy: 2.85 }, { dx: -0.93, dy: 2.85 }, { dx: -2.43, dy: 1.76 },
      { dx: -3, dy: 0 }, { dx: -2.43, dy: -1.76 }, { dx: -0.93, dy: -2.85 }, { dx: 0.93, dy: -2.85 }, { dx: 2.43, dy: -1.76 },
    ],
  },
  // 雁行：斜めに連なる雁の列
  gankou: {
    id: 'gankou',
    name: '雁行',
    offsets: [
      { dx: -4.5, dy: -3.6 }, { dx: -3.5, dy: -2.8 }, { dx: -2.5, dy: -2 }, { dx: -1.5, dy: -1.2 }, { dx: -0.5, dy: -0.4 },
      { dx: 0.5, dy: 0.4 }, { dx: 1.5, dy: 1.2 }, { dx: 2.5, dy: 2 }, { dx: 3.5, dy: 2.8 }, { dx: 4.5, dy: 3.6 },
    ],
  },
  // 長蛇：前後に長く、ゆるく蛇行する一列
  chouda: {
    id: 'chouda',
    name: '長蛇',
    offsets: [
      { dx: 0, dy: 4 }, { dx: 0.6, dy: 3.12 }, { dx: 0, dy: 2.24 }, { dx: -0.6, dy: 1.36 }, { dx: 0, dy: 0.48 },
      { dx: 0.6, dy: -0.4 }, { dx: 0, dy: -1.28 }, { dx: -0.6, dy: -2.16 }, { dx: 0, dy: -3.04 }, { dx: 0.6, dy: -3.92 },
    ],
  },
  // 衡軛：横一線を互い違いにずらした、くびきの形
  kouyaku: {
    id: 'kouyaku',
    name: '衡軛',
    offsets: [
      { dx: -4.5, dy: 1.5 }, { dx: -3.5, dy: -1.5 }, { dx: -2.5, dy: 1.5 }, { dx: -1.5, dy: -1.5 }, { dx: -0.5, dy: 1.5 },
      { dx: 0.5, dy: -1.5 }, { dx: 1.5, dy: 1.5 }, { dx: 2.5, dy: -1.5 }, { dx: 3.5, dy: 1.5 }, { dx: 4.5, dy: -1.5 },
    ],
  },
});

export function presetFormation(id) {
  const p = FORMATION_PRESETS[id];
  return { name: p.name, offsets: p.offsets.map((o) => ({ dx: o.dx, dy: o.dy })) };
}

// 青は dx・dy を反転して返す（赤の点対称）
export function formationOffset(team, formation, slot) {
  const o = formation.offsets[slot];
  return team === 'red' ? { dx: o.dx, dy: o.dy } : { dx: -o.dx, dy: -o.dy };
}

// 陣の中心は自軍の砦から前へ 6m
export const ANCHOR_FORWARD = 6;

// 検証済みの軍から10体のユニットを作る（検証はしない）
export function spawnArmy(team, army, firstId) {
  // 青は赤の位置を (20-x, 40-y) に写して、ぴったり点対称にする
  const ax = FORTS.red.x;
  const ay = FORTS.red.y + ANCHOR_FORWARD;
  const units = [];
  for (let slot = 0; slot < 10; slot++) {
    const role = army.slots[slot];
    const isStrategist = army.strategist === slot;
    const st = isStrategist ? STRATEGIST_STATS : ROLE_STATS[role];
    const o = army.formation.offsets[slot];
    const rx = ax + o.dx;
    const ry = ay + o.dy;
    const x0 = team === 'red' ? rx : 20 - rx;
    const y0 = team === 'red' ? ry : 40 - ry;
    const hp = army.general === slot ? st.hp * GENERAL_HP_MUL : st.hp;
    units.push({
      id: firstId + slot, team, slot, role,
      x: x0, y: y0,
      hp, maxHp: hp, baseMaxHp: hp,
      atk: st.atk, baseAtk: st.atk, range: st.range, speed: st.speed, attackTicks: st.attackTicks,
      kills: 0, scale: 1,
      isGeneral: army.general === slot, isStrategist,
      alive: true, busyUntil: 0, attackReadyAt: 0, lastDamageDealtAt: -Infinity, lastDamagedAt: -Infinity, lastSiegeHitAt: -Infinity, diedAt: null,
      bonuses: [], effects: [], route: [], routeProg: null, holdUntil: 0, post: null, potion: army.potions ? army.potions[slot] ?? null : null,
      prevX: x0, prevY: y0,
      atkMul: 1, takenMul: 1, speedMul: 1, rangeMul: 1, attackRateMul: 1, healMul: 1, rangedTakenMul: 1, firstHitMul: 1,
      rooted: false, noHeal: false, hiddenRadius: null,
    });
  }
  return units;
}

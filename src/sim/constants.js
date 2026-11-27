// 役職の能力値・相性・時間などの数値。調整はここだけで行う。

export const ROLES = ['melee', 'balance', 'ranged', 'healer'];

// speed は m/s、attackTicks は攻撃の間隔（tick）
export const ROLE_STATS = {
  melee: { hp: 120, atk: 18, range: 1.2, speed: 2.0, attackTicks: 20 },
  balance: { hp: 150, atk: 12, range: 1.2, speed: 1.6, attackTicks: 20 },
  ranged: { hp: 80, atk: 10, range: 9, speed: 1.6, attackTicks: 24 },
  healer: { hp: 70, atk: 0, range: 0, speed: 1.6, attackTicks: 0 },
};

export const STRATEGIST_STATS = { hp: 70, atk: 0, range: 0, speed: 1.6, attackTicks: 0 };

// 左が右に強い
export const COUNTER = { melee: 'balance', balance: 'ranged', ranged: 'melee' };
export const COUNTER_MUL = 1.5;
export const COUNTERED_MUL = 0.67;

export const TICKS_PER_SEC = 20;
export const TIME_LIMIT_TICKS = 3600;
export const MOVE_ORDER_COOLDOWN = 200;

export const AGGRO_RADIUS = 8;
export const FORT_HP = 600;
export const UNIT_RADIUS = 0.4;

export const GROWTH = { perKill: 0.1, scalePerKill: 0.08, maxKills: 5 };

// ヒーラーの薬エリア。perSec は1秒あたりの回復量
export const HEAL = { castRange: 6, radius: 3, perSec: 6, durationTicks: 80, cooldownTicks: 120 };

// 将のボーナスの条件。距離は中心間（m）
export const BONUS_RULES = { loneRadius: 5, nearEnemyRadius: 3, ambushIdleTicks: 100, assassinRedY: 30, assassinBlueY: 10 };

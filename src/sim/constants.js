// 役職の能力値・相性・時間などの数値。調整はここだけで行う。

// 表を深く凍らせる（実行中にどこからも書き換えられないように）
export function deepFreeze(v) {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}

export const ROLES = deepFreeze(['melee', 'balance', 'ranged', 'healer']);

// speed は m/s、attackTicks は攻撃の間隔（tick）
export const ROLE_STATS = deepFreeze({
  melee: { hp: 252, atk: 9, range: 1.2, speed: 2.4, attackTicks: 20 },
  balance: { hp: 396, atk: 6.6, range: 1.2, speed: 2.4, attackTicks: 20 },
  ranged: { hp: 160, atk: 7, range: 9, speed: 1.6, attackTicks: 24 },
  healer: { hp: 126, atk: 0, range: 0, speed: 1.6, attackTicks: 0 },
});

// 将の体力の倍率（将が倒れると負けなので、すぐに戦いが終わらないように）
export const GENERAL_HP_MUL = 2.5;

export const STRATEGIST_STATS = deepFreeze({ hp: 126, atk: 0, range: 0, speed: 1.6, attackTicks: 0 });

// 左が右に強い
export const COUNTER = deepFreeze({ melee: 'balance', balance: 'ranged', ranged: 'melee' });
export const COUNTER_MUL = 1.5;
export const COUNTERED_MUL = 0.67;

export const TICKS_PER_SEC = 20;
export const TIME_LIMIT_TICKS = 3600;
export const MOVE_ORDER_COOLDOWN = 200;

export const AGGRO_RADIUS = 8;
export const FORT_HP = 600;
// 狙う相手のいない戦う鬼が、敵の砦を攻めに行く距離（m）
export const SIEGE_RADIUS = 10;
// 移動指示の行き先が敵の砦の中心からこの距離（m）以内なら「砦を攻めよ」の指示とみなす。
// そのあいだ SIEGE_RADIUS 以内の戦う鬼は、近くに敵の鬼がいても砦へ向かって攻める（届く敵の鬼は、砦に届かないあいだだけ叩く）
export const FORT_ASSAULT_RADIUS = 3;
export const UNIT_RADIUS = 0.4;

export const GROWTH = deepFreeze({ perKill: 0.1, scalePerKill: 0.08, maxKills: 5 });

// 薬師の薬。heal の perSec は1秒あたりの回復量、poison の dps は1秒あたりの継続ダメージ
export const POTIONS = deepFreeze({
  heal: { castRange: 6, radius: 3, perSec: 4, durationTicks: 80, cooldownTicks: 120 },
  poison: { castRange: 6, radius: 2.5, dps: 4, durationTicks: 80, cooldownTicks: 140 },
  bomb: { castRange: 7, radius: 1.5, damage: 20, cooldownTicks: 120 },
});
export const HEAL = POTIONS.heal;

// 将のボーナスの条件。距離は中心間（m）
export const BONUS_RULES = deepFreeze({
  loneRadius: 5, nearEnemyRadius: 3, ambushIdleTicks: 100, assassinRedY: 30, assassinBlueY: 10,
  firstStrikeTicks: 300, // 一番槍が続く刻み数
  commandRadius: 6, // 陣頭指揮が届く距離
  commandAtkMul: 1.5, // 陣頭指揮：届く味方（将以外）の atk 倍率
  frenzyKills: 3, // 獅子奮迅に必要な撃破数
  unityRadius: 5, unityCount: 5, // 人の和：この距離内に生きた味方がこの数以上
  guardWallDist: 3, guardMoveEps: 0.05, // 仁王立ち：壁からの距離と、動いたとみなす距離（m）
  desperateHpRatio: 0.3, // 窮鼠猫を噛む：hp がこの割合未満
  lastStandAllies: 3, // 背水の陣：将以外の生きている味方がこの数以下
});

// 地形と遠距離：高台で射程が伸び、森では縮む。森の中の敵はこの距離より遠いと見えない
export const TERRAIN_RULES = deepFreeze({ highRangeMul: 1.4, forestRangeMul: 0.6, forestSightRange: 4 });

// 毒ゾーンが中の敵につける noHeal の長さ（tick）
export const POISON_NOHEAL_TICKS = 20;
// 寄り道（route）の先頭に着いたとみなす距離（m）
export const ROUTE_ARRIVE_DIST = 0.3;
// 寄り道の先頭へこの刻み数のあいだ近づけなかったら、その点を飛ばす
export const ROUTE_STALL_TICKS = 40;
// 動きの計略（奇襲・伏兵）が「着いた」とみなす、最後の点までの距離（m）。たどり着けずに点が飛ばされたら、計略は終わる
export const MANEUVER_ARRIVE_DIST = 1;
// 見え方（visibility.js）：煙の中の敵が見える距離（m）
export const VISIBILITY = deepFreeze({ smokeSightRange: 4 });
// 吹き飛ばしの刻み幅（m）。通れない場所の手前で止めるために、この幅ずつ動かす
export const KNOCKBACK_STEP = 0.25;
// 1/256 m 格子へ丸めるとき、目盛りが整数か x.5 にこれより近ければ（格子の単位で）ちょうどとみなす。
// 浮動小数の1ulp（格子の単位で 1e-12 ほど）より十分大きく、ふつうの位置の差（1e-3 以上）より十分小さい
export const GRID_TIE_EPS = 1e-7;

// 地面に置く計略（柵・罠・影武者）の共通の決まり
// fenceReachExtra: 柵を攻撃できる距離は、射程にこれを足した値（柵の縁までの距離）
export const OBJECT_RULES = deepFreeze({ fenceReachExtra: 0.5, decoyStopDist: 1 });

// 陣形ボーナスの判定の幅（m）と、戦闘中に成立を保つ条件
export const FORMATION_BONUS_RULES = deepFreeze({
  rowTol: 0.3, // 同じ列（dy の差）
  adjacent: 1.6, // 隣り合う距離
  colTol: 0.2, // 縦に並ぶ（dx の差）
  phalanxNear: 0.5, phalanxFar: 1.8, phalanxSide: 0.7, // 将・軍師・ヒーラーの前後左右にバランス
  teppekiDx: 0.4, teppekiNear: 0.6, teppekiFar: 1.8, // ヒーラーのすぐ前
  tatemusouCount: 3, yarabusumaCount: 4, yumishuCount: 3, ittoppaCount: 3,
  yuugekiDx: 5, yuugekiAlone: 3, // 遊撃：|dx| がこれ以上で、ほかの鬼がこの距離内にいない
  spreadSlack: 2, // 開始時の最大距離にこれを足した距離までなら成立中
  presetMinAlive: 6, // 型どおりの陣形が続く生存数
});

// 陣形ボーナスの効果の大きさ（倍率）。何に掛けるかは formationBonuses.js の表
export const FORMATION_BONUS_EFFECTS = deepFreeze({
  tatemusou: 0.8, // taken
  phalanx: 0.2, // rangedTaken
  twoman: 1.1, // atk
  yarabusuma: 2, // firstHit
  yumishu: 1.15, // range
  teppeki: 1.25, // heal
  ittoppa: 1.2, // speed
  yuugeki: 1.25, // speed
  'preset:gyorin': 1.1, // 近接 atk
  'preset:kakuyoku': 1.1, // 遠距離 range
  'preset:engetsu': 0.9, // 将 taken
  'preset:hoshi': 1.1, // 全員 speed
  'preset:houen': 0.95, // 全員 taken
  'preset:gankou': 1.1, // 遠距離 atk
  'preset:chouda': 0.9, // バランス taken
  'preset:kouyaku': 1.1, // ヒーラー heal
});

// 編成の必殺技。minCount：同じ役職（将・軍師を除く）がこの数以上いる編成で使え、生きている数もこれ以上必要
// durationTicks はどれも「発動した刻みから数えて」続く刻み数。倍率は effects の倍率
export const ULTIMATE_RULES = deepFreeze({
  minCount: 5,
  berserker: { durationTicks: 300, atk: 1.6, speed: 1.4, taken: 1.3 },
  konoe: { durationTicks: 300, taken: 0.5, ringRadius: 1.5 }, // 将のまわりの円の半径（m）
  hyappatsu: { volleyMul: 2, rangeMul: 1.5, durationTicks: 200, atk: 1.3 }, // 一斉射撃の倍率・射程倍率・その後の atk
  tenshi: { hpRatio: 0.5 }, // よみがえったときの体力の割合
});

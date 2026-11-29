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
// 敵兵優先で狙う相手のいない戦う鬼が、陣形のずれに関係なく敵の砦を攻めに行く距離（m）
export const SIEGE_RADIUS = 10;

// 動きの優先（1体ずつ）。auto は陣形の前半分が attack、後ろ半分が guardAlly
export const STANCES = deepFreeze(['auto', 'attack', 'siege', 'guardFort', 'guardAlly']);
// 号令でかけられる優先（auto は除く）
export const RALLY_STANCES = deepFreeze(['attack', 'siege', 'guardFort', 'guardAlly']);
// 砦優先：敵の鬼は、この距離（m）以内に来たときだけ相手にする
export const SIEGE_ENGAGE_RADIUS = 3;
// 砦守り優先：自軍の砦からこの距離（m）以内の敵だけを狙う。いなければ砦の前（自軍側へこの距離 m）に戻る。
// 12 m は、砦を射る遠距離（射程 9 m＋砦の半径）と、城攻めの門の前（砦から約 12 m）まで届く距離（計画6・7の調整）
export const GUARD_FORT_RADIUS = 12;
export const GUARD_FORT_FRONT = 4;
// 味方守り優先：将か、直近 GUARD_ALLY_RECENT_TICKS 刻みにダメージを受けた味方から、この距離（m）以内の敵を優先する
export const GUARD_ALLY_RADIUS = 6;
export const GUARD_ALLY_RECENT_TICKS = 60;
// 味方守り優先：守る「攻撃された味方」は、自分からこの距離（m）以内の味方だけ。追いかける距離はふつうの AGGRO_RADIUS まで
export const GUARD_ALLY_WARD_RADIUS = 8;
// 味方守り優先のヒーラーが、傷ついた味方のそばで止まる距離（m）
export const HEALER_FOLLOW_DIST = 2;
// 号令：続く刻み数と、次の号令までの待ち時間（号令をかけた刻みから）
export const RALLY_DURATION = 200;
export const RALLY_COOLDOWN = 600;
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
// downhillMeleeMul：高いところ（高台・坂）から低いところへの攻撃（近接も）のダメージ倍率
// bushSightRange：茂みの中の鬼は、この距離（m）より遠くの敵から見えない（射程は縮まない）
// bridgeHp / gateHp：橋（爆弾・落石・火計で減る）と門（敵が叩く）の体力。門は守りがいれば 30 秒以上もち、砦優先で攻めれば破れることもある 950（計画6・7で 750、計画8の吹っ飛ばし技のあと 1100、技が壁ごしに当たらなくなって 950）
export const TERRAIN_RULES = deepFreeze({
  highRangeMul: 1.4, forestRangeMul: 0.6, forestSightRange: 4,
  downhillMeleeMul: 1.2, bushSightRange: 2, bridgeHp: 100, gateHp: 950,
});
// 道さがし（navigation.js）：cell m 間隔の格子で、まっすぐ行けないときだけ回り道を探す。
// 縦横の一歩の重さ orthCost、斜めは diagCost。敵の門を通る一歩は gateCost を足す（ほかに道がなければ門を壊しに行く）。
// lookahead：道の先の何点目まで、まっすぐ見通せる点を探すか
export const NAV = deepFreeze({ cell: 1, orthCost: 2, diagCost: 3, gateCost: 1000, lookahead: 8 });

// 毒ゾーンが中の敵につける noHeal の長さ（tick）
export const POISON_NOHEAL_TICKS = 20;
// 寄り道（route）の先頭に着いたとみなす距離（m）
export const ROUTE_ARRIVE_DIST = 0.3;
// 寄り道の先頭へこの刻み数のあいだ近づけなかったら、その点を飛ばす
export const ROUTE_STALL_TICKS = 40;
// 動きの計略（奇襲・伏兵）が「着いた」とみなす、最後の点までの距離（m）。たどり着けずに点が飛ばされたら、計略は終わる
export const MANEUVER_ARRIVE_DIST = 1;
// 仕掛ける計略（schemes[i].at）：at は自軍から見た { dx, dy }（|dx| ≤ maxAbsDx、0 ≤ dy ≤ maxDy）。
// 通れない場所は searchStep m 格子のいちばん近い通れる点へ寄せる。担当は routeStep m ごとの道で向かい、着いたら待つ。
// 向かう途中も待っているあいだも hidden（hiddenRadius）。攻撃されてから provokeTicks 刻みのあいだだけ、届く敵に反撃する
export const SCHEME_POST = deepFreeze({
  maxAbsDx: 10, maxDy: 40, searchStep: 1 / 32, routeStep: 4, hiddenRadius: 2, provokeTicks: 60,
});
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

// 自分で並べた陣形（決まった8つの陣形でないとき）の「型」（18章）。1つだけ、プレイヤーが選ぶ。
// minCount：条件の鬼（将・軍師もふくむ10体から数える）がこの数以上。鉄壁の陣は解決後の優先（自動もふくむ）が砦守りか味方守り
export const FORMATION_TYPE_RULES = deepFreeze({
  minCount: 4,
  tekiheki: { fortHpMul: 1.3 }, // 自軍の砦の体力
  mouko: { atkMul: 1.15 }, // 自軍の与えるダメージ
  kongou: { takenMul: 0.85 }, // 自軍の受けるダメージ
  jiu: { healMul: 1.3 }, // 自軍の鬼が受ける回復
  takanome: { rangeAdd: 1 }, // 弓（遠距離）の射程に足す m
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

// 陣形技（成り立っている陣形ボーナスごとに1試合1回）。durationTicks・rootTicks・dashTicks は「使った刻みから数えて」。
// 距離は m、倍率は effects の倍率。駆ける技（dash）は通常の移動で dashSpeedMul 倍の足で向かい、dashTicks か着いたら終わる
export const FORMATION_SKILLS = deepFreeze({
  dashArriveDist: 0.3, // 駆ける先にこの距離（m）まで来たら終わる
  // シールドバッシュ：前へ thrustDist 突き出す。正面（前 0〜reach、横 halfWidth 以内）の敵に damage×被ダメ、前へ knockbackDist、rootTicks の足止め
  tatemusou: { thrustDist: 2, dashSpeedMul: 3, dashTicks: 20, reach: 3, halfWidth: 1.2, damage: 15, knockbackDist: 3, rootTicks: 10 },
  phalanx: { durationTicks: 80, rangedTaken: 0 }, // 亀甲の構え（そのあいだ動かない）
  twoman: { firstHitMul: 2 }, // 連携攻撃：次の一撃
  yarabusuma: { dashDist: 4, dashSpeedMul: 2, dashTicks: 40, firstHitMul: 2 }, // 突撃
  yumishu: { volleyMul: 1.5 }, // 一斉射
  teppeki: { radius: 4, heal: 80 }, // 守護の薬
  ittoppa: { durationTicks: 60, speed: 2, taken: 0.8 }, // 突進
  yuugeki: { flankGap: 2, dashSpeedMul: 2, dashTicks: 120 }, // 回りこみ：敵の陣の端から横へ flankGap
  'preset:gyorin': { durationTicks: 60, speed: 1.3, atk: 1.2 }, // くさび突撃
  'preset:kakuyoku': { flankGap: 2, dashSpeedMul: 1.6, dashTicks: 120 }, // 包みこみ
  'preset:engetsu': { radius: 4, rootTicks: 20 }, // 大将の一喝
  'preset:hoshi': { dashSpeedMul: 1.6, dashTicks: 200 }, // 一番乗り
  'preset:houen': { durationTicks: 80, taken: 0.7 }, // 円陣
  'preset:gankou': { durationTicks: 80, range: 1.3 }, // 斜め撃ち
  'preset:chouda': { durationTicks: 60, speed: 1.3 }, // 蛇行
  'preset:kouyaku': { durationTicks: 100, heal: 1.5 }, // 連環
});

// 吹っ飛ばし技（17章）：役職ごとの自動の技。cooldownTicks は「出した刻みから数えて」次に出せるまで。
// staggerTicks：当たった鬼がよろけて止まる刻み数（root）。距離は m、damageMul はふつうの一撃（damage()、firstHit は掛けない）への倍率
export const AUTO_SKILLS = deepFreeze({
  // 回転斬り：まわり triggerRadius に（見えている）敵が triggerCount 体以上で出る。まわり radius の敵全員に当て、外へ knockbackDist
  // （計画8 Task 3：3 m・8 秒だと城攻めの門の守りが門から飛ばされて、守りがいても 18 秒で破れたので 2 m・12 秒）
  spin: { role: 'melee', triggerRadius: 2, triggerCount: 2, radius: 2.5, damageMul: 0.6, knockbackDist: 2, cooldownTicks: 240, staggerTicks: 6 },
  // 盾押し：allyRadius 以内の味方（自分は除く）が直近 allyRecentTicks 刻みに敵の攻撃を受けた、または前 0〜frontReach・横 halfWidth 以内に
  // 見えている敵がいるときに出る。ただし正面（前 0〜hitReach・横 halfWidth 以内）に見えている敵がいなければ出さない（待ち時間も使わない）。
  // 前へ stepDist 踏みこみ、正面の敵を前へ knockbackDist 押し返す
  shove: {
    role: 'balance', allyRadius: 2, allyRecentTicks: 20, frontReach: 1.5, halfWidth: 1, stepDist: 1.5, hitReach: 2.5,
    damageMul: 0.5, knockbackDist: 4, cooldownTicks: 200, staggerTicks: 10,
  },
  // 強射：射程内に狙える（見えている）敵がいれば出る。その敵を、敵自身の砦の方へ knockbackDist 押し戻す
  powerShot: { role: 'ranged', damageMul: 1.3, knockbackDist: 5, cooldownTicks: 200, staggerTicks: 6 },
});

// 吹っ飛ばし技（17章）：近接の回転斬り（spin）、バランスの盾押し（shove）、弓の強射（powerShot）。ボタンはなく、条件がそろうと自動で出る。
//
// 刻みの中の位置（battle.js）：移動（押し離し・格子へ丸める）のあと、ふつうの攻撃（resolveAttacks）の直前。
//   1. 両軍の全員について、技を出すか・だれに当たるかを、同じ（技を当てる前の）状態から決める
//   2. ダメージをまとめて当てる（applyUnitHits。firstHit は掛けず・消さない）
//   3. 吹っ飛ばし（生きている鬼だけ。同じ鬼への複数の吹っ飛ばしは、出した鬼の slot の順。飛ばす中心は 1. の位置）
//   4. 盾押しの踏みこみ（出した鬼が生きていれば、前へ stepDist）
//   5. よろけ（root。同じ鬼に複数当たれば、いちばん長いもの）
// 技を出した鬼は、その刻みはふつうの攻撃をしない（resolveAutoSkills が返す id を resolveAttacks に渡す）。攻撃の間隔（attackReadyAt）は触らない。
// よろけは次の刻みの修正値から効くので、untilTick は tick + 1 + staggerTicks（staggerTicks 刻みのあいだ動けない）。
//
// 出さない鬼：倒れた・攻撃力のない（ヒーラー・軍師）・仕掛ける計略の持ち場（post）にいる・待ち伏せ中（holdUntil）・詠唱中（busyUntil）・よろけ中。
// きっかけ（回転斬りの敵の数・盾押しの正面の敵・強射の狙い）には、その軍から見えている敵（visibleEnemyIds）だけを数える。
// 当たる相手は、回転斬り・盾押しは範囲にいる敵全員（見えなくても当たる。見えない敵への当たりを描かないのは画面の側）、強射は狙った敵。
// 盾押しは、正面（前 0〜hitReach・横 halfWidth 以内）に見えている敵がいるときだけ出す（いなければ出さない：踏みこまない・待ち時間も使わない）。
// きっかけは、すぐ前（前 0〜frontReach）に見えている敵、または 2m 以内の味方（自分は除く）が直近 allyRecentTicks 刻み以内に敵から攻撃された
// （味方の lastEnemyHitAt：applyUnitHits が敵からの一撃で入れる）。
// 攻撃されたことは見えない敵からでも自軍に分かる（attack の出来事は名前だけ見せる）ので、隠れた情報は漏れない。
// よろけ（root）は動きだけを止める（ふつうの攻撃はできる）。残っているよろけより短くはしない。
// 持ち場（post）の鬼が吹っ飛ばされたら、隠れたまま仕掛けた場所へ歩いて戻る（schemes.js の returnToPost）。
// 回転斬り・盾押しは、自分から相手へのまっすぐな線が自軍にとって通れない（柵・城壁・崖・深い川・閉じた敵の門）なら当てず、きっかけにも数えない
// （movement.js の lineClear。吹っ飛ばしと同じ判定。計画8 Task 3 の直し1）。強射は矢なので、ふつうの遠距離と同じ（壁ごしにも撃つ）。
// 向き（前）は自軍から見た向き（赤 +y、青 -y）。決定性のため + - * / と Math.sqrt/min/max/abs だけを使う。

import { AUTO_SKILLS as C } from './constants.js';
import { FORTS } from './maps.js';
import { applyUnitHits, damage, effectiveRange, fortInReach } from './combat.js';
import { addEffect } from './modifiers.js';
import { knockback, lineClear } from './movement.js';
import { attackChoice } from './stances.js';
import { returnToPost } from './schemes.js';
import { visibleEnemyIds } from './visibility.js';

export const AUTO_SKILL_NAMES = Object.freeze({ spin: '回転斬り', shove: '盾押し', powerShot: '強射' });
const SKILL_OF_ROLE = Object.freeze({ melee: 'spin', balance: 'shove', ranged: 'powerShot' });
const STAGGER_SRC = 'auto:stagger';

const enemyOf = (team) => (team === 'red' ? 'blue' : 'red');
const forward = (team) => (team === 'red' ? 1 : -1);
const dist = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};
// 自軍から見た前（f）と横（|l|）
const frontOf = (u, e) => ({ f: (e.y - u.y) * forward(u.team), l: Math.abs(e.x - u.x) });
// ふつうの一撃の大きさ（firstHit は掛けない）
const baseHit = (u, e, map) => damage({ ...u, firstHitMul: 1 }, e, map);

const staggered = (u, tick) => (u.effects ?? []).some((e) => e.source === STAGGER_SRC && e.untilTick > tick);

// 技を出せる鬼か（技の種類は役職で決まる）。出せなければ null
export function autoSkillOf(battle, u) {
  const skill = SKILL_OF_ROLE[u.role];
  if (!skill || !u.alive || !(u.atk > 0) || u.isStrategist || u.post) return null;
  const tick = battle.tick;
  if (u.holdUntil > tick || u.busyUntil > tick || (u.autoSkillReadyAt ?? 0) > tick || staggered(u, tick)) return null;
  return skill;
}

// 1体分の発動を決める（まだ当てない）。出さなければ null
function plan(battle, u, skill, seen, units) {
  const { map } = battle;
  const enemies = units.filter((e) => e.alive && e.team !== u.team);
  // 回転斬り・盾押しは、柵・城壁・崖・深い川・閉じた敵の門の向こうの敵には当たらない（きっかけにも数えない）
  // （近い敵だけを見る：回転斬りの radius、盾押しの正面 hitReach・横 halfWidth より遠い敵はもともと当たらない）
  const far = skill === 'spin' ? C.spin.radius : Math.sqrt(C.shove.hitReach * C.shove.hitReach + C.shove.halfWidth * C.shove.halfWidth);
  const reach = skill === 'powerShot' ? [] : enemies.filter((e) => dist(u, e) <= Math.max(far, C.spin.triggerRadius, C.shove.frontReach)
    && lineClear(map, battle.objects, u.team, u.x, u.y, e.x, e.y));
  if (skill === 'spin') {
    const c = C.spin;
    const near = reach.filter((e) => seen.has(e.id) && dist(u, e) <= c.triggerRadius).length;
    if (near < c.triggerCount) return null;
    const hits = reach.filter((e) => dist(u, e) <= c.radius).map((e) => ({ to: e, amount: baseHit(u, e, map) * c.damageMul }));
    return { skill, unit: u, hits, knocks: hits.map((h) => ({ unit: h.to, fromX: u.x, fromY: u.y, dist: c.knockbackDist })), stagger: c.staggerTicks };
  }
  if (skill === 'shove') {
    const c = C.shove;
    const tick = battle.tick;
    const front = reach.some((e) => {
      if (!seen.has(e.id)) return false;
      const { f, l } = frontOf(u, e);
      return f >= 0 && f <= c.frontReach && l <= c.halfWidth;
    });
    const allyHit = units.some((a) => a.alive && a.team === u.team && a.id !== u.id && dist(u, a) <= c.allyRadius
      && tick - (a.lastEnemyHitAt ?? -Infinity) <= c.allyRecentTicks);
    if (!front && !allyHit) return null;
    const box = reach.filter((e) => {
      const { f, l } = frontOf(u, e);
      return f >= 0 && f <= c.hitReach && l <= c.halfWidth;
    });
    // 正面に見えている敵がいなければ出さない
    if (!box.some((e) => seen.has(e.id))) return null;
    const d = forward(u.team);
    const hits = box.map((e) => ({ to: e, amount: baseHit(u, e, map) * c.damageMul }));
    // 前へ押す：中心を相手の真後ろ（自軍の側へ 1m）に置くと、knockback はまっすぐ前へ飛ばす
    const knocks = hits.map((h) => ({ unit: h.to, fromX: h.to.x, fromY: h.to.y - d, dist: c.knockbackDist }));
    return { skill, unit: u, hits, knocks, stagger: c.staggerTicks, step: { fromX: u.x, fromY: u.y - d, dist: c.stepDist } };
  }
  // powerShot：ふつうの攻撃と同じ狙い（動きの優先・相方・煙・森）で、その軍から見えていて射程内の敵の鬼。
  // 砦優先で砦に届くとき・持ち場の鬼などは出さない
  const c = C.powerShot;
  const { fortFirst, target, idle } = attackChoice(battle, u, units);
  if (idle || !target || !target.alive || !seen.has(target.id)) return null;
  if (fortFirst && battle.forts[enemyOf(u.team)].hp > 0 && fortInReach(u, enemyOf(u.team))) return null;
  if (dist(u, target) > effectiveRange(u, target, map)) return null;
  // 敵自身の砦の方へ：中心を「砦と反対側へ同じだけ離れた点」に置く
  const fort = FORTS[target.team];
  const knock = { unit: target, fromX: 2 * target.x - fort.x, fromY: 2 * target.y - fort.y, dist: c.knockbackDist };
  return { skill, unit: u, hits: [{ to: target, amount: baseHit(u, target, map) * c.damageMul }], knocks: [knock], stagger: c.staggerTicks };
}

// 両軍の吹っ飛ばし技を決めて同時に当てる。技を出した鬼の id の Set を返す（その刻みはふつうの攻撃をしない）
export function resolveAutoSkills(battle) {
  const { tick } = battle;
  const units = battle.units.slice().sort((a, b) => a.id - b.id);
  const seen = { red: visibleEnemyIds(battle, 'red'), blue: visibleEnemyIds(battle, 'blue') };
  const plans = [];
  for (const u of units) {
    const skill = autoSkillOf(battle, u);
    if (!skill) continue;
    const p = plan(battle, u, skill, seen[u.team], units);
    if (p) plans.push(p);
  }
  const fired = new Set(plans.map((p) => p.unit.id));
  if (plans.length === 0) return fired;

  for (const p of plans) {
    p.unit.autoSkillReadyAt = tick + C[p.skill].cooldownTicks;
    battle.events.push({
      tick, type: 'autoSkill', skill: p.skill, team: p.unit.team, unit: p.unit.id,
      // seen：当てる前に、技を出した軍からその敵が見えていたか（画面がその刻みに倒れた敵への当たりを描くため。visibleHits）
      hits: p.hits.map((h) => ({ to: h.to.id, amount: h.amount, seen: seen[p.unit.team].has(h.to.id) })),
    });
  }
  // 2. ダメージ（同時）
  applyUnitHits(battle, plans.flatMap((p) => p.hits.map((h) => ({ from: p.unit, to: h.to, amount: h.amount, keepFirstHit: true }))));
  // 3. 吹っ飛ばし：同じ鬼へのものは出した鬼の slot の順（赤青で同じ並び）。壁・深い川・城壁・敵の門・柵の手前で止まる
  const knocks = plans.flatMap((p) => p.knocks.map((k) => ({ ...k, by: p.unit })));
  knocks.sort((a, b) => a.unit.id - b.unit.id || a.by.slot - b.by.slot);
  for (const k of knocks) if (k.unit.alive) knockback(k.unit, k.fromX, k.fromY, k.dist, battle.map, battle.objects);
  // 持ち場の鬼は、仕掛けた場所へ歩いて戻る
  for (const k of knocks) returnToPost(battle, k.unit);
  // 4. 盾押しの踏みこみ
  for (const p of plans) if (p.step && p.unit.alive) knockback(p.unit, p.step.fromX, p.step.fromY, p.step.dist, battle.map, battle.objects);
  // 5. よろけ（いちばん長いもの）
  const stagger = new Map();
  for (const p of plans) for (const h of p.hits) stagger.set(h.to, Math.max(stagger.get(h.to) ?? 0, p.stagger));
  for (const [e, ticks] of stagger) {
    if (!e.alive) continue;
    const left = (e.effects ?? []).find((x) => x.source === STAGGER_SRC && x.kind === 'root');
    addEffect(e, 'root', 1, Math.max(tick + 1 + ticks, left ? left.untilTick : -Infinity), STAGGER_SRC);
  }
  return fired;
}

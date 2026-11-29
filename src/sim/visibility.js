// 見え方：画面（UI）が、片方の軍の目から見てよいものだけを描くための問い合わせ。どちらも状態を変えない。
//
// UI が「敵の」ユニット・軍について読んではいけない項目（将がどれか、隠れた計略がどこかが分かってしまう）：
//   - unit.isGeneral、unit.bonuses（将ボーナス）、unit.hiddenRadius、unit.route、unit.holdUntil、unit.routeProg
//   - unit.post（仕掛ける計略の持ち場で待つ鬼）、battle.schemePlaces[敵]・battle.armies[敵].schemes[i].at（仕掛けた場所）
//   - unit.effects と倍率（atkMul など）：陣形ボーナスの効果は将だけが持つものがある
//     （source 'fb:preset:engetsu' の taken は将だけ。'fb:phalanx' / 'fb:teppeki' の who:'first' は slots[0] の鬼で、将のことがある）
//   - battle.firstStrike.unitId（一番槍が将のことがある）
//   - battle.armies[敵]（general・strategist の slot、schemes の slots）、battle.formationBonuses[敵]（slots）
//   - battle.armies[敵].formationType（陣形の型。開戦の演出でも、相手の陣形ボーナスと同じく相手の型は出さない）。
//     unit.effects の source 'ft:<型>' も敵の分は読まない。砦（battle.forts[敵].hp・maxHp）は戦場に見えている建物なので見せてよい
//     （堅城の陣の砦は体力の上限が多い）
//   - battle.armies[敵].stances（動きの優先）、battle.teams[敵].rally・lastRallyTick（号令）：相手の優先と号令は戦闘中に見せない。
//     号令の受け付け結果（accepted）も自軍の分だけを使う（敵の号令は見えない）
//   - battle.pendingSchemes の敵の項目（x, y）、battle.maneuvers の敵の項目、battle.objects の敵の罠（kind 'trap'）
//   - battle.pendingFormationSkills の敵の項目（unitIds：大将の一喝・亀甲の構えは将を含むことがある）。
//     陣形技の出来事（formation-skill）は技の名前だけで、鬼の id は載せない。自軍の陣形技の一覧は formationSkillStatus(battle, 自軍)
// 戦場の物の橋（kind 'bridge'）と門（kind 'gate'）は地形なので、両軍とも体力（hp / maxHp）まで見せてよい。
// 茂み（terrainAt(...).bush）の中の敵は、canSee のとおり TERRAIN_RULES.bushSightRange 以内の味方からだけ見える。
// 敵のユニットは visibleEnemyIds に入っているものだけを描く。出来事（battle.events）は eventVisibleTo で選ぶ。
// どちらも「いまの」状態で判定するので、その刻みの出来事はその刻みのうちに通すこと。

import { VISIBILITY } from './constants.js';
import { canSee } from './combat.js';
import { inZone } from './zones.js';
import { SCHEMES } from './schemes.js';

const dist = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

// team の生きている鬼のだれかから見える、生きている敵の id。
// 見えるかは canSee（hiddenRadius・森）に加えて、煙の中の敵は VISIBILITY.smokeSightRange 以内からだけ
export function visibleEnemyIds(battle, team) {
  const viewers = battle.units.filter((u) => u.alive && u.team === team);
  const zones = battle.zones ?? [];
  const out = new Set();
  for (const e of battle.units) {
    if (!e.alive || e.team === team) continue;
    const smoked = zones.length > 0 && inZone(battle, 'smoke', e.x, e.y);
    if (viewers.some((v) => canSee(v, e, battle.map) && (!smoked || dist(v, e) <= VISIBILITY.smokeSightRange))) out.add(e.id);
  }
  return out;
}

const FULL = Object.freeze({ show: true, coords: true });
const NAME_ONLY = Object.freeze({ show: true, coords: false });
const HIDDEN = Object.freeze({ show: false, coords: false });

const teamOfUnit = (battle, id) => battle.units.find((u) => u.id === id)?.team;

// 出来事 event を team に見せてよいか。{ show, coords }
//   show: false なら出さない。coords: false なら、名前や「当たった」ことだけ出し、敵の場所（x, y や敵の鬼の位置）は使わない。
// 自分の軍の出来事はすべて見せる。敵の出来事は：
//   - 計略（scheme-cast / scheme）：SCHEMES の secret（落とし穴・毒落とし穴・奇襲・伏兵）は名前だけ。ほかは場所も
//   - 物（object）：敵の罠を置いたことは出さない。踏まれた・柵・旗は見せる
//   - 攻撃・撃破（attack / kill）：自分の鬼が見えない敵から受けたものは、当たったことだけ
//   - 吹っ飛ばし技（autoSkill）：技を出した鬼が見えるなら全部。見えなければ、自分の鬼への当たり（hits）があれば名前だけ、なければ出さない。
//     自軍の技でも hits には見えない敵が入ることがある（回転斬り・盾押しは範囲の敵全員に当たる）：画面は visibleHits で、見えない敵への当たりを除いてから描く
//   - 必殺技（ultimate）：戦場の天使は、よみがえった鬼が見えるときだけ場所も
//   - そのほか（薬など、地面に見えるもの）：見せる
export function eventVisibleTo(event, team, battle) {
  if (!event || typeof event !== 'object') return HIDDEN;
  if (event.type === 'attack' || event.type === 'kill') {
    const fromTeam = event.from == null ? undefined : teamOfUnit(battle, event.from);
    if (fromTeam === undefined || fromTeam === team) return FULL;
    return visibleEnemyIds(battle, team).has(event.from) ? FULL : NAME_ONLY;
  }
  if (event.team === team) return FULL;
  if (event.type === 'autoSkill') {
    if (visibleEnemyIds(battle, team).has(event.unit)) return FULL;
    return Array.isArray(event.hits) && event.hits.length > 0 ? NAME_ONLY : HIDDEN;
  }
  if (event.type === 'scheme-cast' || event.type === 'scheme') {
    return Object.hasOwn(SCHEMES, event.id) && SCHEMES[event.id].secret ? NAME_ONLY : FULL;
  }
  if (event.type === 'object') {
    return event.kind === 'trap' && event.action === 'place' ? HIDDEN : FULL;
  }
  if (event.type === 'ultimate' && event.revived != null) {
    return visibleEnemyIds(battle, team).has(event.revived) ? FULL : NAME_ONLY;
  }
  return FULL;
}

// 吹っ飛ばし技の出来事（autoSkill）の当たりのうち、team に描いてよいもの。
// 自軍の技は、team から見えない敵への当たりを除く（回転斬り・盾押しは範囲の敵全員に当たるので）。敵の技の当たりは自分の鬼なので全部。
// 生きている敵は「いま」見えるかで決める（吹っ飛んで茂みに入った敵の、いまの場所は見せない）。
// その刻みに倒れた敵は、当たる前に見えていたか（hit.seen）で決める（倒れた鬼は動かないので、倒れた場所は当たった場所）。
// event が出来事でなければ空の配列
export function visibleHits(event, team, battle) {
  if (!event || typeof event !== 'object') return [];
  const hits = Array.isArray(event.hits) ? event.hits : [];
  if (event.team !== team) return hits.slice();
  const seen = visibleEnemyIds(battle, team);
  return hits.filter((h) => seen.has(h.to) || (h.seen === true && battle.units.some((u) => u.id === h.to && !u.alive)));
}

// カードと「見つける楽しみ」（設計書14章）。画面なし。
//   CARD_CATALOG … 全カード { kind, id, name, text（効果）, condition（条件）, hint（裏向きのときのヒント）, basic }
//                 陣形ボーナスのカードは skill: { name, text }（その陣形ボーナスで使える陣形技）も持つ
//   陣形ボーナスには陣形の型（id 'type:<型>'、5枚。基本）もふくむ
//   基本のカードは最初から見える。ほかは見つけるまで裏向き：
//     将ボーナス・陣形ボーナス … 隠れていても効果は出る。自軍で初めて発動した瞬間に見つかる
//     計略 … 隠れているのは薬の組み合わせの5つ（爆弾投擲・毒煙・麻痺毒散布・毒落とし穴・爆ぜる柵）。見つけるまで作戦画面で選べない。作戦画面で必要な鬼（軍師を除く）がそろう／敵が使うのを見る／ステージをクリアする（その敵の計略）と見つかる
//           見つけるのに軍師はいらない（使うときに必要）
//   見つけた記録は localStorage（try/catch。使えなければ、その場だけ覚える）
import { SCHEMES } from '../../../src/sim/schemes.js';
import { BONUSES } from '../../../src/sim/bonuses.js';
import { FORMATION_BONUS_NAMES } from '../../../src/sim/formationBonuses.js';
import { FORMATION_SKILL_NAMES } from '../../../src/sim/formationSkills.js';
import { FORMATION_PRESETS } from '../../../src/sim/formations.js';
import { FORMATION_TYPE_NAMES } from '../../../src/sim/formationTypes.js';
import { ULTIMATES } from '../../../src/sim/ultimates.js';
import { AUTO_SKILL_NAMES } from '../../../src/sim/autoSkills.js';
import { AUTO_SKILLS, TICKS_PER_SEC } from '../../../src/sim/constants.js';
import { availableSchemes, removeScheme } from './strategyModel.js';

export const CARD_KINDS = Object.freeze(['scheme', 'generalBonus', 'formationBonus', 'ultimate', 'formation', 'autoSkill']);
export const KIND_NAMES = Object.freeze({
  scheme: '計略', generalBonus: '将ボーナス', formationBonus: '陣形ボーナス', ultimate: '必殺技', formation: '陣形', autoSkill: '吹っ飛ばし技',
});

// [id, 条件, 効果, ヒント（基本なら null）]
const SCHEME_ROWS = [
  ['kakei', '弓の鬼3体', '指した場所を燃やし、中の敵に少しずつダメージ。森では燃え広がって、範囲が広くなる。木の橋も焼ける', null],
  ['rakuseki', '近接の鬼2体', '指した場所に岩を落とし、敵に大きなダメージ＋しばらく足が遅くなる。高台や岩壁の近くでは範囲が広い。木の橋もこわせる', null],
  ['bakudan', '弓の鬼2体＋火薬の薬師1体', '少し遅れて爆発し、まわりの敵を吹き飛ばして陣形をくずす。木の橋もこわせる', '薬師の瓶に黒い粉をつめて、弓を構えれば…'],
  ['enmaku', '回復の薬師2体', '指した場所に煙を張る。煙の中には遠くからの攻撃が届かない', null],
  ['dokuen', '回復の薬師2体＋毒の薬師1体', '煙に毒がまじる。煙の中の敵は遠くを撃てず、少しずつ弱っていく', 'もくもくの煙に、緑のしずくをひとたらし…'],
  ['mahi', '弓の鬼2体＋毒の薬師1体', '範囲の敵がしびれて、しばらく動けない。毒で少しずつダメージも', '射手のそばに、緑の瓶をひとつまぜてみれば…'],
  ['toki', 'バランスの鬼1体＋回復の薬師1体', '大きな声で味方をふるい立たせ、しばらく全員の攻撃が上がる', null],
  ['otoshiana', 'バランスの鬼2体', '敵に見えない穴を掘る。最初に踏んだ敵たちが、しばらく動けない', null],
  ['dokuana', 'バランスの鬼2体＋毒の薬師1体', '落とし穴の底に毒。はまった敵は動けないうえに、毒で弱っていく', '穴ぐらの底に、緑の瓶をひとさじ…'],
  ['sakamogi', 'バランスの鬼3体', '道をとげとげの柵でふさぐ。壊すまで敵は通れない', null],
  ['hazeru', 'バランスの鬼3体＋火薬の薬師1体', '道をふさぐ柵。壊されると、まわりの敵ごと爆発する', 'とげの柵に、黒い瓶をしのばせると…'],
  ['kagemusha', 'どの鬼でも1体', 'にせものの将旗を立て、まわりの敵を引きつける', null],
  ['kishuu', '近接の鬼2体', '戦場の端をこっそり回りこんで敵のうしろへ出て、しばらく攻撃が上がる', null],
  ['fukuhei', '近接の鬼2体', '指した場所に隠れて待ちぶせ、近づいた敵に強い一撃。森では見つかりにくい', null],
  ['mizuzeme', '近接の鬼3体（川の戦場だけ）', '川の水をいっきに流し、浅瀬の敵を押し流してダメージ', null],
];

const GENERAL_ROWS = [
  ['kogun', '遠距離の将が、味方から離れている', '将の攻撃が少し上がる', null],
  ['ikki', '近接の将が、味方から離れている', '将の攻撃が少し上がる', null],
  ['yuumou', 'バランスの将の近くに敵がいる', '将が受けるダメージが減る', null],
  ['senpuku', '将が森の中で、しばらく攻撃せずにいる', '次に戦うとき、将の攻撃が大きく上がる', '森の奥で、じっと息をひそめて…'],
  ['shikaku', '将が敵陣の奥深くまで入りこむ', '将の攻撃が少し上がる', '将がたったひとりで、敵のふところ深くへ…'],
  ['ichibanyari', 'この試合で最初の一撃を、将が入れる', 'しばらく将の攻撃が上がる', 'だれよりも先に、えいっと…'],
  ['jintou', '将が軍のいちばん前にいる', 'まわりの味方の攻撃が上がる', null],
  ['shishi', '将が敵を3体倒す', '将の攻撃が速くなる', '手柄を重ねた将は、もう止まらない…'],
  ['hitonowa', '将の近くに味方が5体以上いる', '将が受けるダメージが減る', null],
  ['niou', 'バランスの将が、岩壁や城壁の近くで動かずにいる', '将が受けるダメージが大きく減る', '岩を背に、一歩も引かず…'],
  ['chinori', '遠距離の将が高台にいる', '将の射程が伸びる', '見晴らしのよい場所に立つ将は、遠くまで…'],
  ['kyuso', '将の体力が3割より少ない', '将の攻撃が大きく上がる', '追いつめられた将は、思わぬ牙をむく…'],
  ['haisui', '将のほかに生きている味方が3体以下', '将が受けるダメージが減る', '仲間が減っても、もうあとには引けない…'],
  ['toka', '将が浅瀬の中にいる', '将は浅瀬でも遅くならない', '水しぶきなど、ものともせず…'],
];

const FBONUS_ROWS = [
  ['tatemusou', 'いちばん前の列にバランスの鬼が3体以上', '前に並んだバランスの鬼が受けるダメージが減る', null],
  ['phalanx', '将・軍師・ヒーラーのだれかの前後左右を、バランスの鬼で囲む', '囲まれた鬼は、遠くからの攻撃をほとんど受けない', '大事なひとりを、四方からがっちり…'],
  ['twoman', 'ヒーラーのほかの、同じ役職の2体が隣り合う', '2体で同じ敵を狙い、攻撃が上がる', null],
  ['yarabusuma', '近接の鬼4体が、横一列に隣り合って並ぶ', 'ぶつかった最初の一撃が大きくなる', '肩をそろえた力自慢、ぶつかる瞬間がいちばんこわい…'],
  ['yumishu', 'うしろの同じ列に、弓の鬼が3体以上', 'その弓の鬼の射程が伸びる', 'うしろに控えた者たちが、そろって遠くを見やると…'],
  ['teppeki', 'ヒーラーのすぐ前にバランスの鬼', 'そのヒーラーの回復が増える', '守られた背中から、いやしの手がよく届く…'],
  ['ittoppa', '近接の鬼3体が、縦一列に並ぶ', 'その近接の鬼の足が速くなる', 'まっすぐ、まっすぐ、縦につらなって…'],
  ['yuugeki', '近接の鬼が1体だけ、横の端に離れている', 'その鬼の足が速くなる', '群れから離れた、一匹おおかみ…'],
];
// 陣形の型（18章）：自分で並べた陣形のときだけ。はじめから見える基本のカード。id は 'type:<型>'
const TYPE_NOTE = '（自分で並べた陣形のときだけ。将・軍師もふくめて数える。そろった型から作戦画面で1つ選ぶ）';
const TYPE_ROWS = [
  ['tekiheki', '動きの優先が「砦守り」か「味方守り」の鬼が4体以上（自動でうしろ＝守りになった鬼も）', '自軍の砦の体力が3割ふえる'],
  ['mouko', '近接の鬼が4体以上', '自軍の鬼みんなの、与えるダメージが少し上がる'],
  ['kongou', 'バランスの鬼が4体以上', '自軍の鬼みんなの、受けるダメージが少し減る'],
  ['jiu', 'ヒーラーが4体以上', '自軍の鬼みんなの、受ける回復が3割ふえる'],
  ['takanome', '弓の鬼が4体以上', '弓の鬼の射程が1m伸びる'],
];
const PRESET_EFFECT = {
  gyorin: '近接の鬼の攻撃が少し上がる', kakuyoku: '遠距離の鬼の射程が少し伸びる', engetsu: '将が受けるダメージが少し減る',
  hoshi: '全員の足が少し速くなる', houen: '全員が受けるダメージが少し減る', gankou: '遠距離の鬼の攻撃が少し上がる',
  chouda: 'バランスの鬼が受けるダメージが少し減る', kouyaku: 'ヒーラーの回復が少し増える',
};
const PRESET_SHAPE = {
  gyorin: '先頭が前へ突き出す三角形。かたまって正面からぶつかる',
  kakuyoku: '中央が下がり、両翼が前へ開くV字。敵を左右から包む',
  engetsu: '前へふくらむ三日月の弧',
  hoshi: '矢じりのように鋭い先端と、うしろに続く細い列',
  houen: 'ぐるりと円く並ぶ。どこから来られても受けられる',
  gankou: '空をわたる雁のように、斜めに連なる列',
  chouda: '前後に長く、ゆるく蛇行する一列',
  kouyaku: '横一線を互い違いにずらした、くびきの形',
};
// 陣形ボーナスのカードの裏（くわしく見たとき）に出す陣形技。id は陣形ボーナスと同じ
const SKILL_TEXT = {
  tatemusou: '前の列のバランスの鬼が前へ押し出し、目の前の敵を吹き飛ばす（少しのダメージと足止め）',
  phalanx: '守られた鬼と、囲むバランスの鬼が4秒間、遠くからの攻撃を受けない。そのあいだは動けない',
  twoman: '組んだ2体の、次の一撃が2倍',
  yarabusuma: 'その列の近接の鬼が前へ駆け出し、最初の一撃が2倍',
  yumishu: 'その弓の鬼が、届く敵にすぐ1発ずつ撃つ（1.5倍）',
  teppeki: 'その薬師のまわりの味方を、大きく回復する',
  ittoppa: 'その近接の鬼が3秒間、足が2倍になり、受けるダメージが減る',
  yuugeki: 'その近接の鬼が、敵の陣の横へすばやく回りこむ',
  'preset:gyorin': '全員が3秒間、足と攻撃が上がる',
  'preset:kakuyoku': '両端の鬼が、敵の横へ寄って包みこむ',
  'preset:engetsu': '陣のまわりの敵を、1秒足止めする',
  'preset:hoshi': '先頭の鬼が、敵の砦へまっすぐ駆ける',
  'preset:houen': '全員が4秒間、受けるダメージが減る',
  'preset:gankou': '弓の鬼の射程が、4秒間伸びる',
  'preset:chouda': '全員が3秒間、足が速くなる',
  'preset:kouyaku': '5秒間、隣どうしの回復が増える',
};
const skillOf = (id) => (Object.hasOwn(FORMATION_SKILL_NAMES, id)
  ? Object.freeze({ name: FORMATION_SKILL_NAMES[id], text: SKILL_TEXT[id] ?? '' }) : null);

const ULT_ROWS = {
  berserker: ['近接の鬼が将・軍師のほかに5体以上（5体以上生きているとき）', 'しばらく全員の攻撃と足が大きく上がる。そのかわり守りが下がる'],
  konoe: ['バランスの鬼が将・軍師のほかに5体以上（5体以上生きているとき）', 'バランスの鬼が将のまわりに集まり、受けるダメージが半分になる'],
  hyappatsu: ['遠距離の鬼が将・軍師のほかに5体以上（5体以上生きているとき）', '一斉射撃で弓兵全員がその場で撃つ（射程1.5倍・煙や森も関係なし・ダメージ2倍）。さらにしばらく攻撃力アップ（すぐに効く）'],
  tenshi: ['ヒーラーが将・軍師のほかに5体以上（5体以上生きているとき）', '最後に倒れた味方1体を、半分の体力でよみがえらせる（将と軍師はよみがえらない）'],
};
const ULT_NOTE = '。1試合に1回、ボタンで使う';

// 吹っ飛ばし技（17章）：ボタンなしで自動で出る。数字は決まり（AUTO_SKILLS）から
const sec = (ticks) => ticks / TICKS_PER_SEC;
const AUTO_ROWS = (() => {
  const { spin, shove, powerShot } = AUTO_SKILLS;
  return [
    ['spin', `近接の鬼のまわり${spin.triggerRadius}mに、見えている敵が${spin.triggerCount}体以上`,
      `くるっと回って「ブンッ！」。まわり${spin.radius}mの敵みんなに少しのダメージ、外へ${spin.knockbackDist}m吹っ飛ばす。${sec(spin.cooldownTicks)}秒に1回、自動で出る`],
    ['shove', `バランスの鬼のすぐ前に敵がいる、または${shove.allyRadius}m以内の味方が攻撃された（正面に敵がいるときだけ）`,
      `盾を構えて前へ踏みこみ「ドンッ！」。正面の敵を${shove.knockbackDist}m押し返す。${sec(shove.cooldownTicks)}秒に1回、自動で出る`],
    ['powerShot', '弓の鬼の射程の中に、ねらえる敵がいる',
      `引きしぼって光る太い矢で「ドーン！」。大きなダメージで、その敵を敵の砦のほうへ${powerShot.knockbackDist}m押し戻す。${sec(powerShot.cooldownTicks)}秒に1回、自動で出る`],
  ];
})();

function buildCatalog() {
  const out = [];
  const push = (kind, id, name, condition, text, hint) => out.push(Object.freeze({
    kind, id, name, text, condition, hint: hint ?? '', basic: !hint, ...(kind === 'formationBonus' ? { skill: skillOf(id) } : {}),
  }));
  for (const [id, c, t, h] of SCHEME_ROWS) push('scheme', id, SCHEMES[id].name, c, t, h);
  for (const [id, c, t, h] of GENERAL_ROWS) push('generalBonus', id, BONUSES[id].name, c, t, h);
  for (const [id, c, t, h] of FBONUS_ROWS) push('formationBonus', id, FORMATION_BONUS_NAMES[id], c, t, h);
  for (const p of Object.values(FORMATION_PRESETS)) {
    push('formationBonus', `preset:${p.id}`, `型どおりの${p.name}`, `「${p.name}」の型のまま並べる（戦闘中は6体以上生きているあいだ）`, PRESET_EFFECT[p.id], null);
  }
  for (const [id, c, t] of TYPE_ROWS) push('formationBonus', `type:${id}`, FORMATION_TYPE_NAMES[id], c + TYPE_NOTE, t, null);
  for (const u of Object.values(ULTIMATES)) push('ultimate', u.id, u.name, ULT_ROWS[u.id][0] + ULT_NOTE, ULT_ROWS[u.id][1], null);
  for (const p of Object.values(FORMATION_PRESETS)) {
    push('formation', p.id, p.name, '作戦画面の型のボタンで、すぐに並べられる', `${PRESET_SHAPE[p.id]}。型どおりに並べると小さなボーナス（${PRESET_EFFECT[p.id]}）`, null);
  }
  for (const [id, c, t] of AUTO_ROWS) push('autoSkill', id, AUTO_SKILL_NAMES[id], c, t, null);
  return Object.freeze(out);
}

export const CARD_CATALOG = buildCatalog();
const key = (kind, id) => `${kind}:${id}`;
const BY_KEY = new Map(CARD_CATALOG.map((c) => [key(c.kind, c.id), c]));
export const cardOf = (kind, id) => BY_KEY.get(key(kind, id)) ?? null;
export const cardsOfKind = (kind) => CARD_CATALOG.filter((c) => c.kind === kind);

// ---- 保存 ----
const STORE_KEY = 'oni-gassen.discovered';
let storage; // undefined = まだ決めていない
let found = null; // 見つけたカードの鍵（Set）

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function ensure() {
  if (storage === undefined) storage = defaultStorage();
  if (found === null) loadDiscovered();
  return found;
}

// 保存先を差しかえて読みなおす（テスト・開発用。null なら保存しない）
export function useDiscoveryStorage(s) {
  storage = s ?? null;
  found = null;
  loadDiscovered();
}

// 保存された記録を読む。壊れていたり読めなければ、空（基本のカードだけ）から
export function loadDiscovered() {
  if (storage === undefined) storage = defaultStorage();
  const next = new Set();
  try {
    const raw = storage?.getItem(STORE_KEY);
    const v = raw ? JSON.parse(raw) : [];
    if (Array.isArray(v)) for (const k of v) if (typeof k === 'string' && BY_KEY.has(k)) next.add(k);
  } catch {
    // 読めなくても遊べる
  }
  // 保存できない環境では、この起動のあいだに見つけたものを残す
  if (found) for (const k of found) next.add(k);
  found = next;
  return new Set(found);
}

// 保存するときは、保存先にある記録とあわせる（別のタブで見つけたものを消さない）
export function saveDiscovered() {
  ensure();
  try {
    const raw = storage?.getItem(STORE_KEY);
    const v = raw ? JSON.parse(raw) : [];
    if (Array.isArray(v)) for (const k of v) if (typeof k === 'string' && BY_KEY.has(k)) found.add(k);
  } catch {
    // 読めなければ、いまの記録だけ書く
  }
  try {
    storage?.setItem(STORE_KEY, JSON.stringify([...found]));
  } catch {
    // 保存できなくても、その場では覚えている
  }
}

// 開発・撮影用：見つけた記録を消す（あわせずに書きなおす）
export function forgetDiscovered() {
  ensure();
  found.clear();
  try { storage?.setItem(STORE_KEY, '[]'); } catch { /* 保存できなくてもよい */ }
}

export function isKnown(kind, id) {
  const c = cardOf(kind, id);
  if (!c) return false;
  return c.basic || ensure().has(key(kind, id));
}

// 新しく見つけたら true
export function discover(kind, id) {
  const c = cardOf(kind, id);
  if (!c || isKnown(kind, id)) return false;
  found.add(key(kind, id));
  saveDiscovered();
  return true;
}

export const unlockedSchemes = () => Object.keys(SCHEMES).filter((id) => isKnown('scheme', id));

export function knownCount(kind = null) {
  const list = kind ? cardsOfKind(kind) : CARD_CATALOG;
  return { known: list.filter((c) => isKnown(c.kind, c.id)).length, total: list.length };
}

// 作戦画面の計略カード：{ id, card, known, usable }。見つけていない計略は選べない
export function strategySchemeCards(army, mapId) {
  const avail = new Set(availableSchemes(army, mapId));
  return Object.keys(SCHEMES).map((id) => {
    const known = isKnown('scheme', id);
    const inArmy = army.schemes.some((s) => s.id === id);
    return { id, card: cardOf('scheme', id), known, usable: known && army.strategist !== null && (avail.has(id) || inArmy) };
  });
}

// 見つけていない計略を軍から外す（前の記録の軍・挑戦状を作りなおすときの軍など）。{ army, removed: 計略の名前[] }
export function withoutLockedSchemes(army) {
  let out = army;
  const removed = [];
  for (const s of army?.schemes ?? []) {
    if (isKnown('scheme', s.id)) continue;
    out = removeScheme(out, s.id);
    removed.push(cardOf('scheme', s.id)?.name ?? String(s.id));
  }
  return { army: out, removed };
}
// 挑戦状を作るとき：見つけていない計略を軍から外し、指示の計略の番号もつけなおす（外した計略の指示は捨てる）
export function challengeArmyForSending(army, orders = []) {
  const { army: kept, removed } = withoutLockedSchemes(army);
  if (removed.length === 0) return { army, orders, removed };
  const newIndex = new Map();
  army.schemes.forEach((s, i) => {
    const j = kept.schemes.findIndex((k) => k.id === s.id);
    if (j >= 0) newIndex.set(i, j);
  });
  const out = [];
  for (const o of orders) {
    if (o.kind !== 'scheme') out.push(o);
    else if (newIndex.has(o.scheme)) out.push({ ...o, scheme: newIndex.get(o.scheme) });
  }
  return { army: kept, orders: out, removed };
}
export const lockedNotice = (removed) => `まだ見つけていない計略（${removed.join('・')}）を外しました`;

// team の陣形ボーナスで、いま効果が出ているもの（自軍の鬼の効果の source 'fb:<id>' から）
export function activeFormationBonusIds(battle, team) {
  const ids = new Set();
  for (const u of battle.units ?? []) {
    if (u.team !== team || !u.alive) continue;
    for (const e of u.effects ?? []) {
      if (typeof e.source === 'string' && e.source.startsWith('fb:') && e.untilTick >= battle.tick) ids.add(e.source.slice(3));
    }
  }
  return [...ids];
}

// 1刻みの出来事と状態から、新しく見つけたカード（見つけた順）。見つけたものは覚える
//   自軍の将ボーナスの初発動・自軍の陣形ボーナスの初成立・敵の計略（名前だけの出来事も）・自軍の必殺技
export function discoveriesFromTick({ events = [], battle, myTeam, formationBonusesActive } = {}) {
  const out = [];
  const take = (kind, id) => { if (discover(kind, id)) out.push(cardOf(kind, id)); };
  const general = battle?.units?.find((u) => u.team === myTeam && u.isGeneral && u.alive);
  for (const id of general?.bonuses ?? []) take('generalBonus', id);
  const fbs = formationBonusesActive ?? (battle ? activeFormationBonusIds(battle, myTeam) : []);
  for (const id of fbs) take('formationBonus', id);
  for (const e of events) {
    if ((e.type === 'scheme-cast' || e.type === 'scheme') && e.team !== myTeam) take('scheme', e.id);
    if (e.type === 'ultimate' && e.team === myTeam) take('ultimate', e.id);
  }
  return out;
}

// ステージのほうび：どの敵も使わない隠れた計略は、ステージを初めてクリアしたときにもらえる
export const STAGE_REWARDS = Object.freeze({ s1: 'dokuen', s2: 'hazeru', s3: 'bakudan', s4: 'dokuana', s5: 'mahi' });
export const isStageReward = (stage, card) => !!stage && card?.kind === 'scheme' && STAGE_REWARDS[stage.id] === card.id;

// ステージをクリアしたら、そのステージの敵の計略と、ほうびの計略を覚える（新しく覚えたものだけ返す）
export function discoveriesFromStageClear(stage) {
  const out = [];
  const ids = (stage?.enemy?.schemes ?? []).map((s) => s.id);
  if (stage && Object.hasOwn(STAGE_REWARDS, stage.id)) ids.push(STAGE_REWARDS[stage.id]);
  for (const id of ids) if (discover('scheme', id)) out.push(cardOf('scheme', id));
  return out;
}

// 作戦画面：いまの軍（軍師を除く鬼）が、まだ見つけていない計略の必要な鬼をそろえていたら見つける。
// 戦場は問わない（川の計略も、鬼がそろえば見つかる）。軍師は要らない。新しく見つけたカードを返す
export function discoveriesFromArmy(army) {
  const out = [];
  for (const id of availableSchemes(army)) if (discover('scheme', id)) out.push(cardOf('scheme', id));
  return out;
}

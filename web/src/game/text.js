// エラーコードや名前の日本語表示。名前はシミュレーションの表から引く。
import { SCHEMES } from '../../../src/sim/schemes.js';
import { BONUSES } from '../../../src/sim/bonuses.js';
import { ULTIMATES } from '../../../src/sim/ultimates.js';
import { FORMATION_PRESETS } from '../../../src/sim/formations.js';
import { FORMATION_BONUS_NAMES } from '../../../src/sim/formationBonuses.js';
import { FORMATION_TYPE_RULES as FTR } from '../../../src/sim/constants.js';

const ERRORS = {
  'not-an-army': '軍の形になっていません',
  'slots-not-10': '鬼はちょうど10体にしてください',
  'unknown-role': '知らない役職の鬼がいます',
  'bad-formation': '陣形の位置が範囲外か、鬼どうしが近すぎます',
  'bad-formation-name': '陣形の名前は1〜12文字にしてください',
  'bad-general': '将を1体選んでください',
  'bad-strategist': '軍師の選びかたが正しくありません',
  'general-is-healer': 'ヒーラーは将にできません',
  'general-is-strategist': '将と軍師は別の鬼にしてください',
  'scheme-requirement': '計略に必要な鬼がそろっていません',
  'slot-repeated-in-scheme': '同じ鬼が1つの計略に重なっています',
  'slot-in-two-schemes': '同じ鬼を2つの計略に使うことはできません',
  'strategist-in-scheme': '軍師は計略の鬼に入れられません',
  'schemes-without-strategist': '計略を使うには軍師が必要です',
  'bad-potions': '薬の割り当てが正しくありません',
  'bad-stances': '動きの優先の設定が正しくありません',
  'bad-formation-type': '陣形の型が、いまの並べかたでは使えません',
  'scheme-no-place': '計略を仕掛ける場所が決まっていません',
  'scheme-bad-place': '計略を仕掛ける場所が戦場の外です',
  'too-many-poison': '毒は1体までです',
  'too-many-bomb': '火薬は1体までです',
  'duplicate-scheme': '同じ計略は2つ入れられません',
};

export const ARMY_ERROR_CODES = Object.freeze(Object.keys(ERRORS));

export function armyErrorText(code) {
  return Object.hasOwn(ERRORS, code) ? ERRORS[code] : '軍の編成に問題があります';
}

const ROLE_NAMES = { melee: '近接', balance: 'バランス', ranged: '遠距離', healer: 'ヒーラー' };
const POTION_NAMES = { heal: '回復薬', poison: '毒', bomb: '火薬' };

const lookup = (table, key) => (Object.hasOwn(table, key) ? table[key] : String(key));

// 役職の字（駒・結果・福引の駒の丸に入れる1文字）
export const ROLE_GLYPH = Object.freeze({ melee: '近', balance: '盾', ranged: '弓', healer: '薬' });
export const roleName = (r) => lookup(ROLE_NAMES, r);
export const potionName = (p) => lookup(POTION_NAMES, p);
// 計略の必要な鬼の鍵（役職・薬・any）の名前。short は計略ボタンの小さな字用
const APOTHECARY_NAMES = { heal: '回復の薬師', poison: '毒の薬師', bomb: '火薬の薬師' };
export function reqKeyName(key, { short = false } = {}) {
  if (key === 'any') return short ? 'だれでも' : 'どの鬼でも';
  if (Object.hasOwn(POTION_NAMES, key)) return short ? potionName(key) : APOTHECARY_NAMES[key];
  return roleName(key);
}
export const schemeName = (id) => (Object.hasOwn(SCHEMES, id) ? SCHEMES[id].name : String(id));
export const bonusName = (id) => (Object.hasOwn(BONUSES, id) ? BONUSES[id].name : String(id));
export const formationBonusName = (id) => lookup(FORMATION_BONUS_NAMES, id);
export const formationName = (id) => (Object.hasOwn(FORMATION_PRESETS, id) ? FORMATION_PRESETS[id].name : String(id));
export const ultimateName = (role) => (Object.hasOwn(ULTIMATES, role) ? ULTIMATES[role].name : String(role));

// 動きの優先（作戦画面のシート）と、号令のボタン（戦闘画面）
const STANCE_NAMES = { auto: '自動', attack: '敵兵優先', siege: '砦優先', guardFort: '砦守り優先', guardAlly: '味方守り優先' };
const STANCE_SHORT = { auto: '自動', attack: '敵兵', siege: '砦攻め', guardFort: '砦守り', guardAlly: '味方守り' };
const STANCE_NOTES = {
  auto: '陣形の前のほうは敵兵優先、後ろのほうは味方守り優先',
  attack: '近くの敵を倒しにいく。見えなければ前へ',
  siege: '近くに来た敵だけ相手にして、まっすぐ敵の砦を叩く',
  guardFort: '自軍の砦のまわりから離れず、近づいた敵を叩く',
  guardAlly: '将や、攻撃されている味方のそばで守る。ヒーラーは傷ついた味方についていく',
};
const RALLY_LABELS = { attack: 'かかれ！', siege: '砦へ！', guardFort: '砦を守れ', guardAlly: '味方を守れ' };
export const stanceName = (s) => lookup(STANCE_NAMES, s);
export const stanceShortName = (s) => lookup(STANCE_SHORT, s);
export const stanceNote = (s) => lookup(STANCE_NOTES, s);
export const rallyLabel = (s) => lookup(RALLY_LABELS, s);

// 計略を仕掛ける場所の、計略ごとの意味（作戦画面の地図のシート）。ないものは null
const PLACE_NOTES = {
  kishuu: '置いた側の端（右か左か）を回りこんで、敵の砦のうしろへ出ます',
  fukuhei: 'ここに隠れて待ち伏せします。森の中だと見つかりにくい',
  toki: 'ここで大きな声をあげます（効きめは全軍に）',
  kagemusha: 'ここに、にせものの将旗を立てます',
  sakamogi: 'ここに横向きの柵を立てて、道をふさぎます',
  hazeru: 'ここに横向きの柵を立てて、道をふさぎます',
  mizuzeme: '川の水を流します（効きめは浅瀬の中の敵に）',
  rakuseki: '岩を落とします。木の橋の上なら、橋もこわせます',
  kakei: 'ここを燃やします。木の橋の上なら、橋も焼けます',
};
export const schemePlaceNote = (id) => (Object.hasOwn(PLACE_NOTES, id) ? PLACE_NOTES[id] : null);

// 戦闘中の指示が受け付けられなかった理由
const ORDER_STATUS = {
  cooldown: 'まだ移動の指示を出せません',
  used: 'この計略はもう使いました',
  'no-strategist': '軍師が倒れたので計略を使えません',
  'unit-lost': '計略を使う鬼が倒れています',
  'wrong-map': 'この戦場では使えません',
  'not-enough-alive': '必殺技に必要な鬼が足りません',
  'ultimate-used': '必殺技はもう使いました',
  'not-eligible': 'この軍には必殺技がありません',
  'no-target': '必殺技を使える相手がいません',
  'rally-cooldown': 'まだ号令をかけられません',
  'not-active': '陣形がくずれていて使えません',
  'skill-used': 'この陣形技はもう使いました',
};
export const orderStatusText = (s) => (Object.hasOwn(ORDER_STATUS, s) ? ORDER_STATUS[s] : '指示を受け付けられませんでした');

// 試合の決まり手（battle.result.reason）。outcome は自分から見た 'win' | 'lose' | 'draw'
const RESULT_REASONS = {
  general: ['敵の将を討ちとった！', '将が討たれた……'],
  fort: ['敵の砦を落とした！', '砦を落とされた……'],
  annihilation: ['敵を全滅させた！', '全滅してしまった……'],
  timeout: ['時間切れ。残りの体力で上回った', '時間切れ。残りの体力で負けた'],
};
export function resultReasonText(reason, outcome) {
  if (reason === 'mutual') return '両軍が同時にくずれた';
  if (outcome === 'draw') return reason === 'timeout' ? '時間切れ。残りの体力が同じだった' : '';
  return Object.hasOwn(RESULT_REASONS, reason) ? RESULT_REASONS[reason][outcome === 'win' ? 0 : 1] : '';
}

// 陣形の型（18章）の短い効果（作戦画面のカード）
// 数字は constants.js の FORMATION_TYPE_RULES から（バランス調整で変わっても合うように）
const pctOf = (mul) => Math.round(Math.abs(mul - 1) * 100);
const FORMATION_TYPE_SHORT = {
  kenjou: { effect: `砦の体力+${pctOf(FTR.kenjou.fortHpMul)}%` },
  mouko: { effect: `与えるダメージ+${pctOf(FTR.mouko.atkMul)}%` },
  kongou: { effect: `受けるダメージ−${pctOf(FTR.kongou.takenMul)}%` },
  jiu: { effect: `回復+${pctOf(FTR.jiu.healMul)}%` },
  takanome: { effect: `弓の射程+${FTR.takanome.rangeAdd}m` },
};
export const formationTypeShort = (id) => FORMATION_TYPE_SHORT[id] ?? { effect: '' };

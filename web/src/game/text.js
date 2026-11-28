// エラーコードや名前の日本語表示。名前はシミュレーションの表から引く。
import { SCHEMES } from '../../../src/sim/schemes.js';
import { BONUSES } from '../../../src/sim/bonuses.js';
import { ULTIMATES } from '../../../src/sim/ultimates.js';
import { FORMATION_PRESETS } from '../../../src/sim/formations.js';
import { FORMATION_BONUS_NAMES } from '../../../src/sim/formationBonuses.js';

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

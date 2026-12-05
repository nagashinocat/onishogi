// 果たし状（友だちへの作戦リンクを受けとったときの手紙）の文面と、開く手順。DOM は使わない。
//   letterColumns({ mapName }) … 手紙の本文の行（右から読む順。縦書きの1行＝1つの段落）
//   sealChar(name)             … 差出人の判に入れる1文字
//   letterStep(step, action)   … 'arrived'（届いた・たたんだまま）→ 'opening'（開いている途中）→ 'open'（開いた）
// 名前は本文に入れず、手紙の最後の差出人の欄にだけ（textContent で）出す。
import { displayName } from './share.js';

export const HATASHIJO = '果たし状';

export function letterColumns({ mapName }) {
  return [
    HATASHIJO,
    '一筆啓上。',
    `合戦の場は「${mapName}」なり。`,
    'そなたの軍との勝負を申しこむ。',
    'わが軍の陣形と将は、勝負がつくまで明かさぬ。',
    'いざ尋常に勝負されたし。',
  ];
}

export function sealChar(name) {
  return [...displayName(name)][0];
}

export const LETTER_STEPS = ['arrived', 'opening', 'open'];

// action：'tap'（開く・手紙をタップ）/ 'done'（開く動きが終わった）。reducedMotion なら開く動きをとばす
export function letterStep(step, action, { reducedMotion = false } = {}) {
  if (!LETTER_STEPS.includes(step)) return 'arrived';
  if (step === 'arrived' && action === 'tap') return reducedMotion ? 'open' : 'opening';
  if (step === 'opening' && action === 'done') return 'open';
  return step;
}

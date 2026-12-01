// 福引の画面（screens/fukubiki.js）の流れ。DOM なしの小さな状態機械（introFlow.js のならい）と、画面に出す字の計算。
// 流れ：idle →（回す・小判あり）spinning →（時間）reveal →（とじる）idle。かけらで交換は idle → reveal
// - spinning・reveal のあいだの「回す」は無視（連打しても1回ずつ）
// - 小判が足りない「回す」は idle のまま notice: 'koban'
// - 'pull'（引く）の action は回しはじめに1度だけ。画面はそこで pull して、すぐ保存する（途中で離れても結果は残る）
import { PULL_COST, PITY_AFTER, SHARDS_PER_EXCHANGE, RARITY_WEIGHTS } from './fukubiki.js';

export const IDLE = Object.freeze({ phase: 'idle' });
const SPINNING = Object.freeze({ phase: 'spinning' });
const REVEAL = Object.freeze({ phase: 'reveal' });

// ガラガラが回る長さ（ms）。玉が出て受け皿に落ちるまではこのあと
export const SPIN_MS = 1400;

// state にできごと ev が来たら { state, action, notice? } を返す。
// ev：{ type: 'spin', koban } | { type: 'exchange' }（かけらで交換した）| { type: 'time' }（回り終わって玉が出た）| { type: 'fail' }（引けなかった）| { type: 'close' }
// action：'pull' | null
export function fukubikiStep(state, ev) {
  const stay = { state, action: null };
  const type = ev?.type;
  switch (state?.phase) {
    case 'idle':
      if (type === 'exchange') return { state: REVEAL, action: null }; // かけらで交換：回さずにすぐ当たりを見せる
      if (type !== 'spin') return stay;
      if (!(Number.isFinite(ev.koban) && ev.koban >= PULL_COST)) return { state, action: null, notice: 'koban' };
      return { state: SPINNING, action: 'pull' };
    case 'spinning':
      if (type === 'time') return { state: REVEAL, action: null };
      if (type === 'fail') return { state: IDLE, action: null, notice: 'koban' };
      return stay;
    case 'reveal':
      if (type === 'close') return { state: IDLE, action: null };
      return stay;
    default:
      return stay;
  }
}

// 天井のめやす：あと何回のうちに赤以上がかならず出るか（白・青が PITY_AFTER 回続いたら、次はかならず赤以上）
export function pityLeft(st) {
  const p = Number.isFinite(st?.pity) ? st.pity : 0;
  return Math.max(1, PITY_AFTER - p + 1);
}

export function pityText(st) {
  const n = pityLeft(st);
  return n === 1 ? 'つぎは赤以上がかならず出るよ！' : `あと${n}回までに赤以上がかならず出るよ`;
}

export const shardText = (st) => `${st?.shards ?? 0}/${SHARDS_PER_EXCHANGE}`;

// 開発・撮影用：玉の色を決める乱数（1回目だけ決めた値、あとは Math.random）。小判は本物どおり減り、結果も保存される。
// 天井のときは赤か金しか出ないので、白・青を頼んでも赤になる
export function forcedRng(ball, st) {
  const pity = (st?.pity ?? 0) >= PITY_AFTER;
  const w = RARITY_WEIGHTS;
  const mid = {
    white: w.white / 2,
    blue: w.white + w.blue / 2,
    red: w.white + w.blue + w.red / 2,
    gold: w.white + w.blue + w.red + w.gold / 2,
  };
  const first = pity ? (ball === 'gold' ? 0.9 : 0.1) : (mid[ball] ?? mid.white) / 100;
  let used = false;
  return () => {
    if (used) return Math.random();
    used = true;
    return first;
  };
}

// 福引（ガラガラ）と小判の決まり。DOM なし。乱数は見た目の乱数なので rng を引数で受け取る。
import { PRIZES, prizeOf } from './wardrobe.js';

export const PULL_COST = 30;
export const FIRST_GIFT = 60;
// 玉の出やすさ（％）。並びは白→青→赤→金
export const RARITY_WEIGHTS = Object.freeze({ white: 62, blue: 27, red: 9, gold: 2 });
export const PITY_AFTER = 10;
export const SHARDS_PER_EXCHANGE = 10;
const ORDER = ['white', 'blue', 'red', 'gold'];

function rollBall(rng, pity) {
  if (pity) return rng() < 0.8 ? 'red' : 'gold';
  const r = rng() * 100;
  let acc = 0;
  for (const k of ORDER) {
    acc += RARITY_WEIGHTS[k];
    if (r < acc) return k;
  }
  return 'gold';
}

export function pull(st, rng = Math.random) {
  if (st.koban < PULL_COST) return { st, error: 'koban' };
  const pity = st.pity >= PITY_AFTER;
  const ball = rollBall(rng, pity);
  const pool = PRIZES.filter((p) => p.rarity === ball);
  const prize = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
  const duplicate = st.owned.includes(prize.id);
  const next = {
    ...st,
    koban: st.koban - PULL_COST,
    owned: duplicate ? st.owned : [...st.owned, prize.id],
    shards: st.shards + (duplicate ? 1 : 0),
    pity: ball === 'white' || ball === 'blue' ? st.pity + 1 : 0,
  };
  return { st: next, ball, prize, duplicate, pity };
}

export function exchange(st, prizeId) {
  if (!prizeOf(prizeId) || st.owned.includes(prizeId) || st.shards < SHARDS_PER_EXCHANGE) return null;
  return { ...st, shards: st.shards - SHARDS_PER_EXCHANGE, owned: [...st.owned, prizeId] };
}

// 勝ち負けでもらえる小判。outcome は 'win' なら勝ち、それ以外は負け・引き分け
export function kobanFor({ mode, outcome, firstClear = false, tookGeneral = false } = {}) {
  if (outcome !== 'win') return 5;
  if (mode === 'stage') return 20 + (firstClear ? 40 : 0) + (tookGeneral ? 10 : 0);
  return 20;
}

// はじめての福引のおまけ（1度だけ）
export function claimGift(st) {
  if (st.gift) return { st, amount: 0 };
  return { st: { ...st, gift: true, koban: st.koban + FIRST_GIFT }, amount: FIRST_GIFT };
}

// 結果画面で小判を足す決まり。DOM なし。
// params.kobanGiven がなければ、この結果ぶんを1度だけ足して印をつける（同じ params でもう一度開いても二重に足さない）。
// 「もう一度」で作る params には印を持ちこまない（battle.js / result.js で外す）ので、次の試合ではまた足す。
import { isCleared, markCleared } from './clears.js';
import { loadWardrobe, saveWardrobe } from './wardrobe.js';
import { kobanFor } from './fukubiki.js';
import { tookGeneral } from './heroes.js';

// 次の画面に引き継ぐ params から、小判の印を外す
export function withoutKobanMark(params) {
  const { kobanGiven: _k, ...rest } = params;
  return rest;
}

// 初クリアは markCleared の前に isCleared で見る。戻り値はこの結果の小判
export function grantKoban(params, outcome, { wardrobeStorage, clearsStorage } = {}) {
  if (params.kobanGiven != null) return params.kobanGiven;
  const { stage = null, challenge = null, battle = null, myTeam = 'red' } = params;
  const firstClear = !!stage && outcome === 'win' && !isCleared(stage.id, clearsStorage);
  const mode = stage ? 'stage' : challenge ? 'challenge' : 'sender';
  const amount = kobanFor({ mode, outcome, firstClear, tookGeneral: outcome === 'win' && tookGeneral(battle, myTeam) });
  try {
    const st = loadWardrobe(wardrobeStorage);
    saveWardrobe({ ...st, koban: st.koban + amount }, wardrobeStorage);
  } catch (e) { console.error(e); }
  if (stage && outcome === 'win') markCleared(stage.id, clearsStorage);
  params.kobanGiven = amount;
  return amount;
}

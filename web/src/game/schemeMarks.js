// 戦闘画面の地面に出す、自軍の計略の置き場所（作戦画面で決めた場所）。
// 読むのは自軍（myTeam）の battle.schemePlaces・armies.schemes・schemeUsed だけ。
// 相手の置き場所は見せてはいけない（src/sim/visibility.js の冒頭）ので、ここでは決して読まない。
import { SCHEMES } from '../../../src/sim/schemes.js';

// [{ index, id, x, y, used }]（x, y はシミュレーションの座標）。この戦場で使えない計略は出さない
export function ownSchemeMarks(battle, myTeam) {
  const entries = battle?.armies?.[myTeam]?.schemes ?? [];
  const places = battle?.schemePlaces?.[myTeam] ?? [];
  const used = battle?.schemeUsed?.[myTeam] ?? [];
  const mapId = battle?.map?.id;
  const out = [];
  entries.forEach((e, i) => {
    const p = places[i];
    const def = SCHEMES[e?.id];
    if (!p || !def || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (def.maps && !def.maps.includes(mapId)) return;
    out.push({ index: i, id: e.id, x: p.x, y: p.y, used: !!used[i] });
  });
  return out;
}

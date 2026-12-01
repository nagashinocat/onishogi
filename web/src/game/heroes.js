// 結果画面で「だれが何をしたか」を名前で言うための決まり。DOM なし。
// battle.events は試合ぜんぶの出来事（battleLoop は slice で読むだけで捨てない）なので、そのまま数える。
import { nameOf } from './wardrobe.js';

const other = (team) => (team === 'red' ? 'blue' : 'red');

// 相手の将を、自軍の鬼が討ち取ったか（from: null の計略などは入れない）
export function generalKiller(battle, myTeam) {
  const units = battle?.units ?? [];
  const foe = units.find((u) => u.team === other(myTeam) && u.isGeneral);
  if (!foe) return null;
  const ev = (battle.events ?? []).find((e) => e.type === 'kill' && e.to === foe.id && e.from != null);
  if (!ev) return null;
  return units.find((u) => u.id === ev.from && u.team === myTeam) ?? null;
}

export const tookGeneral = (battle, myTeam) => !!generalKiller(battle, myTeam);

// 最大3行。名前が1つもないときは空（いまの結果画面のまま）
export function heroLines(battle, myTeam, st) {
  const names = st?.names ?? [];
  if (!battle || !names.some((n) => typeof n === 'string' && n)) return [];
  const mine = (battle.units ?? []).filter((u) => u.team === myTeam);
  const nm = (u) => nameOf(st, u.slot, u.role);
  const lines = [];
  const killer = generalKiller(battle, myTeam);
  if (killer) lines.push(`${nm(killer)}が将を討ち取った！`);
  // u.kills は成長の上限（GROWTH.maxKills）で止まるので、出来事から数える
  const kills = new Map();
  for (const e of battle.events ?? []) if (e.type === 'kill' && e.from != null) kills.set(e.from, (kills.get(e.from) ?? 0) + 1);
  let top = null, topN = 0;
  for (const u of mine) {
    const n = kills.get(u.id) ?? 0;
    if (n >= 2 && n > topN) { top = u; topN = n; }
  }
  if (top) lines.push(`${nm(top)}が${topN}体たおした！`);
  const gen = mine.find((u) => u.isGeneral);
  if (gen?.alive && battle.result?.winner === myTeam) lines.push(`将の${nm(gen)}が生きのこった！`);
  return lines.slice(0, 3);
}

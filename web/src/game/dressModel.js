// 着せかえの画面の純粋な決まり（DOM なし）。景品の数え方・名札の絵柄・名前入力の整え方。
import { PRIZES, SLOTS, NAME_MAX, prizeOf } from './wardrobe.js';

// その置き場の景品と、持っているかどうか
export function prizesOfPart(st, part) {
  return PRIZES.filter((p) => p.slot === part).map((p) => ({ prize: p, owned: st.owned.includes(p.id) }));
}

// タブに出す「持っている数 / 全部の数」
export function partCounts(st) {
  return SLOTS.map((part) => {
    const all = PRIZES.filter((p) => p.slot === part);
    return { part, owned: all.filter((p) => st.owned.includes(p.id)).length, total: all.length };
  });
}

// 図鑑「着せかえ」タブの「集めた N / 33」（景品の一覧にある id だけ数える）
export function collectedCount(st) {
  return { owned: PRIZES.filter((p) => st.owned.includes(p.id)).length, total: PRIZES.length };
}

// 小窓の名札の絵柄。木の名札（景品なし）は null
export function tagStyleOf(looks) {
  return prizeOf(looks?.tag)?.look?.style ?? null;
}

// 入力中の文字を整える（制御文字を消し、6文字まで・絵文字1つ＝1文字）。空白の trim は確定のとき（cleanName）にするので、
// 入力の途中の「ごん 太」のスペースは消えない。caret は UTF-16 の位置
const loose = (s) => Array.from(String(s ?? '').replace(/[\p{Cc}\u2028\u2029]/gu, '')).slice(0, NAME_MAX).join('');
export function typeName(raw, caret) {
  const value = loose(raw);
  const at = Math.min(caret ?? raw.length, raw.length);
  if (value === raw) return { value, caret: at };
  return { value, caret: Math.min(loose(raw.slice(0, at)).length, value.length) };
}

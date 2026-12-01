// 景品の玉の小さな丸（着せかえの画面・福引・図鑑で同じ作り）と、玉の色の名前・等級。
//   prizeBall(prize, owned = true)  … 景品の色の丸（持っていないときは「？」の丸）
//   rarityBall(rarity)              … 玉の色（白・青・赤・金）の丸。景品表・当たりの見出し・図鑑の見出し
import './dressSheet.css';
import { el } from './dom.js';

export const RARITY_NAME = Object.freeze({ white: '白', blue: '青', red: '赤', gold: '金' });
export const RARITY_RANK = Object.freeze({ white: '三等', blue: '二等', red: '一等', gold: '特賞' }); // 福引の景品表と同じ
export const UNOWNED_NAME = '？'; // 持っていない景品の名前

export const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

// 景品の色の丸（.ds-ball）。持っていなければ「？」だけ。--ball は景品の色（髪・頭の飾りは color、提灯は paper）
export function prizeBall(prize, owned = true) {
  const ball = el('span', 'ds-ball');
  if (!owned) {
    ball.append(el('span', 'ds-q', '？'));
    return ball;
  }
  const c = prize.look.color ?? prize.look.paper;
  if (c !== undefined) ball.style.setProperty('--ball', hex(c));
  if (prize.look.gold) ball.classList.add('gold');
  return ball;
}

// 玉の色の丸（.fk-chip-ball）
export function rarityBall(rarity) {
  return el('span', `fk-chip-ball ball-${rarity}`);
}

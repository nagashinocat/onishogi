// カードの見た目（作戦画面・図鑑・戦闘の「新発見！」・結果の画面で使う）。
//   cardEl(card, { known, size, onClick }) … 表なら絵・名前、裏なら「？？？」とヒント
//   openCardDetail(container, card, known) … 下から出るシートで、効果と条件（裏ならヒント）
//   createDiscoveryPop(container) … 「新発見！」とカードがくるっと表になる演出。push(cards) で順に出す
import './cards.css';
import { el } from './dom.js';
import { openSheet } from './sheet.js';
import { cardArtSvg, cardBackSvg, KIND_COLORS } from './cardArt.js';
import { KIND_NAMES } from '../game/discovery.js';

function face(card, known) {
  const f = el('div', 'cd-face');
  const art = el('div', 'cd-art');
  art.innerHTML = known ? cardArtSvg(card) : cardBackSvg(card.kind);
  f.append(art, el('div', 'cd-name', known ? card.name : '？？？'));
  return f;
}

export function cardEl(card, { known = true, size = 'm', onClick = null, tag = 'div', extra = null } = {}) {
  const c = KIND_COLORS[card.kind];
  const node = el(tag, `cd-card cd-${size} cd-kind-${card.kind}${known ? '' : ' cd-back'}`);
  node.style.setProperty('--frame', c.frame);
  node.style.setProperty('--deep', c.deep);
  node.style.setProperty('--bg', c.bg);
  if (tag === 'button') node.type = 'button';
  node.dataset.card = `${card.kind}:${card.id}`;
  node.append(face(card, known));
  if (!known && size !== 's') node.append(el('div', 'cd-hint', card.hint));
  if (extra) node.append(extra);
  if (onClick) node.addEventListener('click', onClick);
  return node;
}

export function openCardDetail(container, card, known) {
  return openSheet(container, known ? card.name : '？？？', (sheet, close) => {
    sheet.classList.add('cd-sheet');
    const row = el('div', 'cd-detail');
    row.append(cardEl(card, { known, size: 'l' }));
    const body = el('div', 'cd-detail-body');
    body.append(el('div', `cd-kind-label cd-kind-${card.kind}`, KIND_NAMES[card.kind]));
    if (known) {
      body.append(el('div', 'cd-label', '効果'), el('div', 'cd-text', card.text));
      body.append(el('div', 'cd-label', '条件'), el('div', 'cd-text', card.condition));
    } else {
      body.append(el('div', 'cd-label', 'ヒント'), el('div', 'cd-text cd-hint-text', card.hint));
      body.append(el('div', 'cd-note', card.kind === 'scheme'
        ? '敵が使うのを見るか、この計略を使う敵のステージをクリアすると、使えるようになります'
        : '条件を満たすと、まだ見つけていなくても効果は出ます。自軍で初めて起きたときに表になります'));
    }
    row.append(body);
    const closeBtn = el('button', 'menu-btn', '閉じる');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', close);
    sheet.append(row, closeBtn);
  });
}

const POP_MS = 2300;

export function createDiscoveryPop(container) {
  const queue = [];
  let timer = 0;
  let current = null;
  let disposed = false;

  function showNext() {
    current?.remove();
    current = null;
    if (disposed || queue.length === 0) return;
    const card = queue.shift();
    const box = el('div', 'cd-pop');
    const title = el('div', 'cd-pop-title', '新発見！');
    const flip = el('div', 'cd-flip');
    const inner = el('div', 'cd-flip-inner');
    const back = cardEl(card, { known: false, size: 'm' });
    back.classList.add('cd-flip-back');
    back.querySelector('.cd-hint')?.remove();
    const front = cardEl(card, { known: true, size: 'm' });
    front.classList.add('cd-flip-front');
    inner.append(back, front);
    flip.append(inner);
    box.append(title, flip, el('div', 'cd-pop-kind', KIND_NAMES[card.kind]));
    container.append(box);
    current = box;
    timer = setTimeout(showNext, POP_MS);
  }

  return {
    push(cards) {
      if (!cards?.length) return;
      queue.push(...cards);
      if (!current) showNext();
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      current?.remove();
    },
  };
}

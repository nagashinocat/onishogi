// カードの見た目（作戦画面・図鑑・戦闘の「新発見！」・結果の画面で使う）。
//   cardEl(card, { known, size, onClick }) … 表なら絵・名前、裏なら「？？？」とヒント
//   openCardDetail(container, card, known) … 下から出るシートで、効果と条件（裏ならヒント）
//   createDiscoveryPop(container) … 「新発見！」とカードがくるっと表になる演出。push(cards) で順に出す
import './cards.css';
import { el } from './dom.js';
import { popChars } from './popFont.js';
import { openSheet } from './sheet.js';
import { cardArtSvg, cardBackSvg, KIND_COLORS } from './cardArt.js';
import { KIND_NAMES } from '../game/discovery.js';

function face(card, known) {
  const f = el('div', 'kd-face');
  const art = el('div', 'kd-art');
  art.innerHTML = known ? cardArtSvg(card) : cardBackSvg(card.kind);
  f.append(art, el('div', 'kd-name', known ? card.name : '？？？'));
  return f;
}

// 押せるカードも div（role=button）。button の中の flex は、グリッドの行の高さにヒントが入らないことがある
export function cardEl(card, { known = true, size = 'm', onClick = null, extra = null } = {}) {
  const c = KIND_COLORS[card.kind];
  const node = el('div', `kd-card kd-${size} kd-kind-${card.kind}${known ? '' : ' kd-back'}`);
  node.style.setProperty('--frame', c.frame);
  node.style.setProperty('--deep', c.deep);
  node.style.setProperty('--bg', c.bg);
  node.dataset.card = `${card.kind}:${card.id}`;
  node.append(face(card, known));
  if (!known && size !== 's') node.append(el('div', 'kd-hint', card.hint));
  if (extra) node.append(extra);
  if (onClick) {
    node.classList.add('kd-tap');
    node.setAttribute('role', 'button');
    node.tabIndex = 0;
    node.setAttribute('aria-label', known ? card.name : `？？？ ${card.hint}`);
    node.addEventListener('click', onClick);
    node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); } });
  }
  return node;
}

export function openCardDetail(container, card, known) {
  return openSheet(container, known ? card.name : '？？？', (sheet, close) => {
    sheet.classList.add('kd-sheet');
    const row = el('div', 'kd-detail');
    row.append(cardEl(card, { known, size: 'l' }));
    const body = el('div', 'kd-detail-body');
    body.append(el('div', `kd-kind-label kd-kind-${card.kind}`, KIND_NAMES[card.kind]));
    if (known) {
      body.append(el('div', 'kd-label', '効果'), el('div', 'kd-text', card.text));
      body.append(el('div', 'kd-label', '条件'), el('div', 'kd-text', card.condition));
      if (card.skill) {
        // 陣形ボーナスのカードの裏：この陣形ボーナスで使える陣形技（戦闘中の「陣形技」ボタン）
        const sk = el('div', 'kd-skill');
        sk.append(el('div', 'kd-label', '陣形技'), popChars(el('div', 'kd-skill-name'), card.skill.name, 0.04), el('div', 'kd-text', card.skill.text));
        body.append(sk);
      }
    } else {
      body.append(el('div', 'kd-label', 'ヒント'), el('div', 'kd-text kd-hint-text', card.hint));
      body.append(el('div', 'kd-note', card.kind === 'scheme'
        ? '敵が使うのを見るか、ステージをクリアすると（ほうびでもらえることも）、使えるようになります'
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
  let paused = false;
  let left = 0; // いまのカードの残り時間（ms）
  let since = 0; // タイマーを始めた時刻

  function startTimer() {
    since = performance.now();
    timer = setTimeout(showNext, left);
  }

  function showNext() {
    current?.remove();
    current = null;
    if (disposed || queue.length === 0) return;
    const { card, more } = queue.shift();
    const box = el('div', 'kd-pop');
    const title = popChars(el('div', 'kd-pop-title'), '新発見！', 0.07);
    const flip = el('div', 'kd-flip');
    const inner = el('div', 'kd-flip-inner');
    const back = cardEl(card, { known: false, size: 'm' });
    back.classList.add('kd-flip-back');
    back.querySelector('.kd-hint')?.remove();
    const front = cardEl(card, { known: true, size: 'm' });
    front.classList.add('kd-flip-front');
    inner.append(back, front);
    flip.append(inner);
    if (more > 0) flip.append(el('div', 'kd-pop-more', `+${more}`));
    box.append(title, flip, el('div', 'kd-pop-kind', more > 0 ? `${KIND_NAMES[card.kind]}　ほか${more}枚` : KIND_NAMES[card.kind]));
    container.append(box);
    current = box;
    left = POP_MS;
    if (paused) box.classList.add('paused');
    else startTimer();
  }

  return {
    push(cards) {
      if (!cards?.length) return;
      queue.push(...cards.map((card) => ({ card, more: 0 })));
      if (!current) showNext();
    },
    // 同時に見つけたカードは、1枚めだけめくって「+N」「ほかN枚」（ポップは1回）
    pushCombined(cards) {
      if (!cards?.length) return;
      queue.push({ card: cards[0], more: cards.length - 1 });
      if (!current) showNext();
    },
    // 一時停止のあいだは、時間も動きも止める
    setPaused(v) {
      if (paused === !!v) return;
      paused = !!v;
      current?.classList.toggle('paused', paused);
      if (!current) return;
      if (paused) {
        clearTimeout(timer);
        left = Math.max(0, left - (performance.now() - since));
      } else {
        startTimer();
      }
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      current?.remove();
    },
  };
}

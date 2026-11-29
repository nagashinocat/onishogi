// 図鑑：全カードを種類ごとのタブで並べ、見つけた枚数／全部を出す。見つけていないカードは「？？？」とヒント。
// params: { tab?, detail?（'kind:id' 開発・撮影用）, onReady? }
import '../ui/menu.css';
import '../ui/festival.css';
import { mountPetals } from '../ui/petals.js';
import { showScreen } from '../router.js';
import { el } from '../ui/dom.js';
import { cardEl, openCardDetail } from '../ui/cards.js';
import { KIND_COLORS } from '../ui/cardArt.js';
import { CARD_KINDS, KIND_NAMES, cardsOfKind, cardOf, isKnown, knownCount } from '../game/discovery.js';

export function mount(root, params = {}) {
  let tab = CARD_KINDS.includes(params.tab) ? params.tab : 'scheme';
  const screen = el('div', 'zk-screen fs-screen');
  mountPetals(screen, 4);
  const head = el('div', 'zk-head');
  const back = el('button', 'zk-back fs-back', 'もどる');
  back.type = 'button';
  back.addEventListener('click', () => showScreen('title'));
  const all = knownCount();
  const count = el('div', 'zk-count');
  count.innerHTML = `見つけた <b>${all.known}</b> / ${all.total}`;
  head.append(back, el('div', 'zk-title fs-title', '図鑑'), count);

  const tabs = el('div', 'zk-tabs');
  const grid = el('div', 'zk-grid');
  const tabBtns = CARD_KINDS.map((kind) => {
    const n = knownCount(kind);
    const b = el('button', 'zk-tab');
    b.type = 'button';
    b.style.setProperty('--frame', KIND_COLORS[kind].frame);
    b.style.setProperty('--deep', KIND_COLORS[kind].deep);
    b.append(el('span', '', KIND_NAMES[kind]), el('small', '', `${n.known}/${n.total}`));
    b.addEventListener('click', () => { tab = kind; render(); });
    tabs.append(b);
    return b;
  });

  function render() {
    tabBtns.forEach((b, i) => b.classList.toggle('on', CARD_KINDS[i] === tab));
    grid.replaceChildren();
    for (const card of cardsOfKind(tab)) {
      const known = isKnown(card.kind, card.id);
      grid.append(cardEl(card, { known, onClick: () => openCardDetail(screen, card, known) }));
    }
    grid.scrollTop = 0;
  }

  screen.append(head, tabs, grid);
  root.appendChild(screen);
  render();
  if (params.detail) {
    const [kind, ...rest] = String(params.detail).split(':');
    const card = cardOf(kind, rest.join(':'));
    if (card) openCardDetail(screen, card, isKnown(card.kind, card.id));
  }
  params.onReady?.();
  return () => screen.remove();
}

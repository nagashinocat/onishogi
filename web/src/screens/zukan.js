// 図鑑：全カードを種類ごとのタブで並べ、見つけた枚数／全部を出す。見つけていないカードは「？？？」とヒント。
// params: { tab?, detail?（'kind:id' 開発・撮影用）, onReady? }
import '../ui/menu.css';
import '../ui/festival.css';
import '../ui/dressSheet.css';
import { mountPetals } from '../ui/petals.js';
import { showScreen } from '../router.js';
import { el } from '../ui/dom.js';
import { cardEl, openCardDetail } from '../ui/cards.js';
import { KIND_COLORS } from '../ui/cardArt.js';
import { CARD_KINDS, KIND_NAMES, cardsOfKind, cardOf, isKnown, knownCount } from '../game/discovery.js';
import { PRIZES, SLOTS, SLOT_NAMES, loadWardrobe, saveWardrobe, setTagsOn, nameOf, prizeOf } from '../game/wardrobe.js';
import { prizesOfPart, collectedCount, tagStyleOf } from '../game/dressModel.js';
import { mountOniStage } from '../ui/oniStage.js';
import { state as appState } from '../state.js';
import { newArmy } from '../game/strategyModel.js';
import { roleName } from '../game/text.js';
import { sfx } from '../audio/sfx.js';

const DRESS = 'dress'; // 「着せかえ」タブ。CARD_KINDS（カードの数）には入れない
const RARITY_NAME = { white: '白', blue: '青', red: '赤', gold: '金' };
const RARITY_RANK = { white: '三等', blue: '二等', red: '一等', gold: '特賞' }; // 福引の景品表と同じ
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

// いまの作戦の1体目（なければ初期の軍）の役職
const firstRole = () => {
  const army = appState.army && Array.isArray(appState.army.slots) ? appState.army : newArmy();
  return { role: army.slots[0] ?? 'melee', potion: army.potions?.[0] ?? null };
};

export function mount(root, params = {}) {
  let tab = CARD_KINDS.includes(params.tab) || params.tab === DRESS ? params.tab : 'scheme';
  let ward = loadWardrobe();
  let stage = null; // 3D の小窓は同時に1つだけ。閉じるときと画面を離れるときに捨てる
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

  // 「着せかえ」タブ（最後。横いっぱい）
  const dressTab = el('button', 'zk-tab zk-tab-dress');
  dressTab.type = 'button';
  dressTab.style.setProperty('--frame', '#e8455a');
  dressTab.style.setProperty('--deep', '#a82a3a');
  const dressNums = el('small');
  dressTab.append(el('span', '', '着せかえ'), dressNums);
  dressTab.addEventListener('click', () => { tab = DRESS; render(); });
  tabs.append(dressTab);

  // 景品の3D表示（付けた姿）。持っている景品だけ開く
  function closePrize() {
    if (stage) { stage.dispose(); stage = null; }
    screen.querySelector('.zk-pz-backdrop')?.remove();
  }
  function openPrize(prize) {
    closePrize();
    const { role, potion } = firstRole();
    const looks = { [prize.slot]: prize.id };
    const back = el('div', 'zk-pz-backdrop');
    const panel = el('div', 'zk-pz fs-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', prize.name);
    const head = el('div', 'zk-pz-head');
    const chip = el('span', `ds-ball rare-${prize.rarity}`);
    const chipColor = prize.look.color ?? prize.look.paper;
    if (chipColor !== undefined) chip.style.setProperty('--ball', hex(chipColor));
    if (prize.look.gold) chip.classList.add('gold');
    head.append(chip, el('span', 'zk-pz-rank', `${RARITY_NAME[prize.rarity]}の玉・${RARITY_RANK[prize.rarity]}`), el('span', 'fs-tag', SLOT_NAMES[prize.slot]));
    const stageBox = el('div', 'zk-pz-stage');
    const close = el('button', 'menu-btn fs-btn plain zk-pz-close', '閉じる');
    close.type = 'button';
    close.addEventListener('click', () => { sfx.play('tap'); closePrize(); });
    back.addEventListener('click', (e) => { if (e.target === back) closePrize(); });
    panel.append(head, el('div', 'zk-pz-name', prize.name), stageBox, el('div', 'zk-pz-cap', `${roleName(role)}の鬼につけると…`), close);
    back.append(panel);
    screen.append(back);
    // 名札の景品だけは、名札の字が見えるよう名前（なければ役職名）を出す
    const name = prize.slot === 'tag' ? nameOf(ward, 0, role) : '';
    stage = mountOniStage(stageBox, { key: `red-${role}`, looks, name, tagStyle: tagStyleOf(looks), potion, turn: true });
  }

  function renderDress() {
    grid.classList.add('dress');
    const bar = el('div', 'zk-dress-bar');
    const tagBtn = el('button', `menu-btn fs-btn plain zk-tagtoggle${ward.tagsOn ? ' on' : ''}`);
    tagBtn.type = 'button';
    const paint = () => {
      tagBtn.classList.toggle('on', ward.tagsOn);
      tagBtn.setAttribute('aria-pressed', ward.tagsOn ? 'true' : 'false');
      tagBtn.textContent = `名札を出す：${ward.tagsOn ? 'ON' : 'OFF'}`;
    };
    paint();
    tagBtn.addEventListener('click', () => {
      ward = setTagsOn(ward, !ward.tagsOn);
      saveWardrobe(ward);
      sfx.play('tap');
      paint();
    });
    const go = el('button', 'menu-btn fs-btn red plain zk-gofuku', '福引へ');
    go.type = 'button';
    go.addEventListener('click', () => { sfx.play('tap'); showScreen('fukubiki'); });
    bar.append(tagBtn, go);
    const c = collectedCount(ward);
    const sum = el('div', 'zk-dress-sum');
    sum.append('集めた ', el('b', '', String(c.owned)), ` / ${c.total}`);
    grid.append(bar, sum);
    for (const slot of SLOTS) {
      const list = prizesOfPart(ward, slot);
      const sec = el('section', 'zk-dress-sec');
      const h = el('div', 'zk-dress-h');
      h.append(el('span', '', SLOT_NAMES[slot]), el('small', '', `${list.filter((x) => x.owned).length}/${list.length}`));
      const row = el('div', 'zk-dress-row');
      for (const { prize, owned } of list) {
        const b = el('button', `ds-prize ${owned ? `rare-${prize.rarity}` : 'locked'}`);
        b.type = 'button';
        b.dataset.prize = prize.id;
        const ball = el('span', 'ds-ball');
        if (owned) {
          const col = prize.look.color ?? prize.look.paper;
          if (col !== undefined) ball.style.setProperty('--ball', hex(col));
          if (prize.look.gold) ball.classList.add('gold');
          b.append(ball, el('span', 'ds-prize-name', prize.name));
          b.setAttribute('aria-label', `${prize.name}（${RARITY_NAME[prize.rarity]}の玉）`);
          b.addEventListener('click', () => { sfx.play('tap'); openPrize(prize); });
        } else {
          // 持っていない景品は「？」だけ（名前も出さない）
          ball.append(el('span', 'ds-q', '？'));
          b.append(ball, el('span', 'ds-prize-name', '？'));
          b.disabled = true;
          b.setAttribute('aria-label', 'まだ持っていない景品');
        }
        row.append(b);
      }
      sec.append(h, row);
      grid.append(sec);
    }
  }

  function render() {
    closePrize();
    ward = loadWardrobe();
    tabBtns.forEach((b, i) => b.classList.toggle('on', CARD_KINDS[i] === tab));
    dressTab.classList.toggle('on', tab === DRESS);
    const dc = collectedCount(ward);
    dressNums.textContent = `集めた ${dc.owned}/${dc.total}`;
    grid.replaceChildren();
    grid.classList.remove('dress');
    if (tab === DRESS) {
      renderDress();
      grid.scrollTop = 0;
      return;
    }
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
  // 開発・撮影用：&tab=dress&prize=景品のid で、その景品の3D表示を開く
  const pz = prizeOf(params.prize);
  if (tab === DRESS && pz && ward.owned.includes(pz.id)) openPrize(pz);
  params.onReady?.();
  return () => { closePrize(); screen.remove(); };
}

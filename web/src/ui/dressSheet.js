// 着せかえの画面（作戦画面の下から出る）。上に鬼の3D小窓、下に置き場のタブ（10種・持っている数）と景品のボタン。
//   const sheet = openDressSheet(screen, { slotIndex, role, team, potion, onClose });  sheet.close();
// 持っていない景品は「？」の玉で押せない。「はずす」でその置き場を外す。付けるとすぐ小窓が変わる。
// 閉じると保存（付けるたびにも保存する）。名前・景品の名は textContent だけで出す（innerHTML は使わない）。
import './dressSheet.css';
import { el } from './dom.js';
import { mountOniStage } from './oniStage.js';
import { loadWardrobe, saveWardrobe, setLook, SLOTS, SLOT_NAMES } from '../game/wardrobe.js';
import { prizesOfPart, partCounts, tagStyleOf } from '../game/dressModel.js';
import { roleName } from '../game/text.js';
import { sfx } from '../audio/sfx.js';

const RARITY_NAME = { white: '白', blue: '青', red: '赤', gold: '金' };

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

export function openDressSheet(screen, { slotIndex, role, team = 'red', potion = null, onClose } = {}) {
  let ward = loadWardrobe();
  let part = SLOTS[0];
  let closed = false;

  const backdrop = el('div', 'ds-backdrop');
  const sheet = el('div', 'ds-sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', `${roleName(role)}の鬼の着せかえ`);

  const top = el('div', 'ds-top');
  const title = el('div', 'ds-title');
  const nm = ward.names[slotIndex];
  title.append(el('span', 'ds-title-main', '着せかえ'), el('span', 'ds-title-sub', nm || `${roleName(role)}の鬼`));
  const closeBtn = el('button', 'ds-close', '閉じる');
  closeBtn.type = 'button';
  top.append(title, closeBtn);

  const stageBox = el('div', 'ds-stage');
  const tabs = el('div', 'ds-tabs');
  tabs.setAttribute('role', 'tablist');
  const prizes = el('div', 'ds-prizes');
  const off = el('button', 'ds-off', 'はずす');
  off.type = 'button';
  const foot = el('div', 'ds-foot');
  foot.append(prizes, off);
  sheet.append(top, stageBox, tabs, foot);
  screen.append(backdrop, sheet);

  const stage = mountOniStage(stageBox, {
    key: `${team === 'blue' ? 'blue' : 'red'}-${role}`,
    looks: { ...ward.looks[slotIndex] },
    name: ward.names[slotIndex],
    tagStyle: tagStyleOf(ward.looks[slotIndex]),
    potion,
  });

  function refreshStage() {
    const looks = { ...ward.looks[slotIndex] };
    stage.set({ looks, tagStyle: tagStyleOf(looks) });
  }

  function renderTabs() {
    tabs.replaceChildren();
    for (const c of partCounts(ward)) {
      const on = c.part === part;
      const b = el('button', `ds-tab${on ? ' on' : ''}`);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.dataset.part = c.part;
      const worn = !!ward.looks[slotIndex][c.part];
      b.append(el('span', 'ds-tab-name', SLOT_NAMES[c.part]), el('span', `ds-tab-count${worn ? ' worn' : ''}`, `${c.owned}/${c.total}`));
      b.addEventListener('click', () => { part = c.part; sfx.play('tap'); render(); });
      tabs.append(b);
    }
  }

  function renderPrizes() {
    prizes.replaceChildren();
    const wornId = ward.looks[slotIndex][part] ?? null;
    for (const { prize, owned } of prizesOfPart(ward, part)) {
      const b = el('button', `ds-prize ${owned ? `rare-${prize.rarity}` : 'locked'}${wornId === prize.id ? ' worn' : ''}`);
      b.type = 'button';
      b.dataset.prize = prize.id;
      const ball = el('span', 'ds-ball');
      if (owned) {
        const c = prize.look.color ?? prize.look.paper;
        if (c !== undefined) ball.style.setProperty('--ball', hex(c));
        if (prize.look.gold) ball.classList.add('gold');
        b.append(ball, el('span', 'ds-prize-name', prize.name));
        b.setAttribute('aria-label', `${prize.name}（${RARITY_NAME[prize.rarity]}の玉）${wornId === prize.id ? '・付けている' : ''}`);
        b.setAttribute('aria-pressed', wornId === prize.id ? 'true' : 'false');
        b.addEventListener('click', () => {
          if (wornId === prize.id) return;
          ward = setLook(ward, slotIndex, part, prize.id);
          saveWardrobe(ward);
          sfx.play('tap');
          refreshStage();
          render();
        });
      } else {
        ball.append(el('span', 'ds-q', '？'));
        b.append(ball, el('span', 'ds-prize-name', '？？？'));
        b.disabled = true;
        b.setAttribute('aria-label', 'まだ持っていない景品');
      }
      prizes.append(b);
    }
    off.disabled = !wornId;
  }

  function render() {
    renderTabs();
    renderPrizes();
  }

  off.addEventListener('click', () => {
    ward = setLook(ward, slotIndex, part, null);
    saveWardrobe(ward);
    sfx.play('tap');
    refreshStage();
    render();
  });

  function close() {
    if (closed) return;
    closed = true;
    saveWardrobe(ward);
    stage.dispose();
    sheet.remove();
    backdrop.remove();
    if (typeof onClose === 'function') onClose();
  }
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  render();
  // 下から出る
  requestAnimationFrame(() => { sheet.classList.add('open'); backdrop.classList.add('open'); });
  return { close, isOpen: () => !closed };
}

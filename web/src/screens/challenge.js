// 挑戦状（作戦リンク）の画面と、作戦リンクを作るシート。
//   mount(root, { challenge, onReady? }) … 「○○からの挑戦状」：戦場と名前だけ（相手の編成は見せない）→ 作戦（青）へ
//   openMakeChallenge(container, { army?, mapId? }) … 名前と戦場を選んで、作戦（赤）→ 試し合戦へ
//   openChallengeFromText(text) … 作戦コードかリンクの文章を読んで挑戦状の画面へ。壊れていれば { ok: false }
import '../ui/menu.css';
import '../ui/festival.css';
import { showScreen } from '../router.js';
import { state } from '../state.js';
import { el, button, openSheet } from '../ui/sheet.js';
import { miniMap } from '../ui/miniMap.js';
import { mountPetals } from '../ui/petals.js';
import { decodeChallenge, payloadFromText, displayName, sanitizeName, NAME_MAX, MAP_CODES } from '../game/share.js';
import { defaultOpponent } from '../game/strategyModel.js';
import { MAPS } from '../../../src/sim/maps.js';

const NAME_KEY = 'oni-gassen.name';

function loadName() {
  try { return sanitizeName(globalThis.localStorage?.getItem(NAME_KEY) ?? ''); } catch { return ''; }
}
function saveName(name) {
  try { globalThis.localStorage?.setItem(NAME_KEY, name); } catch { /* 保存できなくてもよい */ }
}

// 受け取った挑戦状で、作戦画面（自分は青、相手はリンクの軍と記録の指示）
export function openChallengeStrategy(challenge, army) {
  state.shared = challenge;
  showScreen('strategy', {
    mapId: challenge.mapId, myTeam: 'blue', challenge, army, opponent: challenge.army, cpuScript: challenge.orders,
  });
}

// 送る側：作戦画面（赤、相手は既定の CPU）。出陣すると試し合戦になり、その指示がリンクに入る
export function openSenderStrategy({ mapId, name, army }) {
  showScreen('strategy', { mapId, myTeam: 'red', army, opponent: defaultOpponent(), cpuScript: [], sender: { name } });
}

export function openChallengeFromText(text) {
  const d = decodeChallenge(payloadFromText(text));
  if (!d.ok) return d;
  state.shared = d.challenge;
  showScreen('challenge', { challenge: d.challenge });
  return d;
}

export function openMakeChallenge(container, { army = state.army ?? undefined, mapId = 'heigen' } = {}) {
  return openSheet(container, '作戦リンクを作る', (sheet) => {
    sheet.classList.add('mk-sheet');
    sheet.append(el('p', 'menu-sheet-text', '自分の軍を作って、試しに1回戦います。そのときの軍と指示が、友だちへの挑戦状になります。'));
    const nameRow = el('label', 'mk-name');
    const input = el('input', 'mk-name-input');
    input.type = 'text';
    input.maxLength = NAME_MAX * 2;
    input.placeholder = '名無しの鬼';
    input.value = loadName();
    const count = el('span', 'mk-name-count');
    const update = () => { count.textContent = `${[...sanitizeName(input.value)].length}/${NAME_MAX}`; };
    input.addEventListener('input', () => {
      if ([...input.value].length > NAME_MAX) input.value = [...input.value].slice(0, NAME_MAX).join('');
      update();
    });
    update();
    nameRow.append(el('span', 'mk-label', 'あなたの名前'), input, count);
    sheet.append(nameRow, el('div', 'mk-label', '戦場を選ぶ'));
    const maps = el('div', 'mk-maps');
    for (const id of MAP_CODES) {
      const b = button('', `mk-map${id === mapId ? ' on' : ''}`, () => {
        const name = sanitizeName(input.value);
        saveName(name);
        openSenderStrategy({ mapId: id, name, army });
      });
      b.dataset.map = id;
      b.append(miniMap(id, 'red', 'mk-minimap'), el('span', 'mk-map-name', MAPS[id].name));
      maps.append(b);
    }
    sheet.append(maps);
  });
}

export function mount(root, params = {}) {
  const challenge = params.challenge ?? state.shared;
  const screen = el('div', 'menu-screen ch-screen fs-screen');
  mountPetals(screen, 5);
  if (!challenge) {
    showScreen('title', { notice: 'リンクが壊れています' });
    return () => screen.remove();
  }
  const map = MAPS[challenge.mapId];
  const card = el('div', 'ch-card fs-panel');
  const seal = el('div', 'ch-seal');
  seal.append(el('span', '', '挑'));
  card.append(
    seal,
    el('div', 'ch-from', displayName(challenge.name)),
    el('div', 'ch-title', 'からの挑戦状'),
  );
  const mapBox = el('div', 'ch-map');
  const mapText = el('div', 'ch-map-text');
  mapText.append(el('div', 'ch-map-label', '戦場'), el('div', 'ch-map-name', map.name));
  mapBox.append(miniMap(map.id, 'blue', 'ch-minimap'), mapText);
  card.append(mapBox);
  card.append(
    el('p', 'ch-text', 'あなたは青の軍。相手の軍の編成と将は、戦いが終わるまでわかりません。'),
    el('p', 'ch-text', '相手は、挑戦状を作ったときと同じ指示を出してきます。'),
  );
  const buttons = el('div', 'rs-buttons');
  buttons.append(
    button('作戦を立てる', 'menu-btn primary big fs-btn red', () => openChallengeStrategy(challenge)),
    button('タイトルへ', 'menu-btn', () => showScreen('title')),
  );
  card.append(buttons);
  screen.append(card);
  root.appendChild(screen);
  params.onReady?.();
  return () => screen.remove();
}

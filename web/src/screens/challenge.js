// 果たし状（作戦リンク）を受けとった画面と、果たし状を書くシート。
//   mount(root, { challenge, onReady? }) … 「果たし状が届きました」：たたんだ果たし状（上包み）→ 開く → 縦書きの手紙
//     （戦場と差出人の名前だけ。相手の編成は見せない）→「受けて立つ」で作戦（青）へ／「今日はやめておく」でタイトルへ
//   openMakeChallenge(container, { army?, mapId? }) … 名前と戦場を選んで、作戦（赤）→ 試し合戦へ
//   openChallengeFromText(text) … 作戦コードかリンクの文章を読んで果たし状の画面へ。壊れていれば { ok: false }
import '../ui/menu.css';
import '../ui/festival.css';
import { showScreen } from '../router.js';
import { state } from '../state.js';
import { el, button, openSheet } from '../ui/sheet.js';
import { miniMap } from '../ui/miniMap.js';
import { mountPetals } from '../ui/petals.js';
import { prefersReducedMotion } from '../ui/popFont.js';
import { sfx } from '../audio/sfx.js';
import { engine } from '../audio/engine.js';
import { letterColumns, sealChar, letterStep, HATASHIJO } from '../game/hatashijo.js';
import { decodeChallenge, payloadFromText, displayName, sanitizeName, NAME_MAX, MAP_CODES, BROKEN_LINK_TEXT } from '../game/share.js';
import { defaultOpponent } from '../game/strategyModel.js';
import { MAPS } from '../../../src/sim/maps.js';

const NAME_KEY = 'oni-gassen.name';

function loadName() {
  try { return sanitizeName(globalThis.localStorage?.getItem(NAME_KEY) ?? ''); } catch { return ''; }
}
function saveName(name) {
  try { globalThis.localStorage?.setItem(NAME_KEY, name); } catch { /* 保存できなくてもよい */ }
}

// 受け取った果たし状で、作戦画面（自分は青、相手はリンクの軍と記録の指示）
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
  return openSheet(container, '果たし状を書く', (sheet) => {
    sheet.classList.add('mk-sheet');
    sheet.append(el('p', 'menu-sheet-text', '自分の軍を作って、試しに1回戦います。そのときの軍と指示が、友だちへの果たし状になります。'));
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
    nameRow.append(el('span', 'mk-label', '差出人'), input, count);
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

// 鳴らせる音なら鳴らす。はじめてのタップでは音の準備（resume）が間に合わないので、待ってから鳴らす
function playSoon(name) {
  try {
    const ctx = engine.unlock();
    if (!ctx) return;
    if (ctx.state === 'running') { sfx.play(name); return; }
    ctx.resume?.()?.then?.(() => sfx.play(name), () => {});
  } catch { /* 音はおまけ */ }
}

// 差出人の判（朱の四角い判に、名前の最初の1文字）
function seal(name, cls) {
  const s = el('span', `hj-seal ${cls}`);
  s.append(el('span', 'hj-seal-ch', sealChar(name))); // textContent
  s.setAttribute('aria-hidden', 'true');
  return s;
}

// 矢文の矢（紙に刺さっている）
function arrowSvg() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 200 40');
  svg.setAttribute('class', 'hj-arrow');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<g stroke="#2e140a" stroke-width="2" stroke-linejoin="round">'
    + '<rect x="18" y="17" width="182" height="6" rx="2" fill="#b97a44"/>'
    + '<rect x="40" y="16" width="6" height="8" fill="#2e140a"/><rect x="150" y="16" width="5" height="8" fill="#2e140a"/>'
    + '<path d="M160 20 L190 3 L200 6 L176 20 L200 34 L190 37 Z" fill="#fdf3dc"/>'
    + '<path d="M168 20 L190 8 M168 20 L190 32" fill="none" stroke="#d9262e" stroke-width="2.5"/>'
    + '<path d="M20 20 L2 12 L6 20 L2 28 Z" fill="#9aa3ad"/></g>';
  return svg;
}

// たたんだ果たし状（上包み）：縦に「果たし状」、合わせ目に「〆」、下に差出人の判、矢文の矢
function foldedLetter(challenge, onOpen) {
  const fold = el('button', 'hj-fold');
  fold.type = 'button';
  fold.setAttribute('aria-label', `${displayName(challenge.name)}からの果たし状を開く`);
  const paper = el('span', 'hj-fold-paper');
  paper.append(
    el('span', 'hj-fold-flap'),
    el('span', 'hj-fold-shime', '〆'),
    el('span', 'hj-fold-title', HATASHIJO),
    seal(challenge.name, 'hj-fold-seal'),
  );
  fold.append(paper, arrowSvg());
  fold.addEventListener('click', onOpen);
  return fold;
}

// 開いた手紙：縦書き、右から左へ。最後に差出人と判、宛名
function openLetter(challenge, map) {
  const letter = el('div', 'hj-letter');
  const body = el('div', 'hj-letter-body');
  letterColumns({ mapName: map.name }).forEach((text, i) => {
    const p = el('p', i === 0 ? 'hj-col hj-col-title' : 'hj-col', text);
    p.style.setProperty('--i', String(i));
    body.append(p);
  });
  const from = el('p', 'hj-col hj-col-from');
  from.style.setProperty('--i', '7');
  from.style.setProperty('--n', String([...displayName(challenge.name)].length + 2)); // 名前＋「より」の字数（長い名前は字を小さくして1行に）
  from.append(el('span', 'hj-from-name', displayName(challenge.name)), el('span', 'hj-from-yori', 'より'), seal(challenge.name, 'hj-letter-seal'));
  const to = el('p', 'hj-col hj-col-to', 'そなた殿');
  to.style.setProperty('--i', '8');
  body.append(from, to);
  letter.append(body);
  return letter;
}

export function mount(root, params = {}) {
  const challenge = params.challenge ?? state.shared;
  const screen = el('div', 'menu-screen ch-screen hj-screen fs-screen');
  mountPetals(screen, 5);
  if (!challenge) {
    showScreen('title', { notice: BROKEN_LINK_TEXT });
    return () => screen.remove();
  }
  const map = MAPS[challenge.mapId];
  const reducedMotion = prefersReducedMotion();
  let step = 'arrived';
  let heard = false; // 届いたときの「ドン」が鳴ったか
  let timer = 0;
  const stage = el('div', 'hj-stage');
  screen.append(stage);

  const show = () => {
    stage.replaceChildren();
    stage.dataset.step = step;
    if (step === 'open') { stage.append(...openView()); return; }
    stage.append(...arrivedView());
  };

  const open = () => {
    if (step !== 'arrived') return;
    playSoon(heard ? 'hatashijoOpen' : 'hatashijo');
    step = letterStep(step, 'tap', { reducedMotion });
    if (step === 'open') { show(); return; }
    stage.classList.add('hj-opening'); // たたんだ紙がひらいてから、手紙に替える
    timer = setTimeout(() => {
      stage.classList.remove('hj-opening');
      step = letterStep(step, 'done');
      show();
    }, 520);
  };

  function arrivedView() {
    const head = el('div', 'hj-head');
    head.append(el('div', 'hj-headline', '果たし状が届きました'), el('div', 'hj-from', `${displayName(challenge.name)}より`));
    const fold = foldedLetter(challenge, open);
    const go = button('開く', 'menu-btn primary big fs-btn red hj-open-btn', open);
    return [head, fold, go];
  }

  function openView() {
    const letter = openLetter(challenge, map);
    const info = el('div', 'hj-info');
    const text = el('div', 'hj-info-text');
    const where = el('div', 'hj-info-map');
    where.append(el('span', 'hj-info-label', '戦場'), el('span', 'hj-info-name', map.name));
    text.append(
      where,
      el('p', 'hj-info-note', 'あなたは青の軍。相手の陣形と将は、戦いが終わるまでわかりません。'),
      el('p', 'hj-info-note', '相手は、果たし状を書いたときと同じ指示を出してきます。'),
    );
    info.append(miniMap(map.id, 'blue', 'hj-minimap'), text);
    const buttons = el('div', 'hj-buttons');
    buttons.append(
      button('受けて立つ', 'menu-btn primary big fs-btn red hj-accept', () => openChallengeStrategy(challenge)),
      button('今日はやめておく', 'menu-btn hj-decline', () => showScreen('title')),
    );
    return [letter, info, buttons];
  }

  show();
  root.appendChild(screen);
  // すでに音が使えるとき（タイトルで貼って開いたとき）は、届いたところで「ドン」
  if (engine.context()?.state === 'running' && sfx.play('hatashijo')) heard = true;
  params.onReady?.();
  return () => { clearTimeout(timer); screen.remove(); };
}

// 結果の画面（仮。Task 9 で作りこむ）。勝ち負けと決まり手、「もう一度」「ステージ選択」。
// ステージで勝ったら、クリアの印をつける。
// params: { result, myTeam, stage?, challenge?, battle?, recordedOrders?, setup? }
import '../ui/menu.css';
import { showScreen } from '../router.js';
import { state } from '../state.js';
import { markCleared } from '../game/clears.js';
import { resultReasonText } from '../game/text.js';
import { openStage } from './stageSelect.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function outcomeOf(result, myTeam) {
  if (!result || result.winner === 'draw') return 'draw';
  return result.winner === myTeam ? 'win' : 'lose';
}

export function mount(root, params = {}) {
  const { result = null, myTeam = 'red', stage = null } = params;
  const outcome = outcomeOf(result, myTeam);
  state.result = result;
  if (stage && outcome === 'win') markCleared(stage.id);

  const screen = el('div', `menu-screen rs-screen rs-${outcome}`);
  const card = el('div', 'rs-card');
  if (stage) card.append(el('div', 'rs-stage', stage.name));
  card.append(
    el('div', 'rs-big', { win: '勝利！', lose: '敗北', draw: '引き分け' }[outcome]),
    el('div', 'rs-reason', resultReasonText(result?.reason, outcome)),
  );
  if (stage && outcome === 'win') card.append(el('div', 'rs-cleared', 'ステージクリア'));

  const buttons = el('div', 'rs-buttons');
  const btn = (text, cls, fn) => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', fn);
    buttons.append(b);
  };
  if (stage) {
    btn('もう一度', 'menu-btn primary', () => openStage(stage));
    btn('ステージ選択', 'menu-btn', () => showScreen('stageSelect'));
  } else {
    btn('タイトルへ', 'menu-btn primary', () => showScreen('title'));
  }
  card.append(buttons);
  screen.append(card);
  root.appendChild(screen);
  params.onReady?.();
  return () => screen.remove();
}

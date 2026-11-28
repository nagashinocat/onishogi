// ステージ選択：6つのステージのカード（其の六は其の五をクリアすると出る）（戦場の小さな地図・名前・あらすじ・クリアの印）。
// カードをタップすると作戦画面へ（自分は赤、相手はステージの敵軍と台本）。
// params: { onReady? }
import '../ui/menu.css';
import { showScreen } from '../router.js';
import { state } from '../state.js';
import { STAGES, isStageUnlocked, stageUnlockText, stageNumber } from '../game/stages.js';
import { loadClears } from '../game/clears.js';
import { miniMap } from '../ui/miniMap.js';
import { MAPS } from '../../../src/sim/maps.js';
import { el } from '../ui/dom.js';



// ステージの作戦画面を開く（結果の画面の「もう一度」からも使う）
export function openStage(stage) {
  state.stage = stage;
  showScreen('strategy', { mapId: stage.mapId, stage, myTeam: 'red', opponent: stage.enemy, cpuScript: stage.script });
}

export function mount(root, params = {}) {
  const clears = new Set(loadClears());
  const screen = el('div', 'menu-screen ss-screen');

  const head = el('div', 'ss-head');
  const back = el('button', 'ss-back', 'もどる');
  back.type = 'button';
  back.addEventListener('click', () => showScreen('title'));
  const title = el('div', 'ss-title');
  title.append(el('div', 'ss-title-main', 'ステージ選択'), el('div', 'ss-title-sub', 'あなたは赤の軍。敵の将を討て'));
  const count = el('div', 'ss-count');
  count.append(el('span', 'ss-count-n', `${STAGES.filter((s) => clears.has(s.id)).length}`), el('span', '', ` / ${STAGES.length} クリア`));
  head.append(back, title, count);

  const list = el('div', 'ss-list');
  STAGES.forEach((stage, i) => {
    const card = el('button', 'ss-card');
    card.type = 'button';
    card.dataset.stage = stage.id;
    if (clears.has(stage.id)) card.classList.add('cleared');
    const mapBox = el('div', 'ss-map');
    mapBox.append(miniMap(stage.mapId, 'red', 'ss-minimap'), el('div', 'ss-map-name', MAPS[stage.mapId].name));
    const body = el('div', 'ss-body');
    const top = el('div', 'ss-top');
    top.append(el('span', 'ss-no', `其の${stageNumber(i)}`), el('span', 'ss-stars', '★'.repeat(i + 1) + '☆'.repeat(STAGES.length - i - 1)));
    const open = isStageUnlocked(stage, clears);
    // まだ出ていないステージ：名前と出かただけ（あらすじは出てから）。押せない
    body.append(top, el('div', 'ss-name', stage.name), el('div', 'ss-story', open ? stage.story : `🔒 ${stageUnlockText(stage)}`));
    card.append(mapBox, body);
    if (!open) {
      card.classList.add('locked');
      card.disabled = true;
      card.setAttribute('aria-disabled', 'true');
    }
    if (clears.has(stage.id)) {
      const stamp = el('div', 'ss-stamp');
      stamp.append(el('span', '', '勝'));
      stamp.setAttribute('aria-label', 'クリア');
      card.append(stamp);
    }
    card.addEventListener('click', () => { if (isStageUnlocked(stage, new Set(loadClears()))) openStage(stage); });
    list.append(card);
  });

  screen.append(head, list);
  root.appendChild(screen);
  params.onReady?.();
  return () => screen.remove();
}

// ステージ選択：お城へ続く道の巻物の地図（仕様 19章）。下の其の一から道をのぼり、てっぺんのお城に其の六（城攻め）。
// 道の上の札（其の一…）の横に、ステージの巻物（戦場の小さな地図・名前・あらすじ・クリアの判）。其の六は其の五をクリアすると出る（それまでは灰色に錠前）。
// 巻物をタップすると作戦画面へ（自分は赤、相手はステージの敵軍と台本）。
// params: { onReady? }
import '../ui/menu.css';
import '../ui/festival.css';
import { showScreen } from '../router.js';
import { state } from '../state.js';
import { STAGES, isStageUnlocked, stageUnlockText, stageNumber } from '../game/stages.js';
import { loadClears } from '../game/clears.js';
import { miniMap } from '../ui/miniMap.js';
import { MAPS } from '../../../src/sim/maps.js';
import { el } from '../ui/dom.js';
import { mountPetals } from '../ui/petals.js';
import { roadRows } from '../game/stageRoad.js';

const NS = 'http://www.w3.org/2000/svg';
const ROW = { top: 128, bottom: 18, gap: 12, minRow: 84 }; // お城のぶん・下のあき・巻物どうしのすき間・1行の最小（px）
const ROAD_X = [15, 85, 15, 85, 15, 85]; // 道の上の札の横の位置（%）。下から其の一…其の六。巻物は札の反対がわに置く

// ステージの作戦画面を開く（結果の画面の「もう一度」からも使う）
export function openStage(stage) {
  state.stage = stage;
  showScreen('strategy', { mapId: stage.mapId, stage, myTeam: 'red', opponent: stage.enemy, cpuScript: stage.script });
}

// 道（下からお城まで、ゆるく曲がる）。x は %、y は px（上が 0）
function roadSvg(points, height) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'ss-road');
  svg.setAttribute('viewBox', `0 0 100 ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const my = (y0 + y1) / 2;
    d += ` C ${x0} ${my}, ${x1} ${my}, ${x1} ${y1}`;
  }
  for (const cls of ['ss-road-edge', 'ss-road-body', 'ss-road-dash']) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('class', cls);
    p.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.append(p);
  }
  return svg;
}

export function mount(root, params = {}) {
  const clears = new Set(loadClears());
  const screen = el('div', 'menu-screen ss-screen fs-screen');
  mountPetals(screen, 6);

  const head = el('div', 'ss-head');
  const back = el('button', 'ss-back fs-back', 'もどる');
  back.type = 'button';
  back.addEventListener('click', () => showScreen('title'));
  const title = el('div', 'ss-title');
  title.append(el('div', 'ss-title-main fs-title', 'ステージ選択'), el('div', 'ss-title-sub', '赤の軍で、お城をめざせ'));
  const count = el('div', 'ss-count');
  count.append(el('span', 'ss-count-n', `${STAGES.filter((s) => clears.has(s.id)).length}`), el('span', '', ` / ${STAGES.length} クリア`));
  head.append(back, title, count);

  // 巻物の地図：上下に赤い軸、中は和紙の地図（スクロール）
  const scroll = el('div', 'ss-scroll');
  const list = el('div', 'ss-list');
  const map = el('div', 'ss-mapboard');
  const markers = [];
  const cards = [];

  const castle = el('div', 'ss-castle');
  castle.style.backgroundImage = 'url(castle.webp)';
  castle.setAttribute('aria-hidden', 'true');
  map.append(castle);

  let focus = 0; // 次に遊ぶステージ（まだクリアしていない最初の、出ているもの）
  const found = STAGES.findIndex((s) => !clears.has(s.id) && isStageUnlocked(s, clears));
  focus = found < 0 ? STAGES.length - 1 : found;

  STAGES.forEach((stage, i) => {
    const open = isStageUnlocked(stage, clears);
    const cleared = clears.has(stage.id);
    const x = ROAD_X[i] ?? 50;

    // 道の上の札（飾り）
    const marker = el('div', `ss-marker${cleared ? ' cleared' : ''}${open ? '' : ' locked'}${i === focus ? ' next' : ''}`, stageNumber(i));
    marker.setAttribute('aria-hidden', 'true');
    marker.style.left = `${x}%`;
    markers.push(marker);

    const card = el('button', 'ss-card');
    card.type = 'button';
    card.dataset.stage = stage.id;
    cards.push(card);
    card.classList.add(x < 50 ? 'right' : 'left');
    if (cleared) card.classList.add('cleared');
    const mapBox = el('div', 'ss-map');
    mapBox.append(miniMap(stage.mapId, 'red', 'ss-minimap'), el('div', 'ss-map-name', MAPS[stage.mapId].name));
    const body = el('div', 'ss-body');
    const top = el('div', 'ss-top');
    top.append(el('span', 'ss-no fs-tag', `其の${stageNumber(i)}`), el('span', 'ss-stars', '★'.repeat(i + 1) + '☆'.repeat(STAGES.length - i - 1)));
    // まだ出ていないステージ：名前と出かただけ（あらすじは出てから）。押せない
    body.append(top, el('div', 'ss-name', stage.name), el('div', 'ss-story', open ? stage.story : stageUnlockText(stage)));
    card.append(mapBox, body);
    if (!open) {
      card.classList.add('locked');
      card.disabled = true;
      card.setAttribute('aria-disabled', 'true');
      const lock = el('div', 'ss-lock fs-lock', '🔒');
      lock.setAttribute('aria-label', 'まだ遊べません');
      card.append(lock);
    }
    if (cleared) {
      const stamp = el('div', 'ss-stamp fs-stamp');
      stamp.append(el('span', '', '勝'));
      stamp.setAttribute('aria-label', 'クリア');
      card.append(stamp);
    }
    card.addEventListener('click', () => { if (isStageUnlocked(stage, new Set(loadClears()))) openStage(stage); });
    map.append(marker, card);
  });

  list.append(map);
  scroll.append(list);
  screen.append(head, scroll);
  root.appendChild(screen);

  // あらすじ（作戦のヒント）は全部見せる：巻物の高さを測ってから、行の高さと道を決める（幅が変わったら決めなおす）
  let road = null;
  const layout = () => {
    const { height, ys } = roadRows(cards.map((c) => c.offsetHeight), ROW);
    map.style.height = `${height}px`;
    ys.forEach((y, i) => { cards[i].style.top = `${y}px`; markers[i].style.top = `${y}px`; });
    const points = [[50, height], ...ys.map((y, i) => [ROAD_X[i] ?? 50, y]), [50, 70]];
    const svg = roadSvg(points, height);
    if (road) road.replaceWith(svg); else map.prepend(svg);
    road = svg;
    return ys;
  };
  const ys = layout();
  // 字の読みこみ（ポップ字）や画面の幅で巻物の高さが変わったら決めなおす
  let sizes = cards.map((c) => c.offsetHeight).join();
  const relayout = () => { const now = cards.map((c) => c.offsetHeight).join(); if (now !== sizes) { sizes = now; layout(); } };
  const ro = globalThis.ResizeObserver ? new ResizeObserver(relayout) : null;
  for (const c of cards) ro?.observe(c);
  globalThis.addEventListener?.('resize', relayout);
  // 次に遊ぶステージが見えるところまで巻物を送る（はじめは一番下の其の一）
  list.scrollTop = Math.max(0, ys[focus] - list.clientHeight * 0.6);
  params.onReady?.();
  return () => { ro?.disconnect(); globalThis.removeEventListener?.('resize', relayout); screen.remove(); };
}

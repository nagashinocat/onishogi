// 福引の屋台（ガラガラ）。赤い布の屋台に八角形の抽選機・受け皿・鐘。小判30で1回まわして、見た目だけの景品が当たる。
// 流れは game/fukubikiFlow.js の fukubikiStep（idle → spinning → reveal → idle）。回しはじめに pull してすぐ保存するので、
// 途中で画面を離れても結果は残る。回している間は押せない（連打しても1回ずつ）。
// 当たり：景品の名前と置き場所、作戦の1体目の鬼にいまの着せかえ＋景品を足した姿を3Dで大きく（mountOniStage）。
// 「つけてみる」で10体から選んで付けられる。持っている景品ならかけら+1。かけら10こで好きな景品と交換。
// はじめて開いたときは「はじめてのおまけ 小判60」。名前・景品の名は textContent だけで出す。
// params: { onReady?（画面ができたら）, forceBall?（開発・撮影用。玉の色を決める。小判は本物どおり減り、結果も保存する） }
import '../ui/menu.css';
import '../ui/festival.css';
import '../ui/dressSheet.css';
import '../ui/fukubiki.css';
import { el } from '../ui/dom.js';
import { mountPetals } from '../ui/petals.js';
import { mountOniStage } from '../ui/oniStage.js';
import { showScreen } from '../router.js';
import { state as appState } from '../state.js';
import { newArmy } from '../game/strategyModel.js';
import { loadWardrobe, saveWardrobe, setLook, nameOf, PRIZES, SLOT_NAMES } from '../game/wardrobe.js';
import { pull, exchange, claimGift, PULL_COST, SHARDS_PER_EXCHANGE, FIRST_GIFT } from '../game/fukubiki.js';
import { fukubikiStep, IDLE, SPIN_MS, pityText, shardText, forcedRng } from '../game/fukubikiFlow.js';
import { tagStyleOf } from '../game/dressModel.js';
import { sfx } from '../audio/sfx.js';

const BALL_NAME = { white: '白', blue: '青', red: '赤', gold: '金' };
const BALL_RANK = { white: '三等', blue: '二等', red: '一等', gold: '特賞' }; // 景品表と同じ
const BALL_CHEER = { white: 'あたり〜', blue: 'あたり！', red: '大あたり！', gold: '特賞〜！！' };
const ROLE_GLYPH = { melee: '近', balance: '盾', ranged: '弓', healer: '薬' };
// 玉が出て受け皿に落ちるまで（ms）と、色ごとの「間」（金はいちばん長く、派手に）
const DROP_MS = 820;
const HOLD_MS = { white: 380, blue: 480, red: 800, gold: 1500 };

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const reducedMotion = () => {
  try { return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true; } catch { return false; }
};

// ---- 絵（SVG）。字は入れない（名前は入らない固定の絵だけ） ----
// 八角形のガラガラ抽選機：赤うるしの面、金のふち、まん中に梅、前にハンドル。下に台と受け皿、玉
function machineSvg() {
  const oct = (r, rot = 22.5) => Array.from({ length: 8 }, (_, i) => {
    const a = ((i * 45 + rot) * Math.PI) / 180;
    return `${(110 + r * Math.cos(a)).toFixed(1)},${(84 + r * Math.sin(a)).toFixed(1)}`;
  });
  const outer = oct(66);
  const facets = outer.map((p, i) => `<polygon points="110,84 ${p} ${outer[(i + 1) % 8]}" fill="${i % 2 ? 'url(#fkLacq2)' : 'url(#fkLacq)'}"/>`).join('');
  const studs = oct(61).map((p) => { const [x, y] = p.split(','); return `<circle cx="${x}" cy="${y}" r="2.6" fill="#ffe08a" stroke="#7a4a12" stroke-width="1"/>`; }).join('');
  const plum = [0, 72, 144, 216, 288].map((d) => {
    const a = ((d - 90) * Math.PI) / 180;
    return `<circle cx="${(110 + 6 * Math.cos(a)).toFixed(1)}" cy="${(84 + 6 * Math.sin(a)).toFixed(1)}" r="5" fill="#e8333b" stroke="#4a2412" stroke-width="1.2"/>`;
  }).join('');
  return `
<svg class="fk-svg" viewBox="0 0 220 190" aria-hidden="true">
  <defs>
    <radialGradient id="fkLacq" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#ff6a5c"/><stop offset=".55" stop-color="#d9262e"/><stop offset="1" stop-color="#8f1219"/></radialGradient>
    <radialGradient id="fkLacq2" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#f0473f"/><stop offset=".55" stop-color="#bb1c24"/><stop offset="1" stop-color="#7a0f15"/></radialGradient>
    <linearGradient id="fkGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2b8"/><stop offset=".45" stop-color="#f5b623"/><stop offset="1" stop-color="#b9781a"/></linearGradient>
    <linearGradient id="fkWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c98a50"/><stop offset="1" stop-color="#7a4520"/></linearGradient>
    <radialGradient id="fkGlow"><stop offset="0" stop-color="#fff7c0"/><stop offset=".45" stop-color="#ffe08a" stop-opacity=".8"/><stop offset="1" stop-color="#ffe08a" stop-opacity="0"/></radialGradient>
    <radialGradient id="fkBall-white" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#f3ede0"/><stop offset="1" stop-color="#c9bfa9"/></radialGradient>
    <radialGradient id="fkBall-blue" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#bfe0ff"/><stop offset=".5" stop-color="#3f86ef"/><stop offset="1" stop-color="#1d4fa0"/></radialGradient>
    <radialGradient id="fkBall-red" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#ffc2b8"/><stop offset=".5" stop-color="#e8333b"/><stop offset="1" stop-color="#8f1219"/></radialGradient>
    <radialGradient id="fkBall-gold" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fffbe0"/><stop offset=".45" stop-color="#ffd23f"/><stop offset="1" stop-color="#b9781a"/></radialGradient>
  </defs>
  <ellipse cx="110" cy="176" rx="96" ry="9" fill="#2e140a" opacity=".28"/>
  <g class="fk-stand">
    <path d="M92 126 L58 166 L70 166 L100 132 Z" fill="url(#fkWood)" stroke="#4a2412" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M128 126 L162 166 L150 166 L120 132 Z" fill="url(#fkWood)" stroke="#4a2412" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="44" y="162" width="132" height="12" rx="3" fill="url(#fkWood)" stroke="#4a2412" stroke-width="2.5"/>
  </g>
  <g class="fk-drum">
    <polygon points="${outer.join(' ')}" fill="#d9262e"/>
    ${facets}
    <polygon points="${outer.join(' ')}" fill="none" stroke="#4a2412" stroke-width="4" stroke-linejoin="round"/>
    <polygon points="${oct(57).join(' ')}" fill="none" stroke="url(#fkGold)" stroke-width="3.2" stroke-linejoin="round"/>
    ${studs}
    <rect x="106" y="38" width="8" height="46" rx="4" fill="url(#fkWood)" stroke="#4a2412" stroke-width="2"/>
    <circle cx="110" cy="38" r="9" fill="#a8642c" stroke="#4a2412" stroke-width="2.2"/>
    <circle cx="107.5" cy="35.5" r="3" fill="#e2a76a"/>
    <circle cx="110" cy="84" r="17" fill="url(#fkGold)" stroke="#4a2412" stroke-width="2.5"/>
    ${plum}
    <circle cx="110" cy="84" r="3.6" fill="#ffe08a" stroke="#4a2412" stroke-width="1"/>
  </g>
  <path class="fk-spout" d="M150 128 L172 150 L166 156 L144 134 Z" fill="url(#fkGold)" stroke="#4a2412" stroke-width="2.2" stroke-linejoin="round"/>
  <g class="fk-tray">
    <rect x="132" y="160" width="76" height="22" rx="6" fill="url(#fkWood)" stroke="#4a2412" stroke-width="2.5"/>
    <rect x="137" y="163" width="66" height="12" rx="4" fill="#7a1418"/>
    <rect x="137" y="163" width="66" height="4" rx="2" fill="#5a0c10"/>
  </g>
  <g class="fk-ball-wrap"><g class="fk-ball"><circle class="fk-ball-glow" r="18" fill="url(#fkGlow)"/><circle class="fk-ball-body" r="7.5" stroke="#4a2412" stroke-width="1.5"/><circle r="2.2" cx="-2.5" cy="-2.8" fill="#fff" opacity=".85"/></g></g>
</svg>`;
}

// 振って鳴らす鐘（金）
function bellSvg() {
  return `
<svg class="fk-bell-svg" viewBox="0 0 60 90" aria-hidden="true">
  <defs><linearGradient id="fkBellG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b9781a"/><stop offset=".35" stop-color="#ffe08a"/><stop offset=".6" stop-color="#f5b623"/><stop offset="1" stop-color="#8a5212"/></linearGradient></defs>
  <g class="fk-bell-swing">
    <rect x="25" y="4" width="10" height="34" rx="4" fill="#a8642c" stroke="#4a2412" stroke-width="2.2"/>
    <path d="M30 34 C17 34 14 48 13 60 C12 70 6 72 6 76 L54 76 C54 72 48 70 47 60 C46 48 43 34 30 34 Z" fill="url(#fkBellG)" stroke="#4a2412" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M14 66 L46 66" stroke="#b9781a" stroke-width="2"/>
    <circle cx="30" cy="80" r="5" fill="#b9781a" stroke="#4a2412" stroke-width="2"/>
    <path d="M20 46 C21 40 24 38 27 38" stroke="#fff6d0" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;
}

// 奥の棚に飾った景品（狐のお面・大輪の花・笠・リボン）
function shelfSvg() {
  return `
<svg class="fk-shelf-svg" viewBox="0 0 200 74" aria-hidden="true">
  <g stroke="#4a2412" stroke-width="2" stroke-linejoin="round">
    <g transform="translate(26 36)">
      <path d="M-15 -10 L-11 -24 L-4 -14 L4 -14 L11 -24 L15 -10 C18 2 10 18 0 20 C-10 18 -18 2 -15 -10 Z" fill="#fffaf0"/>
      <path d="M-9 -19 L-7 -13 M9 -19 L7 -13" stroke="#e8333b" stroke-width="2.4"/>
      <path d="M-10 -4 Q-6 -8 -2 -4 M10 -4 Q6 -8 2 -4" fill="none" stroke="#e8333b" stroke-width="2.2"/>
      <circle cx="0" cy="12" r="2.2" fill="#2e140a" stroke="none"/>
      <path d="M-4 -12 Q0 -17 4 -12" fill="none" stroke="#e8333b" stroke-width="2"/>
    </g>
    <g transform="translate(74 34)">
      ${[0, 60, 120, 180, 240, 300].map((d) => `<ellipse rx="8" ry="12" transform="rotate(${d}) translate(0 -10)" fill="#ff86c0"/>`).join('')}
      <circle r="7" fill="#ffe08a"/>
      <circle r="3" fill="#f5b623" stroke="none"/>
    </g>
    <g transform="translate(124 40)">
      <path d="M-24 10 L0 -16 L24 10 Q0 16 -24 10 Z" fill="#d9b36a"/>
      <path d="M-12 -3 L0 -16 L12 -3" fill="none" stroke="#a8803a" stroke-width="1.6"/>
      <path d="M-18 4 L0 -16 L18 4" fill="none" stroke="#a8803a" stroke-width="1.4"/>
      <circle cy="-16" r="2.6" fill="#e8333b"/>
    </g>
    <g transform="translate(172 38)">
      <path d="M0 0 L-18 -11 Q-22 0 -18 11 Z" fill="#e8404a"/>
      <path d="M0 0 L18 -11 Q22 0 18 11 Z" fill="#e8404a"/>
      <path d="M-2 2 L-10 18 L-5 17 L-1 4 Z M2 2 L10 18 L5 17 L1 4 Z" fill="#c22a33"/>
      <circle r="5" fill="#ff6a5c"/>
    </g>
  </g>
  <rect x="2" y="58" width="196" height="9" rx="2.5" fill="#b97a44" stroke="#4a2412" stroke-width="2.2"/>
  <path d="M20 67 L24 74 M180 67 L176 74" stroke="#4a2412" stroke-width="4" stroke-linecap="round"/>
</svg>`;
}

function svgFrom(markup) {
  const box = document.createElement('div');
  box.innerHTML = markup; // 固定の絵だけ（名前・景品の名は入れない）
  return box.firstElementChild;
}

function coin(cls = 'fk-coin') {
  return el('span', cls);
}

// 玉の色の小さな丸（景品表・当たりの見出し）
function ballChip(rarity) {
  return el('span', `fk-chip-ball ball-${rarity}`);
}

function getArmy() {
  return appState.army && Array.isArray(appState.army.slots) ? appState.army : newArmy();
}

export function mount(root, params = {}) {
  let ward = loadWardrobe();
  let flow = IDLE;
  let last = null; // 直前の当たり { ball, prize, duplicate, via }
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  let stage = null; // 当たりの3D小窓（いつも1つまで）
  let reveal = null; // 当たりのパネル
  let gone = false;
  const army = getArmy();
  const roleOf = (i) => army.slots[i] ?? 'melee';
  const potionOf = (i) => army.potions?.[i] ?? null;

  const screen = el('div', 'menu-screen fs-screen fk-screen');
  mountPetals(screen, 6);

  // ---- 上の段：もどる・小判 ----
  const top = el('div', 'fk-top');
  const back = el('button', 'fs-back fk-back', 'もどる');
  back.type = 'button';
  back.addEventListener('click', () => showScreen('title'));
  const purse = el('div', 'fk-purse');
  purse.setAttribute('aria-live', 'polite');
  const purseNum = el('span', 'fk-purse-num');
  purse.append(coin(), el('span', 'fk-purse-label', '小判'), purseNum);
  top.append(back, purse);

  // ---- 屋台 ----
  const stall = el('div', 'fk-stall');
  const sign = el('div', 'fk-sign');
  sign.append(el('span', 'fk-sign-text', '福引所'));
  const awning = el('div', 'fk-awning');
  const lanternL = el('div', 'fk-lantern l');
  const lanternR = el('div', 'fk-lantern r');
  for (const l of [lanternL, lanternR]) l.append(el('span', 'fk-lantern-text', '福'));
  const inside = el('div', 'fk-inside');
  // 景品表（玉の色と等）
  const board = el('div', 'fk-board');
  board.append(el('div', 'fk-board-title', '景品'));
  for (const r of ['gold', 'red', 'blue', 'white']) {
    const row = el('div', 'fk-board-row');
    row.append(ballChip(r), el('span', 'fk-board-rank', BALL_RANK[r]));
    board.append(row);
  }
  const shelf = el('div', 'fk-shelf');
  shelf.append(svgFrom(shelfSvg()));
  const rays = el('div', 'fk-rays');
  const machine = el('div', 'fk-machine');
  const svg = svgFrom(machineSvg());
  machine.append(svg);
  const ballG = svg.querySelector('.fk-ball');
  const bell = el('div', 'fk-bell');
  bell.append(svgFrom(bellSvg()));
  const cheer = el('div', 'fk-cheer');
  cheer.setAttribute('aria-live', 'polite');
  inside.append(board, shelf, rays, machine, bell, cheer);
  const counter = el('div', 'fk-counter');
  const price = el('div', 'fk-price');
  price.append(el('span', 'fk-price-small', '一回'), coin('fk-coin small'), el('span', 'fk-price-num', `小判${PULL_COST}`));
  counter.append(price);
  stall.append(lanternL, lanternR, sign, awning, inside, counter);

  // ---- 天井のめやす・かけら ----
  const info = el('div', 'fk-info');
  const pity = el('div', 'fk-pity');
  const shardBox = el('div', 'fk-shards');
  const shardLabel = el('span', 'fk-shards-label');
  const shardBar = el('span', 'fk-shards-bar');
  const shardFill = el('span', 'fk-shards-fill');
  shardBar.append(shardFill);
  const exBtn = el('button', 'fk-ex', '交換');
  exBtn.type = 'button';
  exBtn.addEventListener('click', () => openExchange());
  shardBox.append(el('span', 'fk-shard-icon'), shardLabel, shardBar, exBtn);
  info.append(pity, shardBox);

  // ---- 回すボタン ----
  const spinBtn = el('button', 'fs-btn big fk-spin');
  spinBtn.type = 'button';
  spinBtn.dataset.noClickSound = '1'; // ガラガラの音を鳴らすので、ぽこっは鳴らさない
  spinBtn.append(el('span', 'menu-btn-main fk-spin-main', 'ガラガラ回す'));
  const spinSub = el('span', 'menu-btn-sub fk-spin-sub');
  spinBtn.append(spinSub);
  const poor = el('div', 'fk-poor', '小判が足りないよ（ステージで勝つともらえる）');
  poor.setAttribute('role', 'status');
  spinBtn.addEventListener('click', () => onSpin());

  screen.append(top, stall, info, spinBtn, poor);
  root.appendChild(screen);

  function paint() {
    purseNum.textContent = String(ward.koban);
    pity.textContent = pityText(ward);
    shardLabel.textContent = `かけら ${shardText(ward)}`;
    shardFill.style.width = `${Math.min(100, (ward.shards / SHARDS_PER_EXCHANGE) * 100)}%`;
    const canEx = ward.shards >= SHARDS_PER_EXCHANGE && PRIZES.some((p) => !ward.owned.includes(p.id));
    exBtn.disabled = !canEx;
    exBtn.classList.toggle('ready', canEx);
    const busy = flow.phase !== 'idle';
    const enough = ward.koban >= PULL_COST;
    spinBtn.disabled = busy;
    spinBtn.classList.toggle('poor', !enough);
    spinBtn.setAttribute('aria-disabled', !enough || busy ? 'true' : 'false');
    spinSub.textContent = flow.phase === 'spinning' ? 'ガラガラ…' : `1回 小判${PULL_COST}`;
    poor.classList.toggle('show', !enough && !busy);
  }

  // ---- 回す ----
  function onSpin() {
    const r = fukubikiStep(flow, { type: 'spin', koban: ward.koban });
    if (r.notice === 'koban') {
      sfx.play('tap');
      poor.classList.remove('nudge');
      void poor.offsetWidth; // アニメーションをもう一度
      poor.classList.add('nudge');
    }
    if (r.action !== 'pull') return;
    flow = r.state;
    const force = import.meta.env.DEV && params.forceBall ? params.forceBall : null; // 開発・撮影用だけ
    const res = pull(ward, force ? forcedRng(force, ward) : Math.random);
    if (res.error) {
      flow = fukubikiStep(flow, { type: 'fail' }).state;
      paint();
      return;
    }
    ward = res.st;
    saveWardrobe(ward); // すぐ保存（途中で離れても結果は残る）
    last = { ball: res.ball, prize: res.prize, duplicate: res.duplicate, via: 'pull' };
    paint();
    playSpin(last);
  }

  function resetMachine() {
    screen.classList.remove('fk-spinning', 'fk-dropping', 'fk-landed', 'fk-gold', 'fk-red');
    cheer.textContent = '';
    cheer.className = 'fk-cheer';
    ballG.removeAttribute('data-ball');
    screen.querySelectorAll('.fk-confetti').forEach((c) => c.remove());
  }

  function playSpin(hit) {
    resetMachine();
    void screen.offsetWidth;
    screen.classList.add('fk-spinning');
    sfx.play('garagara');
    later(() => {
      screen.classList.remove('fk-spinning');
      ballG.dataset.ball = hit.ball;
      screen.classList.add('fk-dropping');
      later(() => sfx.play('ballDrop'), Math.round(DROP_MS * 0.5));
      later(() => land(hit), DROP_MS);
    }, SPIN_MS);
  }

  function land(hit) {
    screen.classList.remove('fk-dropping');
    screen.classList.add('fk-landed');
    cheer.textContent = `${BALL_NAME[hit.ball]}の玉！ ${BALL_CHEER[hit.ball]}`;
    cheer.className = `fk-cheer show ball-${hit.ball}`;
    if (hit.ball === 'gold') {
      screen.classList.add('fk-gold');
      sfx.play('goldBell');
      if (!reducedMotion()) confetti(screen, 42);
    } else if (hit.ball === 'red') {
      screen.classList.add('fk-red');
      sfx.play('discovery');
    } else {
      sfx.play('bonusCard', hit.ball === 'blue' ? 4 : 1);
    }
    later(() => {
      flow = fukubikiStep(flow, { type: 'time' }).state;
      openReveal(hit);
    }, HOLD_MS[hit.ball] ?? 500);
  }

  // ---- 当たりのパネル ----
  function openReveal(hit) {
    closeReveal(false);
    const { prize } = hit;
    const wrap = el('div', `fk-reveal ball-${hit.ball}`);
    const veil = el('div', 'fk-veil');
    const panel = el('div', 'fk-panel fs-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', `当たり：${prize.name}`);
    const glow = el('div', 'fk-panel-rays');
    const head = el('div', 'fk-r-head');
    head.append(ballChip(hit.ball), el('span', 'fk-r-ball', hit.via === 'exchange' ? 'かけらで交換！' : `${BALL_NAME[hit.ball]}の玉・${BALL_RANK[hit.ball]}`));
    const name = el('div', `fk-r-name fs-title${hit.ball === 'gold' ? ' gold' : ''}`, prize.name);
    const slot = el('div', 'fk-r-slot');
    slot.append(el('span', 'fs-tag', SLOT_NAMES[prize.slot]));
    const stageBox = el('div', 'fk-r-stage');
    const caption = el('div', 'fk-r-caption');
    const status = el('div', 'fk-r-status');
    if (hit.duplicate) {
      status.append(el('span', 'fk-shard-icon'), el('span', null, `もう持っていたので かけら +1（いま ${shardText(ward)}）`));
    } else {
      status.textContent = hit.via === 'exchange' ? 'あたらしい景品と交換したよ！' : 'あたらしい景品をゲット！';
      status.classList.add('new');
    }
    const picker = el('div', 'fk-picker');
    const pickerNote = el('div', 'fk-picker-note', 'だれに付ける？');
    const pieces = el('div', 'fk-pieces');
    picker.append(pickerNote, pieces);
    const buttons = el('div', 'fk-r-buttons');
    const tryBtn = el('button', 'menu-btn primary fk-try', 'つけてみる');
    tryBtn.type = 'button';
    const closeBtn = el('button', 'menu-btn fk-close', 'とじる');
    closeBtn.type = 'button';
    buttons.append(tryBtn, closeBtn);
    panel.append(glow, head, name, slot, stageBox, caption, status, picker, buttons);
    wrap.append(veil, panel);
    screen.append(wrap);

    // 見せる鬼：はじめは作戦の1体目に、いまの着せかえ＋景品を足した姿（まだ付けてはいない）
    let shown = 0;
    const lookWith = (i) => ({ ...ward.looks[i], [prize.slot]: prize.id });
    const showName = (i, looks) => ward.names[i] || (looks.tag ? nameOf(ward, i, roleOf(i)) : ''); // 名札の景品は名前がなくても役職名で見せる
    const stageOpts = (i, looks) => ({ key: `red-${roleOf(i)}`, looks, name: showName(i, looks), tagStyle: tagStyleOf(looks), potion: potionOf(i) });
    stage = mountOniStage(stageBox, { ...stageOpts(0, lookWith(0)), turn: true });
    caption.textContent = `${nameOf(ward, 0, roleOf(0))}に付けてみると…`;

    function renderPieces() {
      pieces.replaceChildren();
      for (let i = 0; i < army.slots.length && i < 10; i++) {
        const role = roleOf(i);
        const wearing = ward.looks[i]?.[prize.slot] === prize.id;
        const b = el('button', `fk-piece role-${role}${wearing ? ' wearing' : ''}${i === shown ? ' shown' : ''}`);
        b.type = 'button';
        const dot = el('span', 'fk-piece-dot');
        dot.append(el('span', 'fk-piece-glyph', ROLE_GLYPH[role] ?? '?'));
        b.append(dot, el('span', 'fk-piece-name', nameOf(ward, i, role)));
        b.setAttribute('aria-label', `${nameOf(ward, i, role)}${wearing ? '（付けている）' : ''}`);
        b.setAttribute('aria-pressed', wearing ? 'true' : 'false');
        b.addEventListener('click', () => {
          ward = setLook(ward, i, prize.slot, prize.id);
          saveWardrobe(ward);
          shown = i;
          sfx.play('tap');
          stage?.set(stageOpts(i, { ...ward.looks[i] }));
          caption.textContent = `${nameOf(ward, i, role)}に付けたよ！`;
          caption.classList.add('done');
          renderPieces();
        });
        pieces.append(b);
      }
    }

    tryBtn.addEventListener('click', () => {
      panel.classList.add('picking');
      renderPieces();
      tryBtn.remove();
    });
    const close = () => closeReveal(true);
    closeBtn.addEventListener('click', close);
    veil.addEventListener('click', close);
    reveal = { wrap };
    requestAnimationFrame(() => wrap.classList.add('open'));
  }

  function closeReveal(user) {
    if (stage) { stage.dispose(); stage = null; }
    if (reveal) { reveal.wrap.remove(); reveal = null; }
    if (!user) return;
    flow = fukubikiStep(flow, { type: 'close' }).state;
    resetMachine();
    paint();
  }

  // ---- かけらで交換 ----
  function openExchange() {
    if (flow.phase !== 'idle' || ward.shards < SHARDS_PER_EXCHANGE) return;
    const list = PRIZES.filter((p) => !ward.owned.includes(p.id));
    const veil = el('div', 'fk-veil fk-ex-veil');
    const sheet = el('div', 'fk-ex-sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'かけらで交換');
    sheet.append(el('div', 'fk-ex-title', 'かけらで交換'), el('div', 'fk-ex-text', `かけら${SHARDS_PER_EXCHANGE}こで、好きな景品と1つ交換できるよ`));
    const grid = el('div', 'fk-ex-grid');
    let pick = null;
    const ok = el('button', 'menu-btn primary fk-ex-ok', '景品をえらんでね');
    ok.type = 'button';
    ok.disabled = true;
    const cancel = el('button', 'menu-btn fk-ex-cancel', 'やめる');
    cancel.type = 'button';
    for (const p of list) {
      const b = el('button', `ds-prize rare-${p.rarity} fk-ex-item`);
      b.type = 'button';
      const ball = el('span', 'ds-ball');
      const c = p.look.color ?? p.look.paper;
      if (c !== undefined) ball.style.setProperty('--ball', hex(c));
      if (p.look.gold) ball.classList.add('gold');
      b.append(ball, el('span', 'ds-prize-name', p.name), el('span', 'fk-ex-slot', SLOT_NAMES[p.slot]));
      b.setAttribute('aria-label', `${SLOT_NAMES[p.slot]}の${p.name}（${BALL_NAME[p.rarity]}の玉）`);
      b.addEventListener('click', () => {
        pick = p;
        grid.querySelectorAll('.fk-ex-item').forEach((x) => x.classList.toggle('worn', x === b));
        ok.disabled = false;
        ok.textContent = `「${p.name}」と交換する`;
        sfx.play('tap');
      });
      grid.append(b);
    }
    const shut = () => { veil.remove(); sheet.remove(); };
    ok.addEventListener('click', () => {
      if (!pick) return;
      const next = exchange(ward, pick.id);
      if (!next) return;
      ward = next;
      saveWardrobe(ward);
      shut();
      // 交換は回さずにすぐ当たりのパネルへ
      flow = fukubikiStep(flow, { type: 'exchange' }).state;
      last = { ball: pick.rarity, prize: pick, duplicate: false, via: 'exchange' };
      sfx.play('discovery');
      paint();
      openReveal(last);
    });
    cancel.addEventListener('click', shut);
    veil.addEventListener('click', shut);
    const foot = el('div', 'fk-ex-foot');
    foot.append(ok, cancel);
    sheet.append(grid, foot);
    screen.append(veil, sheet);
  }

  // ---- はじめてのおまけ ----
  function maybeGift() {
    const g = claimGift(ward);
    if (!g.amount) return;
    ward = g.st;
    saveWardrobe(ward);
    paint();
    const wrap = el('div', 'fk-gift');
    const card = el('div', 'fk-gift-card fs-panel');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'はじめてのおまけ');
    const coins = el('div', 'fk-gift-coins');
    for (let i = 0; i < 3; i++) coins.append(coin('fk-coin big'));
    const ok = el('button', 'menu-btn primary fk-gift-ok', 'ありがとう！');
    ok.type = 'button';
    card.append(el('div', 'fk-gift-title fs-title', 'はじめてのおまけ'), coins, el('div', 'fk-gift-amount', `小判 +${FIRST_GIFT}`), el('div', 'fk-gift-text', 'ようこそ福引所へ！ これで2回まわせるよ'), ok);
    wrap.append(el('div', 'fk-veil'), card);
    screen.append(wrap);
    sfx.play('discovery');
    ok.addEventListener('click', () => wrap.remove());
  }

  paint();
  maybeGift();
  requestAnimationFrame(() => { if (!gone) params.onReady?.(); });

  return () => {
    gone = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    if (stage) { stage.dispose(); stage = null; }
    screen.remove();
  };
}

// 金の玉の紙ふぶき（短く。終わったら消える）
function confetti(screen, n) {
  const box = el('div', 'fk-confetti');
  const colors = ['#ffd23f', '#ff6a5c', '#ffb7d0', '#fff6d0', '#4cc38a', '#3f86ef', '#f5b623'];
  for (let i = 0; i < n; i++) {
    const p = el('span', `fk-paper${i % 3 === 0 ? ' round' : ''}`);
    p.style.setProperty('--x', `${(Math.random() * 100).toFixed(1)}%`);
    p.style.setProperty('--dx', `${(Math.random() * 120 - 60).toFixed(0)}px`);
    p.style.setProperty('--rot', `${(Math.random() * 900 - 450).toFixed(0)}deg`);
    p.style.setProperty('--delay', `${(Math.random() * 0.35).toFixed(2)}s`);
    p.style.setProperty('--dur', `${(1.5 + Math.random() * 0.9).toFixed(2)}s`);
    p.style.background = colors[i % colors.length];
    box.append(p);
  }
  screen.append(box);
  setTimeout(() => box.remove(), 3200);
}

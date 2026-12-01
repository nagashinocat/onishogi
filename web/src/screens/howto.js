// 遊び方：作戦（編成・陣形・将と軍師・計略と薬・動きの優先・計略の場所・必殺技）→ 戦闘（タップで移動・号令・計略と必殺技・陣形技・吹っ飛ばし技・地形・城攻め・勝ち方）を、
// 図つきの短いページで見せる。左右のスワイプか「まえへ」「つぎへ」でめくる。
// params: { page?（はじめのページ。開発・撮影用）, onReady? }
import '../ui/menu.css';
import '../ui/festival.css';
import '../ui/howto.css';
import { showScreen } from '../router.js';
import { el } from '../ui/dom.js';
import { HOWTO_PAGES, HOWTO_CREDIT } from '../game/howtoPages.js';
import { mountPetals } from '../ui/petals.js';
import { ULTIMATE_RULES } from '../../../src/sim/constants.js';
import { STANCE_ICONS, STANCE_COLORS } from '../ui/stanceIcons.js';
import { cardIconSvg } from '../ui/cardArt.js';
import { rallyLabel } from '../game/text.js';

const SWIPE_PX = 40;
const RED = '#ff6b6b', BLUE = '#5a9bff', INK = '#3a3550', GOLD = '#ffd23f';
const ROLE = {
  melee: ['近', '#ff9a76', '近接'], balance: ['盾', '#f0b93a', 'バランス'],
  ranged: ['弓', '#4cc38a', '遠距離'], healer: ['薬', '#b48cf2', 'ヒーラー'],
};
const POTION = { heal: '#ff7eb6', poison: '#3ccf4e', bomb: '#2e2a33' };

// ---- 図の部品（すべて自前の文字列。外から来た文字は入れない） ----
const txt = (x, y, s, size = 13, fill = INK, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="900" fill="${fill}" text-anchor="middle" ${extra}>${s}</text>`;
const crown = (x, y, s = 1) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M-11 4 L-13 -8 L-5 -2 L0 -11 L5 -2 L13 -8 L11 4 Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`;
const fan = (x, y) =>
  `<path transform="translate(${x} ${y})" d="M0 6 L-12 -6 A14 14 0 0 1 12 -6 Z" fill="#fff" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path transform="translate(${x} ${y})" d="M0 6 L-6 -10 M0 6 L0 -11 M0 6 L6 -10" stroke="${INK}" stroke-width="1"/>`;
function token(x, y, role, { team = 'red', r = 15, mark = '' } = {}) {
  const [g, c] = ROLE[role];
  const ring = team === 'red' ? RED : BLUE;
  let s = `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${ring}" stroke-width="3.5"/>`;
  s += txt(x, y + r * 0.36, g, r, '#fff', `stroke="${INK}" stroke-width="0.6"`);
  if (mark === 'crown') s += crown(x, y - r - 4, 0.8);
  if (mark === 'fan') s += fan(x, y - r - 3);
  if (mark === '?') s += `<circle cx="${x + r * 0.8}" cy="${y - r * 0.8}" r="8" fill="${INK}"/>${txt(x + r * 0.8, y - r * 0.8 + 4, '?', 12, '#fff')}`;
  return s;
}
const bottle = (x, y, color, label) =>
  `<g transform="translate(${x} ${y})"><rect x="-5" y="-26" width="10" height="9" rx="2" fill="#c9a27a" stroke="${INK}" stroke-width="1.5"/>` +
  `<path d="M-6 -18 L6 -18 L6 -12 Q18 -6 18 6 Q18 20 0 20 Q-18 20 -18 6 Q-18 -6 -6 -12 Z" fill="${color}" stroke="${INK}" stroke-width="2"/>` +
  `<ellipse cx="-7" cy="0" rx="3" ry="6" fill="#fff8"/></g>${txt(x, y + 40, label, 13)}`;
const arrow = (x1, y1, x2, y2, color = INK, w = 2.5) => {
  const a = Math.atan2(y2 - y1, x2 - x1), h = 8;
  const p = (ang) => `${x2 - h * Math.cos(a + ang)},${y2 - h * Math.sin(a + ang)}`;
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/><polygon points="${x2},${y2} ${p(0.45)} ${p(-0.45)}" fill="${color}"/>`;
};
const finger = (x, y) =>
  `<g transform="translate(${x} ${y}) rotate(-20)"><rect x="-7" y="0" width="14" height="34" rx="7" fill="#ffe2c8" stroke="${INK}" stroke-width="2"/><rect x="-14" y="22" width="28" height="30" rx="10" fill="#ffe2c8" stroke="${INK}" stroke-width="2"/></g>`;
const ripple = (x, y, color = RED) =>
  `<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="${color}" stroke-width="3"/><circle cx="${x}" cy="${y}" r="17" fill="none" stroke="${color}" stroke-width="2" opacity="0.5"/>`;
const field = (x, y, w, h) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="#a9e690" stroke="#6fb85e" stroke-width="2"/>`;
const fort = (x, y, color) =>
  `<g transform="translate(${x} ${y})"><rect x="-16" y="-10" width="32" height="18" rx="3" fill="${color}" stroke="${INK}" stroke-width="2"/><path d="M-20 -10 L0 -24 L20 -10 Z" fill="#8a5a3a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/></g>`;
const button = (x, y, w, h, label, { fill = '#5a4a2a', stroke = GOLD, color = '#fff4c8', glow = false } = {}) =>
  (glow ? `<rect x="${x - 5}" y="${y - 5}" width="${w + 10}" height="${h + 10}" rx="14" fill="${GOLD}" opacity="0.45"/>` : '') +
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>${txt(x + w / 2, y + h / 2 + 5, label, 14, color)}`;

// 自前の SVG 文字列（マークやカードの印）を、図の中の (x, y) に大きさ size で置く
const icon = (svgText, x, y, size) => svgText.replace('<svg ', `<svg x="${x}" y="${y}" width="${size}" height="${size}" `);

const ART = {
  roles() {
    // 3すくみの三角と、離れたところにヒーラー
    const P = { melee: [80, 46], balance: [140, 150], ranged: [20, 150] };
    let s = '';
    s += arrow(94, 62, 128, 128, RED);
    s += arrow(118, 152, 46, 152, RED);
    s += arrow(28, 128, 64, 64, RED);
    s += txt(124, 92, '強い', 11, RED) + txt(80, 172, '強い', 11, RED) + txt(36, 92, '強い', 11, RED);
    for (const [k, [x, y]] of Object.entries(P)) s += token(x, y, k, { r: 19 }) + txt(x, y + 36, ROLE[k][2], 12);
    s += token(240, 96, 'healer', { r: 22 }) + txt(240, 136, ROLE.healer[2], 12);
    s += bottle(286, 96, POTION.heal, '');
    return s;
  },
  formation() {
    let s = `<rect x="40" y="20" width="220" height="150" rx="12" fill="#fff9" stroke="#8a7cc0" stroke-width="2" stroke-dasharray="6 5"/>`;
    s += txt(150, 14, '▲ 敵陣のほう', 11, '#6d6488');
    const pos = [[150, 50, 'melee'], [110, 64, 'melee'], [190, 64, 'melee'], [80, 96, 'balance'], [150, 96, 'balance'], [220, 96, 'balance'],
      [110, 130, 'ranged'], [190, 130, 'ranged'], [150, 150, 'healer']];
    for (const [x, y, r] of pos) s += token(x, y, r, { r: 13 });
    s += `<circle cx="250" cy="150" r="13" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="3 3"/>`;
    s += arrow(250, 150, 224, 140, INK, 2);
    s += token(222, 138, 'ranged', { r: 13 });
    s += finger(228, 140);
    s += `<rect x="40" y="186" width="120" height="26" rx="13" fill="${GOLD}" stroke="${INK}" stroke-width="2"/>${txt(100, 204, '陣形ボーナス', 13)}`;
    s += txt(222, 204, '光る！', 14, '#e07020');
    return s;
  },
  general() {
    let s = txt(80, 24, '自軍', 13, RED) + txt(240, 24, '敵軍', 13, BLUE);
    s += token(56, 92, 'balance', { r: 22, mark: 'crown' }) + txt(56, 136, '将', 15);
    s += token(118, 92, 'healer', { r: 22, mark: 'fan' }) + txt(118, 136, '軍師', 15);
    s += `<line x1="160" y1="40" x2="160" y2="190" stroke="#8a7cc0" stroke-width="2" stroke-dasharray="5 5"/>`;
    s += token(206, 92, 'melee', { team: 'blue', r: 18, mark: '?' }) + token(268, 92, 'balance', { team: 'blue', r: 18, mark: '?' });
    s += token(237, 150, 'ranged', { team: 'blue', r: 18, mark: '?' });
    s += txt(240, 196, 'どれが将？', 13, BLUE);
    s += txt(86, 172, '討たれたら負け', 12, '#c04848');
    return s;
  },
  scheme() {
    let s = `<rect x="12" y="14" width="150" height="120" rx="14" fill="#fff" stroke="${GOLD}" stroke-width="3"/>`;
    s += txt(87, 40, '鬨の声', 17);
    s += txt(87, 60, '必要：バランス・ヒーラー', 10, '#6d6488');
    s += token(60, 96, 'balance', { r: 16 }) + token(114, 96, 'healer', { r: 16 });
    s += txt(87, 150, '鬼を割り振る', 12);
    s += bottle(200, 70, POTION.heal, '回復');
    s += bottle(248, 70, POTION.poison, '毒');
    s += bottle(296, 70, POTION.bomb, '火薬');
    s += txt(248, 150, 'ヒーラーの薬', 12);
    s += `<path d="M20 172 h290" stroke="#d6cdef" stroke-width="2"/>`;
    s += txt(160, 200, '計略は軍師が使う（1つにつき1回）', 12, '#6d6488');
    return s;
  },
  ultimate() {
    let s = '';
    for (let i = 0; i < ULTIMATE_RULES.minCount; i++) s += token(50 + i * 55, 60, 'melee', { r: 20 });
    s += txt(160, 106, `同じ役職が${ULTIMATE_RULES.minCount}体`, 14);
    s += arrow(160, 118, 160, 142, INK);
    s += button(70, 150, 180, 44, '必殺 バーサーカー', { fill: '#e0484a', stroke: '#ffe08a', color: '#fff', glow: true });
    return s;
  },
  tap() {
    let s = field(70, 6, 180, 200) + fort(160, 194, RED) + fort(160, 26, BLUE);
    const ox = [[120, 168], [150, 172], [180, 166], [135, 150], [170, 152]];
    for (const [x, y] of ox) s += arrow(x, y, x + (205 - x) * 0.35, y + (84 - y) * 0.35, '#c04848', 2) + `<circle cx="${x}" cy="${y}" r="7" fill="${RED}" stroke="#fff" stroke-width="2"/>`;
    s += ripple(205, 84) + finger(212, 88);
    s += `<rect x="262" y="40" width="50" height="128" rx="10" fill="#1b1a24"/>`;
    s += `<rect x="279" y="54" width="16" height="84" rx="8" fill="#0008" stroke="#fff5"/><rect x="279" y="96" width="16" height="42" rx="8" fill="#5ee06a"/>`;
    s += txt(287, 158, '待ち', 11, '#fff');
    return s;
  },
  buttons() {
    let s = field(10, 6, 300, 120);
    // 仕掛けておいた場所に、岩が落ちる
    s += `<circle cx="200" cy="64" r="32" fill="${GOLD}" opacity="0.35" stroke="${GOLD}" stroke-width="3" stroke-dasharray="6 4"/>`;
    s += icon(cardIconSvg('scheme', 'rakuseki'), 178, 42, 44);
    s += txt(96, 56, '仕掛けた場所で', 13) + txt(96, 76, 'ドーン！', 15, '#e07020');
    s += `<rect x="10" y="134" width="300" height="70" rx="12" fill="#1b1a24"/>`;
    s += button(22, 148, 96, 42, '落石', { fill: GOLD, stroke: '#fff', color: '#2a2010' });
    s += finger(80, 166);
    s += button(126, 148, 70, 42, '火計');
    s += button(204, 148, 96, 42, '必殺技', { fill: '#e0484a', stroke: '#ffe08a', color: '#fff', glow: true });
    return s;
  },
  stance() {
    // 駒と4つのマーク、自動の境目
    let s = `<rect x="14" y="14" width="150" height="180" rx="12" fill="#a9e690" stroke="#6fb85e" stroke-width="2"/>`;
    s += txt(89, 30, '▲ 敵陣', 11, '#3a5a40');
    const ps = [[89, 58, 'melee', 'attack'], [55, 92, 'melee', 'attack'], [123, 92, 'balance', 'siege'], [55, 150, 'ranged', 'guardFort'], [123, 150, 'healer', 'guardAlly']];
    for (const [x, y, r, st] of ps) s += token(x, y, r, { r: 15 }) + icon(STANCE_ICONS[st], x - 22, y + 2, 18);
    s += `<line x1="20" y1="121" x2="158" y2="121" stroke="#fff" stroke-width="2" stroke-dasharray="5 4"/>`;
    s += txt(140, 116, '攻め', 10, '#3a5a40') + txt(140, 136, '守り', 10, '#3a5a40');
    const rows = [['attack', '敵兵優先'], ['siege', '砦優先'], ['guardFort', '砦守り優先'], ['guardAlly', '味方守り優先']];
    rows.forEach(([st, label], i) => {
      const y = 36 + i * 44;
      s += `<rect x="178" y="${y - 18}" width="132" height="36" rx="10" fill="#fff" stroke="${STANCE_COLORS[st]}" stroke-width="2.5"/>`;
      s += icon(STANCE_ICONS[st], 184, y - 12, 24) + txt(258, y + 5, label, 13);
    });
    return s;
  },
  place() {
    // 小さな地図をタップして、計略のアイコンを置く
    let s = `<rect x="40" y="8" width="100" height="200" rx="10" fill="#a8f08a" stroke="#6fb85e" stroke-width="2"/>`;
    s += `<rect x="40" y="96" width="100" height="40" fill="#4fb86a"/>`;
    s += `<circle cx="90" cy="22" r="8" fill="${BLUE}" stroke="#fff" stroke-width="2"/><circle cx="90" cy="194" r="8" fill="${RED}" stroke="#fff" stroke-width="2"/>`;
    s += `<rect x="56" y="150" width="68" height="34" fill="#fff6" stroke="${RED}" stroke-width="2" stroke-dasharray="5 3"/>`;
    s += `<circle cx="104" cy="104" r="22" fill="${GOLD}" opacity="0.35" stroke="#ff7a45" stroke-width="2" stroke-dasharray="4 3"/>`;
    s += `<circle cx="104" cy="104" r="12" fill="${GOLD}" stroke="#ff7a45" stroke-width="2"/>` + icon(cardIconSvg('scheme', 'kakei'), 94, 94, 20);
    s += finger(112, 108);
    s += arrow(88, 160, 100, 122, '#c04848', 2);
    s += txt(236, 60, '鬼がそろったら', 13) + txt(236, 80, '地図をタップ', 15, '#e07020');
    s += txt(236, 128, '開戦すると、担当が', 12) + txt(236, 146, 'そこへ行って待つ', 12);
    s += txt(236, 186, '相手には見えない', 12, '#6d6488');
    return s;
  },
  rally() {
    let s = field(10, 6, 300, 112) + fort(160, 26, BLUE);
    for (const [x, y] of [[110, 98], [140, 92], [170, 96], [200, 90], [228, 100]]) {
      s += arrow(x, y, x + (160 - x) * 0.45, y - 40, '#c04848', 2) + `<circle cx="${x}" cy="${y}" r="7" fill="${RED}" stroke="#fff" stroke-width="2"/>`;
    }
    s += `<rect x="10" y="128" width="300" height="80" rx="12" fill="#1b1a24"/>`;
    const st = ['attack', 'siege', 'guardFort', 'guardAlly'];
    // 文字は戦闘画面の号令ボタンと同じ（rallyLabel）。長い名前は字を小さくして、ボタンの中に収める
    st.forEach((k, i) => {
      const x = 14 + i * 74;
      const on = k === 'siege';
      const label = rallyLabel(k);
      const size = Math.min(11, 50 / [...label].length);
      s += `<rect x="${x}" y="140" width="70" height="40" rx="9" fill="${on ? STANCE_COLORS[k] : '#3a3448'}" stroke="${on ? '#fff' : STANCE_COLORS[k]}" stroke-width="2.5"/>`;
      s += icon(STANCE_ICONS[k], x + 3, 153, 14) + txt(x + 43.5, 165, label, size, '#fff');
    });
    s += `<rect x="18" y="188" width="284" height="8" rx="4" fill="#0008"/><rect x="18" y="188" width="90" height="8" rx="4" fill="#8a86a6"/>`;
    s += finger(96, 162);
    return s;
  },
  skill() {
    let s = `<rect x="10" y="10" width="300" height="118" rx="14" fill="#1b1a24"/>`;
    s += txt(52, 34, '陣形技', 14, '#bfe4ff');
    const cards = [['連携攻撃', 'ツーマンセル', true], ['くさび突撃', '型どおりの魚鱗', true], ['突撃', '槍衾', false]];
    cards.forEach(([name, from, ok], i) => {
      const x = 20 + i * 98;
      s += `<rect x="${x}" y="46" width="90" height="72" rx="10" fill="${ok ? '#cfe7ff' : '#2c2a36'}" stroke="${ok ? '#3a9cff' : '#4a4658'}" stroke-width="2.5"/>`;
      s += txt(x + 45, 74, name, 13, ok ? '#fff35a' : '#8a86a0', ok ? 'stroke="#1f62b0" stroke-width="3" paint-order="stroke"' : '');
      s += txt(x + 45, 92, from, 9, ok ? '#1f3a70' : '#8a86a0') + txt(x + 45, 110, ok ? 'つかえる！' : 'つかった', 10, ok ? '#d6304a' : '#8a86a0');
    });
    s += finger(70, 96);
    s += `<rect x="10" y="140" width="300" height="66" rx="12" fill="#1b1a24"/>`;
    s += button(110, 152, 100, 42, '陣形技', { fill: '#2f62d0', stroke: '#bfe4ff', color: '#fff', glow: true });
    return s;
  },
  // 吹っ飛ばし技：回転斬り（つむじ風で外へ）・盾押し（衝撃波で前へ押す）・強射（光る太い矢で敵の砦のほうへ）
  knock() {
    const pop = (x, y, t, c) => txt(x, y, t, 15, '#fff', `stroke="${c}" stroke-width="5" paint-order="stroke" stroke-linejoin="round"`);
    const panel = (x) => `<rect x="${x}" y="8" width="98" height="176" rx="12" fill="#a9e690" stroke="#6fb85e" stroke-width="2"/>`;
    let s = panel(6) + panel(111) + panel(216);
    // 回転斬り：まん中の近接のまわりにつむじ風、青が外へ飛ぶ
    s += `<circle cx="55" cy="104" r="34" fill="#e6fbff" opacity="0.6" stroke="#7fd4f0" stroke-width="3" stroke-dasharray="14 8"/>`;
    s += `<path d="M30 92 A28 28 0 0 1 72 80" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M80 116 A28 28 0 0 1 40 130" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`;
    s += token(55, 104, 'melee', { r: 15 });
    s += arrow(30, 80, 18, 62, '#3a9cd0', 2.5) + token(22, 56, 'melee', { team: 'blue', r: 10 });
    s += arrow(80, 128, 92, 146, '#3a9cd0', 2.5) + token(90, 154, 'balance', { team: 'blue', r: 10 });
    s += pop(55, 36, 'ブンッ！', '#3ab8d8') + txt(55, 176, '回転斬り', 12);
    // 盾押し：盾を構えて、前の青を押し返す（上が敵陣）
    s += token(160, 140, 'balance', { r: 15 });
    s += `<path d="M138 116 Q160 102 182 116" fill="none" stroke="#ffd23f" stroke-width="5" stroke-linecap="round"/><path d="M142 104 Q160 92 178 104" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.8"/>`;
    s += arrow(160, 92, 160, 66, '#c08a2a', 2.5) + token(160, 58, 'melee', { team: 'blue', r: 11 });
    s += [[148, 84], [172, 80], [160, 76]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#e6d6b0"/>`).join('');
    s += pop(160, 36, 'ドンッ！', '#e0902a') + txt(160, 176, '盾押し', 12);
    // 強射：光る弓から太い矢。当たった青は自分の砦のほうへ
    s += `<circle cx="265" cy="150" r="20" fill="${GOLD}" opacity="0.45"/>` + token(265, 150, 'ranged', { r: 14 });
    s += `<line x1="265" y1="132" x2="265" y2="88" stroke="${GOLD}" stroke-width="9" stroke-linecap="round"/><line x1="265" y1="132" x2="265" y2="88" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`;
    s += `<circle cx="265" cy="80" r="9" fill="#fff" stroke="${GOLD}" stroke-width="3"/>` + token(265, 76, 'melee', { team: 'blue', r: 10 });
    s += arrow(265, 64, 265, 48, '#c08a2a', 2.5);
    s += pop(265, 36, 'ドーン！', '#f0a800') + txt(265, 176, '強射', 12);
    s += txt(160, 206, 'ボタンなし。自動で出る！', 13, '#6d6488');
    return s;
  },
  // 地形：深い川と橋（落ちる橋）、浅瀬、坂の上の鬼、茂みの中の見えない敵
  terrain() {
    let s = field(10, 8, 300, 200);
    // 川：左右は深い（濃い青）、まん中は浅瀬（薄い水色）
    s += `<rect x="10" y="78" width="120" height="40" fill="#3f86d8"/><rect x="190" y="78" width="120" height="40" fill="#3f86d8"/>`;
    s += `<rect x="130" y="78" width="60" height="40" fill="#9ee0ff"/>` + [140, 160, 178].map((x, i) => `<ellipse cx="${x}" cy="${88 + i * 9}" rx="5" ry="3" fill="#d8d2c4"/>`).join('');
    s += txt(106, 103, '深い川', 11, '#fff') + txt(160, 133, '浅瀬（遅い）', 11, '#2a6aa8');
    // 橋：左はかかっている、右は落ちた
    s += `<rect x="52" y="72" width="30" height="52" rx="3" fill="#c98f55" stroke="#5a3d22" stroke-width="2"/>` + [84, 96, 108].map((y) => `<line x1="52" y1="${y}" x2="82" y2="${y}" stroke="#8f5f33" stroke-width="2"/>`).join('');
    s += `<path d="M236 82 L250 96 L240 104 L262 118" stroke="#8f5f33" stroke-width="6" fill="none" stroke-linecap="round"/>`;
    s += txt(262, 74, 'ドボーン！', 13, '#fff', `stroke="#2f86d8" stroke-width="4" paint-order="stroke"`);
    // 坂と高台
    s += `<path d="M20 196 L20 160 L70 160 L100 196 Z" fill="#e2c79a" stroke="#b98a56" stroke-width="2"/>`;
    s += token(44, 150, 'melee', { r: 13 }) + arrow(60, 156, 110, 178, '#e04848', 3) + token(124, 184, 'melee', { team: 'blue', r: 13 });
    s += txt(186, 200, '坂の上は強い', 11);
    // 茂み：敵は遠くからは見えない
    s += `<ellipse cx="262" cy="172" rx="38" ry="22" fill="#7fcf68" stroke="#4f9a44" stroke-width="2"/>`;
    s += `<circle cx="262" cy="170" r="11" fill="#fff" stroke="${INK}" stroke-width="2" stroke-dasharray="3 3"/>${txt(262, 175, '?', 14)}`;
    s += txt(246, 30, '茂みの中は見えない', 12);
    return s;
  },
  // 城攻め：城壁と門（自分の門は通れる、敵の門は叩いて壊す）
  castle() {
    let s = field(10, 8, 300, 200);
    s += fort(160, 40, BLUE);
    // 城壁と門
    s += `<rect x="10" y="74" width="122" height="16" fill="#f4f0e6" stroke="#6b6474" stroke-width="2"/><rect x="188" y="74" width="122" height="16" fill="#f4f0e6" stroke="#6b6474" stroke-width="2"/>`;
    s += `<rect x="10" y="88" width="122" height="6" fill="#9aa0b4"/><rect x="188" y="88" width="122" height="6" fill="#9aa0b4"/>`;
    s += `<rect x="132" y="70" width="56" height="26" rx="2" fill="#c98f55" stroke="#3a3640" stroke-width="2.5"/><circle cx="148" cy="83" r="5" fill="${BLUE}"/><circle cx="172" cy="83" r="5" fill="${BLUE}"/>`;
    s += `<rect x="128" y="56" width="64" height="7" rx="3" fill="#0004"/><rect x="128" y="56" width="26" height="7" rx="3" fill="${BLUE}"/>`;
    // 堀と橋
    s += `<rect x="30" y="112" width="260" height="18" fill="#3f86d8"/><rect x="138" y="108" width="44" height="26" fill="#c98f55" stroke="#e0503a" stroke-width="2"/>`;
    // 門を叩く赤い鬼
    s += token(140, 158, 'melee', { r: 15 }) + token(180, 158, 'balance', { r: 15 }) + arrow(160, 146, 160, 102, '#e04848', 3);
    s += txt(160, 196, '門を壊して砦へ！', 14, '#c04848');
    s += txt(62, 66, '城壁', 13) + txt(258, 66, '城壁', 13);
    return s;
  },
  // 小判と福引：勝って小判 → 福引の玉 → 見た目だけの景品（リボンをつけた鬼）。強さは変わらない
  fukubiki() {
    const koban = (x, y, r = 1) => `<g transform="translate(${x} ${y}) scale(${r})"><ellipse rx="19" ry="25" fill="${GOLD}" stroke="${INK}" stroke-width="2.5"/><ellipse rx="12" ry="18" fill="none" stroke="#c98f1a" stroke-width="1.8"/><path d="M-5 -6 h10 M-5 2 h10 M-5 10 h10" stroke="#c98f1a" stroke-width="2.2" stroke-linecap="round"/></g>`;
    let s = koban(48, 66) + koban(70, 78, 0.8) + txt(58, 122, '勝つと小判', 13);
    s += arrow(94, 70, 128, 70, INK);
    s += `<circle cx="168" cy="66" r="30" fill="#d9262e" stroke="${INK}" stroke-width="3"/><circle cx="168" cy="66" r="12" fill="${GOLD}" stroke="${INK}" stroke-width="2"/>`;
    s += `<circle cx="226" cy="98" r="9" fill="#ff9aa8" stroke="${INK}" stroke-width="2"/><circle cx="223" cy="95" r="2.5" fill="#fff"/>`;
    s += txt(168, 122, '福引', 13) + txt(168, 138, '小判30', 11, '#6d6488');
    s += arrow(198, 70, 252, 70, INK);
    s += token(278, 78, 'melee', { r: 19 });
    s += `<path d="M262 56 l-12 -8 l2 14 z M262 56 l10 -9 l1 14 z" fill="#ff6fa5" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`;
    s += txt(278, 122, '着せかえ', 13);
    s += `<rect x="40" y="152" width="240" height="44" rx="22" fill="#fff" stroke="${INK}" stroke-width="2"/>${txt(160, 171, '見た目だけ！', 14)}${txt(160, 188, '強さは変わらない', 11, '#6d6488')}`;
    return s;
  },
  win() {
    let s = '';
    // 将を討つ
    s += token(60, 62, 'balance', { team: 'blue', r: 22, mark: 'crown' });
    s += `<path d="M38 40 L82 84 M82 40 L38 84" stroke="#e04848" stroke-width="5" stroke-linecap="round"/>`;
    s += txt(60, 112, '将を討つ', 13);
    s += txt(112, 70, 'か', 14, '#6d6488');
    // 砦を落とす
    s += fort(164, 64, BLUE) + `<path d="M146 50 L156 62 L150 70 L162 84" stroke="${INK}" stroke-width="2.5" fill="none"/>`;
    s += `<rect x="140" y="84" width="48" height="8" rx="4" fill="#0003"/><rect x="140" y="84" width="6" height="8" rx="3" fill="${BLUE}"/>`;
    s += txt(164, 112, '砦を落とす', 13);
    // 時間切れ
    s += `<circle cx="262" cy="62" r="26" fill="#fff" stroke="${INK}" stroke-width="3"/><path d="M262 62 L262 44 M262 62 L276 70" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    s += txt(262, 112, '時間切れ', 13);
    s += txt(262, 130, '体力で勝負', 11, '#6d6488');
    s += txt(160, 146, '敵を全滅させても勝ち', 12, '#6d6488');
    s += `<rect x="40" y="156" width="240" height="44" rx="22" fill="${RED}" stroke="${INK}" stroke-width="2"/>${txt(160, 185, '勝利！', 22, '#fff')}`;
    return s;
  },
};

function illustration(key) {
  const wrap = el('div', 'ht-art');
  wrap.innerHTML = `<svg viewBox="0 0 320 216" role="img" aria-hidden="true" font-family="system-ui, 'Hiragino Sans', 'Noto Sans JP', sans-serif">${ART[key]()}</svg>`;
  return wrap;
}

export function mount(root, params = {}) {
  const screen = el('div', 'menu-screen ht-screen fs-screen');
  mountPetals(screen, 5);
  const head = el('div', 'ss-head');
  const back = el('button', 'ss-back ht-back fs-back', 'もどる');
  back.type = 'button';
  back.addEventListener('click', () => showScreen('title'));
  const title = el('div', 'ss-title');
  title.append(el('div', 'ss-title-main fs-title', '遊び方'));
  const counter = el('div', 'ss-count ht-count');
  head.append(back, title, counter);

  const card = el('div', 'ht-card fs-panel');
  const tabs = el('div', 'ht-parts');
  const partTabs = ['作戦', '戦闘'].map((part) => {
    const b = el('button', 'ht-part', part);
    b.type = 'button';
    b.addEventListener('click', () => go(HOWTO_PAGES.findIndex((p) => p.part === part)));
    tabs.append(b);
    return b;
  });
  const body = el('div', 'ht-body');
  card.append(tabs, body);

  // ページの点（12ページは押せる大きさで並ばないので、見るだけの印。めくるのはスワイプ・まえへ・つぎへ・作戦/戦闘）
  const dots = el('div', 'ht-dots');
  dots.setAttribute('aria-hidden', 'true');
  const dotEls = HOWTO_PAGES.map(() => {
    const d = el('span', 'ht-dot');
    dots.append(d);
    return d;
  });
  const nav = el('div', 'ht-nav');
  const prev = el('button', 'menu-btn ht-prev', 'まえへ');
  prev.type = 'button';
  const next = el('button', 'menu-btn primary ht-next fs-btn red', 'つぎへ');
  next.type = 'button';
  nav.append(prev, next);
  screen.append(head, card, dots, nav);

  let index = Math.min(HOWTO_PAGES.length - 1, Math.max(0, Number(params.page) || 0));
  function go(i, dir = 0) {
    index = Math.min(HOWTO_PAGES.length - 1, Math.max(0, i));
    const page = HOWTO_PAGES[index];
    const last = index === HOWTO_PAGES.length - 1;
    const content = el('div', `ht-page${last ? ' last' : ''}${dir ? (dir > 0 ? ' from-right' : ' from-left') : ''}`);
    content.append(illustration(page.art), el('h2', 'ht-title', page.title));
    for (const line of page.lines) content.append(el('p', line === HOWTO_CREDIT ? 'ht-line ht-credit' : 'ht-line', line));
    if (last) {
      // いちばん最後：オープニング動画をもう一度（押したタップでそのまま音つきで流す。終わるとスタートの絵へ）
      const replay = el('button', 'menu-btn ht-replay fs-btn plain', 'オープニングを見る');
      replay.type = 'button';
      replay.addEventListener('click', () => showScreen('intro', { autoplay: true }));
      content.append(replay);
    }
    body.replaceChildren(content);
    counter.textContent = `${index + 1} / ${HOWTO_PAGES.length}`;
    partTabs.forEach((b, k) => b.classList.toggle('on', b.textContent === page.part));
    dotEls.forEach((d, k) => d.classList.toggle('on', k === index));
    prev.disabled = index === 0;
    next.textContent = index === HOWTO_PAGES.length - 1 ? 'はじめる' : 'つぎへ';
  }
  prev.addEventListener('click', () => go(index - 1, -1));
  next.addEventListener('click', () => {
    if (index === HOWTO_PAGES.length - 1) showScreen('stageSelect');
    else go(index + 1, 1);
  });

  // 左右のスワイプでめくる
  let start = null;
  card.addEventListener('pointerdown', (e) => { if (e.isPrimary) start = { x: e.clientX, y: e.clientY }; });
  card.addEventListener('pointercancel', () => { start = null; });
  card.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    start = null;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0 && index < HOWTO_PAGES.length - 1) go(index + 1, 1);
    if (dx > 0 && index > 0) go(index - 1, -1);
  });

  go(index);
  root.appendChild(screen);
  params.onReady?.();
  return () => screen.remove();
}

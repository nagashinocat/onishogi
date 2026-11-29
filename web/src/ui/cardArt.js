// カードの絵：小さな SVG。丸くてかわいい部品（炎・岩・鬼・盾・薬瓶・旗・波・煙・穴・柵…）を組み合わせる。
// cardArtSvg(card) … カードの絵（64×64、背景つき）。cardIconSvg(kind, id) … 背景なしの小さな印（作戦画面の駒の角など）
import { FORMATION_PRESETS } from '../../../src/sim/formations.js';

export const KIND_COLORS = Object.freeze({
  scheme: { frame: '#ff7a45', bg: '#fff0e6', deep: '#c94a1a' },
  generalBonus: { frame: '#f5b400', bg: '#fff8d9', deep: '#a87800' },
  formationBonus: { frame: '#3a9cff', bg: '#e6f3ff', deep: '#1f62b0' },
  ultimate: { frame: '#b55cff', bg: '#f5eaff', deep: '#7430b8' },
  formation: { frame: '#36b86a', bg: '#e6f8ec', deep: '#1f7a45' },
  autoSkill: { frame: '#1fb0b8', bg: '#e2f7f8', deep: '#127580' },
});

const L = '#3a3550'; // 線
const ST = `stroke="${L}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"`;
const g = (x, y, s, body, rot = 0) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">${body}</g>`;

// ---- 部品（原点のまわり、だいたい -10〜10 に描く） ----
const P = {
  flame: (c1 = '#ff6b3d', c2 = '#ffd23f') => `<path d="M0 -11 C6 -5 9 0 7 5 C5 10 -5 10 -7 5 C-9 0 -4 -3 -2 -7 C-1 -3 1 -2 0 -11Z" fill="${c1}" ${ST}/><path d="M0 -1 C3 2 4 4 3 6 C2 8 -2 8 -3 6 C-4 4 -1 2 0 -1Z" fill="${c2}"/>`,
  rock: (c = '#a79c94') => `<path d="M-9 3 C-10 -4 -4 -8 1 -8 C7 -8 10 -3 9 3 C8 8 -7 9 -9 3Z" fill="${c}" ${ST}/><path d="M-4 -4 C-2 -6 1 -6 3 -5" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>`,
  oni: (c = '#ff6f6f', mood = 'smile') => `<path d="M-6 -6 L-4 -12 L-2 -7Z M6 -6 L4 -12 L2 -7Z" fill="#fff4cc" ${ST}/><circle r="8" fill="${c}" ${ST}/>`
    + `<circle cx="-3" cy="-1" r="1.3" fill="${L}"/><circle cx="3" cy="-1" r="1.3" fill="${L}"/><circle cx="-5" cy="2.5" r="1.4" fill="#ff9db0" opacity=".8"/><circle cx="5" cy="2.5" r="1.4" fill="#ff9db0" opacity=".8"/>`
    + (mood === 'shout' ? `<ellipse cy="4" rx="2.2" ry="2.6" fill="${L}"/>` : mood === 'angry' ? `<path d="M-5 -4 L-1.5 -2.5 M5 -4 L1.5 -2.5" stroke="${L}" stroke-width="1.4" stroke-linecap="round"/><path d="M-2.5 4.5 Q0 3 2.5 4.5" stroke="${L}" stroke-width="1.4" fill="none" stroke-linecap="round"/>` : `<path d="M-2.5 3 Q0 5.5 2.5 3" stroke="${L}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`),
  shield: (c = '#5aa9ff') => `<path d="M0 -10 L8 -7 C8 2 5 7 0 10 C-5 7 -8 2 -8 -7Z" fill="${c}" ${ST}/><path d="M0 -6 L0 6 M-4 -1 L4 -1" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>`,
  bottle: (c = '#ff6f8a') => `<rect x="-2.5" y="-11" width="5" height="4" rx="1" fill="#c99a6a" ${ST}/><path d="M-2.5 -7 L-2.5 -4 C-8 -2 -8 9 0 9 C8 9 8 -2 2.5 -4 L2.5 -7Z" fill="${c}" ${ST}/><circle cx="-2.5" cy="2" r="1.6" fill="#fff" opacity=".7"/>`,
  flag: (c = '#ff5a5a') => `<path d="M-6 10 L-6 -10" ${ST}/><path d="M-6 -10 C-1 -12 2 -7 8 -9 L8 0 C2 2 -1 -3 -6 -1Z" fill="${c}" ${ST}/>`,
  wave: (c = '#4fb4ff') => `<path d="M-11 4 C-8 -4 -3 -4 -1 1 C0 -6 7 -7 10 -1 C7 -2 5 0 6 3 L11 3 L11 9 L-11 9Z" fill="${c}" ${ST}/><path d="M-7 6 Q-4 4 -1 6 Q2 8 5 6" stroke="#fff" stroke-width="1.4" fill="none" stroke-linecap="round"/>`,
  smoke: (c = '#c9c3d6') => `<path d="M-9 5 C-12 5 -12 -1 -8 -1 C-8 -6 -2 -8 0 -4 C2 -9 9 -7 8 -2 C12 -2 12 5 8 5Z" fill="${c}" ${ST}/>`,
  hole: () => `<ellipse cy="2" rx="10" ry="5" fill="#7a5a3a" ${ST}/><ellipse cy="2.8" rx="7" ry="3.2" fill="#2a2030"/>`,
  fence: (c = '#c98a4a') => `${[-7, 0, 7].map((x) => `<path d="M${x - 2.2} 9 L${x - 2.2} -6 L${x} -10 L${x + 2.2} -6 L${x + 2.2} 9Z" fill="${c}" ${ST}/>`).join('')}<rect x="-11" y="-2" width="22" height="3.5" rx="1.5" fill="#a86a32" ${ST}/>`,
  bomb: () => `<circle cy="2" r="7.5" fill="#3d3a48" ${ST}/><path d="M3 -5 Q6 -9 9 -8" stroke="#c99a6a" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="9.5" cy="-8.5" r="2.4" fill="#ffd23f"/><circle cx="-2.5" cy="-0.5" r="1.8" fill="#fff" opacity=".5"/>`,
  arrow: (c = '#ffb340') => `<path d="M-10 0 L7 0" ${ST}/><path d="M10 0 L5 -4 L5 4Z" fill="${c}" ${ST}/><path d="M-10 0 L-12 -3 M-10 0 L-12 3 M-7 0 L-9 -3 M-7 0 L-9 3" ${ST}/>`,
  bow: () => `<path d="M-3 -10 Q9 0 -3 10" fill="none" stroke="#a86a32" stroke-width="2.4" stroke-linecap="round"/><path d="M-3 -10 L-3 10" stroke="${L}" stroke-width="1"/>`,
  club: () => `<path d="M-1.5 10 L-1.5 -1 C-5 -3 -5 -11 0 -11 C5 -11 5 -3 1.5 -1 L1.5 10Z" fill="#4a4558" ${ST}/><circle cx="-1" cy="-7" r="0.9" fill="#fff"/><circle cx="1.5" cy="-4" r="0.9" fill="#fff"/>`,
  sword: () => `<path d="M-1.6 4 L-1.6 -9 L0 -11.5 L1.6 -9 L1.6 4Z" fill="#e8eef8" ${ST}/><rect x="-5" y="4" width="10" height="2.6" rx="1.2" fill="#ffd23f" ${ST}/><rect x="-1.4" y="6.6" width="2.8" height="4.4" rx="1" fill="#a86a32" ${ST}/>`,
  star: (c = '#ffd23f') => `<path d="M0 -9 L2.6 -3 L9 -2.6 L4 1.6 L5.6 8 L0 4.6 L-5.6 8 L-4 1.6 L-9 -2.6 L-2.6 -3Z" fill="${c}" ${ST}/>`,
  tree: () => `<rect x="-1.6" y="3" width="3.2" height="7" rx="1" fill="#a86a32" ${ST}/><circle cy="-2" r="7.5" fill="#56c26a" ${ST}/><circle cx="-3" cy="-4" r="1.6" fill="#fff" opacity=".45"/>`,
  eyes: () => `<ellipse cx="-3" rx="2.2" ry="2.8" fill="#fff" ${ST}/><ellipse cx="3" rx="2.2" ry="2.8" fill="#fff" ${ST}/><circle cx="-2.4" cy="0.6" r="1.1" fill="${L}"/><circle cx="3.6" cy="0.6" r="1.1" fill="${L}"/>`,
  hill: () => `<path d="M-11 9 L-11 -1 C-11 -6 -6 -7 -3 -7 L5 -7 C9 -7 11 -5 11 0 L11 9Z" fill="#b9a68a" ${ST}/><path d="M-11 -1 C-6 -4 4 -4 11 -1" stroke="#7ec86a" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  wall: () => `<path d="M-6 10 L-8 -4 L-4 -10 L4 -10 L6 -2 L8 10Z" fill="#8f8790" ${ST}/><path d="M-4 -3 L2 -3 M-2 3 L5 3" stroke="#6a6270" stroke-width="1.4" stroke-linecap="round"/>`,
  heart: (c = '#ff6f8a') => `<path d="M0 8 C-10 1 -9 -8 -3.5 -8 C-1.5 -8 0 -6 0 -5 C0 -6 1.5 -8 3.5 -8 C9 -8 10 1 0 8Z" fill="${c}" ${ST}/>`,
  wing: () => `<path d="M-2 6 C-10 4 -11 -6 -6 -10 C-5 -6 -2 -5 2 -6 C0 -3 1 0 4 0 C2 3 1 5 -2 6Z" fill="#fff" ${ST}/>`,
  crown: () => `<path d="M-8 5 L-9 -5 L-4 -1 L0 -7 L4 -1 L9 -5 L8 5Z" fill="#ffd23f" ${ST}/>`,
  bolt: (c = '#ffe04a') => `<path d="M2 -10 L-5 1 L0 1 L-2 10 L6 -2 L1 -2Z" fill="${c}" ${ST}/>`,
  drop: (c = '#5fd36a') => `<path d="M0 -8 C4 -2 6 1 6 3 C6 7 3 9 0 9 C-3 9 -6 7 -6 3 C-6 1 -4 -2 0 -8Z" fill="${c}" ${ST}/>`,
  speed: () => `<path d="M-10 -5 L-3 -5 M-12 0 L-2 0 M-10 5 L-3 5" ${ST} fill="none"/>`,
  shout: () => `<path d="M0 -8 L0 -12 M6 -6 L9 -9 M-6 -6 L-9 -9" ${ST} fill="none"/>`,
  num: (t) => `<circle r="6" fill="#fff" ${ST}/><text y="3.6" text-anchor="middle" font-size="10" font-weight="900" fill="${L}" font-family="sans-serif">${t}</text>`,
  q: () => `<text y="5" text-anchor="middle" font-size="16" font-weight="900" fill="#fff" stroke="${L}" stroke-width="1.4" paint-order="stroke" font-family="sans-serif">?</text>`,
  whirl: (c = '#7fd4f0') => `<path d="M-10 2 C-10 -8 6 -11 10 -3" fill="none" stroke="#fff" stroke-width="4.4" stroke-linecap="round"/><path d="M-10 2 C-10 -8 6 -11 10 -3" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/><path d="M10 2 C10 10 -6 12 -9 5" fill="none" stroke="#fff" stroke-width="4.4" stroke-linecap="round"/><path d="M10 2 C10 10 -6 12 -9 5" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`,
  burst: (c = '#ffd23f') => `<path d="M0 -10 L2.4 -3.6 L9 -5 L4.4 0 L9 5 L2.4 3.6 L0 10 L-2.4 3.6 L-9 5 L-4.4 0 L-9 -5 L-2.4 -3.6Z" fill="${c}" ${ST}/>`,
  curve: () => `<path d="M-8 8 C-14 -2 -6 -10 4 -9" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/><path d="M-8 8 C-14 -2 -6 -10 4 -9" fill="none" stroke="#ff7a45" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 3"/><path d="M8 -9 L3 -12.5 L3 -5.5Z" fill="#ff7a45" ${ST}/>`,
};

const RED = '#ff6f6f';
const BLUE = '#6fa8ff';

// 名前つき陣形の形を点で（前が上）。形ごとに w×h の枠に合わせて拡大する
function formationDots(id, cx = 32, cy = 34, w = 42, h = 36) {
  const p = FORMATION_PRESETS[id];
  if (!p) return '';
  const xs = p.offsets.map((o) => o.dx);
  const ys = p.offsets.map((o) => o.dy);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min(w / Math.max(0.01, x1 - x0), h / Math.max(0.01, y1 - y0), 9);
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const r = Math.min(4, Math.max(2.6, k * 0.42));
  return p.offsets.map((o) => `<circle cx="${(cx + (o.dx - mx) * k).toFixed(1)}" cy="${(cy - (o.dy - my) * k).toFixed(1)}" r="${r.toFixed(1)}" fill="${BLUE}" ${ST}/>`).join('');
}

// カードごとの絵（背景なし、64×64 の座標）
const ART = {
  scheme: {
    kakei: () => g(24, 38, 1.1, P.flame('#ff8a3d')) + g(40, 32, 1.5, P.flame()),
    rakuseki: () => g(14, 20, 0.6, P.speed(), 60) + g(36, 24, 1.1, P.rock()) + g(24, 44, 0.8, P.rock('#bdb2a8')) + g(46, 44, 0.6, P.rock()),
    bakudan: () => g(36, 36, 1.6, P.bomb()) + g(18, 20, 0.8, P.arrow(), -30),
    enmaku: () => g(32, 32, 2, P.smoke()) + g(46, 18, 0.7, P.arrow(), 160),
    dokuen: () => g(30, 34, 2, P.smoke('#b9e6b0')) + g(46, 20, 0.8, P.drop()),
    mahi: () => g(26, 26, 1, P.arrow(), -25) + g(40, 40, 1.2, P.bolt()) + g(18, 44, 0.7, P.drop()),
    toki: () => g(32, 38, 1.7, P.oni(RED, 'shout')) + g(32, 26, 1.1, P.shout()),
    otoshiana: () => g(32, 40, 2, P.hole()) + g(32, 22, 1, P.q()),
    dokuana: () => g(32, 42, 2, P.hole()) + g(32, 22, 1.1, P.drop()),
    sakamogi: () => g(32, 36, 1.8, P.fence()),
    hazeru: () => g(30, 38, 1.5, P.fence()) + g(46, 20, 1.1, P.flame('#ff5a3d')),
    kagemusha: () => g(26, 32, 1.6, P.flag('#ffd23f')) + g(30, 22, 0.55, P.crown()) + g(46, 44, 0.9, P.oni(BLUE)),
    kishuu: () => g(30, 34, 1.7, P.curve()) + g(44, 44, 0.9, P.oni(RED, 'angry')),
    fukuhei: () => g(32, 34, 2.1, P.tree()) + g(32, 30, 1, P.eyes()),
    mizuzeme: () => g(32, 36, 2.1, P.wave()) + g(20, 20, 0.6, P.drop('#4fb4ff')),
  },
  generalBonus: {
    kogun: () => g(28, 36, 1.5, P.oni(RED)) + g(46, 36, 1, P.bow()),
    ikki: () => g(26, 36, 1.5, P.oni(RED, 'angry')) + g(46, 34, 1.1, P.club(), 20),
    yuumou: () => g(26, 36, 1.5, P.oni(RED)) + g(44, 38, 1.2, P.shield()),
    senpuku: () => g(32, 34, 2.1, P.tree()) + g(34, 34, 0.9, P.eyes()),
    shikaku: () => g(24, 38, 1.4, P.oni(RED, 'angry')) + g(42, 36, 1, P.sword(), 30) + g(48, 22, 0.8, P.flag(BLUE)),
    ichibanyari: () => g(30, 34, 1.5, P.sword(), 35) + g(44, 20, 1, P.num('1')),
    jintou: () => g(36, 40, 1.4, P.oni(RED)) + g(22, 30, 1.3, P.flag()),
    shishi: () => g(32, 40, 1.5, P.oni(RED, 'angry')) + g(18, 18, 0.55, P.star()) + g(32, 14, 0.55, P.star()) + g(46, 18, 0.55, P.star()),
    hitonowa: () => g(32, 36, 1.2, P.oni(RED)) + [[14, 30], [50, 30], [20, 50], [44, 50]].map(([x, y]) => g(x, y, 0.65, P.oni('#ff9a9a'))).join(''),
    niou: () => g(16, 36, 1.6, P.wall()) + g(38, 38, 1.5, P.oni(RED, 'angry')),
    chinori: () => g(32, 46, 1.8, P.hill()) + g(28, 26, 1.1, P.oni(RED)) + g(44, 26, 0.8, P.bow()),
    kyuso: () => g(28, 38, 1.4, P.heart()) + g(44, 28, 1.2, P.bolt('#ff7a45')),
    haisui: () => g(32, 48, 1.8, P.wave()) + g(32, 28, 1.4, P.oni(RED, 'angry')),
    toka: () => g(32, 44, 2, P.wave()) + g(32, 28, 1.3, P.oni(RED)) + g(14, 24, 0.6, P.speed()),
  },
  formationBonus: {
    tatemusou: () => [18, 32, 46].map((x) => g(x, 34, 1.1, P.shield())).join(''),
    phalanx: () => g(32, 34, 0.8, P.crown()) + [[32, 18], [32, 50], [16, 34], [48, 34]].map(([x, y]) => g(x, y, 0.8, P.shield())).join(''),
    twoman: () => g(22, 36, 1.3, P.oni(RED)) + g(42, 36, 1.3, P.oni('#ff9a9a')) + g(32, 18, 0.7, P.star()),
    yarabusuma: () => [14, 26, 38, 50].map((x) => g(x, 34, 1, P.club())).join(''),
    yumishu: () => [18, 32, 46].map((x) => g(x, 34, 1, P.bow())).join('') + g(32, 16, 0.8, P.arrow(), -90),
    teppeki: () => g(32, 26, 1.3, P.shield()) + g(32, 46, 1, P.bottle()),
    ittoppa: () => [16, 32, 48].map((y) => g(32, y, 0.8, P.arrow(), -90)).join('') + g(16, 32, 0.6, P.speed(), 90),
    // 陣形の型（id 'type:<型>'）
    // 堅城の陣：石垣の上に二重の屋根のお城（鉄壁の盾とまぎれないように、盾は使わない）
    'type:kenjou': () => `<path d="M12 54 L52 54 L47 41 L17 41Z" fill="#a79c94" ${ST}/><path d="M20 47 L44 47 M17 50 L47 50" stroke="#8a8078" stroke-width="1.2"/>`
      + `<rect x="20" y="31" width="24" height="10" fill="#fff8ec" ${ST}/><rect x="29" y="34" width="6" height="7" rx="2.5" fill="#7a5a3a" ${ST}/>`
      + `<path d="M13 33 L51 33 L45 26 L19 26Z" fill="#4a4558" ${ST}/><rect x="25" y="18" width="14" height="8" fill="#fff8ec" ${ST}/>`
      + `<path d="M19 20 L45 20 L39 12 L25 12Z" fill="#4a4558" ${ST}/><circle cx="25" cy="11" r="2" fill="#ffd23f" ${ST}/><circle cx="39" cy="11" r="2" fill="#ffd23f" ${ST}/>`,
    'type:mouko': () => g(24, 38, 1.4, P.oni(RED, 'angry')) + g(44, 34, 1.2, P.club(), 25) + g(44, 16, 0.8, P.flame()),
    'type:kongou': () => g(32, 34, 1.9, P.shield('#9fb4d8')) + g(32, 34, 0.8, P.star('#fff4cc')),
    'type:jiu': () => g(20, 22, 0.8, P.drop('#7fd4f0')) + g(44, 18, 0.7, P.drop('#7fd4f0')) + g(32, 42, 1.4, P.heart()),
    'type:takanome': () => g(22, 40, 1.3, P.bow(), -45) + g(40, 28, 1.1, P.arrow(), -45) + g(46, 46, 0.9, P.eyes()),
    yuugeki: () => g(20, 36, 0.6, P.oni('#ff9a9a')) + g(28, 44, 0.6, P.oni('#ff9a9a')) + g(20, 50, 0.6, P.oni('#ff9a9a')) + g(46, 30, 1.2, P.oni(RED)) + g(54, 44, 0.5, P.speed(), 180),
  },
  autoSkill: {
    spin: () => g(32, 34, 2.4, P.whirl()) + g(32, 34, 1.3, P.oni(RED, 'angry')) + g(12, 18, 0.65, P.oni(BLUE), -30) + g(52, 50, 0.65, P.oni(BLUE), 30),
    shove: () => g(24, 38, 1.5, P.shield('#ffb340')) + g(44, 24, 0.95, P.oni(BLUE), 20) + g(42, 38, 0.6, P.speed(), 160) + g(34, 22, 0.55, P.star()),
    powerShot: () => g(18, 42, 1.3, P.bow(), -45) + g(34, 30, 1.25, P.arrow('#ffd23f'), -45) + g(48, 16, 1.05, P.burst()),
  },
  ultimate: {
    berserker: () => g(32, 38, 1.8, P.oni('#ff4a4a', 'angry')) + g(14, 20, 0.8, P.flame()) + g(50, 20, 0.8, P.flame()),
    konoe: () => g(32, 32, 1, P.crown()) + [[16, 22], [48, 22], [16, 44], [48, 44], [32, 52]].map(([x, y]) => g(x, y, 0.75, P.shield())).join(''),
    hyappatsu: () => [[18, 20], [30, 30], [42, 20], [22, 42], [40, 44]].map(([x, y]) => g(x, y, 0.7, P.arrow(), 40)).join('') + g(50, 50, 0.7, P.star()),
    tenshi: () => g(32, 36, 1.4, P.heart()) + g(16, 30, 1, P.wing()) + `<g transform="translate(48 30) scale(-1 1)">${P.wing()}</g>`,
  },
};

function inner(kind, id) {
  if (kind === 'formation') return formationDots(id);
  if (kind === 'formationBonus' && id.startsWith('preset:')) return formationDots(id.slice(7), 30, 36, 32, 28) + g(50, 14, 0.6, P.star());
  const f = ART[kind]?.[id];
  return f ? f() : g(32, 34, 1.5, P.q());
}

const svg = (body, view = '0 0 64 64') => `<svg viewBox="${view}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;

// カードの絵（背景の丸い四角と、ふんわりした円）
export function cardArtSvg(card) {
  const c = KIND_COLORS[card.kind] ?? KIND_COLORS.scheme;
  return svg(`<rect x="1" y="1" width="62" height="62" rx="12" fill="${c.bg}"/><circle cx="32" cy="34" r="24" fill="#fff" opacity=".7"/>${inner(card.kind, card.id)}`);
}

// 裏向きのカードの絵（？と、種類の色の模様）
export function cardBackSvg(kind) {
  const c = KIND_COLORS[kind] ?? KIND_COLORS.scheme;
  return svg(`<rect x="1" y="1" width="62" height="62" rx="12" fill="${c.frame}"/><circle cx="32" cy="32" r="22" fill="#fff" opacity=".25"/>${g(32, 30, 2.2, P.q())}`);
}

// 背景なしの小さな印（駒の角に出す）
export const cardIconSvg = (kind, id) => svg(inner(kind, id), '6 6 52 52');

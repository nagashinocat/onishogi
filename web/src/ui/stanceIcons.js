// 動きの優先のマーク（剣・旗・盾・ハート）。作戦画面の駒・シート、戦闘画面の号令ボタンで使う。
// 'auto' は自分の印を持たず、陣形で決まった優先（攻め＝剣、守り＝ハート）を薄く出す。
const L = '#3a3550';
const ST = `stroke="${L}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"`;
const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;

export const STANCE_COLORS = Object.freeze({
  attack: '#ff6b5a', siege: '#ffb02e', guardFort: '#4f9bff', guardAlly: '#ff7eb6',
});

export const STANCE_ICONS = Object.freeze({
  // 剣（敵兵優先）
  attack: svg(`<path d="M17.5 3.5 L20.5 3.5 L20.5 6.5 L10 17 L7 14 Z" fill="#e8eef8" ${ST}/>`
    + `<path d="M5 12 L12 19" ${ST}/><path d="M7.5 16.5 L4 20" stroke="${L}" stroke-width="3" stroke-linecap="round"/>`
    + `<path d="M7.5 16.5 L4.6 19.4" stroke="${STANCE_COLORS.attack}" stroke-width="1.6" stroke-linecap="round"/>`),
  // 旗（砦優先）
  siege: svg(`<path d="M6 21 L6 3" ${ST}/><path d="M6 3.5 C10 2 13 6 19 4 L19 12 C13 14 10 10 6 11.5 Z" fill="${STANCE_COLORS.siege}" ${ST}/>`),
  // 盾（砦守り優先）
  guardFort: svg(`<path d="M12 2.5 L20 5.5 C20 13 17 18 12 21.5 C7 18 4 13 4 5.5 Z" fill="${STANCE_COLORS.guardFort}" ${ST}/>`
    + '<path d="M12 7 L12 16 M8.5 10.5 L15.5 10.5" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".9"/>'),
  // ハート（味方守り優先）
  guardAlly: svg(`<path d="M12 20.5 C5 15.5 2.5 12 2.5 8.5 C2.5 5.5 4.8 3.5 7.4 3.5 C9.4 3.5 11 4.7 12 6.4 C13 4.7 14.6 3.5 16.6 3.5 C19.2 3.5 21.5 5.5 21.5 8.5 C21.5 12 19 15.5 12 20.5 Z" fill="${STANCE_COLORS.guardAlly}" ${ST}/>`
    + '<circle cx="8" cy="8.5" r="1.6" fill="#fff" opacity=".75"/>'),
});

// 自動の印：丸い「自」（シートのボタン用）
export const AUTO_ICON = svg(`<circle cx="12" cy="12" r="9" fill="#e6e0f4" ${ST}/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" fill="${L}">自</text>`);

export const stanceIcon = (stance) => (stance === 'auto' ? AUTO_ICON : STANCE_ICONS[stance] ?? '');

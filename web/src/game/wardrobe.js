// 景品の一覧と、端末の中だけの保存（名前・着せかえ・小判・かけら）。強さには一切関わらない（src/sim は読まない）。
// localStorage は使えない場所もあるので、すべて try/catch で「あれば使う」（clears.js と同じ作り）。
import { roleName } from './text.js';

const KEY = 'oni-shogi.wardrobe';

export const SLOTS = Object.freeze(['hair', 'pole', 'top', 'tag', 'hachimaki', 'happi', 'mask', 'horn', 'hip', 'weapon']);
export const SLOT_NAMES = Object.freeze({
  hair: '髪の色', pole: '提灯ざお', top: '頭の飾り', tag: '名札', hachimaki: 'はちまき',
  happi: '法被', mask: 'お面', horn: '角飾り', hip: '腰提灯', weapon: '武器の見た目',
});
export const NAME_MAX = 6;
const TEAM_SIZE = 10;

const P = (id, slot, name, rarity, look) => Object.freeze({ id, slot, name, rarity, look: Object.freeze(look) });

// 玉の色：white 白・blue 青・red 赤・gold 金。look は描く側（render/dressup.js）に渡す素の値
export const PRIZES = Object.freeze([
  P('hair-pink', 'hair', '桃色', 'blue', { color: 0xff86c0 }),
  P('hair-silver', 'hair', '銀', 'red', { color: 0xdfe6ee }),
  P('hair-green', 'hair', '若葉', 'blue', { color: 0x8fd05a }),
  P('hair-purple', 'hair', '藤', 'red', { color: 0xa882e0 }),
  P('hair-gold', 'hair', '金', 'gold', { color: 0xf2c230 }),
  P('pole-red-oni', 'pole', '赤い鬼紋', 'white', { paper: 0xd8342c, crest: 'oni' }),
  P('pole-white-sakura', 'pole', '白い桜紋', 'white', { paper: 0xf6efe4, crest: 'sakura' }),
  P('pole-pink-sakura', 'pole', '桜色', 'blue', { paper: 0xffb7d0, crest: 'sakura' }),
  P('pole-gold-oni', 'pole', '金の鬼紋', 'red', { paper: 0xf2c230, crest: 'oni' }),
  P('top-flower', 'top', '大輪の花', 'blue', { kind: 'flower', color: 0xff6fa5 }),
  P('top-ribbon', 'top', 'リボン', 'blue', { kind: 'ribbon', color: 0xe8404a }),
  P('top-kasa', 'top', '笠', 'red', { kind: 'kasa', color: 0xd9b36a }),
  P('top-gold-flower', 'top', '金の大輪', 'gold', { kind: 'flower', color: 0xf2c230, gold: true }),
  P('tag-urushi', 'tag', '赤うるし', 'white', { style: 'urushi' }),
  P('tag-sakura', 'tag', '桜', 'blue', { style: 'sakura' }),
  P('tag-gold', 'tag', '金箔', 'red', { style: 'gold' }),
  P('hachi-hinomaru', 'hachimaki', '日の丸', 'white', { kind: 'hinomaru', color: 0xf6efe4 }),
  P('hachi-red', 'hachimaki', '赤', 'white', { color: 0xd8342c }),
  P('hachi-purple', 'hachimaki', '紫', 'blue', { color: 0x7a4fb0 }),
  P('happi-blue', 'happi', '青・祭', 'white', { color: 0x2f5fb0, crest: '祭' }),
  P('happi-red', 'happi', '赤・祭', 'blue', { color: 0xd8342c, crest: '祭' }),
  P('happi-purple', 'happi', '紫・鬼', 'red', { color: 0x7a4fb0, crest: '鬼' }),
  P('happi-gold', 'happi', '金・祭', 'gold', { color: 0xf2c230, crest: '祭', gold: true }),
  P('mask-fox', 'mask', '狐', 'blue', { kind: 'fox' }),
  P('mask-hyottoko', 'mask', 'ひょっとこ', 'blue', { kind: 'hyottoko' }),
  P('mask-gold-fox', 'mask', '金の狐', 'gold', { kind: 'fox', gold: true }),
  P('horn-kouhaku', 'horn', '紅白の輪', 'white', { kind: 'kouhaku' }),
  P('horn-bell', 'horn', '鈴', 'blue', { kind: 'bell' }),
  P('horn-sakura', 'horn', '桜', 'blue', { kind: 'sakura' }),
  P('hip-oni', 'hip', '鬼紋', 'white', { crest: 'oni' }),
  P('hip-sakura', 'hip', '桜紋', 'white', { crest: 'sakura' }),
  P('weapon-gold', 'weapon', '金の武器', 'red', { gold: true }),
  P('weapon-plum', 'weapon', '金に梅の紋', 'gold', { gold: true, plum: true }),
]);

const BY_ID = new Map(PRIZES.map((p) => [p.id, p]));
export const prizeOf = (id) => (typeof id === 'string' ? BY_ID.get(id) ?? null : null);

// 前後の空白を取り、改行・制御文字を消して、6文字（絵文字1つ＝1文字）まで。
// 6文字で切ったあとにもう一度 trim する（'abcde fgh' → 'abcde'。末尾に空白を残さない）
export function cleanName(s) {
  const t = String(s ?? '').replace(/[\p{Cc}\u2028\u2029]/gu, '').trim();
  return Array.from(t).slice(0, NAME_MAX).join('').trim();
}

export function initialWardrobe() {
  return {
    v: 1, koban: 0, gift: false, owned: [], shards: 0, pity: 0,
    names: Array.from({ length: TEAM_SIZE }, () => ''),
    looks: Array.from({ length: TEAM_SIZE }, () => ({})),
    tagsOn: true,
  };
}

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

// 保存先が使えないときも、この起動のあいだは覚えておく
let session = null;

const count = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

function normalize(raw) {
  const st = initialWardrobe();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.v !== 1) return st;
  st.koban = count(raw.koban);
  st.gift = raw.gift === true;
  st.shards = count(raw.shards);
  st.pity = count(raw.pity);
  if (Array.isArray(raw.owned)) st.owned = [...new Set(raw.owned.filter((id) => prizeOf(id)))];
  if (Array.isArray(raw.names)) for (let i = 0; i < TEAM_SIZE; i++) st.names[i] = typeof raw.names[i] === 'string' ? cleanName(raw.names[i]) : '';
  if (Array.isArray(raw.looks)) {
    for (let i = 0; i < TEAM_SIZE; i++) {
      const l = raw.looks[i];
      if (!l || typeof l !== 'object' || Array.isArray(l)) continue;
      for (const slot of SLOTS) {
        const p = prizeOf(l[slot]);
        if (p && p.slot === slot && st.owned.includes(p.id)) st.looks[i][slot] = p.id;
      }
    }
  }
  if (typeof raw.tagsOn === 'boolean') st.tagsOn = raw.tagsOn;
  return st;
}

export function loadWardrobe(storage = defaultStorage()) {
  try {
    const raw = storage?.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch {
    // 壊れていても空の状態から遊べる
  }
  if (storage === defaultStorage() && session) return normalize(session);
  return initialWardrobe();
}

export function saveWardrobe(state, storage = defaultStorage()) {
  if (storage === defaultStorage()) session = JSON.parse(JSON.stringify(state));
  try {
    storage?.setItem(KEY, JSON.stringify(state));
  } catch {
    // 保存できなくても遊べる
  }
}

// 保存の直前に読みなおして、変えたい所だけ fn で変える（別の画面・別のタブの変更を上書きしない）。
// fn(st) は新しい state を返す（返さなければ st のまま）。保存して、新しい state を返す
export function updateWardrobe(fn, storage = defaultStorage()) {
  const st = loadWardrobe(storage);
  const next = fn(st) ?? st;
  saveWardrobe(next, storage);
  return next;
}

// ---- 純粋な操作（元を変えず、新しい state を返す） ----
export function setName(st, slot, name) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= TEAM_SIZE) return st;
  const names = st.names.slice();
  names[slot] = cleanName(name);
  return { ...st, names };
}

export function setLook(st, slot, part, id) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= TEAM_SIZE || !SLOTS.includes(part)) return st;
  const looks = st.looks.map((l) => ({ ...l }));
  if (id == null) {
    delete looks[slot][part];
    return { ...st, looks };
  }
  const p = prizeOf(id);
  if (!p || p.slot !== part || !st.owned.includes(id)) return st;
  looks[slot][part] = id;
  return { ...st, looks };
}

export const setTagsOn = (st, on) => ({ ...st, tagsOn: !!on });

// 名前がなければ「近接の鬼」のように役職名
export function nameOf(st, slotIndex, role) {
  const n = st?.names?.[slotIndex];
  return typeof n === 'string' && n ? n : `${roleName(role)}の鬼`;
}

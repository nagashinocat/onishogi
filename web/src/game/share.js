// 果たし状（作戦リンク）の作成と読みこみ。
// 中身 { army, mapId, orders, name } を手で詰めたビット列にして、末尾に検査用の32ビットをつけ、
// 英数字だけ（0-9A-Za-z）の62進にする。リンクは '<ページ>#c-<コード>'、作戦コードは同じ文字列。
// （置き場所の URL では '#' のあとに英数字とハイフンしか残らないため。'=' '_' '/' は使わない）
//
// ビット列（版 3。計画9：陣形の型。版 2 は計画6：動きの優先・仕掛ける場所・号令・陣形技）：
//   版 4 | 戦場 3 | 名前 | 陣形の名前 | 役職 2×10 | 位置 (dx 12 + dy 12)×10 | 将 4 | 軍師 4（15 = なし）
//   | 薬 2×10 | 優先 3×10 | 陣形の型 3（0 = なし、1〜 = FORMATION_TYPE_CODES。版 3 だけ）| 計略の数 4 ×（計略 5 | 鬼の数 4 | 鬼 4×n | 場所 dx 13 + dy 14） | 指示の数 12 ×（tick 12 | 種類 3 | 中身）
//   名前 = 文字数 4 ×（0 + 16ビット | 1 + 20ビット（U+10000 から））
//   場所 = 自軍から見た (dx + 10, dy) を 1/256 m で
//   指示の中身：移動 x 13 + y 14（1/256 m）、計略 番号 4（場所は軍の計略の場所）、必殺技 役職 2、号令 優先 2、陣形技 技 5
// 版 2 のコード（計画6〜8）も読む：陣形の型の欄がなく、型なし（formationType: null）として読む。
// 版 1 のコード（計画5まで）は読まない（'old-version'：「古い作戦コードです」）。
// 読みこみは決して例外を投げない。壊れていれば { ok: false, error }。
import { validateArmy } from '../../../src/sim/army.js';
import { MAPS } from '../../../src/sim/maps.js';
import { SCHEMES } from '../../../src/sim/schemes.js';
import { POTIONS, ROLES, TIME_LIMIT_TICKS, STANCES, RALLY_STANCES, SCHEME_POST } from '../../../src/sim/constants.js';
import { FORMATION_AREA } from '../../../src/sim/formations.js';
import { FORMATION_SKILL_NAMES } from '../../../src/sim/formationSkills.js';
import { FIELD, snapOrder } from './coords.js';

const VERSION = 3;
const READABLE_VERSIONS = [2, 3]; // 2 は陣形の型なし
const OLD_VERSIONS = [1];
export const NAME_MAX = 12;
// 符号の表（並びを変えると古いリンクが読めなくなる。足すときは末尾へ）
// 'shiro'（城攻め）は計画7の戦場。まだ戦場の表になければ、読みこみで 'bad-map' になる
export const MAP_CODES = Object.freeze(['heigen', 'tanimichi', 'takadai', 'mori', 'kawa', 'shiro']);
export const SCHEME_CODES = Object.freeze([
  'kakei', 'rakuseki', 'bakudan', 'enmaku', 'dokuen', 'mahi', 'toki', 'otoshiana',
  'dokuana', 'sakamogi', 'hazeru', 'kagemusha', 'kishuu', 'fukuhei', 'mizuzeme',
]);
// 陣形技（陣形ボーナスの id）。足すときは末尾へ
export const SKILL_CODES = Object.freeze([
  'tatemusou', 'phalanx', 'twoman', 'yarabusuma', 'yumishu', 'teppeki', 'ittoppa', 'yuugeki',
  'preset:gyorin', 'preset:kakuyoku', 'preset:engetsu', 'preset:hoshi', 'preset:houen', 'preset:gankou', 'preset:chouda', 'preset:kouyaku',
]);
// 陣形の型。足すときは末尾へ（0 は「なし」に使うので、符号は 1 から）
export const FORMATION_TYPE_CODES = Object.freeze(['kenjou', 'mouko', 'kongou', 'jiu', 'takanome']);
const ROLE_CODES = ROLES; // melee, balance, ranged, healer
const POTION_CODES = [null, ...Object.keys(POTIONS)]; // null, heal, poison, bomb
const STANCE_CODES = STANCES; // auto, attack, siege, guardFort, guardAlly
const RALLY_CODES = RALLY_STANCES; // attack, siege, guardFort, guardAlly
const KINDS = ['move', 'scheme', 'ultimate', 'rally', 'formationSkill'];
const AT_DX0 = SCHEME_POST.maxAbsDx * 256;
const GRID = 256;
const DX0 = FORMATION_AREA.maxAbsDx * GRID;
const DY0 = -FORMATION_AREA.minDy * GRID;
const NO_STRATEGIST = 15;
const MAX_ORDERS = 4095;
const MAX_CODE_LENGTH = 4000; // これより長いコードは読む前に断る

const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const CHUNK_BYTES = 8;
const CHUNK_CHARS = 11; // 62^11 > 2^64
const TAIL_CHARS = [0, 2, 3, 5, 6, 7, 9, 10]; // 端数 k バイトに使う文字数

// ---- ビットの読み書き ----
function bitWriter() {
  const bits = [];
  return {
    put(v, n) {
      if (!Number.isInteger(v) || v < 0 || v >= 2 ** n) throw new RangeError(`value ${v} does not fit ${n} bits`);
      for (let i = n - 1; i >= 0; i--) bits.push(Math.floor(v / 2 ** i) % 2);
    },
    bytes() {
      const out = new Uint8Array(Math.ceil(bits.length / 8));
      bits.forEach((b, i) => { if (b) out[i >> 3] |= 0x80 >> (i & 7); });
      return out;
    },
  };
}

class Broken extends Error {}

function bitReader(bytes) {
  let pos = 0;
  const total = bytes.length * 8;
  return {
    get(n) {
      if (pos + n > total) throw new Broken('short');
      let v = 0;
      for (let i = 0; i < n; i++, pos++) v = v * 2 + ((bytes[pos >> 3] >> (7 - (pos & 7))) & 1);
      return v;
    },
    // 残りは詰めものの 0 だけで、1バイトに満たないこと
    done() {
      if (total - pos >= 8) return false;
      for (; pos < total; pos++) if ((bytes[pos >> 3] >> (7 - (pos & 7))) & 1) return false;
      return true;
    },
  };
}

function fnv1a(bytes) {
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h >>> 0;
}

// ---- 62進 ----
function toBase62(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += CHUNK_BYTES) {
    const part = bytes.subarray(i, i + CHUNK_BYTES);
    let v = 0n;
    for (const b of part) v = (v << 8n) | BigInt(b);
    const width = part.length === CHUNK_BYTES ? CHUNK_CHARS : TAIL_CHARS[part.length];
    let s = '';
    for (let k = 0; k < width; k++) { s = B62[Number(v % 62n)] + s; v /= 62n; }
    out += s;
  }
  return out;
}

function fromBase62(str) {
  const tail = str.length % CHUNK_CHARS;
  const tailBytes = TAIL_CHARS.indexOf(tail);
  if (tailBytes < 0) throw new Broken('length');
  const out = [];
  for (let i = 0; i < str.length; i += CHUNK_CHARS) {
    const s = str.slice(i, i + CHUNK_CHARS);
    const n = s.length === CHUNK_CHARS ? CHUNK_BYTES : tailBytes;
    let v = 0n;
    for (const c of s) {
      const d = B62.indexOf(c);
      if (d < 0) throw new Broken('char');
      v = v * 62n + BigInt(d);
    }
    if (v >= 1n << BigInt(8 * n)) throw new Broken('chunk');
    for (let k = n - 1; k >= 0; k--) out.push(Number((v >> BigInt(8 * k)) & 0xffn));
  }
  return Uint8Array.from(out);
}

// ---- 名前 ----
// 使わない文字：制御文字、ひとりぼっちのサロゲート、見えない文字や向きを変える文字（名前や投稿文のなりすまし防止）
const badChar = (cp) => cp < 0x20 || (cp >= 0x7f && cp < 0xa0) || (cp >= 0xd800 && cp <= 0xdfff)
  || cp === 0x061c || (cp >= 0x200b && cp <= 0x200f) || (cp >= 0x2028 && cp <= 0x202e)
  || (cp >= 0x2060 && cp <= 0x2069) || cp === 0xfeff;

// 果たし状に出す名前：制御文字・見えない文字・向きを変える文字を除き、前後の空白を取り、12文字まで
export function sanitizeName(name) {
  const clean = [...String(name ?? '')].filter((c) => !badChar(c.codePointAt(0))).join('').trim();
  return [...clean].slice(0, NAME_MAX).join('');
}

function putText(w, text) {
  const cps = [...text].map((c) => c.codePointAt(0));
  if (cps.length > NAME_MAX || cps.some(badChar)) throw new RangeError('bad text');
  w.put(cps.length, 4);
  for (const cp of cps) {
    if (cp < 0x10000) { w.put(0, 1); w.put(cp, 16); } else { w.put(1, 1); w.put(cp - 0x10000, 20); }
  }
}

function getText(r) {
  const n = r.get(4);
  if (n > NAME_MAX) throw new Broken('text');
  let s = '';
  for (let i = 0; i < n; i++) {
    const cp = r.get(1) ? r.get(20) + 0x10000 : r.get(16);
    if (badChar(cp) || cp > 0x10ffff) throw new Broken('text');
    s += String.fromCodePoint(cp);
  }
  return s;
}

const indexIn = (list, v) => {
  const i = list.indexOf(v);
  if (i < 0) throw new RangeError(`unknown ${v}`);
  return i;
};

// ---- 作る ----
// 自分のデータの誤り（表せない値）は投げる。座標は戦場の中へ入れて 1/256 m に丸める（シミュレーションと同じ丸め）
export function encodeChallenge({ army, mapId, orders = [], name = '' }) {
  const w = bitWriter();
  w.put(VERSION, 4);
  w.put(indexIn(MAP_CODES, mapId), 3);
  putText(w, sanitizeName(name));
  putText(w, army.formation.name);
  for (let i = 0; i < 10; i++) w.put(indexIn(ROLE_CODES, army.slots[i]), 2);
  for (const o of army.formation.offsets) {
    w.put(Math.round(o.dx * GRID) + DX0, 12);
    w.put(Math.round(o.dy * GRID) + DY0, 12);
  }
  w.put(army.general, 4);
  w.put(army.strategist === null ? NO_STRATEGIST : army.strategist, 4);
  for (let i = 0; i < 10; i++) w.put(indexIn(POTION_CODES, army.potions[i] ?? null), 2);
  for (let i = 0; i < 10; i++) w.put(indexIn(STANCE_CODES, army.stances?.[i] ?? 'auto'), 3);
  const ft = typeof army.formationType === 'string' ? army.formationType : null;
  w.put(ft === null ? 0 : indexIn(FORMATION_TYPE_CODES, ft) + 1, 3);
  w.put(army.schemes.length, 4);
  for (const s of army.schemes) {
    w.put(indexIn(SCHEME_CODES, s.id), 5);
    w.put(s.slots.length, 4);
    for (const i of s.slots) w.put(i, 4);
    if (!s.at || !Number.isFinite(s.at.dx) || !Number.isFinite(s.at.dy)) throw new RangeError('scheme without place');
    w.put(Math.round(Math.min(SCHEME_POST.maxAbsDx, Math.max(-SCHEME_POST.maxAbsDx, s.at.dx)) * GRID) + AT_DX0, 13);
    w.put(Math.round(Math.min(SCHEME_POST.maxDy, Math.max(0, s.at.dy)) * GRID), 14);
  }
  if (orders.length > MAX_ORDERS) throw new RangeError('too many orders');
  w.put(orders.length, 12);
  for (const o of orders) {
    w.put(o.tick, 12);
    w.put(indexIn(KINDS, o.kind), 3);
    if (o.kind === 'scheme') w.put(o.scheme, 4);
    else if (o.kind === 'ultimate') w.put(indexIn(ROLE_CODES, o.role), 2);
    else if (o.kind === 'rally') w.put(indexIn(RALLY_CODES, o.stance), 2);
    else if (o.kind === 'formationSkill') w.put(indexIn(SKILL_CODES, o.skill), 5);
    else {
      if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) throw new RangeError('bad point');
      const p = snapOrder(Math.min(FIELD.width, Math.max(0, o.x)), Math.min(FIELD.length, Math.max(0, o.y)));
      w.put(Math.round(p.x * GRID), 13);
      w.put(Math.round(p.y * GRID), 14);
    }
  }
  const body = w.bytes();
  const sum = fnv1a(body);
  const all = new Uint8Array(body.length + 4);
  all.set(body);
  all.set([sum >>> 24, (sum >>> 16) & 255, (sum >>> 8) & 255, sum & 255], body.length);
  return toBase62(all);
}

// ---- 読む ----
function readArmy(r, version) {
  const formationName = getText(r);
  const slots = [];
  for (let i = 0; i < 10; i++) slots.push(ROLE_CODES[r.get(2)]);
  const offsets = [];
  for (let i = 0; i < 10; i++) {
    const dx = (r.get(12) - DX0) / GRID;
    const dy = (r.get(12) - DY0) / GRID;
    offsets.push({ dx, dy });
  }
  const general = r.get(4);
  const st = r.get(4);
  const potions = [];
  for (let i = 0; i < 10; i++) potions.push(POTION_CODES[r.get(2)]);
  const stances = [];
  for (let i = 0; i < 10; i++) {
    const st = STANCE_CODES[r.get(3)];
    if (st === undefined) throw new Broken('stance');
    stances.push(st);
  }
  let formationType = null;
  if (version >= 3) {
    const c = r.get(3);
    if (c > FORMATION_TYPE_CODES.length) throw new Broken('formation-type');
    formationType = c === 0 ? null : FORMATION_TYPE_CODES[c - 1]; // そろっているかは validateArmy が見る
  }
  const schemes = [];
  const n = r.get(4);
  for (let k = 0; k < n; k++) {
    const id = SCHEME_CODES[r.get(5)];
    if (id === undefined || !Object.hasOwn(SCHEMES, id)) throw new Broken('scheme');
    const m = r.get(4);
    const ss = [];
    for (let j = 0; j < m; j++) ss.push(r.get(4));
    const dx = (r.get(13) - AT_DX0) / GRID;
    const dy = r.get(14) / GRID;
    schemes.push({ id, slots: ss, at: { dx, dy } }); // 範囲外は validateArmy が 'scheme-bad-place' で弾く
  }
  return {
    slots, formation: { name: formationName, offsets }, general,
    strategist: st === NO_STRATEGIST ? null : st, potions, schemes, stances, formationType,
  };
}

function readOrder(r, army) {
  const tick = r.get(12);
  const kind = KINDS[r.get(3)];
  if (kind === undefined || tick >= TIME_LIMIT_TICKS) return null;
  if (kind === 'ultimate') return { tick, kind, role: ROLE_CODES[r.get(2)] };
  if (kind === 'rally') return { tick, kind, stance: RALLY_CODES[r.get(2)] };
  if (kind === 'formationSkill') {
    const skill = SKILL_CODES[r.get(5)];
    return skill === undefined || !Object.hasOwn(FORMATION_SKILL_NAMES, skill) ? null : { tick, kind, skill };
  }
  if (kind === 'scheme') {
    const scheme = r.get(4);
    return scheme < army.schemes.length ? { tick, kind, scheme } : null;
  }
  const x = r.get(13) / GRID;
  const y = r.get(14) / GRID;
  if (!(x <= FIELD.width && y <= FIELD.length)) return null;
  return { tick, kind, x, y };
}

export function decodeChallenge(str) {
  try {
    if (typeof str !== 'string' || str.length === 0) return { ok: false, error: 'empty' };
    if (str.length > MAX_CODE_LENGTH) return { ok: false, error: 'too-long' };
    if (!/^[0-9A-Za-z]+$/.test(str)) return { ok: false, error: 'bad-char' };
    const all = fromBase62(str);
    if (all.length < 5) return { ok: false, error: 'short' };
    const body = all.subarray(0, all.length - 4);
    const t = all.subarray(all.length - 4);
    const sum = ((t[0] << 24) | (t[1] << 16) | (t[2] << 8) | t[3]) >>> 0;
    if (sum !== fnv1a(body)) return { ok: false, error: 'checksum' };
    const r = bitReader(body);
    const version = r.get(4);
    if (OLD_VERSIONS.includes(version)) return { ok: false, error: 'old-version' };
    if (!READABLE_VERSIONS.includes(version)) return { ok: false, error: 'version' };
    const mapId = MAP_CODES[r.get(3)];
    if (mapId === undefined || !Object.hasOwn(MAPS, mapId)) return { ok: false, error: 'bad-map' };
    const name = getText(r);
    const army = readArmy(r, version);
    if (!validateArmy(army).ok) return { ok: false, error: 'bad-army' };
    const count = r.get(12);
    const orders = [];
    for (let i = 0; i < count; i++) {
      const o = readOrder(r, army);
      if (!o) return { ok: false, error: 'bad-order' };
      orders.push(o);
    }
    if (!r.done()) return { ok: false, error: 'trailing' };
    return { ok: true, challenge: { army, mapId, orders, name } };
  } catch (e) {
    return { ok: false, error: e instanceof Broken ? e.message : 'broken' };
  }
}

// 読めなかったときに出す文（古い版のコードだけ別の文）。fallback はそれ以外のとき
export const OLD_CODE_TEXT = '古い作戦コードです';
// 壊れた果たし状のリンクを開いたときのお知らせ
export const BROKEN_LINK_TEXT = '果たし状のリンクが壊れています';
export const decodeErrorText = (error, fallback) => (error === 'old-version' ? OLD_CODE_TEXT : fallback);

// ---- リンクと作戦コード ----
export const HASH_PREFIX = '#c-';

export function challengeLink(href, payload) {
  return `${String(href).split('#')[0]}${HASH_PREFIX}${payload}`;
}

// location.hash が果たし状なら、そのコード。ちがえば null
export function payloadFromHash(hash) {
  return typeof hash === 'string' && hash.startsWith(HASH_PREFIX) ? hash.slice(HASH_PREFIX.length) : null;
}

// 貼りつけられた文章（コードだけ・リンク・投稿の文面）から作戦コードを取り出す
export function payloadFromText(text) {
  if (typeof text !== 'string') return '';
  const m = text.match(/#c-([0-9A-Za-z]+)/);
  if (m) return m[1];
  const t = text.trim().replace(/^c-/, '');
  if (/^[0-9A-Za-z]*$/.test(t)) return t;
  // ほかの文字がまじっていれば、いちばん長い英数字の並び
  const runs = t.match(/[0-9A-Za-z]+/g) ?? [];
  return runs.reduce((a, b) => (b.length > a.length ? b : a), '');
}

// ---- Xで共有 ----
export const TWEET_TAG = '#鬼将鬼';
export const DEFAULT_NAME = '名無しの鬼';
export const displayName = (name) => sanitizeName(name) || DEFAULT_NAME;

export function tweetUrl(text, url) {
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}

// 果たし状を受けて戦ったあとの文面。general は相手の将の名前（例「バランスの鬼」）
export function challengeTweet(outcome, name, general) {
  const who = displayName(name);
  const head = {
    win: `${who}の果たし状を受けて立ち、勝った！`,
    lose: `${who}の果たし状に敗れた……`,
    draw: `${who}の果たし状を受けて立ち、引き分けた。`,
  }[outcome] ?? `${who}の果たし状を受けて立った。`;
  return `${head} 将は${general}だった ${TWEET_TAG}`;
}

// 果たし状を書いたときの文面（Xで共有・「果たし状を送る」）
export function senderTweet(name) {
  return `${displayName(name)}から果たし状が届きました！ 受けて立つか？ ${TWEET_TAG}`;
}

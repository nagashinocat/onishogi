// 擬音の文字（ポカッ・ズバッ・カン！…）：どの出来事にどの字を、どこに出すか決める部分（DOM なし）。
// 見せてよいものだけ：隠れた敵の場所には出さない（見えない敵の鬼が当てた先は、自分の鬼か砦なので出してよい）。数字は出さない。
import { FORTS } from '../../../src/sim/maps.js';
import { eventSounds, LOB, POWER_IMPACT } from '../audio/sfx.js';

export const POP_MAX = 6;       // 同時に出せる数
export const POP_GAP = 0.12;    // 同じ相手に続けて出す間隔（秒）
export const POP_LIFE = 0.5;    // 出ている長さ（秒）

// 音の名前 → 出す字
export const POP_WORD = {
  attack: 'ポカッ', slash: 'ズバッ', shield: 'カン！', arrow: 'ペチッ', fortHit: 'ドン',
  explosion: 'ボフン', bombLob: 'ボフン', poisonLob: 'ポコポコ', heal: 'キラリン', poison: 'ポコポコ', ko: 'ぷしゅ〜',
  bridgeFall: 'ドボーン！', gateBreak: 'バキーン！',
  spin: 'ブンッ！', shove: 'ドンッ！', powerShot: 'ドーン！', powerShotHit: 'ドーン！',
};

// 出しすぎないようにする（時刻は秒）。key … 同じ相手（鬼の id・砦の名前）
export function createPopLimiter({ max = POP_MAX, gap = POP_GAP, life = POP_LIFE } = {}) {
  const ends = [];
  const last = new Map();
  return {
    allow(key, now) {
      for (let i = ends.length - 1; i >= 0; i--) if (ends[i] <= now) ends.splice(i, 1);
      if (ends.length >= max) return false;
      if (key != null && now - (last.get(key) ?? -Infinity) < gap) return false;
      ends.push(now + life);
      if (key != null) last.set(key, now);
      if (last.size > 200) for (const [k, t] of last) if (now - t > 2) last.delete(k);
      return true;
    },
    get active() { return ends.length; },
  };
}

// 吹っ飛ばし技の擬音の場所。技を出した鬼が見えていればその鬼（強射は当たった鬼、矢が届くころ）。
// 見えない敵の技（hideCoords）は、当たった自分の鬼のところ。e.hits は battleLoop の visibleEvents で選んだもの（見せてよい当たりだけ）
function autoSkillPop(e, word, { own, byId, visible }) {
  const from = byId.get(e.unit);
  const shown = !e.hideCoords && visible(from);
  const hit = (e.hits ?? []).map((h) => byId.get(h.to)).find((t) => t && (t.team === own || !e.hideCoords));
  if (e.skill === 'powerShot') {
    if (hit) return { word, delay: shown ? POWER_IMPACT : 0, x: hit.x, y: hit.y, lift: 'chest', key: hit.id };
    return null;
  }
  if (shown) return { word, x: from.x, y: from.y, lift: 'chest', key: from.id };
  if (hit && hit.team === own) return { word, x: hit.x, y: hit.y, lift: 'chest', key: hit.id };
  return null;
}

// events → [{ word, x, y, lift, key }]（x, y はシミュレーションの座標）。seen(u)：その鬼がいま見えているか
export function eventPops(events, { own, byId, seen = () => true, objects = [] }) {
  const out = [];
  const visible = (u) => u && (u.team === own || seen(u));
  for (const e of events ?? []) {
    // 橋が落ちた・門が壊れた（どちらも両軍に見える）
    if (e.type === 'object' && e.action === 'destroy' && (e.kind === 'bridge' || e.kind === 'gate')) {
      out.push({ word: POP_WORD[e.kind === 'bridge' ? 'bridgeFall' : 'gateBreak'], x: e.x, y: e.y, lift: e.kind === 'bridge' ? 1.0 : 2.4, key: `object:${e.id}:destroy` });
      continue;
    }
    for (const [name] of eventSounds([e], { own, byId, seen })) {
      const word = POP_WORD[name];
      if (!word) continue;
      if (e.type === 'autoSkill') {
        const p = autoSkillPop(e, word, { own, byId, visible });
        if (p) out.push(p);
      } else if (e.type === 'attack') {
        if (typeof e.to === 'number') {
          const t = byId.get(e.to);
          if (visible(t)) out.push({ word, x: t.x, y: t.y, lift: 'chest', key: t.id });
        } else if (typeof e.to === 'string' && e.to.startsWith('fort:')) {
          const f = FORTS[e.to.slice(5)];
          if (f) out.push({ word, x: f.x, y: f.y, lift: 1.3, key: e.to });
        } else if (typeof e.to === 'string' && e.to.startsWith('object:')) {
          // objects：いま描いている物（門・橋・柵）。相手の落とし穴は渡さないこと
          const o = objects.find((x) => `object:${x.id}` === e.to);
          if (o && o.kind !== 'trap') out.push({ word, x: o.x, y: o.y, lift: o.kind === 'gate' ? 1.4 : 0.7, key: e.to });
        }
      } else if (e.type === 'kill') {
        const t = byId.get(e.to);
        if (visible(t)) out.push({ word, x: t.x, y: t.y, lift: 'chest', key: t.id });
      } else if ((e.type === 'heal-zone' || e.type === 'potion' || e.type === 'scheme') && !e.hideCoords && Number.isFinite(e.x) && Number.isFinite(e.y)) {
        const h = byId.get(e.from);
        if (e.type !== 'scheme' && h && !visible(h)) continue; // 見えない敵の薬は場所を出さない
        out.push({ word, delay: e.type === 'potion' ? LOB : 0, x: e.x, y: e.y, lift: 0.9, key: `${e.type}:${Math.round(e.x)}:${Math.round(e.y)}` });
      }
    }
  }
  return out;
}

// 効果音：短く、気持ちよく。ファイルを使わず synth.js の部品で組む。
// 同じ音は鳴らしすぎない：1種類につき同時に最大4つ、50ms 以内の重なりは間引く（createLimiter）。
// 戦闘の出来事 → 音は eventSounds（見せてよい出来事だけを受けとり、相手の隠れた計略は帯の音だけ）。
import { engine as defaultEngine } from './engine.js';
import { tone, noise, taiko, ka, shamisen, koto, bell, gong, midiHz } from './synth.js';

export const MAX_VOICES = 4;
export const MIN_GAP = 0.05; // 秒

// 1種類ごとの同時数と間隔を数える（時刻は秒）
export function createLimiter({ max = MAX_VOICES, gap = MIN_GAP } = {}) {
  const voices = new Map(); // name -> { ends: number[], last }
  return {
    allow(name, now, dur) {
      let v = voices.get(name);
      if (!v) { v = { ends: [], last: -Infinity }; voices.set(name, v); }
      v.ends = v.ends.filter((e) => e > now);
      if (now - v.last < gap) return false;
      if (v.ends.length >= max) return false;
      v.ends.push(now + dur);
      v.last = now;
      return true;
    },
  };
}

// 音の名前 → [長さ(秒), 組み立て(ctx, out, t, n)]。n はその音を鳴らした回数（毎回少し音程を変える）
const vary = (n, amt = 0.06) => 1 + amt * (((n * 7) % 5) - 2) / 2;
const YO = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93]; // ヨナ抜き長音階（ハ）

const SOUNDS = {
  // 近接の打撃：低いドスッ＋はじけるノイズ
  attack: [0.18, (c, o, t, n) => {
    const p = vary(n);
    tone(c, o, t, { wave: 'sine', f0: 210 * p, f1: 70 * p, glide: 0.09, decay: 0.13, vel: 0.6 });
    noise(c, o, t, { type: 'lowpass', freq: 2400, freq1: 500, sweep: 0.05, decay: 0.05, vel: 0.45 });
  }],
  // 盾で受ける：カキン
  shield: [0.3, (c, o, t, n) => {
    const p = vary(n, 0.04);
    for (const [f, d, v] of [[1720, 0.22, 0.16], [2630, 0.16, 0.12], [3910, 0.1, 0.08]]) tone(c, o, t, { wave: 'triangle', f0: f * p, decay: d, vel: v });
    noise(c, o, t, { type: 'bandpass', freq: 4500, q: 3, decay: 0.04, vel: 0.35 });
    tone(c, o, t, { wave: 'sine', f0: 160, f1: 90, glide: 0.05, decay: 0.06, vel: 0.25 });
  }],
  // 弓：ヒュッ＋ピン
  arrow: [0.28, (c, o, t, n) => {
    noise(c, o, t, { type: 'bandpass', freq: 700, freq1: 3600, sweep: 0.11, q: 2, attack: 0.03, decay: 0.08, vel: 0.28 });
    tone(c, o, t + 0.1, { wave: 'sine', f0: 1900 * vary(n, 0.05), f1: 1500, glide: 0.08, decay: 0.12, vel: 0.22 });
  }],
  // 回復：チャイムの三和音（上がる）
  heal: [0.7, (c, o, t) => {
    [76, 79, 84].forEach((m, i) => bell(c, o, t + i * 0.07, midiHz(m), { vel: 0.17, decay: 0.55 }));
  }],
  // 毒：ぽこぽこ泡
  poison: [0.6, (c, o, t, n) => {
    const base = 260 * vary(n, 0.1);
    [0, 0.07, 0.16, 0.22, 0.33].forEach((d, i) => tone(c, o, t + d, { wave: 'sine', f0: base * (1 + (i % 3) * 0.3), f1: base * (2.2 + (i % 2) * 0.6), glide: 0.05, attack: 0.003, decay: 0.06, vel: 0.22 }));
    noise(c, o, t, { type: 'lowpass', freq: 500, attack: 0.05, decay: 0.35, vel: 0.15 });
  }],
  // 爆発：ドーン（低いうなり＋ざらざら）
  explosion: [1.0, (c, o, t, n) => {
    const p = vary(n, 0.05);
    tone(c, o, t, { wave: 'sine', f0: 110 * p, f1: 32, glide: 0.5, attack: 0.004, decay: 0.7, vel: 0.85 });
    noise(c, o, t, { type: 'lowpass', freq: 3000, freq1: 160, sweep: 0.6, q: 0.8, decay: 0.85, vel: 0.75 });
    noise(c, o, t, { type: 'highpass', freq: 1800, decay: 0.08, vel: 0.3 });
  }],
  // 計略の帯：銅鑼＋太鼓
  scheme: [1.2, (c, o, t) => {
    taiko(c, o, t, { vel: 0.7, pitch: 0.9 });
    gong(c, o, t + 0.01, { vel: 0.45, freq: 140, decay: 1.2 });
  }],
  // 必殺技：せり上がり → 大きな一撃
  ultimate: [1.8, (c, o, t) => {
    noise(c, o, t, { type: 'bandpass', freq: 300, freq1: 5000, sweep: 0.42, q: 3, attack: 0.4, decay: 0.06, vel: 0.35 });
    tone(c, o, t, { wave: 'sawtooth', f0: 110, f1: 880, glide: 0.42, attack: 0.38, decay: 0.06, vel: 0.12, lp: 2500 });
    const h = t + 0.44;
    taiko(c, o, h, { vel: 0.75, pitch: 0.75, decay: 0.8 });
    noise(c, o, h, { type: 'lowpass', freq: 2500, freq1: 140, sweep: 0.5, decay: 0.7, vel: 0.4 });
    gong(c, o, h, { vel: 0.3, freq: 98, decay: 1.3 });
    shamisen(c, o, h, midiHz(62), { vel: 0.3, decay: 0.4 });
    shamisen(c, o, h, midiHz(69), { vel: 0.25, decay: 0.4 });
  }],
  // 新発見：きらきらの上りアルペジオ
  discovery: [1.2, (c, o, t) => {
    YO.slice(2, 9).forEach((m, i) => bell(c, o, t + i * 0.055, midiHz(m), { vel: 0.13, decay: 0.5 }));
    noise(c, o, t, { type: 'highpass', freq: 6000, attack: 0.1, decay: 0.4, vel: 0.08 });
  }],
  // 開戦のボーナスのカード：琴と鈴の「ぴろん」。n 枚目ほど高く
  bonusCard: [0.5, (c, o, t, n) => {
    const m = YO[(Math.max(1, n) - 1) % 7];
    koto(c, o, t, midiHz(m), { vel: 0.22, decay: 0.45 });
    bell(c, o, t + 0.04, midiHz(m + 12), { vel: 0.08, decay: 0.35 });
  }],
  // 鬼が倒れる：ぽんっ
  ko: [0.25, (c, o, t, n) => {
    const p = vary(n, 0.08);
    tone(c, o, t, { wave: 'sine', f0: 320 * p, f1: 1250 * p, glide: 0.05, attack: 0.002, decay: 0.12, vel: 0.4 });
    tone(c, o, t + 0.05, { wave: 'triangle', f0: 900 * p, f1: 420 * p, glide: 0.1, decay: 0.12, vel: 0.15 });
  }],
  // 砦が壊れる：木がくだける音を重ねて、長いドーン
  fortCrash: [2.2, (c, o, t) => {
    taiko(c, o, t, { vel: 0.7, pitch: 0.6, decay: 1.0 });
    tone(c, o, t, { wave: 'sine', f0: 80, f1: 28, glide: 1.0, decay: 1.4, vel: 0.5 });
    noise(c, o, t, { type: 'lowpass', freq: 2600, freq1: 120, sweep: 1.2, decay: 1.6, vel: 0.45 });
    [0, 0.09, 0.2, 0.33, 0.5].forEach((d, i) => noise(c, o, t + d, { type: 'bandpass', freq: 900 + 400 * (i % 3), q: 4, decay: 0.07, vel: 0.45 }));
  }],
  // 移動指示のタップ：ぴこっ
  tap: [0.12, (c, o, t) => {
    tone(c, o, t, { wave: 'sine', f0: 880, f1: 1320, glide: 0.04, attack: 0.002, decay: 0.08, vel: 0.22 });
  }],
  // ボタン：小さく「ポン」
  click: [0.08, (c, o, t) => {
    tone(c, o, t, { wave: 'triangle', f0: 1050, f1: 820, glide: 0.03, attack: 0.001, decay: 0.045, vel: 0.17 });
    ka(c, o, t, { vel: 0.08 });
  }],
  // 勝ち：三味線の上りとドン
  win: [1.4, (c, o, t) => {
    [72, 74, 76, 79, 84].forEach((m, i) => shamisen(c, o, t + i * 0.08, midiHz(m), { vel: 0.3, decay: 0.3 }));
    taiko(c, o, t + 0.4, { vel: 0.8 });
    koto(c, o, t + 0.4, midiHz(84), { vel: 0.25, decay: 1 });
    koto(c, o, t + 0.4, midiHz(79), { vel: 0.2, decay: 1 });
  }],
  // 負け：都節の下り
  lose: [1.4, (c, o, t) => {
    [76, 72, 71, 69, 64].forEach((m, i) => shamisen(c, o, t + i * 0.13, midiHz(m - 12), { vel: 0.28, decay: 0.4, bright: 1600 }));
    taiko(c, o, t + 0.65, { vel: 0.55, pitch: 0.8 });
  }],
};

export const SFX_NAMES = Object.keys(SOUNDS);

// その場で1つ組む（制限なし。OfflineAudioContext で書き出す確認用）。長さ(秒)を返す
export function buildSfx(name, ctx, out, t, n = 1) {
  const s = SOUNDS[name];
  if (!s) return 0;
  s[1](ctx, out, t, n);
  return s[0];
}

export function createSfx(engine = defaultEngine) {
  const limiter = createLimiter();
  const counts = new Map();
  // 鳴らせたら true。nth … 音程の変え方を決める番号（省くと鳴らした回数）
  function play(name, nth) {
    try {
      const s = SOUNDS[name];
      const ctx = engine.context();
      if (!s || !ctx || !engine.sfxOn() || engine.isHidden() || ctx.state === 'suspended') return false;
      const now = ctx.currentTime;
      if (!limiter.allow(name, now, s[0])) return false;
      const n = (counts.get(name) ?? 0) + 1;
      counts.set(name, n);
      s[1](ctx, engine.sfxBus(), now + 0.005, Number.isFinite(nth) ? nth : n);
      return true;
    } catch (e) {
      console.warn('sfx', name, e);
      return false;
    }
  }
  return { play };
}

export const sfx = createSfx();

// ---- 戦闘の出来事 → 音の名前 ----
// events は見せてよい出来事だけ（battleLoop の shown）。hideCoords: true は「名前・当たったことだけ」。
// own: 自分のチーム、byId: id → 鬼、seen(u): その鬼がいま見えているか
const HIDDEN_FROM_ENEMY = new Set(['otoshiana', 'dokuana', 'kishuu', 'fukuhei']);
const SCHEME_SOUND = {
  kakei: 'explosion', rakuseki: 'explosion', bakudan: 'explosion', mizuzeme: 'explosion',
  enmaku: 'poison', dokuen: 'poison', mahi: 'poison',
  toki: 'heal', kagemusha: 'ko',
  sakamogi: 'attack', hazeru: 'attack',
  otoshiana: 'attack', dokuana: 'attack', kishuu: 'attack', fukuhei: 'attack',
};

export function eventSounds(events, { own, byId, seen = () => true }) {
  const out = [];
  for (const e of events ?? []) {
    switch (e.type) {
      case 'attack': {
        const from = byId.get(e.from);
        if (!from) break;
        if (e.hideCoords || !seen(from)) { out.push(['attack']); break; }
        if (from.role === 'ranged') { out.push(['arrow']); break; }
        const to = typeof e.to === 'number' ? byId.get(e.to) : null;
        out.push([to && to.role === 'balanced' && seen(to) ? 'shield' : 'attack']);
        break;
      }
      case 'kill': out.push(['ko']); break;
      case 'heal-zone': out.push(['heal']); break;
      case 'potion': out.push([e.potion === 'poison' ? 'poison' : 'explosion']); break;
      case 'scheme-cast': out.push(['scheme']); break; // 帯の音（名前だけのときもこれだけ）
      case 'scheme': {
        if (e.hideCoords) break;
        if (e.team !== own && HIDDEN_FROM_ENEMY.has(e.id)) break;
        const s = SCHEME_SOUND[e.id];
        if (s) out.push([s]);
        break;
      }
      case 'ultimate': out.push(['ultimate']); break;
      case 'object':
        if (e.action === 'trigger') out.push(['attack']);
        else if (e.action === 'destroy') out.push(['explosion']);
        break;
      default: break;
    }
  }
  return out;
}

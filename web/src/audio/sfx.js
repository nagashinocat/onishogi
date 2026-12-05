// 効果音：かわいく、軽く、短く、高めにはずむ（ポカッ・ズバッ・カン！・ペチッ…）。ファイルを使わず synth.js の部品で組む。
// ただし法螺貝（horagai）だけは、録音のホルンの音（sampler.js）を芯にする。読めていなければ合成のまま。
// 同じ音は鳴らしすぎない：1種類につき同時に最大4つ、50ms 以内の重なりは間引く（createLimiter）。
// 戦闘の出来事 → 音は eventSounds（見せてよい出来事だけを受けとり、相手の隠れた計略は帯の音だけ）。
import { engine as defaultEngine } from './engine.js';
import { tone, noise, taiko, ka, shamisen, koto, bell, gong, midiHz } from './synth.js';
import { sampler } from './sampler.js';

// 録音のホルン（A2）で法螺貝「ブォ〜〜オォッ」：G2 から少しずり上がって、ゆらしながら 1.5秒かけて大きく明るくふくらみ、
// 最後にストンと下がって消える（約2秒）。息の音は合成のものを重ねる。鳴らせたら true
export function horagaiSampled(c, o, t, s = sampler) {
  const v = s?.pick?.('horn', 45);
  if (!v) return false;
  const swellEnd = t + 1.5, dropAt = t + 1.62, end = t + 2.05;
  const voice = (detune, vel) => {
    const src = c.createBufferSource();
    src.buffer = v.buffer;
    const r = v.rate * 2 ** (detune / 1200);
    const p = src.playbackRate;
    p.setValueAtTime(r * 2 ** (-2 / 12), t);            // G2 あたりから
    p.linearRampToValueAtTime(r, t + 0.32);              // A2 へずり上がる
    p.setValueAtTime(r, dropAt);
    p.linearRampToValueAtTime(r * 2 ** (-5 / 12), end);  // 吹き終わりのストン
    const lfo = c.createOscillator(); // ゆらぎ
    lfo.type = 'sine'; lfo.frequency.value = 4.8;
    const depth = c.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(r * 0.007, t + 0.8);
    lfo.connect(depth); depth.connect(p);
    const lp = c.createBiquadFilter(); // 後半ほど明るく
    lp.type = 'lowpass'; lp.Q.value = 1.6;
    lp.frequency.setValueAtTime(350, t);
    lp.frequency.exponentialRampToValueAtTime(3400, swellEnd);
    lp.frequency.exponentialRampToValueAtTime(700, end);
    const nasal = c.createBiquadFilter(); // 鼻にかかった、ほら穴のような響き
    nasal.type = 'peaking'; nasal.frequency.value = 1150; nasal.Q.value = 2.2; nasal.gain.value = 7;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel * 0.22, t + 0.12); // 小さく吹きはじめ
    g.gain.linearRampToValueAtTime(vel, swellEnd);        // だんだん大きく
    g.gain.setValueAtTime(vel, dropAt);
    g.gain.linearRampToValueAtTime(vel * 0.55, dropAt + 0.12);
    g.gain.linearRampToValueAtTime(0, end);
    src.connect(lp); lp.connect(nasal); nasal.connect(g); g.connect(o);
    src.start(t, v.offset); src.stop(end + 0.05);
    lfo.start(t); lfo.stop(end + 0.05);
  };
  voice(0, 0.62);
  voice(9, 0.3); // 少しずらしてうつろに
  noise(c, o, t, { type: 'bandpass', freq: 700, q: 1.2, attack: 0.25, decay: 1.3, vel: 0.1 }); // 息
  noise(c, o, dropAt, { type: 'bandpass', freq: 500, q: 1, attack: 0.02, decay: 0.3, vel: 0.06 });
  return true;
}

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

export const LOB = 0.34; // 薬を投げて着地するまでの見た目の秒数（effects.js と同じ）
// 強射（吹っ飛ばし技）：シミュレーションはすぐ当てるが、画面は弓が引きしぼって光ってから撃つ。
// 光る長さ POWER_WINDUP 秒、矢が届くまで POWER_IMPACT 秒（effects.js・units.js・pops.js と同じ）
export const POWER_WINDUP = 0.3;
export const POWER_IMPACT = 0.42;
// 強射の溜め「きゅいーん」→ ヒュッ（放つ）。k は戦いの速さ：光る長さ（エフェクトの時計で POWER_WINDUP 秒）が実時間で 1/k になるので、音も 1/k に縮める。
// ドーン（powerShotHit）は入れない：戦いでは battle.js が、矢が届く時刻（エフェクトの時計）に別に鳴らす
function powerShotCharge(k) {
  const w = POWER_WINDUP / k;
  return [w + 0.1, (c, o, t) => {
    tone(c, o, t, { wave: 'sine', f0: 620, f1: 1900, glide: w, attack: w - 0.03 / k, decay: 0.04, vel: 0.09 });
    tone(c, o, t, { wave: 'triangle', f0: 1240, f1: 3800, glide: w, attack: w - 0.03 / k, decay: 0.03, vel: 0.03 });
    [0.06, 0.14, 0.22].forEach((d, i) => bell(c, o, t + d / k, midiHz(84 + i * 4), { vel: 0.05, decay: 0.12 / k }));
    noise(c, o, t + w, { type: 'bandpass', freq: 5200, freq1: 1800, sweep: 0.1, q: 2, attack: 0.008, decay: 0.08, vel: 0.16 });
  }];
}
// 合成の法螺貝（録音が読めないときの代わり）
export function horagaiSynth(c, o, t) {
  tone(c, o, t, { wave: 'sawtooth', f0: 147, f1: 196, glide: 0.55, attack: 1.4, decay: 0.5, vel: 0.36, lp: 1000 });
  tone(c, o, t + 0.2, { wave: 'sawtooth', f0: 294, f1: 392, glide: 0.5, attack: 1.3, decay: 0.4, vel: 0.13, lp: 1900 }); // 後半ほど明るく
  tone(c, o, t, { wave: 'square', f0: 73, f1: 98, glide: 0.55, attack: 1.3, decay: 0.6, vel: 0.12, lp: 500 });
  noise(c, o, t, { type: 'bandpass', freq: 700, q: 1.2, attack: 0.25, decay: 1.3, vel: 0.1 }); // 息
  tone(c, o, t + 1.55, { wave: 'sawtooth', f0: 196, f1: 147, glide: 0.4, attack: 0.03, decay: 0.45, vel: 0.26, lp: 900 }); // 吹き終わりのストン
}

const SOUNDS = {
  // 近接（金棒）ポカッ：やわらかい打撃。高めの音が下がる
  attack: [0.14, (c, o, t, n) => {
    const p = vary(n);
    tone(c, o, t, { wave: 'sine', f0: 760 * p, f1: 320 * p, glide: 0.07, attack: 0.002, decay: 0.09, vel: 0.5 });
    tone(c, o, t, { wave: 'triangle', f0: 1500 * p, f1: 700 * p, glide: 0.04, decay: 0.03, vel: 0.1 });
    noise(c, o, t, { type: 'lowpass', freq: 2200, freq1: 700, sweep: 0.03, decay: 0.025, vel: 0.14 });
  }],
  // 剣 ズバッ：軽い風切りと、高いチッ
  slash: [0.16, (c, o, t, n) => {
    noise(c, o, t, { type: 'bandpass', freq: 2200, freq1: 7500, sweep: 0.07, q: 1.4, attack: 0.006, decay: 0.07, vel: 0.2 });
    tone(c, o, t + 0.045, { wave: 'sine', f0: 3300 * vary(n, 0.05), f1: 2600, glide: 0.04, attack: 0.001, decay: 0.05, vel: 0.17 });
  }],
  // 盾で受ける カン！：明るい金属のピン
  shield: [0.24, (c, o, t, n) => {
    const p = vary(n, 0.04);
    for (const [f, d, v] of [[2300, 0.2, 0.2], [3500, 0.13, 0.12], [6300, 0.07, 0.07]]) tone(c, o, t, { wave: 'sine', f0: f * p, decay: d, vel: v });
    noise(c, o, t, { type: 'highpass', freq: 5000, decay: 0.015, vel: 0.2 });
  }],
  // 弓 ヒュン→ペチッ
  arrow: [0.25, (c, o, t, n) => {
    tone(c, o, t, { wave: 'sine', f0: 2600, f1: 1100, glide: 0.1, attack: 0.01, decay: 0.07, vel: 0.1 });
    noise(c, o, t, { type: 'bandpass', freq: 5000, freq1: 2200, sweep: 0.1, q: 2, attack: 0.015, decay: 0.07, vel: 0.1 });
    const h = t + 0.12;
    tone(c, o, h, { wave: 'sine', f0: 950 * vary(n, 0.06), f1: 520, glide: 0.03, attack: 0.001, decay: 0.05, vel: 0.28 });
    noise(c, o, h, { type: 'highpass', freq: 3200, decay: 0.02, vel: 0.15 });
  }],
  // 回復 キラリン：高い鈴が駆け上がる
  heal: [0.55, (c, o, t) => {
    [84, 88, 91, 96].forEach((m, i) => {
      tone(c, o, t + i * 0.055, { wave: 'sine', f0: midiHz(m), decay: 0.28, vel: 0.15 });
      tone(c, o, t + i * 0.055, { wave: 'sine', f0: midiHz(m) * 2.76, decay: 0.08, vel: 0.04 });
    });
  }],
  // 毒 ポコポコ：泡のぽこぽこ
  poison: [0.45, (c, o, t, n) => {
    const base = 330 * vary(n, 0.1);
    [0, 0.085, 0.155, 0.25].forEach((d, i) => tone(c, o, t + d, { wave: 'sine', f0: base * (1 + (i % 2) * 0.25), f1: base * 2.1, glide: 0.04, attack: 0.002, decay: 0.05, vel: 0.22 }));
  }],
  // 爆発 ボフン：やわらかい煙のふくらみ
  explosion: [0.38, (c, o, t, n) => {
    const p = vary(n, 0.05);
    tone(c, o, t, { wave: 'sine', f0: 230 * p, f1: 70, glide: 0.18, attack: 0.004, decay: 0.24, vel: 0.55 });
    noise(c, o, t, { type: 'lowpass', freq: 1500, freq1: 250, sweep: 0.2, q: 0.7, attack: 0.008, decay: 0.22, vel: 0.3 });
  }],
  // 計略の帯：銅鑼＋太鼓
  scheme: [1.2, (c, o, t) => {
    taiko(c, o, t, { vel: 0.7, pitch: 0.9 });
    gong(c, o, t + 0.01, { vel: 0.45, freq: 140, decay: 1.2 });
  }],
  // 号令：ホラガイ「ブォ〜〜オォッ」（小さく吹きはじめ、だんだん大きく明るくふくらみ、最後にストンと下がる）。自軍の号令でだけ鳴らす
  horagai: [2.3, (c, o, t) => { if (!horagaiSampled(c, o, t)) horagaiSynth(c, o, t); }],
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
  // 爆弾：ぽん（投げる）→ ボフン（着地。見た目の飛ぶ時間 LOB 秒あと）
  bombLob: [0.34 + 0.4, (c, o, t, n) => {
    tone(c, o, t, { wave: 'sine', f0: 380, f1: 720, glide: 0.04, attack: 0.001, decay: 0.07, vel: 0.26 });
    SOUNDS.explosion[1](c, o, t + LOB, n);
  }],
  // 毒：ぽん（投げる）→ ポコポコ（割れて泡）
  poisonLob: [0.34 + 0.45, (c, o, t, n) => {
    tone(c, o, t, { wave: 'sine', f0: 440, f1: 820, glide: 0.04, attack: 0.001, decay: 0.07, vel: 0.24 });
    SOUNDS.poison[1](c, o, t + LOB, n);
  }],
  // 鬼が倒れる ぷしゅ〜：空気が抜けて下がる
  ko: [0.42, (c, o, t, n) => {
    const p = vary(n, 0.08);
    tone(c, o, t, { wave: 'triangle', f0: 1150 * p, f1: 260 * p, glide: 0.32, attack: 0.004, decay: 0.3, vel: 0.2, lp: 2600 });
    noise(c, o, t, { type: 'bandpass', freq: 4200, freq1: 1300, sweep: 0.3, q: 1.2, attack: 0.01, decay: 0.28, vel: 0.1 });
  }],
  // 回転斬り ブンッ：くるっと回る風切り（上がって下がる2つの風）と、まるい「ぶん」
  spin: [0.42, (c, o, t, n) => {
    const p = vary(n, 0.05);
    noise(c, o, t, { type: 'bandpass', freq: 520 * p, freq1: 3400 * p, sweep: 0.15, q: 1.7, attack: 0.06, decay: 0.16, vel: 0.34 });
    noise(c, o, t + 0.13, { type: 'bandpass', freq: 3000 * p, freq1: 800, sweep: 0.16, q: 2, attack: 0.02, decay: 0.15, vel: 0.24 });
    tone(c, o, t + 0.03, { wave: 'triangle', f0: 430 * p, f1: 200 * p, glide: 0.2, attack: 0.012, decay: 0.2, vel: 0.24, lp: 2400 });
    tone(c, o, t + 0.24, { wave: 'sine', f0: 1500 * p, f1: 2100 * p, glide: 0.05, attack: 0.002, decay: 0.06, vel: 0.08 }); // きらっ
  }],
  // 盾押し ドンッ：低い太鼓の一打と、はずむ「ぽん」
  shove: [0.4, (c, o, t, n) => {
    const p = vary(n, 0.04);
    taiko(c, o, t, { vel: 0.5, pitch: 1.25 * p, decay: 0.22 });
    tone(c, o, t, { wave: 'sine', f0: 210 * p, f1: 72, glide: 0.12, attack: 0.002, decay: 0.2, vel: 0.42 });
    noise(c, o, t, { type: 'lowpass', freq: 1100, freq1: 300, sweep: 0.05, decay: 0.05, vel: 0.26 });
    tone(c, o, t + 0.05, { wave: 'sine', f0: 620 * p, f1: 980 * p, glide: 0.05, attack: 0.002, decay: 0.07, vel: 0.12 }); // ぽん
  }],
  // 強射のドーン（着弾）：丸くて大きい音に、きらきらの鈴
  powerShotHit: [0.6, (c, o, t, n) => {
    const p = vary(n, 0.04);
    tone(c, o, t, { wave: 'sine', f0: 190 * p, f1: 46, glide: 0.3, attack: 0.003, decay: 0.42, vel: 0.6 });
    tone(c, o, t, { wave: 'triangle', f0: 380 * p, f1: 120, glide: 0.08, decay: 0.1, vel: 0.16 });
    noise(c, o, t, { type: 'lowpass', freq: 2200, freq1: 160, sweep: 0.3, q: 0.7, attack: 0.003, decay: 0.32, vel: 0.32 });
    bell(c, o, t + 0.04, midiHz(91), { vel: 0.07, decay: 0.3 });
  }],
  // 強射：引きしぼって光る「きゅいーん」→ ヒュッ（放つ）→ ドーン（届く）。×1 で通して聞く用（図鑑の書き出しなど）。
  // 戦いでは skillSoundPlan で、溜め（速さに合わせた powerShotCharge…）とドーンに分けて鳴らす
  powerShot: [POWER_IMPACT + 0.6, (c, o, t, n) => {
    SOUNDS.powerShotCharge[1](c, o, t, n);
    SOUNDS.powerShotHit[1](c, o, t + POWER_IMPACT, n);
  }],
  powerShotCharge: powerShotCharge(1),
  powerShotCharge2: powerShotCharge(2),
  powerShotCharge3: powerShotCharge(3),
  // 砦に当たる ドン：丸い音
  fortHit: [0.3, (c, o, t, n) => {
    const p = vary(n, 0.04);
    tone(c, o, t, { wave: 'sine', f0: 170 * p, f1: 66, glide: 0.13, attack: 0.003, decay: 0.24, vel: 0.65 });
    tone(c, o, t, { wave: 'triangle', f0: 340 * p, f1: 150, glide: 0.05, decay: 0.07, vel: 0.15 });
    noise(c, o, t, { type: 'lowpass', freq: 700, decay: 0.035, vel: 0.2 });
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
    tone(c, o, t, { wave: 'sine', f0: 760, f1: 1250, glide: 0.04, attack: 0.002, decay: 0.07, vel: 0.2 });
  }],
  // ボタン：ぽこっ（泡がはじける）
  click: [0.1, (c, o, t) => {
    tone(c, o, t, { wave: 'sine', f0: 430, f1: 800, glide: 0.04, attack: 0.001, decay: 0.065, vel: 0.22 });
  }],
  // 福引のガラガラ：木の箱の中で玉がころがる「ガラガラ…」（約1.4秒。回すたびの山を3つ、ハンドルのきしみ）
  garagara: [1.5, (c, o, t) => {
    let s = 7;
    const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) | 0; return ((s >>> 8) & 0xffff) / 65536; }; // 毎回同じ並び
    for (let i = 0; i < 34; i++) {
      const u = i / 34;
      const d = u * 1.32 + rnd() * 0.03;
      const swell = 0.55 + 0.45 * Math.abs(Math.sin(u * Math.PI * 3)); // 1回転ごとに玉がまとまって落ちる
      noise(c, o, t + d, { type: 'bandpass', freq: 1500 + rnd() * 1900, q: 4, attack: 0.001, decay: 0.022 + rnd() * 0.02, vel: 0.5 * swell });
      if (i % 3 === 0) tone(c, o, t + d, { wave: 'triangle', f0: 380 + rnd() * 160, f1: 260, glide: 0.03, attack: 0.001, decay: 0.04, vel: 0.22 * swell });
    }
    noise(c, o, t, { type: 'lowpass', freq: 500, attack: 0.15, decay: 1.2, vel: 0.12 }); // 箱の中のごろごろ
    tone(c, o, t + 0.05, { wave: 'sawtooth', f0: 170, f1: 150, glide: 1.2, attack: 0.1, decay: 1.1, vel: 0.025, lp: 900 }); // ハンドルのきしみ
  }],
  // 玉が受け皿に落ちる「ころん、ころころ」：はずみながら小さくなる木の音
  ballDrop: [0.7, (c, o, t) => {
    [[0, 1], [0.17, 0.55], [0.29, 0.32], [0.37, 0.18], [0.42, 0.1]].forEach(([d, v]) => {
      tone(c, o, t + d, { wave: 'sine', f0: 1180, f1: 640, glide: 0.03, attack: 0.001, decay: 0.07, vel: 0.32 * v });
      noise(c, o, t + d, { type: 'bandpass', freq: 2600, q: 3, decay: 0.02, vel: 0.12 * v });
    });
  }],
  // 金の玉の鐘「カランカラーン」：手で振る鐘を何度も。高いきらきらを重ねる
  goldBell: [1.9, (c, o, t) => {
    for (let i = 0; i < 8; i++) {
      const d = i * 0.13 + (i % 2) * 0.015;
      const m = i % 2 ? 91 : 88;
      const v = i < 6 ? 0.2 : 0.13;
      bell(c, o, t + d, midiHz(m), { vel: v, decay: 0.9 });
      tone(c, o, t + d, { wave: 'sine', f0: midiHz(m) * 2.76, decay: 0.25, vel: v * 0.3 });
      noise(c, o, t + d, { type: 'highpass', freq: 5200, decay: 0.03, vel: 0.08 });
    }
    YO.slice(4, 10).forEach((m, i) => bell(c, o, t + 1.05 + i * 0.05, midiHz(m), { vel: 0.08, decay: 0.6 })); // しめのきらきら
  }],
  // 果たし状を開く：矢文が「カッ」と刺さり、大太鼓「ドドン」、紙が「ばさっ」とひらく
  hatashijo: [1.3, (c, o, t) => {
    noise(c, o, t, { type: 'highpass', freq: 2400, freq1: 5200, sweep: 0.08, attack: 0.01, decay: 0.08, vel: 0.18 }); // ひゅっ
    ka(c, o, t + 0.08, { vel: 0.55 });
    taiko(c, o, t + 0.1, { vel: 0.85, pitch: 0.75, decay: 0.6 });
    taiko(c, o, t + 0.32, { vel: 0.7, pitch: 0.7, decay: 0.7 });
    noise(c, o, t + 0.55, { type: 'bandpass', freq: 1800, freq1: 900, sweep: 0.3, q: 0.8, attack: 0.03, decay: 0.32, vel: 0.22 }); // 紙
    koto(c, o, t + 0.62, midiHz(69), { vel: 0.18, decay: 0.7 });
  }],
  // 果たし状をひらく（届いたときに「ドン」はもう鳴った）：紙が「ばさっ」、琴がぽろん
  hatashijoOpen: [0.9, (c, o, t) => {
    noise(c, o, t, { type: 'bandpass', freq: 1800, freq1: 900, sweep: 0.3, q: 0.8, attack: 0.03, decay: 0.32, vel: 0.22 });
    [69, 72, 76].forEach((m, i) => koto(c, o, t + 0.1 + i * 0.07, midiHz(m), { vel: 0.16, decay: 0.7 }));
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

// ---- 時計に合わせて鳴らす（吹っ飛ばし技） ----
// 強射の溜めの音の名前（戦いの速さ ×1・×2・×3）
export function powerShotChargeName(speed = 1) {
  const k = Math.max(1, Math.min(3, Math.round(speed) || 1));
  return k === 1 ? 'powerShotCharge' : `powerShotCharge${k}`;
}
// eventSounds の音の名前 → [[鳴らす音, 何秒あとか（エフェクトの時計）]]。
// 強射は溜めをすぐ、ドーンは矢が届く POWER_IMPACT 秒あと（エフェクトの時計は戦いの速さで進むので、×3 なら実時間で 1/3）
export function skillSoundPlan(name, speed = 1) {
  if (name === 'powerShot') return [[powerShotChargeName(speed), 0], ['powerShotHit', POWER_IMPACT]];
  return [[name, 0]];
}
// 予約した音を、時計（エフェクトの時計）の時刻が来たら鳴らす。止めているあいだは時計が進まないので鳴らない
export function createSkillSoundClock(play) {
  let queue = [];
  return {
    add(name, at) { queue.push({ name, at }); },
    flush(now) {
      if (!queue.length) return;
      const due = queue.filter((q) => q.at <= now).sort((a, b) => a.at - b.at);
      if (!due.length) return;
      queue = queue.filter((q) => q.at > now);
      for (const q of due) play(q.name);
    },
    clear() { queue = []; },
  };
}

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

// 攻撃の出来事 e が、team（own）から見えない敵の鬼に当たったものか。見えない敵への当たりは、場所も音も向きも出さない
export function hitsUnseen(e, { own, byId, seen = () => true }) {
  if (!e || e.type !== 'attack' || typeof e.to !== 'number') return false;
  const t = byId.get(e.to);
  return !!t && t.team !== own && !seen(t);
}

export function eventSounds(events, { own, byId, seen = () => true }) {
  const out = [];
  for (const e of events ?? []) {
    switch (e.type) {
      case 'attack': {
        const from = byId.get(e.from);
        if (!from) break;
        // 見えない敵に当たった（シールドバッシュ・百発万中など）：音も出さない（そこに隠れた鬼がいると分かってしまう）
        if (hitsUnseen(e, { own, byId, seen })) break;
        // 門・橋・柵を叩く音（場所は両軍に見えているので、見えない鬼からでも同じ音）
        if (typeof e.to === 'string' && e.to.startsWith('object:')) { out.push(['fortHit']); break; }
        if (e.hideCoords || !seen(from)) { out.push(['attack']); break; }
        if (from.role === 'ranged') { out.push(['arrow']); break; }
        if (typeof e.to === 'string' && e.to.startsWith('fort:')) { out.push(['fortHit']); break; }
        const to = typeof e.to === 'number' ? byId.get(e.to) : null;
        out.push([to && to.role === 'balance' && seen(to) ? 'shield' : from.role === 'balance' ? 'slash' : 'attack']);
        break;
      }
      // 吹っ飛ばし技：見せてよい出来事なら鳴らす（敵の技で技を出した鬼が見えないときは、自分の鬼に当たったときだけ届く）。
      // 見えない弓の強射は、溜めの音を出さずに着弾だけ
      case 'autoSkill':
        if (e.skill === 'spin' || e.skill === 'shove') out.push([e.skill]);
        else if (e.skill === 'powerShot') out.push([e.hideCoords ? 'powerShotHit' : 'powerShot']);
        break;
      case 'kill': out.push(['ko']); break;
      case 'heal-zone': out.push(['heal']); break;
      case 'potion': out.push([e.potion === 'poison' ? 'poisonLob' : 'bombLob']); break;
      case 'scheme-cast': out.push(['scheme']); break; // 帯の音（名前だけのときもこれだけ）
      case 'scheme': {
        if (e.hideCoords) break;
        if (e.team !== own && HIDDEN_FROM_ENEMY.has(e.id)) break;
        const s = SCHEME_SOUND[e.id];
        if (s) out.push([s]);
        break;
      }
      case 'ultimate': out.push(['ultimate']); break;
      case 'formation-skill': out.push(['scheme']); break; // 陣形技の帯（計略の帯と同じ音）
      case 'object':
        if (e.action === 'trigger') out.push(['attack']);
        else if (e.action === 'destroy') out.push(['explosion']);
        break;
      default: break;
    }
  }
  return out;
}

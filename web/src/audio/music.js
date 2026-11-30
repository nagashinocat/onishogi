// BGM：先読みスケジューラ（25ms ごとに、0.1秒先までの16分音符を組む）で鳴らす。
// 曲は 5つ：title（祭りでにぎやか）・strategy（考えごと用に静か）・battle（太鼓が効いた速め）・win / lose（短いジングル）。
// ふだんは和楽器の録音（箏・三味線・尺八・太鼓：tracks.js + sampler.js）で鳴らす。
// 音のファイルが読めない・遅いときは、下の合成の曲（五音音階、太鼓＝ノイズ＋低い音、撥弦、笛＝サイン波）で鳴らす。止まらない。
// 曲を替えるときはクロスフェード。一時停止中は duck(true) で小さくする。BGM なし・音なしのときは止める。
// 曲の速さは AudioContext の時計だけで決まる（戦いの ×1〜×3 では変わらない）。
import { engine as defaultEngine } from './engine.js';
import { sampler as defaultSampler } from './sampler.js';
import { makeSampledDefs } from './tracks.js';
import { taiko, ka, shamisen, koto, flute, tone, midiHz } from './synth.js';

const LOOKAHEAD = 0.1; // 秒
const INTERVAL_MS = 25;
const XFADE = 0.7;
const DUCK = 0.3;
const SAMPLE_WAIT_MS = 2500; // 録音の音色を待つのはここまで。過ぎたら合成の曲で始める

// ---- 音階 ----
// ヨナ抜き長音階（ハ）：ド レ ミ ソ ラ
const YO_C = [48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88];
// 都節（ラ）：ラ シ♭ レ ミ ファ
const MIYAKO_A = [45, 46, 50, 52, 53, 57, 58, 62, 64, 65, 69, 70, 74, 76, 77, 81];
// 都節（レ）：レ ミ♭ ソ ラ シ♭
const MIYAKO_D = [50, 51, 55, 57, 58, 62, 63, 67, 69, 70, 74, 75, 79, 81, 82, 86];

// 8分音符ごとの旋律：数字（音階の番号、16進で a〜f も可）、'-' のばす、'.' 休み
function parseMelody(bars) {
  const notes = []; // { step, deg, len }（16分音符の単位）
  bars.forEach((bar, b) => {
    bar.trim().split(/\s+/).forEach((tok, i) => {
      const step = b * 16 + i * 2;
      if (tok === '-') { if (notes.length) notes[notes.length - 1].len += 2; return; }
      if (tok === '.') return;
      notes.push({ step, deg: parseInt(tok, 16), len: 2 });
    });
  });
  const at = new Map();
  for (const n of notes) at.set(n.step, n);
  return at;
}

// 太鼓の譜：16分音符ごとに D 強いドン、d 弱いドン、k カッ、. 休み
function drum(ctx, out, ch, t, scale = 1) {
  if (ch === 'D') taiko(ctx, out, t, { vel: 0.85 * scale });
  else if (ch === 'd') taiko(ctx, out, t, { vel: 0.45 * scale, pitch: 1.1 });
  else if (ch === 'k') ka(ctx, out, t, { vel: 0.28 * scale });
}

// ---- 曲 ----
// step(ctx, out, i, t, sd)：i 番目（曲の頭から数えた16分音符）を時刻 t に組む。sd は16分音符の長さ（秒）
function makeTitle() {
  const S = YO_C;
  const mel = parseMelody([
    'a - c b a - 8 -', '9 - a 9 8 - . .', 'a - c d e - d c', 'd - - - . . . .',
    'e - d c d - c a', 'b - c b a - 9 -', '8 - 9 a b - c b', 'a - - - . . . .',
  ]);
  // 和音（根音の番号）：ド ラ ド ソ ラ レ ソ ド
  const roots = [5, 9, 5, 8, 9, 6, 8, 5];
  const drums = ['D...k...d...k...', 'D...k...d...k.k.', 'D...k...d...k...', 'D...k...d.d.k.kk'];
  return {
    bpm: 104, bars: 8, loop: true,
    step(ctx, out, i, t, sd) {
      const bar = Math.floor(i / 16) % 8, s = i % 16;
      drum(ctx, out, drums[bar % 4][s], t, 0.75);
      const r = roots[bar];
      if (s === 0 || s === 10) koto(ctx, out, t, midiHz(S[r - 5] ?? S[0]), { vel: 0.26, decay: 1.2 }); // 低い琴
      // 琴のアルペジオ（根音・5度・オクターブ・3度）
      const arp = { 0: r, 2: r + 2, 4: r + 5, 6: r + 3, 8: r + 2, 10: r + 5, 12: r + 3, 14: r + 2 };
      if (s in arp) koto(ctx, out, t, midiHz(S[arp[s]] ?? S[r]), { vel: s % 4 === 0 ? 0.16 : 0.11, decay: 0.7 });
      if (s === 6 || s === 14) shamisen(ctx, out, t, midiHz(S[r + 5] ?? S[r]), { vel: 0.12, decay: 0.2, bright: 2400 });
      const n = mel.get((i % 128));
      if (n) flute(ctx, out, t, midiHz(S[n.deg]), n.len * sd * 0.95, { vel: 0.2 });
    },
  };
}

function makeStrategy() {
  const S = MIYAKO_A;
  const mel = parseMelody([
    '. . . . . . . .', '. . . . . . . .', '. . . . . . . .', '. . . . . . . .',
    'a - - 9 7 - - .', '8 - - 7 5 - - .', '7 - 8 9 a - - -', '9 - - - . . . .',
  ]);
  const roots = [5, 5, 3, 4, 5, 5, 2, 4];
  // 琴のゆっくりした音型（16分の位置 → 根音からの番号）
  const pat = { 0: 0, 4: 2, 6: 3, 8: 5, 12: 3, 14: 2 };
  return {
    bpm: 80, bars: 8, loop: true,
    step(ctx, out, i, t, sd) {
      const bar = Math.floor(i / 16) % 8, s = i % 16;
      const r = roots[bar];
      if (s === 0) {
        tone(ctx, out, t, { wave: 'triangle', f0: midiHz(S[r] - 12), attack: 0.3, decay: sd * 16, vel: 0.22, lp: 700 }); // 低い持続音
        if (bar % 2 === 0) taiko(ctx, out, t, { vel: 0.5, pitch: 0.9 });
      }
      if (s === 8 && bar % 2 === 1) taiko(ctx, out, t, { vel: 0.3, pitch: 1 });
      if (s in pat) koto(ctx, out, t, midiHz(S[r + pat[s]] ?? S[r]), { vel: s === 0 ? 0.34 : 0.22, decay: 1.1 });
      const n = mel.get(i % 128);
      if (n) flute(ctx, out, t, midiHz(S[n.deg]), n.len * sd * 0.95, { vel: 0.24, vib: 0.01 });
    },
  };
}

function makeBattle() {
  const S = MIYAKO_D;
  const mel = parseMelody([
    'a - 9 8 9 - 7 -', '8 - 7 6 5 - - .', '7 - 8 9 a - 9 a', 'c - b a 9 - . .',
    'a - c - b a 9 8', '9 - 8 7 8 - 5 -', '7 8 9 a 9 8 7 6', '5 - - - . . . .',
  ]);
  const roots = [0, 0, 4, 3, 0, 2, 4, 3];
  const drums = ['D..d..D.D.k.D.kk', 'D..d..D.D.k.D.kk', 'D..d..D.D.k.D.kk', 'D.k.D.kdDdDdDDDD'];
  // 三味線の刻み（16分の位置 → 根音からの番号）
  const riff = { 0: 5, 2: 0, 3: 5, 4: 3, 6: 5, 8: 0, 10: 5, 11: 4, 12: 3, 14: 2 };
  return {
    bpm: 148, bars: 8, loop: true,
    step(ctx, out, i, t, sd) {
      const bar = Math.floor(i / 16) % 8, s = i % 16;
      drum(ctx, out, drums[bar % 4][s], t, 1);
      if (s % 4 === 2) ka(ctx, out, t, { vel: 0.12 });
      const r = roots[bar];
      if (s in riff) shamisen(ctx, out, t, midiHz(S[r + riff[s]] ?? S[r]), { vel: s % 4 === 0 ? 0.22 : 0.15, decay: 0.22, bright: 3000 });
      if (s === 0 || s === 8) tone(ctx, out, t, { wave: 'triangle', f0: midiHz(S[r] - 12), attack: 0.005, decay: 0.35, vel: 0.22, lp: 500 });
      const n = mel.get(i % 128);
      if (n) flute(ctx, out, t, midiHz(S[n.deg] + 12), n.len * sd * 0.92, { vel: 0.15 });
    },
  };
}

function makeWin() {
  const S = YO_C;
  return {
    bpm: 132, bars: 3, loop: false, next: 'title', nextDelay: 1.5,
    step(ctx, out, i, t, sd) {
      if (i < 8) shamisen(ctx, out, t, midiHz(S[5 + i]), { vel: 0.22, decay: 0.25 });
      if (i === 8 || i === 10) taiko(ctx, out, t, { vel: 0.9 });
      if (i === 12) {
        taiko(ctx, out, t, { vel: 1 });
        for (const d of [5, 7, 8, 10]) koto(ctx, out, t, midiHz(S[d]), { vel: 0.18, decay: 1.6 });
        flute(ctx, out, t, midiHz(S[12]), sd * 6, { vel: 0.2 });
      }
      if (i === 18) flute(ctx, out, t, midiHz(S[13]), sd * 2, { vel: 0.18 });
      if (i === 20) {
        flute(ctx, out, t, midiHz(S[15]), sd * 14, { vel: 0.22 });
        for (const d of [5, 8, 10, 12]) koto(ctx, out, t, midiHz(S[d]), { vel: 0.16, decay: 2 });
        taiko(ctx, out, t, { vel: 0.9, decay: 0.8 });
      }
      if (i > 20 && i < 30 && i % 2 === 0) ka(ctx, out, t, { vel: 0.1 + 0.02 * (i - 20) });
      if (i === 32) taiko(ctx, out, t, { vel: 1, decay: 0.9 });
    },
  };
}

function makeLose() {
  const S = MIYAKO_A;
  return {
    bpm: 84, bars: 2, loop: false, next: 'title', nextDelay: 2,
    step(ctx, out, i, t, sd) {
      const down = { 0: 12, 2: 11, 4: 9, 6: 8, 8: 7 };
      if (i in down) koto(ctx, out, t, midiHz(S[down[i]]), { vel: 0.22, decay: 1.2 });
      if (i === 8) flute(ctx, out, t, midiHz(S[8]), sd * 3, { vel: 0.15 });
      if (i === 12) flute(ctx, out, t, midiHz(S[6]), sd * 8, { vel: 0.16 });
      if (i === 12) { taiko(ctx, out, t, { vel: 0.5, pitch: 0.8, decay: 0.8 }); koto(ctx, out, t, midiHz(S[5]), { vel: 0.2, decay: 2 }); koto(ctx, out, t, midiHz(S[2]), { vel: 0.15, decay: 2 }); }
      if (i === 24) taiko(ctx, out, t, { vel: 0.35, pitch: 0.75, decay: 0.9 });
    },
  };
}

// 合成の曲（録音の音色が使えないとき）
const DEFS = { title: makeTitle(), strategy: makeStrategy(), battle: makeBattle(), win: makeWin(), lose: makeLose() };
export const TRACKS = Object.keys(DEFS);
const sampledCache = new WeakMap();
function sampledDefs(sampler) {
  let d = sampledCache.get(sampler);
  if (!d) { d = makeSampledDefs(sampler); sampledCache.set(sampler, d); }
  return d;
}

// 画面 → 曲
export function screenTrack(screen, params = {}) {
  if (screen === 'intro') return null; // オープニング動画は動画の音だけ
  if (screen === 'battle') return 'battle';
  if (screen === 'strategy') return 'strategy';
  if (screen === 'result') return params.result?.winner && params.result.winner === params.myTeam ? 'win' : 'lose';
  return 'title';
}

// 曲の長さ（ジングルは最後の音の余韻まで）
const stepDur = (def) => 60 / def.bpm / 4;

// 先読みなしで、ある区間を一度に組む（OfflineAudioContext で書き出す確認用）。
// sampler が読みこみ済みなら録音の音色、なければ合成の曲。ジングルは then 秒のあとに next の曲を続ける
export function scheduleTrack(ctx, out, name, start, seconds, { sampler = null, then = true } = {}) {
  const def = sampler?.ready() ? sampledDefs(sampler)[name] : DEFS[name];
  const sd = stepDur(def);
  const total = def.bars * 16;
  for (let i = 0; i * sd < seconds; i++) {
    if (!def.loop && i >= total) {
      const left = seconds - i * sd - (def.nextDelay ?? 0);
      if (then && def.next && left > 0) scheduleTrack(ctx, out, def.next, start + i * sd + (def.nextDelay ?? 0), left, { sampler, then });
      break;
    }
    def.step(ctx, out, def.loop ? i % total : i, start + i * sd, sd);
  }
}

export function createMusic(engine = defaultEngine, timers = globalThis, { sampler = defaultSampler } = {}) {
  let desired = null;     // 鳴らしたい曲
  let player = null;      // いま鳴っている曲 { name, kind, def, gain, i, time }
  let ducked = false;
  let interval = 0;
  let nextTimer = 0;
  let waitTimer = 0;
  let waitOver = false;   // 録音の音色を待つのをやめた（合成で始めてよい）

  // 'sample' 録音で鳴らす / 'synth' 合成で鳴らす / null まだ待つ（無音）
  function pickKind() {
    if (!sampler) return 'synth';
    const st = sampler.state();
    if (st === 'ready') return 'sample';
    if (st === 'failed' || waitOver) return 'synth';
    if (st === 'idle') {
      try { sampler.load(engine.context()).then(() => sync(), () => sync()); } catch { return 'synth'; }
      if (sampler.state() !== 'loading') return sampler.ready() ? 'sample' : 'synth';
    }
    if (!waitTimer) {
      waitTimer = timers.setTimeout?.(() => { waitOver = true; sync(); }, SAMPLE_WAIT_MS) || 0;
      if (!waitTimer) { waitOver = true; return 'synth'; }
    }
    return null;
  }

  const canPlay = () => {
    const ctx = engine.context();
    return !!ctx && engine.bgmOn();
  };
  const level = () => (ducked ? DUCK : 1);

  function fadeOut(p) {
    if (!p) return;
    try {
      const ctx = engine.context();
      const t = ctx.currentTime;
      p.gain.gain.cancelScheduledValues(t);
      p.gain.gain.setValueAtTime(p.gain.gain.value, t);
      p.gain.gain.linearRampToValueAtTime(0, t + XFADE);
      const g = p.gain;
      timers.setTimeout?.(() => { try { g.disconnect(); } catch { /* */ } }, (XFADE + 1.5) * 1000);
    } catch { /* */ }
  }

  function start(name, kind) {
    const ctx = engine.context();
    const def = kind === 'sample' ? sampledDefs(sampler)[name] : DEFS[name];
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(level(), t + XFADE);
    gain.connect(engine.bgmBus());
    player = { name, kind, def, gain, i: 0, time: t + 0.06 };
    ensureInterval();
    tick();
  }

  function ensureInterval() {
    if (!interval) interval = timers.setInterval?.(tick, INTERVAL_MS) || 0;
  }

  function stopInterval() {
    if (interval) timers.clearInterval?.(interval);
    interval = 0;
  }

  function tick() {
    try {
      const ctx = engine.context();
      if (!player || !ctx) { stopInterval(); return; }
      const { def } = player;
      const sd = stepDur(def);
      const total = def.bars * 16;
      // 隠れていた・止まっていたあいだに遅れたら、今から鳴らしなおす（まとめて鳴らさない）
      if (player.time < ctx.currentTime - 0.2) player.time = ctx.currentTime + 0.02;
      while (player.time < ctx.currentTime + LOOKAHEAD) {
        if (!def.loop && player.i >= total) {
          const p = player;
          player = null;
          stopInterval();
          const left = Math.max(0, p.time - ctx.currentTime) + (def.nextDelay ?? 0);
          timers.clearTimeout?.(nextTimer);
          if (def.next) nextTimer = timers.setTimeout?.(() => { if (desired === p.name) { desired = def.next; sync(); } }, left * 1000);
          // ジングルの余韻は、つないだ gain のまま自然に消える
          timers.setTimeout?.(() => { try { p.gain.disconnect(); } catch { /* */ } }, (left + 4) * 1000);
          return;
        }
        def.step(ctx, player.gain, def.loop ? player.i % total : player.i, player.time, sd);
        player.i++;
        player.time += sd;
      }
    } catch (e) {
      console.warn('music', e);
      stopInterval();
      player = null;
    }
  }

  // 鳴らしたい曲と、いまの状態を合わせる
  function sync() {
    try {
      if (!canPlay() || !desired) {
        if (player) { fadeOut(player); player = null; }
        stopInterval();
        return;
      }
      const kind = pickKind();
      if (!kind) {
        if (player && player.name !== desired) { fadeOut(player); player = null; stopInterval(); }
        return;
      }
      // 同じ曲なら、そのまま（合成で鳴っているくり返しの曲は、録音が届いたら録音に替える）
      if (player?.name === desired && (player.kind === kind || !player.def.loop || kind === 'synth')) return;
      if (player) fadeOut(player);
      player = null;
      start(desired, kind);
    } catch (e) {
      console.warn('music', e);
    }
  }

  function play(name) {
    if (!DEFS[name]) return;
    try { sampler?.prefetch(); } catch { /* 先に取ってくるだけ */ }
    timers.clearTimeout?.(nextTimer);
    ducked = false;
    if (desired === name && player?.name === name) { applyLevel(); return; }
    desired = name;
    sync();
  }

  function applyLevel() {
    try {
      const ctx = engine.context();
      if (!player || !ctx) return;
      const t = ctx.currentTime;
      player.gain.gain.cancelScheduledValues(t);
      player.gain.gain.setValueAtTime(player.gain.gain.value, t);
      player.gain.gain.linearRampToValueAtTime(level(), t + 0.25);
    } catch { /* */ }
  }

  function duck(on) {
    ducked = !!on;
    applyLevel();
  }

  function stop() {
    desired = null;
    timers.clearTimeout?.(nextTimer);
    sync();
  }

  // 最初のタップで音の土台ができたら、BGM なしでも録音の音色を読みはじめる（法螺貝の効果音も使う）
  engine.onChange?.(() => {
    try { const ctx = engine.context(); if (ctx && sampler?.state() === 'idle') sampler.load(ctx).then(() => sync(), () => sync()); } catch { /* */ }
    sync();
  });

  return { play, duck, stop, current: () => player?.name ?? null, kind: () => player?.kind ?? null };
}

export const music = createMusic();

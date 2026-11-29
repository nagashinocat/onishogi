// 和楽器の録音の音色で鳴らす 5曲（sampler.js）。曲はすべて「音の出来事」の表（16分音符の位置ごと）で書く。
// title（祭りのにぎやかさ：ヨナ抜き/陽音階）・strategy（考えごと：都節でしずかに）・battle（太鼓がひっぱる都節、16小節）
// win（明るい短い節）・lose（短くやさしく）。title / strategy / battle はつなぎ目なくくり返す。
// 楽器：koto 箏（アルペジオ・旋律）、shamisen 三味線（刻み）、shakuhachi 尺八（高い音は篠笛の役）、taiko 太鼓、wood 拍子木（カッ）

// ---- 音階（3オクターブ）----
const scale = (root, iv) => [0, 1, 2, 3].flatMap((o) => iv.map((i) => root + 12 * o + i));
// 陽音階（レ）：レ ミ ソ ラ シ
const YO_D = scale(50, [0, 2, 5, 7, 9]);
// 都節（ミ）：ミ ファ ラ シ ド
const MIYAKO_E = scale(52, [0, 1, 5, 7, 8]);
// 都節（レ）：レ ミ♭ ソ ラ シ♭
const MIYAKO_D = scale(50, [0, 1, 5, 7, 8]);

// 8分音符（grid 2）か16分音符（grid 1）ごとの旋律：数字は音階の番号（16進で a〜f も可）、'-' のばす、'.' 休み
function parseLine(bars, grid = 2, firstBar = 0) {
  const notes = [];
  bars.forEach((bar, b) => {
    bar.trim().split(/\s+/).forEach((tok, i) => {
      const s = (firstBar + b) * 16 + i * grid;
      if (tok === '-') { if (notes.length) notes[notes.length - 1].len += grid; return; }
      if (tok === '.') return;
      notes.push({ s, deg: parseInt(tok, 16), len: grid });
    });
  });
  return notes;
}

// 太鼓の譜：16分音符ごとに D 大きいドン、d 中くらいのドン、x 小さい高いツク、k 拍子木カッ、. 休み
const DRUM = {
  D: { inst: 'taiko', midi: 38, vel: 0.8 },
  d: { inst: 'taiko', midi: 45, vel: 0.5 },
  x: { inst: 'taiko', midi: 52, vel: 0.32 },
  k: { inst: 'wood', midi: 76, vel: 0.3 },
};

function builder(bpm, bars, extra = {}) {
  const events = [];
  const add = (s, inst, midi, vel, more = {}) => events.push({ s, inst, midi, vel, ...more });
  const drums = (bar, pat, scaleVel = 1) => [...pat].forEach((ch, s) => {
    const d = DRUM[ch];
    if (d) add(bar * 16 + s, d.inst, d.midi, d.vel * scaleVel);
  });
  return { add, drums, done: () => ({ bpm, bars, loop: true, ...extra, events }) };
}

const FLUTE = { attack: 0.06, release: 0.18, swell: 0.35 };

function title() {
  const S = YO_D;
  const b = builder(112, 8, { gain: 0.8 });
  const mel = parseLine([
    'a - b a 8 - 7 -', '8 a b - d - b -', 'a - 8 7 5 - 7 8', 'a - - - . . . .',
    'd - e d b - a -', 'b - a 8 7 - 8 -', 'a - 8 7 6 - 7 -', '5 - - - . . . .',
  ]);
  for (const n of mel) b.add(n.s, 'shakuhachi', S[n.deg], 0.42, { len: n.len * 0.92, ...FLUTE });
  const roots = [0, 0, 3, 0, 2, 1, 3, 0];
  const arp = [0, 2, 3, 5, 3, 2, 3, 2]; // 8分ごと（根音の1オクターブ上から）
  const drums = ['D...k.d.D...k...', 'D...k.d.D.d.k.k.', 'D...k.d.D...k...', 'D.d.k.d.D.d.DdDd'];
  for (let bar = 0; bar < 8; bar++) {
    const r = roots[bar], s0 = bar * 16;
    b.drums(bar, drums[bar % 4], 0.85);
    b.add(s0, 'koto', S[r], 0.42);
    b.add(s0 + 8, 'koto', S[r + 3], 0.3);
    arp.forEach((a, k) => b.add(s0 + k * 2, 'koto', S[r + 5 + a], k % 2 ? 0.2 : 0.27));
    for (const s of [2, 6, 10, 14]) b.add(s0 + s, 'shamisen', S[r + 7], 0.3, { len: 1.5 });
    if (bar % 4 === 3) b.add(s0 + 13, 'shamisen', S[r + 8], 0.26, { len: 1 });
  }
  return b.done();
}

function strategy() {
  const S = MIYAKO_E;
  const b = builder(72, 8, { gain: 1.25 }); // しずかな曲なので、少し持ち上げる
  const mel = parseLine([
    '. . . . . . . .', '. . . . . . . .', '8 - - - 7 - 9 -', '8 - - - - - . .',
    'a - - - 9 - 8 -', '9 - 8 7 - - . .', '6 - 7 - 5 - - -', '. . . . . . . .',
  ]);
  for (const n of mel) b.add(n.s, 'shakuhachi', S[n.deg], 0.4, { len: n.len * 0.95, attack: 0.18, release: 0.4, swell: 0.55 });
  const roots = [0, 0, 2, 3, 0, 2, 1, 0];
  const pat = { 4: 5, 6: 7, 8: 8, 12: 7, 14: 5 }; // 16分の位置 → 根音からの番号
  for (let bar = 0; bar < 8; bar++) {
    const r = roots[bar], s0 = bar * 16;
    const soft = bar >= 2 && bar <= 6 ? 0.75 : 1; // 尺八が鳴るあいだは箏を少し引く
    b.add(s0, 'koto', S[r], 0.4 * soft);
    b.add(s0 + 1, 'koto', S[r + 3], 0.22 * soft);
    for (const [s, d] of Object.entries(pat)) b.add(s0 + Number(s), 'koto', S[r + d], (s === '8' ? 0.3 : 0.22) * soft);
    if (bar % 2 === 0) b.add(s0, 'taiko', 38, 0.3);
    else b.add(s0 + 8, 'taiko', 45, 0.16);
  }
  return b.done();
}

function battle() {
  const S = MIYAKO_D;
  const b = builder(150, 16, { gain: 0.68 }); // 効果音が埋もれないように
  const melA = parseLine([
    'a - 9 8 9 - 7 -', '8 - 7 6 5 - - .', '7 - 8 9 a - 9 a', 'c - b a 9 - . .',
    'a - c - b a 9 8', '9 - 8 7 8 - 5 -', '7 8 9 a 9 8 7 6', '5 - - - . . . .',
  ]);
  for (const n of melA) b.add(n.s, 'shakuhachi', S[n.deg], 0.4, { len: n.len * 0.9, attack: 0.03, release: 0.1, swell: 0.2 });
  // 後半は箏が旋律、尺八は長い音で支える
  const melB = parseLine([
    '5 7 8 a 8 7 5 7', '8 a b a 8 7 5 -', '4 5 7 8 7 5 4 2', '3 - - - 5 - - -',
    '5 7 8 a c a 8 a', 'b - a 8 7 - 8 -', '7 - 5 4 3 - 4 5', '5 - - - . . . .',
  ], 2, 8);
  for (const n of melB) b.add(n.s, 'koto', S[n.deg], 0.4, { len: n.len });
  const longB = parseLine(['a - - - - - - -', '. . . . . . . .', '8 - - - - - - -', '. . . . . . . .', 'c - - - - - - -', '. . . . . . . .', 'a - - - 9 - 8 -', '. . . . . . . .'], 2, 8);
  for (const n of longB) b.add(n.s, 'shakuhachi', S[n.deg], 0.3, { len: n.len * 0.95, attack: 0.1, release: 0.25, swell: 0.5 });
  const roots = [0, 0, 4, 3, 0, 2, 4, 3, 0, 2, 0, 3, 0, 4, 3, 0];
  const drumsA = ['D..d..D.D.k.D.kk', 'D..d..D.D.k.D.kk', 'D..d..D.D.k.D.kk', 'D.k.D.kdDdDdDDDD'];
  const drumsB = ['D.x.D.xxD.x.D.x.', 'D.x.D.xxD.x.DdDd', 'D.x.D.xxD.x.D.x.', 'D.k.DdDdDDDDDDDD'];
  const riff = { 0: 5, 2: 0, 3: 5, 4: 3, 6: 5, 8: 0, 10: 5, 11: 4, 12: 3, 14: 2 };
  for (let bar = 0; bar < 16; bar++) {
    const r = roots[bar], s0 = bar * 16;
    b.drums(bar, (bar < 8 ? drumsA : drumsB)[bar % 4]);
    for (const s of [2, 6, 10, 14]) if ((bar < 8 ? drumsA : drumsB)[bar % 4][s] === '.') b.add(s0 + s, 'wood', 76, 0.12);
    for (const [s, d] of Object.entries(riff)) {
      b.add(s0 + Number(s), 'shamisen', S[r + d], Number(s) % 4 === 0 ? 0.38 : 0.26, { len: 1.5, release: 0.06 });
    }
    b.add(s0, 'koto', S[r], 0.42, { len: 4 });
    b.add(s0 + 8, 'koto', S[r], 0.32, { len: 4 });
  }
  return b.done();
}

function win() {
  const S = YO_D;
  const b = builder(132, 3, { loop: false, next: 'title', nextDelay: 1.5 });
  for (let i = 0; i < 8; i++) b.add(i, 'shamisen', S[4 + i], 0.32 + 0.02 * i, { len: 1.6 });
  b.add(8, 'taiko', 38, 0.8); b.add(10, 'taiko', 38, 0.8);
  b.add(12, 'taiko', 38, 0.9);
  [5, 7, 8, 10].forEach((d, k) => b.add(12, 'koto', S[d], 0.3, { dt: 0.03 * k }));
  b.add(12, 'shakuhachi', S[11], 0.42, { len: 6, ...FLUTE });
  b.add(18, 'shakuhachi', S[12], 0.4, { len: 2, attack: 0.03, release: 0.1 });
  b.add(20, 'shakuhachi', S[10], 0.45, { len: 14, attack: 0.05, release: 0.5, swell: 0.3 });
  [10, 12, 13, 15].forEach((d, k) => b.add(20, 'koto', S[d], 0.28, { dt: 0.035 * k }));
  b.add(20, 'koto', S[0], 0.4);
  b.add(20, 'taiko', 38, 0.85);
  for (let i = 22; i < 32; i += 2) b.add(i, 'wood', 76, 0.1 + 0.025 * (i - 22));
  b.add(32, 'taiko', 38, 0.9); b.add(32, 'taiko', 45, 0.5);
  b.add(32, 'koto', S[0], 0.4); b.add(32, 'koto', S[5], 0.35, { dt: 0.03 });
  return b.done();
}

function lose() {
  const S = MIYAKO_E;
  const b = builder(76, 2, { loop: false, next: 'title', nextDelay: 2 });
  [[0, 12], [2, 11], [4, 9], [6, 8], [8, 7]].forEach(([s, d]) => b.add(s, 'koto', S[d], 0.32));
  b.add(8, 'shakuhachi', S[8], 0.3, { len: 3, attack: 0.08, release: 0.2, swell: 0.4 });
  b.add(12, 'shakuhachi', S[5], 0.32, { len: 10, attack: 0.15, release: 0.6, swell: 0.5 });
  b.add(12, 'taiko', 38, 0.3);
  b.add(12, 'koto', S[0], 0.32); b.add(12, 'koto', S[3], 0.24, { dt: 0.05 });
  b.add(24, 'taiko', 38, 0.2);
  return b.done();
}

// 曲の表（テストでも使う）
export const TRACK_DATA = Object.freeze({ title: title(), strategy: strategy(), battle: battle(), win: win(), lose: lose() });

// サンプラーで鳴らす曲（music.js の曲と同じ形：step(ctx, out, i, t, sd)）
export function makeSampledDefs(sampler) {
  const defs = {};
  for (const [name, data] of Object.entries(TRACK_DATA)) {
    const at = new Map();
    for (const e of data.events) {
      if (!at.has(e.s)) at.set(e.s, []);
      at.get(e.s).push(e);
    }
    defs[name] = {
      bpm: data.bpm, bars: data.bars, loop: data.loop, next: data.next, nextDelay: data.nextDelay,
      step(ctx, out, i, t, sd) {
        for (const e of at.get(i) ?? []) {
          sampler.play(ctx, out, e.inst, e.midi, t + (e.dt ?? 0), {
            vel: e.vel * (data.gain ?? 1), dur: e.len ? e.len * sd : 0,
            attack: e.attack, release: e.release, swell: e.swell,
          });
        }
      },
    };
  }
  return defs;
}

// 録音の音色（FluidR3 GM、Frank Wen、CC BY 3.0）から、曲で使う高さだけを取り出したもの。
// web/public/audio/<楽器>-<MIDI番号>.mp3（モノラル）。tools/fetch-samples.mjs がこの表どおりに作る。
// 3〜4半音ごとに置いて、あいだの高さは playbackRate で上げ下げする（spread … 上下に何半音まで伸ばしてよいか）。
export const SAMPLE_SET = Object.freeze({
  koto: { src: 'koto', notes: [48, 52, 56, 60, 64, 68, 72, 76, 80, 84], spread: 2, sec: 2.2 },
  shamisen: { src: 'shamisen', notes: [48, 52, 56, 60, 64, 68, 72, 76], spread: 2, sec: 1.4 },
  shakuhachi: { src: 'shakuhachi', notes: [60, 64, 68, 72, 76, 80, 84], spread: 2, sec: 3.1 },
  taiko: { src: 'taiko_drum', notes: [38, 45, 52], spread: 3, sec: 1.6 },
  wood: { src: 'woodblock', notes: [76], spread: 5, sec: 0.5 },
  horn: { src: 'french_horn', notes: [45], spread: 4, sec: 2.6 }, // 法螺貝（効果音 horagai）の芯
});

export const sampleFile = (inst, midi) => `${inst}-${midi}`;

// 鳴らせる高さの範囲 [低, 高]
export function sampleRange(inst, set = SAMPLE_SET) {
  const s = set[inst];
  if (!s) return null;
  return [Math.min(...s.notes) - s.spread, Math.max(...s.notes) + s.spread];
}

// いちばん近い録音と、そこからの再生速度（同じ近さなら下の録音を上げる）
export function nearestSample(inst, midi, set = SAMPLE_SET) {
  const s = set[inst];
  if (!s || !Number.isFinite(midi)) return null;
  let root = s.notes[0];
  for (const n of s.notes) if (Math.abs(n - midi) < Math.abs(root - midi)) root = n;
  return { root, rate: 2 ** ((midi - root) / 12) };
}

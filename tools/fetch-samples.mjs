// 和楽器の録音の音色を取ってきて、曲で使う高さだけを小さなモノラル mp3 にする（web/public/audio/）。
// 元：gleitz/midi-js-soundfonts の FluidR3_GM（Frank Wen、CC BY 3.0）。<楽器>-mp3.js は「音の高さ → base64」の JS。
// JS としては実行しない：文字として読んで、正規表現で base64 だけを取り出す。
// 使い方：node tools/fetch-samples.mjs [--src <取ってきた -mp3.js の置き場>]
//   --src がなければ、空の一時フォルダに取ってくる。ffmpeg（libmp3lame）が要る。
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAMPLE_SET, sampleFile } from '../web/src/audio/samples.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'web/public/audio');
const BASE = 'https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/gh-pages/FluidR3_GM';
const RATE = 32000;
const BITRATE = '56k';
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const noteName = (m) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;

const argSrc = process.argv.indexOf('--src');
const srcDir = argSrc > 0 ? resolve(process.argv[argSrc + 1]) : mkdtempSync(join(tmpdir(), 'sf-'));
const work = mkdtempSync(join(tmpdir(), 'sfwork-'));

async function soundfontText(src) {
  const file = join(srcDir, `${src}-mp3.js`);
  if (!existsSync(file)) {
    const res = await fetch(`${BASE}/${src}-mp3.js`);
    if (!res.ok) throw new Error(`${src}: HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return readFileSync(file, 'utf8');
}

function notesOf(text) {
  const map = new Map();
  for (const m of text.matchAll(/"([A-G]b?-?\d)"\s*:\s*"data:audio\/(?:mp3|mpeg);base64,([A-Za-z0-9+/=]+)"/g)) map.set(m[1], m[2]);
  return map;
}

const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();

function convert(b64, sec, out) {
  const raw = join(work, 'in.mp3');
  writeFileSync(raw, Buffer.from(b64, 'base64'));
  const wav = join(work, 'mono.wav');
  const fade = Math.min(0.25, sec * 0.15);
  ff(['-i', raw, '-t', String(sec), '-af', `pan=mono|c0=0.5*c0+0.5*c1,afade=t=out:st=${(sec - fade).toFixed(3)}:d=${fade.toFixed(3)}`, '-ar', String(RATE), wav]);
  // 1つずつ最大値をそろえる（-1 dB）
  const log = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', wav, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr ?? '';
  const max = Number(/max_volume:\s*(-?[\d.]+) dB/.exec(log)?.[1] ?? 0);
  ff(['-i', wav, '-af', `volume=${(-1 - max).toFixed(2)}dB`, '-ac', '1', '-ar', String(RATE), '-c:a', 'libmp3lame', '-b:a', BITRATE, '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '1', out]);
}

mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) if (f.endsWith('.mp3')) rmSync(join(outDir, f));
let total = 0;
for (const [inst, s] of Object.entries(SAMPLE_SET)) {
  const notes = notesOf(await soundfontText(s.src));
  for (const m of s.notes) {
    const b64 = notes.get(noteName(m));
    if (!b64) throw new Error(`${s.src} ${noteName(m)} が見つからない`);
    const out = join(outDir, `${sampleFile(inst, m)}.mp3`);
    convert(b64, s.sec, out);
    const size = statSync(out).size;
    total += size;
    console.log(`${out}  ${(size / 1024).toFixed(1)}KB`);
  }
}
rmSync(work, { recursive: true, force: true });
console.log(`合計 ${(total / 1024).toFixed(0)}KB（${Object.values(SAMPLE_SET).reduce((a, s) => a + s.notes.length, 0)} 個）`);

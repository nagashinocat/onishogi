// BGM と効果音を OfflineAudioContext で書き出して、耳で確かめるための WAV を docs/audio/ に保存する。
// 使い方：node tools/render-audio.mjs   （headless Chrome。音量の最大値・平均も表示する）
// BGM は和楽器の録音（web/public/audio、tools/fetch-samples.mjs で作る）をこの中でほどいて鳴らす：bgm-<曲>.wav（20〜30秒）。
// 比べる用に、合成の曲（録音が読めないときの代わり）も old-<曲>.wav に書く。
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './screenshot.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'docs/audio');
const RATE = 32000;

await withBrowser(async ({ url, browser }) => {
  const page = await browser.newPage();
  page.on('response', (r) => { if (r.status() >= 400) console.error('HTTP', r.status(), r.url()); });
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn') console.error('console:', m.text()); });
  await page.goto(`${url}favicon.svg`, { waitUntil: 'load' }); // 画面は使わない（モジュールだけ読む）
  const results = await page.evaluate(async (base, RATE) => {
    const music = await import(`${base}src/audio/music.js`);
    const sfx = await import(`${base}src/audio/sfx.js`);
    const eng = await import(`${base}src/audio/engine.js`);
    const { sampler } = await import(`${base}src/audio/sampler.js`);
    if (!(await sampler.load(new OfflineAudioContext(1, RATE, RATE)))) throw new Error('samples failed to load');
    const S = { sampler };
    // engine と同じつなぎ（BGM・効果音の音量 → コンプレッサー）
    function chain(ctx) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.001; comp.release.value = 0.2;
      const master = ctx.createGain(); master.gain.value = eng.MASTER_VOLUME;
      const bgm = ctx.createGain(); bgm.gain.value = eng.BGM_VOLUME;
      const se = ctx.createGain(); se.gain.value = eng.SFX_VOLUME;
      bgm.connect(master); se.connect(master); master.connect(comp); comp.connect(ctx.destination);
      return { bgm, se };
    }
    function wav(buf) {
      const d = buf.getChannelData(0);
      const out = new DataView(new ArrayBuffer(44 + d.length * 2));
      const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
      w(0, 'RIFF'); out.setUint32(4, 36 + d.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
      out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
      out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * 2, true);
      out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, d.length * 2, true);
      let peak = 0, sum = 0;
      for (let i = 0; i < d.length; i++) {
        const v = Math.max(-1, Math.min(1, d[i]));
        peak = Math.max(peak, Math.abs(v)); sum += v * v;
        out.setInt16(44 + i * 2, v * 32767, true);
      }
      const bytes = new Uint8Array(out.buffer);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { b64: btoa(bin), peak, rms: Math.sqrt(sum / d.length) };
    }
    const res = {};
    const jobs = [
      // 録音の音色の曲（ジングルは、そのあとタイトルの曲に戻るところまで）
      ...[['title', 26], ['strategy', 28], ['battle', 27], ['win', 20], ['lose', 20]].map(([n, sec]) => [`bgm-${n}`, sec, (ctx, c) => music.scheduleTrack(ctx, c.bgm, n, 0.05, sec - 0.5, S)]),
      // 合成の曲（代わり）
      ...['title', 'strategy', 'battle'].map((n) => [`old-${n}`, 8, (ctx, c) => music.scheduleTrack(ctx, c.bgm, n, 0.05, 8)]),
      ...['win', 'lose'].map((n) => [`old-${n}`, 6, (ctx, c) => music.scheduleTrack(ctx, c.bgm, n, 0.05, 6, { then: false })]),
      ['sfx-all', sfx.SFX_NAMES.length * 1.1 + 1, (ctx, c) => sfx.SFX_NAMES.forEach((n, i) => sfx.buildSfx(n, ctx, c.se, 0.1 + i * 1.1))],
      ['horagai', 2.6, (ctx, c) => sfx.buildSfx('horagai', ctx, c.se, 0.1)],
      ['horagai-old', 2.6, (ctx, c) => { sfx.horagaiSynth(ctx, c.se, 0.1); }],
      ['horagai-mix', 6, (ctx, c) => { music.scheduleTrack(ctx, c.bgm, 'battle', 0.05, 6, S); sfx.buildSfx('horagai', ctx, c.se, 1.2); sfx.buildSfx('horagai', ctx, c.se, 3.8); }],
      // 吹っ飛ばし技（計画8）：ブンッ・ドンッ・ドーン（溜め→着弾）・見えない弓からの着弾だけ
      ['knock-skills', 5, (ctx, c) => ['spin', 'shove', 'powerShot', 'powerShotHit'].forEach((n, i) => sfx.buildSfx(n, ctx, c.se, 0.2 + i * 1.2))],
      ['knock-mix', 6, (ctx, c) => {
        music.scheduleTrack(ctx, c.bgm, 'battle', 0.05, 6, S);
        let n = 0;
        for (let t = 0.3; t < 5.8; t += 0.23) sfx.buildSfx(['attack', 'arrow', 'attack'][n % 3], ctx, c.se, t, ++n);
        sfx.buildSfx('spin', ctx, c.se, 0.8); sfx.buildSfx('shove', ctx, c.se, 2.0); sfx.buildSfx('powerShot', ctx, c.se, 3.1); sfx.buildSfx('spin', ctx, c.se, 4.6, 2);
      }],
      ['battle-mix', 8, (ctx, c) => {
        music.scheduleTrack(ctx, c.bgm, 'battle', 0.05, 8, S);
        let n = 0;
        for (let t = 0.3; t < 7.8; t += 0.23) sfx.buildSfx(['attack', 'arrow', 'shield', 'attack'][n % 4], ctx, c.se, t, ++n);
        sfx.buildSfx('scheme', ctx, c.se, 1.5); sfx.buildSfx('ko', ctx, c.se, 2.6, 1); sfx.buildSfx('explosion', ctx, c.se, 3.2);
        sfx.buildSfx('ultimate', ctx, c.se, 4.5); sfx.buildSfx('discovery', ctx, c.se, 6.3); sfx.buildSfx('heal', ctx, c.se, 7.1);
      }],
    ];
    for (const [name, sec, fn] of jobs) {
      const ctx = new OfflineAudioContext(1, Math.ceil(sec * RATE), RATE);
      fn(ctx, chain(ctx));
      res[name] = wav(await ctx.startRendering());
    }
    return res;
  }, url, RATE);
  await page.close();
  mkdirSync(outDir, { recursive: true });
  for (const [name, r] of Object.entries(results)) {
    const file = resolve(outDir, `${name}.wav`);
    const bytes = Buffer.from(r.b64, 'base64');
    writeFileSync(file, bytes);
    console.log(`${file}  ${(bytes.length / 1024).toFixed(0)}KB  peak ${r.peak.toFixed(2)}  rms ${r.rms.toFixed(3)}`);
  }
});

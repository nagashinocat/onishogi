// 画面のスクリーンショットを撮る。vite の開発サーバーを自分で立てて、puppeteer-core + google-chrome で開く。
// 使い方：
//   node tools/screenshot.mjs scene            # 5つの戦場(赤視点)＋青視点1枚を docs/screens/scene-*.png に保存
//   node tools/screenshot.mjs --rig            # 鬼の骨入り：rig-poses / rig-poses2 / rig-potions / rig-weights / rig-battle(赤・青) / rig-fallback
//   node tools/screenshot.mjs --battle         # 戦闘画面（デモの軍）：battle-red / battle-blue / battle-start / battle-takadai-blue
//   node tools/screenshot.mjs "<query>" out.png  # 任意のクエリ(例 "view=scene&map=kawa")を撮って保存
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { mkdirSync, renameSync, unlinkSync } from 'node:fs';
import sharp from 'sharp';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'docs/screens');

export async function withBrowser(fn) {
  const server = await createServer({ root: resolve(root, 'web'), configFile: resolve(root, 'web/vite.config.js'), server: { port: 5199, strictPort: false }, logLevel: 'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    return await fn({ url, browser });
  } finally {
    await browser.close();
    await server.close();
  }
}

export async function shoot(browser, url, query, file, viewport = { width: 390, height: 844, deviceScaleFactor: 2 }) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
  await page.setViewport(viewport);
  await page.goto(`${url}?${query}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 30000 });
  await new Promise((r) => setTimeout(r, 300));
  mkdirSync(dirname(file), { recursive: true });
  await page.screenshot({ path: file, type: 'png' });
  await page.close();
  console.log('saved', file);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , mode, out] = process.argv;
  if (mode === 'scene') {
    await withBrowser(async ({ url, browser }) => {
      for (const map of ['heigen', 'tanimichi', 'takadai', 'mori', 'kawa']) {
        await shoot(browser, url, `view=scene&map=${map}&team=red`, resolve(outDir, `scene-${map}.png`));
      }
      await shoot(browser, url, 'view=scene&map=tanimichi&team=blue', resolve(outDir, 'scene-tanimichi-blue.png'));
    await shoot(browser, url, 'view=scene&map=takadai&team=blue', resolve(outDir, 'scene-takadai-blue.png'));
    });
  } else if (mode === '--rig') {
    const wide = { width: 1400, height: 700, deviceScaleFactor: 1 };
    await withBrowser(async ({ url, browser }) => {
      await shoot(browser, url, 'view=rig&mode=poses', resolve(outDir, 'rig-poses.png'), wide);
      await shoot(browser, url, 'view=rig&mode=poses&set=2', resolve(outDir, 'rig-poses2.png'), { width: 1400, height: 540, deviceScaleFactor: 1 });
      await shoot(browser, url, 'view=rig&mode=potions', resolve(outDir, 'rig-potions.png'), { width: 1200, height: 380, deviceScaleFactor: 1 });
      await shoot(browser, url, 'view=rig&mode=weights', resolve(outDir, 'rig-weights.png'), { width: 1400, height: 860, deviceScaleFactor: 1 });
      // 代わりの形：4つの姿勢と、薬師の瓶の色（回復・毒・火薬）を縦に並べて1枚にする
      await shoot(browser, url, 'view=rig&mode=poses&fallback=1', resolve(outDir, 'rig-fallback.png'), wide);
      await shoot(browser, url, 'view=rig&mode=potions&fallback=1', resolve(outDir, 'rig-fallback-potions.tmp.png'), { width: 1400, height: 380, deviceScaleFactor: 1 });
      const f = resolve(outDir, 'rig-fallback.png'), fp = resolve(outDir, 'rig-fallback-potions.tmp.png');
      const top = await sharp(f).toBuffer();
      await sharp({ create: { width: 1400, height: 1080, channels: 3, background: '#eef4f8' } })
        .composite([{ input: top, top: 0, left: 0 }, { input: fp, top: 700, left: 0 }]).png().toFile(`${f}.tmp`);
      renameSync(`${f}.tmp`, f);
      unlinkSync(fp);
      await shoot(browser, url, 'view=rig&mode=battle&tick=150', resolve(outDir, 'rig-battle.png'));
      await shoot(browser, url, 'view=rig&mode=battle&tick=150&team=blue', resolve(outDir, 'rig-battle-blue.png'));
    });
    // リポジトリに入れるので、色数を減らして小さくする
    for (const name of ['poses', 'poses2', 'potions', 'weights', 'fallback', 'battle', 'battle-blue']) {
      const f = resolve(outDir, `rig-${name}.png`);
      await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
      renameSync(`${f}.tmp`, f);
    }
  } else if (mode === '--battle') {
    const shots = [
      ['view=battle&team=red&tick=165&auto=1&pause=1', 'battle-red'],
      ['view=battle&team=blue&tick=165&auto=1&pause=1', 'battle-blue'],
      ['view=battle&team=red&tick=0&pause=1', 'battle-start'],
      ['view=battle&team=blue&map=takadai&tick=150&auto=1&pause=1', 'battle-takadai-blue'],
    ];
    await withBrowser(async ({ url, browser }) => {
      for (const [q, name] of shots) await shoot(browser, url, q, resolve(outDir, `${name}.png`));
    });
    for (const [, name] of shots) {
      const f = resolve(outDir, `${name}.png`);
      await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
      renameSync(`${f}.tmp`, f);
    }
  } else if (mode && out) {
    await withBrowser(async ({ url, browser }) => shoot(browser, url, mode, resolve(root, out)));
  } else {
    console.error('usage: node tools/screenshot.mjs scene | "<query>" <out.png>');
    process.exit(1);
  }
}

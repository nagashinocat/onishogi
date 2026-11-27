// 画面のスクリーンショットを撮る。vite の開発サーバーを自分で立てて、puppeteer-core + google-chrome で開く。
// 使い方：
//   node tools/screenshot.mjs scene            # 5つの戦場(赤視点)＋青視点1枚を docs/screens/scene-*.png に保存
//   node tools/screenshot.mjs "<query>" out.png  # 任意のクエリ(例 "view=scene&map=kawa")を撮って保存
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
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

export async function shoot(browser, url, query, file) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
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
  } else if (mode && out) {
    await withBrowser(async ({ url, browser }) => shoot(browser, url, mode, resolve(root, out)));
  } else {
    console.error('usage: node tools/screenshot.mjs scene | "<query>" <out.png>');
    process.exit(1);
  }
}

// 画面のスクリーンショットを撮る。vite の開発サーバーを自分で立てて、puppeteer-core + google-chrome で開く。
// 使い方：
//   node tools/screenshot.mjs scene            # 5つの戦場(赤視点)＋青視点1枚を docs/screens/scene-*.png に保存
//   node tools/screenshot.mjs --rig            # 鬼の骨入り：rig-poses / rig-poses2 / rig-potions / rig-weights / rig-battle(赤・青) / rig-fallback
//   node tools/screenshot.mjs --looks [maps]   # 戦場の見た目：look-<map>.png / look-<map>-blue.png（重ねの文字なし・戦闘中）
//   node tools/screenshot.mjs --battle         # 戦闘画面（デモの軍）：battle-red / battle-blue / battle-start / battle-takadai-blue
//   node tools/screenshot.mjs --strategy       # 作戦画面：strategy-default / -sheet / -assign / -error
//   node tools/screenshot.mjs --festival       # 計画9 Task 1：festival-start-390 / -375 / -430（スタートの絵）、festival-menu(-375/-430)、festival-stages(-375/-430)（其の一・二、430 は其の五までクリア済み）
//   node tools/screenshot.mjs --festival-screens # 計画9 Task 2：ほかの画面の祭り風 festival-{strategy,stance,place,battle,battle-shiro,result-win,result-lose,howto,howto-credit,zukan,zukan-detail,challenge,code-sheet}.png（390×844）と festival-strategy-375 / festival-battle-375（375×667）
//   node tools/screenshot.mjs --menu           # タイトルとステージ選択：title / stages（其の一・二をクリア済みで）
//   node tools/screenshot.mjs --hatashijo      # 果たし状：hatashijo-arrived / -open（390×844）、-arrived-375 / -open-375（375×667）、-title（貼るシート）、-sent（送る側の結果）
//   node tools/screenshot.mjs --result         # 結果と果たし状：result-win / -lose / -challenge / -sender、challenge-intro / -broken / -code / -make
//   node tools/screenshot.mjs --cards          # カード・図鑑・見つける楽しみ：cards-*.png
//   node tools/screenshot.mjs --pop            # ポップな文字：pop-glyphs / pop-title / pop-banner-scheme / pop-ultimate / pop-discovery
//   node tools/screenshot.mjs --opening        # 開戦エフェクト：opening-red / -blue（陣形ボーナス3つ以上）/ -hidden（隠れたボーナスは出ない）/ -paused
//   node tools/screenshot.mjs --stances        # 計画6：stance-sheet（動きの優先のシート）/ stance-place（計略の場所の地図）/ stance-battle（号令・陣形技）/ stance-battle-blue
//   node tools/screenshot.mjs --intro          # 仕様 22章 オープニング動画：intro-tap / intro-playing / intro-skip（390×844）と、最後のコマとスタート画面のちがい（3種の画面）
//   node tools/screenshot.mjs --zukan-dress    # 計画10 Task 7：図鑑の着せかえタブ zukan-dress / zukan-dress-375 / zukan-dress-stage、遊び方の新ページ howto-fukubiki
//   node tools/screenshot.mjs --fukubiki       # 計画10 Task 6：福引の屋台 fukubiki-idle / -spin / -gold / -prize（390×844）と fukubiki-375（375×667）
//   node tools/screenshot.mjs --final          # 通しの確認：本物の流れで遊んで final-*.png を撮り、エラー・コマ数・メモリ・小さいボタンを調べる
//   node tools/screenshot.mjs --terrain        # 計画7 Task 3：terrain-<map>(-blue).png（地形・重ねの文字なし）と stage6-*.png（城攻め）
//   node tools/screenshot.mjs --knock          # 計画8 Task 2：吹っ飛ばし技 knock-spin / knock-shove / knock-powershot（＋ -blue）。重ねの文字なし・技の途中で止めて撮る
//   node tools/screenshot.mjs "<query>" out.png  # 任意のクエリ(例 "view=scene&map=kawa")を撮って保存
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { mkdirSync, renameSync, unlinkSync, existsSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'docs/screens');

export async function withBrowser(fn) {
  const server = await createServer({ root: resolve(root, 'web'), configFile: resolve(root, 'web/vite.config.js'), server: { port: 5199, strictPort: false, hmr: false, watch: null }, logLevel: 'error' }); // 撮影中にファイルが変わっても読みなおさない
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  // この環境から fonts.googleapis.com / fonts.gstatic.com には出られないので、ポップな字だけ手元のファイルで代わりに答える。
  // 手元のファイル（google/fonts の MochiyPopOne-Regular.ttf）は POP_FONT_FILE で指す。なければ何もしない（代わりの字で撮れる）
  const popFont = process.env.POP_FONT_FILE || '/tmp/fonts/MochiyPopOne-Regular.ttf';
  if (existsSync(popFont)) {
    const bytes = readFileSync(popFont);
    const open = browser.newPage.bind(browser);
    browser.newPage = async (...a) => {
      const page = await open(...a);
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const u = req.url();
        if (u.startsWith('https://fonts.googleapis.com/')) {
          // Noto Sans JP は手元に ttf がないので、同じ並びの「Noto Sans CJK JP」(システム)に任せる（Mochiy だけ答える）
          req.respond({ status: 200, contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: "@font-face{font-family:'Mochiy Pop One';font-style:normal;font-weight:400;font-display:swap;src:url(https://fonts.gstatic.com/s/mochiypopone/local.ttf) format('truetype');}" });
        } else if (u.startsWith('https://fonts.gstatic.com/')) {
          req.respond({ status: 200, contentType: 'font/ttf', headers: { 'access-control-allow-origin': '*' }, body: bytes });
        } else req.continue();
      });
      return page;
    };
  }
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

// 重ねの文字を消した撮影：戦いは止めない（開戦や見つけたときの演出、ポップの文字、一時停止の帯を消す）。上下の操作パネルは残す
export const CLEAN_CSS = '.battle-screen > *:not(.bt-canvas):not(.bt-top):not(.bt-bottom) { display: none !important; }';
export async function shootClean(browser, url, query, file, { settleMs = 2500, viewport } = {}) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
  await page.setViewport(viewport ?? { width: 390, height: 844, deviceScaleFactor: 2 });
  await page.evaluateOnNewDocument(() => { globalThis.__cleanShot = true; }); // 3D のポップの文字・ボーナス名も出さない
  await page.goto(`${url}?${query}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 60000 });
  await page.addStyleTag({ content: CLEAN_CSS });
  await new Promise((r) => setTimeout(r, settleMs));
  mkdirSync(dirname(file), { recursive: true });
  await page.screenshot({ path: file, type: 'png' });
  await page.close();
  console.log('saved', file);
}

// 戦いを進めて、刻み tick を過ぎてから afterMs 待って撮る（橋が落ちる・門が壊れる瞬間など）。clean なら重ねの文字を消す
export async function shootAtTick(browser, url, query, file, { tick, afterMs = 300, clean = false, evaluate = null, hideDom = false } = {}) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  if (clean) await page.evaluateOnNewDocument(() => { globalThis.__cleanShot = true; });
  await page.goto(`${url}?${query}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 60000 });
  if (clean || hideDom) await page.addStyleTag({ content: CLEAN_CSS }); // hideDom：画面の重ね（新発見など）だけ消し、3D の字は残す
  await page.waitForFunction(`(window.__loop?.battle?.tick ?? 0) >= ${tick}`, { timeout: 120000, polling: 16 });
  if (evaluate) await page.evaluate(evaluate); // 撮影のための仕掛け（例：橋の体力を 0 にして、次の刻みで落とす）
  await new Promise((r) => setTimeout(r, afterMs));
  mkdirSync(dirname(file), { recursive: true });
  await page.screenshot({ path: file, type: 'png' });
  await page.close();
  console.log('saved', file);
}

// リポジトリに入れる画像は、色数を減らして小さくする
async function shrink(files) {
  for (const f of files) {
    await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
    renameSync(`${f}.tmp`, f);
  }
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
  } else if (mode === '--terrain') {
    // 計画7 Task 3：地形の見た目（赤・青）と、ステージ6「城攻め」
    const only = out ? out.split(',') : null;
    const files = [];
    const f = (name) => { const p = resolve(outDir, `${name}.png`); files.push(p); return p; };
    await withBrowser(async ({ url, browser }) => {
      const want = (k) => !only || only.includes(k);
      for (const map of ['heigen', 'tanimichi', 'takadai', 'mori', 'kawa', 'shiro'].filter(want)) {
        for (const team of ['red', 'blue']) {
          await shootClean(browser, url, `view=battle&team=${team}&map=${map}&tick=150&auto=1`, f(`terrain-${map}${team === 'blue' ? '-blue' : ''}`));
        }
      }
      if (want('minimap')) {
        await shoot(browser, url, 'view=strategy&map=kawa', f('terrain-minimap-kawa'));
        await shoot(browser, url, 'view=strategy&map=shiro&team=blue', f('terrain-minimap-shiro-blue'));
      }
      if (want('howto')) {
        await shoot(browser, url, 'view=howto&page=12', f('terrain-howto'));
        await shoot(browser, url, 'view=howto&page=13', f('terrain-howto-castle'));
      }
      if (want('stage6')) {
        await shoot(browser, url, 'view=stages&clear=s1,s2,s3,s4', f('stage6-select-locked'));
        await shoot(browser, url, 'view=stages&clear=s1,s2,s3,s4,s5', f('stage6-select'));
        await shoot(browser, url, 'view=strategy&stage=6', f('stage6-strategy'));
        await shootClean(browser, url, 'view=battle&stage=6&tick=200&pause=1', f('stage6-siege'), { settleMs: 800 });
        await shootClean(browser, url, 'view=battle&stage=6&team=blue&tick=200&pause=1', f('stage6-siege-blue'), { settleMs: 800 });
        // 門は守りがいると30秒以上もち、破れる刻みは試合しだいなので、撮影では青の門の体力を 0 にして、次の刻みで壊す
        const breakGate = `{ const b = window.__loop.battle; const g = b.objects.find((o) => o.kind === 'gate' && o.team === 'blue'); g.hp = 0; }`;
        await shootAtTick(browser, url, 'view=battle&stage=6&tick=230', f('stage6-gate-break'), { tick: 244, afterMs: 300, evaluate: breakGate, hideDom: true });
        // 橋が落ちる瞬間：川の戦場で、手前の左の橋の体力を 0 にして、次の刻みで落とす（落ちかた・水しぶき・文字はふだんどおりの処理）
        const dropBridge = `{ const b = window.__loop.battle; const br = b.objects.filter((o) => o.kind === 'bridge').sort((p, q) => p.x - q.x)[0]; br.hp = 0; }`;
        for (const team of ['red', 'blue']) {
          await shootAtTick(browser, url, `view=battle&team=${team}&map=kawa&tick=60`, f(`terrain-bridge-fall${team === 'blue' ? '-blue' : ''}`), { tick: 70, afterMs: 450, evaluate: dropBridge, hideDom: true });
        }
        await shootAtTick(browser, url, 'view=battle&stage=6&team=blue&tick=230', f('stage6-gate-break-blue'), { tick: 244, afterMs: 300, evaluate: breakGate, hideDom: true });
        // ステージ6では、落石＋火計で青の橋が落ちる（刻み 349 ごろ）
        await shootAtTick(browser, url, 'view=battle&stage=6&tick=330', f('stage6-bridge-fall'), { tick: 349, afterMs: 400, hideDom: true });
      }
    });
    await shrink(files);
  } else if (mode === '--looks') {
    // 戦場の見た目（plan 7 Task 1）：5つの戦場 × 赤・青。止めずに戦わせたまま、上下の操作パネル以外の文字（ポップ・新発見・帯）を消して撮る
    const only = out ? out.split(',') : null;
    await withBrowser(async ({ url, browser }) => {
      for (const map of ['heigen', 'tanimichi', 'takadai', 'mori', 'kawa'].filter((m) => !only || only.includes(m))) {
        for (const team of ['red', 'blue']) {
          await shootClean(browser, url, `view=battle&team=${team}&map=${map}&tick=150&auto=1`, resolve(outDir, `look-${map}${team === 'blue' ? '-blue' : ''}.png`));
        }
      }
    });
  } else if (mode === '--knock') {
    // 吹っ飛ばし技：デモの戦い（view=battle と同じ軍・台本）を node で先に進めて、自軍が技を出す刻みを探す（見せてよい当たりがいちばん多いもの）。
    // 撮るときはその少し前から、ゆっくり（timeScale）にして、鬼の動きの時計も止められるようにし（shotClock）、技の途中で一時停止して撮る
    const { createBattleLoop } = await import('../web/src/game/battleLoop.js');
    const { createCpu } = await import('../web/src/game/cpu.js');
    const bv = await import('../web/src/dev/battleView.js');
    const SHOTS = [['spin', 'knock-spin', 0.2], ['shove', 'knock-shove', 0.16], ['powerShot', 'knock-powershot', 0.37]];
    const pick = (myTeam, skill) => {
      const enemy = myTeam === 'red' ? 'blue' : 'red';
      const loop = createBattleLoop({ setup: { seed: 5, mapId: 'heigen', [myTeam]: bv.DEMO_MINE, [enemy]: bv.DEMO_ENEMY }, myTeam, cpu: createCpu(enemy === 'red' ? bv.ENEMY_SCRIPT_RED : bv.mirror(bv.ENEMY_SCRIPT_RED)) });
      const auto = createCpu(myTeam === 'red' ? bv.MY_SCRIPT_RED : bv.mirror(bv.MY_SCRIPT_RED));
      let best = null;
      while (!loop.battle.result && loop.battle.tick < 900) {
        for (const o of auto.ordersAt(loop.battle.tick)) loop.pushOrder(o);
        const t = loop.battle.tick;
        for (const e of loop.step().shown) {
          if (e.type === 'autoSkill' && e.team === myTeam && e.skill === skill && t >= 60 && (!best || e.hits.length > best.n)) best = { tick: t, n: e.hits.length };
        }
      }
      return best;
    };
    const files = [];
    await withBrowser(async ({ url, browser }) => {
      for (const team of ['red', 'blue']) {
        for (const [skill, name, age] of SHOTS.filter(([k]) => !out || out.split(',').includes(k))) {
          const at = pick(team, skill);
          if (!at) { console.error(`no ${skill} for ${team}`); process.exitCode = 1; continue; }
          const page = await browser.newPage();
          page.on('pageerror', (e) => console.error('pageerror:', e.message));
          page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
          await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
          await page.evaluateOnNewDocument(() => { globalThis.__cleanShot = true; });
          await page.goto(`${url}?view=battle&team=${team}&tick=${at.tick - 6}&auto=1&pause=1`, { waitUntil: 'load' });
          await page.waitForFunction('window.__ready === true && !!window.__battle', { timeout: 60000 });
          await page.addStyleTag({ content: `${CLEAN_CSS} .bt-paused { display: none !important; }` });
          const SCALE = 0.25;
          await page.evaluate((k) => { globalThis.__battle.timeScale = k; globalThis.__battle.shotClock = true; }, SCALE);
          await page.$eval('.bt-pause', (b) => b.click()); // 再開
          await page.waitForFunction(`window.__battle.battle.tick > ${at.tick}`, { timeout: 60000, polling: 'raf' });
          await new Promise((r) => setTimeout(r, (age / SCALE) * 1000));
          await page.$eval('.bt-pause', (b) => b.click()); // 止める（エフェクトも鬼の動きも止まる）
          await new Promise((r) => setTimeout(r, 400));
          const lit = await page.evaluate(() => { let n = 0; globalThis.__battle.fx.group.traverse((o) => { if (o.visible && (o.isSprite || o.isMesh)) n++; }); return n; });
          const f = resolve(outDir, `${name}${team === 'blue' ? '-blue' : ''}.png`);
          await page.screenshot({ path: f, type: 'png' });
          await page.close();
          files.push(f);
          console.log('saved', f, `tick ${at.tick}, hits ${at.n}, effect pieces shown ${lit}`);
        }
      }
    });
    await shrink(files);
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
  } else if (mode === '--opening') {
    // 開戦エフェクト：始まってすぐ（だいたい 0.9 秒）のところを撮る。-paused は 0.7 秒で止めて 1.5 秒待っても残っているか
    const RICH = 'view=battle&army=rich&fresh=1&pause=1'; // 止めた状態で開き、ゆっくりにしてから再開する
    const FOUND = '&found=formationBonus:yumishu,formationBonus:teppeki';
    // 開戦エフェクトの時計が at 秒になったら一時停止して撮る（撮るあいだの遅れで絵が変わらないように）。
    // 一時停止の幕は、-paused 以外では消して撮る。-paused は止めてから 1.5 秒待って、そのまま残っているか
    const shots = [
      [`${RICH}${FOUND}&team=red`, 'opening-red', 1.25],
      [`${RICH}${FOUND}&team=blue`, 'opening-blue', 1.25],
      [`${RICH}&team=red`, 'opening-hidden', 1.0],
      [`${RICH}${FOUND}&team=red&map=takadai`, 'opening-paused', 0.6, true],
      [`${RICH}${FOUND}&team=red&ftype=kenjou`, 'opening-type', 1.25], // 陣形の型（堅城の陣）が先頭に
    ];
    await withBrowser(async ({ url, browser }) => {
      for (const [q, name, at, keepVeil] of shots) {
        const page = await browser.newPage();
        page.on('pageerror', (e) => console.error('pageerror:', e.message));
        page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
        await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
        await page.goto(`${url}?${q}`, { waitUntil: 'load' });
        await page.waitForFunction('window.__ready === true', { timeout: 60000 });
        await page.evaluate(() => { globalThis.__battle.timeScale = 0.1; }); // この環境の描画は遅いので、ゆっくり進めて狙った瞬間で止める
        await page.$eval('.bt-pause', (b) => b.click()); // 再開
        await page.waitForFunction(`(globalThis.__battle?.opening?.time ?? -1) >= ${at}`, { timeout: 30000, polling: 'raf' });
        await page.$eval('.bt-pause', (b) => b.click());
        const t = await page.evaluate(() => globalThis.__battle.opening.time);
        if (keepVeil) await new Promise((r) => setTimeout(r, 1500));
        else await page.addStyleTag({ content: '.bt-paused { display: none !important; }' });
        await new Promise((r) => setTimeout(r, 200));
        const t2 = await page.evaluate(() => globalThis.__battle.opening.time);
        const f = resolve(outDir, `${name}.png`);
        await page.screenshot({ path: f, type: 'png' });
        await page.close();
        await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
        renameSync(`${f}.tmp`, f);
        console.log('saved', f, `opening time ${t.toFixed(2)} -> ${t2.toFixed(2)} after pause`);
      }
    });
  } else if (mode === '--stances') {
    await withBrowser(async ({ url, browser }) => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const open = async (query) => {
        const page = await browser.newPage();
        page.on('pageerror', (e) => console.error('pageerror:', e.message));
        page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
        await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
        await page.goto(`${url}?${query}`, { waitUntil: 'load' });
        await page.waitForFunction('window.__ready === true', { timeout: 60000 });
        return page;
      };
      const tap = async (page, sel, text) => {
        const h = await page.waitForFunction((s, t) => [...document.querySelectorAll(s)].find((e) => (!t || e.textContent.includes(t)) && e.getBoundingClientRect().width > 0), { timeout: 10000 }, sel, text ?? null);
        const box = await h.asElement().boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await sleep(350);
      };
      const save = async (page, name) => {
        await sleep(400);
        const file = resolve(outDir, `${name}.png`);
        await page.screenshot({ path: file, type: 'png' });
        await sharp(file).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${file}.tmp`);
        renameSync(`${file}.tmp`, file);
        console.log('saved', `${name}.png`);
      };
      // 作戦画面：前の近接を砦優先、後ろの弓を砦守りに。ヒーラーのシートを開いたところ
      let page = await open('view=strategy&map=takadai');
      for (const [slot, label] of [[0, '砦攻め'], [6, '砦守り']]) {
        await tap(page, `.st-piece[data-slot="${slot}"]`);
        await tap(page, '.st-stance-btn', label);
        await tap(page, '.st-sheet-close');
      }
      await tap(page, '.st-piece[data-slot="8"]');
      await tap(page, '.st-stance-btn', '味方守り');
      await save(page, 'stance-sheet');
      // 軍師にして、落石（近接2体）を割り振る → 地図が開く → 高台のふもとをタップ
      await tap(page, '.st-act', '軍師にする');
      await tap(page, '.st-sheet-close');
      await tap(page, '.st-scheme[data-scheme="rakuseki"]');
      await tap(page, '.st-piece[data-slot="1"]');
      await tap(page, '.st-piece[data-slot="2"]');
      await page.waitForSelector('.st-place.open .st-place-map');
      const m = await (await page.$('.st-place-map')).boundingBox();
      // 地図の 21×41 のうち、敵側の高台のふもと（表示の x 15・y 16 あたり）
      await page.mouse.click(m.x + (m.width * 15.5) / 21, m.y + (m.height * 17.5) / 41);
      await sleep(300);
      await save(page, 'stance-place');
      await page.close();
      // 戦闘画面：号令をかけ、陣形技のカードを開いたところ
      for (const team of ['red', 'blue']) {
        page = await open(`view=battle&team=${team}&map=heigen&tick=60&pause=1`);
        await tap(page, '.bt-pause'); // 再開
        await tap(page, '.bt-rally-btn[data-stance="siege"]');
        await sleep(300);
        await tap(page, '.bt-pause');
        await tap(page, '.bt-skill');
        await save(page, team === 'red' ? 'stance-battle' : 'stance-battle-blue');
        await page.close();
      }
    });
  } else if (mode === '--strategy') {
    // 作戦画面：strategy-default / strategy-sheet / strategy-assign / strategy-error / strategy-types（陣形の型、390×844・375×667）
    const names = ['default', 'sheet', 'assign', 'error', 'types', 'types-small', 'types-preset'];
    await withBrowser(async ({ url, browser }) => {
      const open = async (query) => {
        const page = await browser.newPage();
        page.on('pageerror', (e) => console.error('pageerror:', e.message));
        page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
        await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
        await page.goto(`${url}?${query}`, { waitUntil: 'load' });
        await page.waitForFunction('window.__ready === true', { timeout: 30000 });
        return page;
      };
      const tap = async (page, sel) => {
        await page.$eval(sel, (e) => e.scrollIntoView({ block: 'nearest' }));
        const box = await (await page.$(sel)).boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await new Promise((r) => setTimeout(r, 350));
      };
      const save = async (page, name) => {
        await new Promise((r) => setTimeout(r, 300));
        await page.screenshot({ path: resolve(outDir, `strategy-${name}.png`), type: 'png' });
        console.log('saved', `strategy-${name}.png`);
      };
      let page = await open('view=strategy&map=tanimichi');
      // 一番前の鬼をドラッグして少し右へ（指で動かせることの確認）
      const b = await (await page.$('.st-piece[data-slot="0"]')).boundingBox();
      await page.mouse.move(b.x + 15, b.y + 15);
      await page.mouse.down();
      for (let k = 1; k <= 6; k++) await page.mouse.move(b.x + 15 + k * 8, b.y + 15 + k * 2);
      await page.mouse.up();
      await save(page, 'default');
      // ヒーラー（slot 8）をタップして下の設定を開く
      await tap(page, '.st-piece[data-slot="8"]');
      await save(page, 'sheet');
      // 軍師にして閉じ、鬨の声を選んでバランス1体を割り振る
      await page.evaluate(() => [...document.querySelectorAll('.st-act')].find((x) => x.textContent === '軍師にする').click());
      await tap(page, '.st-sheet-close');
      await tap(page, '.st-scheme[data-scheme="toki"]');
      await tap(page, '.st-piece[data-slot="3"]');
      await save(page, 'assign');
      await page.close();
      page = await open('view=strategy&map=kawa&team=blue&bad=1');
      await save(page, 'error');
      await page.close();
      // 陣形の型：鬼を1体動かして自分の陣形に。バランスを1体ふやして金剛の陣もそろえ、金剛の陣を選ぶ
      for (const [name, vp] of [['types', { width: 390, height: 844 }], ['types-small', { width: 375, height: 667 }]]) {
        page = await open('view=strategy&map=heigen');
        await page.setViewport({ ...vp, deviceScaleFactor: 2 });
        await new Promise((r) => setTimeout(r, 300));
        const p0 = await (await page.$('.st-piece[data-slot="0"]')).boundingBox();
        await page.mouse.move(p0.x + p0.width / 2, p0.y + p0.height / 2);
        await page.mouse.down();
        for (let k = 1; k <= 6; k++) await page.mouse.move(p0.x + p0.width / 2 - k * 10, p0.y + p0.height / 2);
        await page.mouse.up();
        await tap(page, '.st-piece[data-slot="6"]');
        await page.evaluate(() => [...document.querySelectorAll('.st-role-btn')].find((x) => x.classList.contains('role-balance')).click());
        await tap(page, '.st-sheet-close');
        await page.$eval('.st-types', (e) => { document.scrollingElement.scrollTop = 0; const sc = e.closest('.st-scroll'); sc.scrollTop += e.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8; });
        await tap(page, '.st-type[data-type="kongou"]');
        await page.evaluate(() => { document.scrollingElement.scrollTop = 0; });
        const sel = await page.$$eval('.st-type', (bs) => bs.map((b) => `${b.dataset.type}:${b.classList.contains('on')}`));
        console.log('types', name, sel.join(' '));
        await save(page, name);
        await page.close();
      }
      page = await open('view=strategy&map=heigen');
      await page.$eval('.st-types', (e) => { document.scrollingElement.scrollTop = 0; const sc = e.closest('.st-scroll'); sc.scrollTop += e.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8; });
      await save(page, 'types-preset');
      await page.close();
    });
    for (const name of names) {
      const f = resolve(outDir, `strategy-${name}.png`);
      await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
      renameSync(`${f}.tmp`, f);
    }
  } else if (mode === '--cards') {
    // カードと図鑑：cards-zukan / -zukan-bonus / -detail / -detail-hidden / -strategy / -strategy-badges / -battle-pop / -result / -title
    const FOUND = 'scheme:kishuu,scheme:fukuhei,generalBonus:kyuso,generalBonus:senpuku,formationBonus:yarabusuma';
    const made = [];
    await withBrowser(async ({ url, browser }) => {
      const open = async (query) => {
        const page = await browser.newPage();
        page.on('pageerror', (e) => console.error('pageerror:', e.message));
        page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
        await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
        await page.goto(`${url}?${query}`, { waitUntil: 'load' });
        await page.waitForFunction('window.__ready === true', { timeout: 60000 });
        return page;
      };
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const tap = async (page, sel) => {
        await page.$eval(sel, (e) => e.scrollIntoView({ block: 'nearest' }));
        const box = await (await page.$(sel)).boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await wait(250);
      };
      const save = async (page, name, delay = 400) => {
        await wait(delay);
        const f = resolve(outDir, `cards-${name}.png`);
        await page.screenshot({ path: f, type: 'png' });
        made.push(f);
        console.log('saved', `cards-${name}.png`);
      };
      const one = async (query, name, delay) => { const p = await open(query); await save(p, name, delay); await p.close(); };
      await one(`view=zukan&fresh=1&found=${FOUND}`, 'zukan');
      await one(`view=zukan&tab=generalBonus&found=${FOUND}`, 'zukan-bonus');
      await one('view=zukan&tab=scheme&detail=scheme:kakei', 'detail');
      await one('view=zukan&fresh=1&tab=scheme&detail=scheme:bakudan', 'detail-hidden');
      // 作戦画面：軍師を決め、落石と落とし穴を割り振る（駒の角の印が見分けられるか）。見つけた計略は逆茂木だけ
      let page = await open('view=strategy&map=tanimichi&fresh=1&found=scheme:sakamogi');
      await tap(page, '.st-piece[data-slot="8"]');
      await page.evaluate(() => [...document.querySelectorAll('.st-act')].find((x) => x.textContent === '軍師にする').click());
      await tap(page, '.st-sheet-close');
      for (const [id, slots] of [['rakuseki', [0, 1]], ['otoshiana', [3, 4]]]) {
        await tap(page, `.st-scheme[data-scheme="${id}"]`);
        for (const sl of slots) await tap(page, `.st-piece[data-slot="${sl}"]`);
        await tap(page, '.st-assign-done');
      }
      await save(page, 'strategy-badges');
      await page.evaluate(() => { const s = document.querySelector('.st-scroll'); s.scrollTop = s.scrollHeight; });
      await save(page, 'strategy');
      await page.close();
      // 戦闘：記録を消して、背水の陣が初めて発動するところ（刻み 610）のすぐあとで止める
      page = await open('view=battle&fresh=1&tick=612&pause=1');
      await save(page, 'battle-pop', 1300);
      await page.close();
      await one('view=result&kind=win&stage=2&fresh=1', 'result');
      await one('view=title', 'title', 800);
    });
    for (const f of made) {
      await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
      renameSync(`${f}.tmp`, f);
    }
  } else if (mode === '--pop') {
    // ポップな文字：pop-glyphs（全部の名前）/ pop-title / pop-banner-scheme / pop-ultimate / pop-discovery
    const FX = 'view=fx&mode=gallery&dom=950';
    const shots = [
      ['view=pop', 'pop-glyphs', { width: 390, height: 1250, deviceScaleFactor: 2 }],
      ['view=title&clear=s1', 'pop-title'],
      [`${FX}&shot=schemes&t=0.5`, 'pop-banner-scheme'],
      [`${FX}&shot=ultimate&id=hyappatsu&t=0.5`, 'pop-ultimate'],
    ];
    await withBrowser(async ({ url, browser }) => {
      for (const [q, name, vp] of shots) {
        const f = resolve(outDir, `${name}.png`);
        await shoot(browser, url, q, f, vp);
        await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
        renameSync(`${f}.tmp`, f);
      }
      // 「新発見！」：戦いは止めたまま、ポップだけ動かして、はずんで出きったところを撮る
      const page = await browser.newPage();
      page.on('pageerror', (e) => console.error('pageerror:', e.message));
      await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
      await page.goto(`${url}?view=battle&fresh=1&tick=612&pause=1`, { waitUntil: 'load' });
      await page.waitForFunction('window.__ready === true', { timeout: 60000 });
      await page.waitForSelector('.kd-pop');
      await page.evaluate(() => document.querySelector('.kd-pop').classList.remove('paused'));
      await new Promise((r) => setTimeout(r, 1500));
      const f = resolve(outDir, 'pop-discovery.png');
      await page.screenshot({ path: f, type: 'png' });
      await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
      renameSync(`${f}.tmp`, f);
      console.log('saved', f);
      await page.close();
    });
  } else if (mode === '--festival') {
    const shots = [
      ['view=start', 'festival-start-390', { width: 390, height: 844 }],
      ['view=start', 'festival-start-375', { width: 375, height: 667 }],
      ['view=start', 'festival-start-430', { width: 430, height: 932 }],
      ['view=title', 'festival-menu', { width: 390, height: 844 }],
      ['view=title', 'festival-menu-375', { width: 375, height: 667 }],
      ['view=title', 'festival-menu-430', { width: 430, height: 932 }],
      ['view=stages&clear=s1,s2', 'festival-stages', { width: 390, height: 844 }],
      ['view=stages&clear=s1,s2', 'festival-stages-375', { width: 375, height: 667 }],
      ['view=stages&clear=s1,s2,s3,s4,s5', 'festival-stages-430', { width: 430, height: 932 }],
    ];
    await withBrowser(async ({ url, browser }) => {
      for (const [q, name, v] of shots) await shoot(browser, url, q, resolve(outDir, `${name}.png`), { ...v, deviceScaleFactor: name.includes('start') ? 1 : 2 }); // 絵は元が 941px なので1倍で十分
    });
    await shrink(shots.map(([, name]) => resolve(outDir, `${name}.png`)));
  } else if (mode === '--festival-screens') {
    const { encodeChallenge } = await import('../web/src/game/share.js');
    const { STAGES } = await import('../web/src/game/stages.js');
    const payload = encodeChallenge({ army: STAGES[3].enemy, mapId: 'mori', name: 'ながしの猫', orders: [{ tick: 0, kind: 'move', x: 10, y: 20 }] });
    const FOUND = 'scheme:kishuu,scheme:fukuhei,generalBonus:kyuso,generalBonus:senpuku,formationBonus:yarabusuma';
    const PHONE = { width: 390, height: 844, deviceScaleFactor: 2 };
    const SMALL = { width: 375, height: 667, deviceScaleFactor: 2 };
    const made = [];
    await withBrowser(async ({ url, browser }) => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const open = async (query, viewport = PHONE) => {
        const page = await browser.newPage();
        page.on('pageerror', (e) => console.error('pageerror:', e.message));
        page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
        await page.setViewport(viewport);
        await page.goto(`${url}?${query}`, { waitUntil: 'load' });
        await page.waitForFunction('window.__ready === true', { timeout: 60000 });
        return page;
      };
      const tap = async (page, sel, text) => {
        const h = await page.waitForFunction((s, t) => [...document.querySelectorAll(s)].find((e) => (!t || e.textContent.includes(t)) && e.getBoundingClientRect().width > 0), { timeout: 10000 }, sel, text ?? null);
        await h.asElement().evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
        const box = await h.asElement().boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await sleep(350);
      };
      const save = async (page, name, delay = 400) => {
        await sleep(delay);
        const f = resolve(outDir, `festival-${name}.png`);
        await page.screenshot({ path: f, type: 'png' });
        made.push(f);
        console.log('saved', `festival-${name}.png`);
      };
      const one = async (query, name, viewport, delay) => { const p = await open(query, viewport); await save(p, name, delay); await p.close(); };
      // 作戦画面（そのまま・375×667）、動きの優先のシート、計略の場所の地図
      await one('view=strategy&map=heigen', 'strategy');
      await one('view=strategy&map=heigen', 'strategy-375', SMALL);
      let page = await open('view=strategy&map=takadai');
      await tap(page, '.st-piece[data-slot="8"]');
      await tap(page, '.st-stance-btn', '味方守り');
      await save(page, 'stance');
      await tap(page, '.st-act', '軍師にする');
      await tap(page, '.st-sheet-close');
      await tap(page, '.st-scheme[data-scheme="rakuseki"]');
      await tap(page, '.st-piece[data-slot="1"]');
      await tap(page, '.st-piece[data-slot="2"]');
      await page.waitForSelector('.st-place.open .st-place-map');
      const m = await (await page.$('.st-place-map')).boundingBox();
      await page.mouse.click(m.x + (m.width * 15.5) / 21, m.y + (m.height * 17.5) / 41);
      await save(page, 'place');
      await page.close();
      // 戦闘：号令をかけて止め、一時停止の字は消して撮る（上下の帯の見え方）
      for (const [q, name, vp] of [
        ['view=battle&team=red&map=heigen&tick=120&auto=1&pause=1', 'battle', PHONE],
        ['view=battle&team=red&map=heigen&tick=120&auto=1&pause=1', 'battle-375', SMALL],
        ['view=battle&team=blue&map=shiro&tick=120&auto=1&pause=1', 'battle-shiro', PHONE],
      ]) {
        page = await open(q, vp);
        await tap(page, '.bt-pause');
        await tap(page, '.bt-rally-btn[data-stance="siege"]');
        await tap(page, '.bt-pause');
        await page.addStyleTag({ content: '.bt-paused { display: none !important; }' });
        await save(page, name, 600);
        await page.close();
      }
      await one('view=result&kind=win&stage=2&fresh=1', 'result-win', PHONE, 1200); // ほうびの箱がはずみ終わってから
      await one('view=result&kind=lose', 'result-lose');
      await one('view=howto&page=0', 'howto');
      await one('view=howto&page=99', 'howto-credit');
      await one('view=howto&page=99', 'howto-credit-375', SMALL);
      await one(`view=zukan&fresh=1&found=${FOUND}`, 'zukan');
      await one('view=zukan&tab=scheme&detail=scheme:kakei', 'zukan-detail');
      await one(`c=1#c-${payload}`, 'challenge');
      await one('view=title&sheet=code', 'code-sheet');
    });
    await shrink(made);
  } else if (mode === '--menu') {
    const shots = [['view=title', 'title'], ['view=stages&clear=s1,s2', 'stages']];
    await withBrowser(async ({ url, browser }) => {
      for (const [q, name] of shots) await shoot(browser, url, q, resolve(outDir, `${name}.png`));
    });
    for (const [, name] of shots) {
      const f = resolve(outDir, `${name}.png`);
      await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
      renameSync(`${f}.tmp`, f);
    }
  } else if (mode === '--hatashijo') {
    const { encodeChallenge } = await import('../web/src/game/share.js');
    const { STAGES } = await import('../web/src/game/stages.js');
    const payload = encodeChallenge({ army: STAGES[3].enemy, mapId: 'mori', name: 'ながしの猫', orders: [{ tick: 0, kind: 'move', x: 10, y: 20 }] });
    const SMALL = { width: 375, height: 667, deviceScaleFactor: 2 };
    const PHONE = { width: 390, height: 844, deviceScaleFactor: 2 };
    const made = [];
    await withBrowser(async ({ url, browser }) => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const page0 = async (q, vp) => {
        const page = await browser.newPage();
        page.on('pageerror', (e) => console.error('pageerror:', e.message));
        page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
        await page.setViewport(vp);
        await page.goto(`${url}?${q}`, { waitUntil: 'load' });
        await page.waitForFunction('window.__ready === true', { timeout: 30000 });
        return page;
      };
      const save = async (page, name) => {
        const f = resolve(outDir, `${name}.png`);
        await page.screenshot({ path: f, type: 'png' });
        made.push(f);
        console.log('saved', f);
      };
      for (const [vp, suffix] of [[PHONE, ''], [SMALL, '-375']]) {
        const page = await page0(`c=1#c-${payload}`, vp);
        await sleep(1500); // ドンと落ちて、見出しが出るまで
        await save(page, `hatashijo-arrived${suffix}`);
        await page.click('.hj-open-btn');
        await sleep(2600); // 紙がひらいて、字が出そろうまで
        await save(page, `hatashijo-open${suffix}`);
        await page.close();
      }
      let page = await page0('view=title&sheet=code', PHONE);
      await sleep(400);
      await save(page, 'hatashijo-title');
      await page.close();
      page = await page0('view=result&kind=sender', PHONE);
      await sleep(400);
      await page.evaluate(() => document.querySelector('.rs-share')?.scrollIntoView({ block: 'center' }));
      await sleep(200);
      await save(page, 'hatashijo-sent');
      await page.close();
    });
    for (const f of made) {
      await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
      renameSync(`${f}.tmp`, f);
    }
  } else if (mode === '--result') {
    const { encodeChallenge } = await import('../web/src/game/share.js');
    const { STAGES } = await import('../web/src/game/stages.js');
    const payload = encodeChallenge({ army: STAGES[3].enemy, mapId: 'mori', name: 'ながしの猫', orders: [{ tick: 0, kind: 'move', x: 10, y: 20 }] });
    const shots = [
      ['view=result&kind=win', 'result-win'],
      ['view=result&kind=lose', 'result-lose'],
      ['view=result&kind=challenge', 'result-challenge'],
      ['view=result&kind=sender', 'result-sender'],
      [`c=1#c-${payload}`, 'challenge-intro'],
      [`c=1#c-${payload.slice(0, 20)}Zz${payload.slice(22)}`, 'challenge-broken'],
      ['view=title&sheet=code', 'challenge-code'],
    ];
    await withBrowser(async ({ url, browser }) => {
      for (const [q, name] of shots) await shoot(browser, url, q, resolve(outDir, `${name}.png`));
      // 果たし状を書くシート（タイトルの作戦コードのシートから）
      const page = await browser.newPage();
      page.on('pageerror', (e) => console.error('pageerror:', e.message));
      await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
      await page.goto(`${url}?view=title&sheet=code`, { waitUntil: 'load' });
      await page.waitForFunction('window.__ready === true', { timeout: 30000 });
      await page.evaluate(() => [...document.querySelectorAll('.menu-sheet .menu-btn')].find((b) => b.textContent.includes('果たし状を書く')).click());
      await new Promise((r) => setTimeout(r, 400));
      await page.screenshot({ path: resolve(outDir, 'challenge-make.png'), type: 'png' });
      console.log('saved challenge-make.png');
      await page.close();
    });
    for (const name of [...shots.map(([, n]) => n), 'challenge-make']) {
      const f = resolve(outDir, `${name}.png`);
      await sharp(f).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${f}.tmp`);
      renameSync(`${f}.tmp`, f);
    }
  } else if (mode === '--intro') {
    // オープニング動画（仕様 22章）：intro-tap（タップしてはじめる）/ intro-playing（再生中・右上にスキップ）/ intro-skip（スキップしたあとのスタート画面）。
    // つなぎ目の確かめ：動画の最後のコマと本物のスタート画面を同じ大きさで撮りくらべて、ちがいの平均を出す（/tmp/intro-handoff-*.png）
    const made = [];
    await withBrowser(async ({ url, browser }) => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const page = await browser.newPage();
      page.on('pageerror', (e) => console.error('pageerror:', e.message));
      page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
      await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
      const save = async (name) => { const f = resolve(outDir, `${name}.png`); await page.screenshot({ path: f, type: 'png' }); made.push(f); console.log('saved', `${name}.png`); };
      await page.goto(url, { waitUntil: 'load' }); // はじめての訪問：オープニングが出る
      await page.waitForSelector('.op-tap', { timeout: 30000 });
      await page.waitForFunction('window.__ready === true', { timeout: 30000 });
      await sleep(400);
      await save('intro-tap');
      const t = await (await page.$('.op-tap')).boundingBox();
      await page.mouse.click(t.x + t.width / 2, t.y + t.height * 0.8);
      await page.waitForFunction(() => (document.querySelector('.op-video')?.currentTime ?? 0) > 4.5, { timeout: 30000, polling: 50 });
      await save('intro-playing');
      const s = await (await page.$('.op-skip')).boundingBox();
      await page.mouse.click(s.x + s.width / 2, s.y + s.height / 2);
      await page.waitForFunction(() => !document.querySelector('.op-screen') && document.querySelector('.fs-start'), { timeout: 10000 });
      await sleep(400);
      await save('intro-skip');
      await page.close();
      // つなぎ目：最後のコマ（花びら・ボタンなし）と、スタート画面（花びら・光なし）
      for (const [w, h] of [[390, 844], [375, 667], [430, 932]]) {
        const p = await browser.newPage();
        await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
        await p.goto(`${url}?view=intro`, { waitUntil: 'load' });
        await p.waitForFunction('window.__ready === true', { timeout: 30000 });
        await p.evaluate(() => new Promise((done) => {
          const v = document.querySelector('.op-video');
          document.querySelector('.op-tap').hidden = true;
          const go = () => { v.currentTime = v.duration - 0.02; v.addEventListener('seeked', () => setTimeout(done, 300), { once: true }); };
          if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
        }));
        const a = `/tmp/intro-handoff-${w}-video.png`, b = `/tmp/intro-handoff-${w}-start.png`;
        await p.screenshot({ path: a, type: 'png' });
        await p.goto(`${url}?view=start`, { waitUntil: 'load' });
        await p.waitForFunction('window.__ready === true', { timeout: 30000 });
        await p.addStyleTag({ content: '.fs-petals, .fs-start-scroll { display: none !important; }' });
        await sleep(300);
        await p.screenshot({ path: b, type: 'png' });
        await p.close();
        const [ra, rb] = await Promise.all([a, b].map((f) => sharp(f).removeAlpha().raw().toBuffer()));
        let sum = 0;
        for (let i = 0; i < ra.length; i++) sum += Math.abs(ra[i] - rb[i]);
        console.log(`handoff ${w}x${h}: mean abs diff ${(sum / ra.length).toFixed(2)} / 255`);
      }
    });
    await shrink(made);
  } else if (mode === '--zukan-dress') {
    // 計画10 Task 7：図鑑の着せかえタブ（景品をいくつか持たせて）・景品の3D表示・遊び方の「小判と福引」ページ
    const V375 = { width: 375, height: 667, deviceScaleFactor: 2 };
    const made = [];
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const OWNED = 'hair-pink,hair-gold,pole-red-oni,top-flower,top-kasa,tag-urushi,tag-sakura,hachi-red,happi-blue,happi-purple,mask-fox,horn-bell,hip-oni,weapon-gold';
    await withBrowser(async ({ url, browser }) => {
      const open = async (q, vp = { width: 390, height: 844, deviceScaleFactor: 2 }) => {
        const p = await browser.newPage();
        p.on('pageerror', (e) => console.error('pageerror:', e.message));
        p.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
        await p.setViewport(vp);
        await p.goto(`${url}?${q}`, { waitUntil: 'load' });
        await p.waitForFunction('window.__ready === true', { timeout: 30000 });
        await wait(600);
        return p;
      };
      const snap = async (p, name) => { const f = resolve(outDir, `${name}.png`); await p.screenshot({ path: f, type: 'png' }); made.push(f); console.log('saved', f); };
      const base = `view=zukan&fresh=1&tab=dress&owned=${OWNED}`;
      let p = await open(base);
      await snap(p, 'zukan-dress'); await p.close();
      p = await open(`${base}&prize=top-kasa`);
      await wait(2500);
      await snap(p, 'zukan-dress-stage'); await p.close();
      p = await open(base, V375);
      await snap(p, 'zukan-dress-375'); await p.close();
      p = await open(`${base}&prize=tag-sakura`, V375);
      await wait(2500);
      await snap(p, 'zukan-dress-stage-375'); await p.close();
      p = await open('view=howto&page=14');
      await snap(p, 'howto-fukubiki'); await p.close();
      p = await open('view=howto&page=14', V375);
      await snap(p, 'howto-fukubiki-375'); await p.close();
    });
    await shrink(made);
  } else if (mode === '--fukubiki') {
    // 計画10 Task 6：福引の屋台。fukubiki-idle（待ち）/ -spin（回っている途中）/ -gold（金の玉が出た瞬間）/ -prize（当たりの3D）（390×844）と
    // fukubiki-375（375×667・小判が足りない・かけら10こで交換できる）。玉の色は開発用の &ball= で決める（小判は本物どおり減る）
    const V375 = { width: 375, height: 667, deviceScaleFactor: 2 };
    const made = [];
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await withBrowser(async ({ url, browser }) => {
      const open = async (q, vp = { width: 390, height: 844, deviceScaleFactor: 2 }) => {
        const p = await browser.newPage();
        p.on('pageerror', (e) => console.error('pageerror:', e.message));
        p.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
        await p.setViewport(vp);
        await p.goto(`${url}?${q}`, { waitUntil: 'load' });
        await p.waitForFunction('window.__ready === true', { timeout: 30000 });
        await wait(500);
        return p;
      };
      const snap = async (p, name) => { const f = resolve(outDir, `${name}.png`); await p.screenshot({ path: f, type: 'png' }); made.push(f); console.log('saved', f); };
      const base = 'view=fukubiki&koban=150&pity=7&shards=7&gift=0';
      let p = await open(base);
      await snap(p, 'fukubiki-idle'); await p.close();
      p = await open(`${base}&ball=blue`);
      await p.click('.fk-spin'); await wait(650);
      await snap(p, 'fukubiki-spin'); await p.close();
      p = await open(`${base}&ball=gold`);
      await p.click('.fk-spin'); await wait(1400 + 820 + 420);
      await snap(p, 'fukubiki-gold');
      await p.waitForSelector('.fk-reveal.open'); await wait(2500); // 3D の鬼が描けるまで
      await snap(p, 'fukubiki-prize'); await p.close();
      p = await open('view=fukubiki&koban=20&pity=10&shards=12&gift=0', V375);
      await snap(p, 'fukubiki-375'); await p.close();
    });
    await shrink(made);
  } else if (mode === '--final') {
    const { runFinal } = await import('./e2e-final.mjs');
    const ok = await withBrowser(({ url, browser }) => runFinal({ url, browser, outDir }));
    process.exitCode = ok ? 0 : 1;
  } else if (mode && out) {
    await withBrowser(async ({ url, browser }) => shoot(browser, url, mode, resolve(root, out)));
  } else {
    console.error('usage: node tools/screenshot.mjs scene | "<query>" <out.png>');
    process.exit(1);
  }
}

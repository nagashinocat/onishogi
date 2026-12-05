// 通しの確認（node tools/screenshot.mjs --final から呼ぶ）。
// 本物の Chrome（390×844）で、はじめての訪問のオープニング動画（タップ → 再生 → スキップ）→ スタートの絵（巻物をタップ）→ タイトル（メニュー）→ 遊び方 → ステージ選択 → 作戦（軍師・役職・動きの優先・計略と場所を指で決める）
// → 戦闘（計略の発動・号令・陣形技・必殺技）を3回続けて最後まで
// → 遊び方の最後の「オープニングを見る」（再生 → スキップ → スタートの絵）
// → 結果 → ステージ選択、果たし状を書く（2回目の訪問：オープニングなしでスタートの絵、動画も読まない） → 試し合戦 → 作戦コード → 受け手として開く → 戦闘 → 結果、壊れたリンク・古い版のリンク、を順に進める。
// 調べること：コンソールのエラー（favicon 以外は失敗）、戦闘の1秒あたりのコマ数、3回の戦闘のあとのメモリ、44px 未満のボタン。
// 撮った画面は docs/screens/final-*.png（色数を減らして保存）。
import { resolve } from 'node:path';
import { renameSync } from 'node:fs';
import sharp from 'sharp';

const VIEW = { width: 390, height: 844, deviceScaleFactor: 2 };
// 計画5までの作戦コード（版 1）。開くと「古い作戦コードです」
const V1_CODE = '1NyvMS23R4fGVoXDkESBvW0AJYJhkyaS81iVEJ2CWQULCMnajUTwP0g06ZNBvxQYtc6rtBYxOa97O';
const TAP_YS = [330, 300, 380, 350, 410, 320]; // 前へのタップの高さ（決まった順で、毎回同じ動き）
let tapN = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function runFinal({ url, browser, outDir }) {
  const errors = [];
  const shots = [];
  const smallTargets = new Map();
  const fps = {};
  const memory = [];
  const videoRequests = new Set(); // オープニング動画を読みにいったページ（label）
  let battleStartMem = null;
  const log = (...a) => console.log('[final]', ...a);

  async function newPage(label) {
    const page = await browser.newPage();
    await page.setViewport(VIEW);
    const ignore = (u) => /favicon/.test(u || '');
    page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      if (ignore(m.location()?.url)) return;
      errors.push(`${label} console: ${m.text()}`);
    });
    // オープニング動画は、離れるときに読みこみをやめる（src を外して load()）ので、その中断は失敗にしない
    const releasedVideo = (r) => /intro\/intro\.mp4/.test(r.url()) && r.failure()?.errorText === 'net::ERR_ABORTED';
    page.on('requestfailed', (r) => { if (!ignore(r.url()) && !releasedVideo(r)) errors.push(`${label} requestfailed: ${r.url()} ${r.failure()?.errorText}`); });
    page.on('response', (r) => { if (r.status() >= 400 && !ignore(r.url())) errors.push(`${label} http ${r.status()}: ${r.url()}`); });
    page.on('request', (r) => { if (/intro\/intro\.mp4/.test(r.url())) videoRequests.add(label); });
    return page;
  }

  async function save(page, name) {
    await sleep(250);
    const file = resolve(outDir, `final-${name}.png`);
    await page.screenshot({ path: file, type: 'png' });
    await sharp(file).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${file}.tmp`);
    renameSync(`${file}.tmp`, file);
    shots.push(`final-${name}.png`);
    log('saved', `final-${name}.png`);
    await audit(page, name);
  }

  // 見えているボタン・リンク・入力欄で、幅か高さが 44px 未満のもの
  async function audit(page, screenName) {
    const small = await page.evaluate(() => {
      const out = [];
      for (const e of document.querySelectorAll('button, a[href], input, textarea, select, [role=button]')) {
        const r = e.getBoundingClientRect();
        const st = getComputedStyle(e);
        if (!r.width || !r.height || st.visibility === 'hidden' || st.display === 'none' || st.pointerEvents === 'none') continue;
        if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
        if (r.width < 44 || r.height < 44) out.push(`${e.tagName.toLowerCase()}.${[...e.classList].join('.')} "${(e.textContent || e.placeholder || '').trim().slice(0, 12)}" ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      return out;
    });
    for (const s of small) if (!smallTargets.has(s)) smallTargets.set(s, screenName);
  }

  // 文字で探して、その場所を本物のマウスでクリックする
  async function click(page, selector, text, timeout = 30000) {
    const handle = await page.waitForFunction((sel, t) => [...document.querySelectorAll(sel)]
      .find((e) => (!t || e.textContent.includes(t)) && e.getBoundingClientRect().width > 0), { timeout, polling: 50 }, selector, text ?? null);
    const box = await handle.asElement().boundingBox();
    await handle.dispose();
    if (!box) return false; // 押す前に画面が変わった（戦闘が終わったなど）
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(350);
    return true;
  }
  const tapAt = async (page, x, y) => { await page.mouse.click(x, y); await sleep(120); };

  // オープニング動画（はじめての訪問）：タップしてはじめる → 再生（右上にスキップ）→ スキップ → 本物のスタート画面。
  // autoplay（遊び方から）ならタップの画面はとばす
  async function passIntro(page, { autoplay = false } = {}) {
    if (!autoplay) {
      await (await page.waitForSelector('.op-tap', { visible: true, timeout: 30000 })).dispose(); // 手もとに要素を持ちつづけない（メモリの数えに入る）
      if (await page.$('.fs-start')) errors.push('intro: start art shown under the tap screen');
      if (await page.$eval('.op-skip', (e) => !e.hidden)) errors.push('intro: skip shown before the tap');
      await audit(page, 'intro-tap');
      await tapAt(page, 195, 700);
    }
    const played = await page.waitForFunction(() => (document.querySelector('.op-video')?.currentTime ?? 0) > 1, { timeout: 20000, polling: 50 }).then(() => true, () => false);
    if (!played) errors.push('intro: the video did not play');
    const sk = await page.evaluate(() => {
      const b = document.querySelector('.op-skip');
      const r = b?.getBoundingClientRect();
      return b && !b.hidden ? { x: r.x, y: r.y, w: r.width, h: r.height, right: innerWidth - r.right } : null;
    });
    if (!sk) errors.push('intro: no skip button while playing');
    else if (sk.y > 80 || sk.right > 40) errors.push(`intro: skip is not top-right ${JSON.stringify(sk)}`);
    await audit(page, 'intro-playing');
    await click(page, '.op-skip');
    await page.waitForFunction(() => !document.querySelector('.op-screen') && !!document.querySelector('.fs-start'), { timeout: 10000, polling: 50 })
      .then((h) => h.dispose(), () => errors.push('intro: skip did not lead to the start screen'));
    const seen = await page.evaluate(() => { try { return localStorage.getItem('oni-intro-seen'); } catch { return null; } });
    if (seen !== '1') errors.push(`intro: seen flag not stored (${seen})`);
    if (await page.$('video')) errors.push('intro: video element left behind');
  }

  // スタートの絵：巻物の当たりが画面の中にあり、まん中を押すと巻物のボタン。巻物の外を押しても何も起きない。巻物を押すとメニューへ
  async function passStart(page, shot = null) {
    await (await page.waitForSelector('.fs-start-scroll', { timeout: 30000 })).dispose();
    const st = await page.evaluate(() => {
      const r = document.querySelector('.fs-start-scroll').getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { r: { x: r.x, y: r.y, w: r.width, h: r.height }, hit: hit?.classList.contains('fs-start-scroll') };
    });
    if (!(st.r.x >= 0 && st.r.y >= 0 && st.r.x + st.r.w <= VIEW.width && st.r.y + st.r.h <= VIEW.height)) errors.push(`start: scroll outside the screen ${JSON.stringify(st.r)}`);
    if (!st.hit) errors.push('start: the middle of the scroll is not the scroll button');
    if (shot) await save(page, shot);
    await tapAt(page, 195, 420); // 絵のまん中（鬼のあたり）：何も起きない
    await sleep(400);
    // 要素は手もとに持たない（持つと離れた画面のキャンバスが残り、メモリの数えに入る。passStart は1ページで2回通る）
    const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel);
    if (!(await has('.fs-start')) || (await has('.tt-screen'))) errors.push('start: tapping the art outside the scroll left the start screen');
    await click(page, '.fs-start-scroll');
    await (await page.waitForSelector('.tt-screen', { timeout: 10000 })).dispose();
    if (await has('.fs-start')) errors.push('start: still showing after the scroll was tapped');
  }

  async function rafRate(page, ms = 5000) {
    return page.evaluate((ms) => new Promise((done) => {
      let n = 0;
      const t0 = performance.now();
      const f = (t) => { n++; if (t - t0 < ms) requestAnimationFrame(f); else done(Math.round((10 * n * 1000) / (t - t0)) / 10); };
      requestAnimationFrame(f);
    }), ms);
  }
  const tick = (page) => page.evaluate(() => window.__battle?.battle.tick ?? -1);
  const waitTick = (page, t, timeout = 120000) => page.waitForFunction((t) => (window.__battle?.battle.tick ?? -1) >= t || !!window.__battle?.battle.result, { timeout, polling: 50 }, t);

  // 戦闘を最後まで：×2、ときどき前へタップ、計略は敵の多いあたりへ、必殺技は光ったら。shotPrefix があれば撮る
  async function playBattle(page, { shotPrefix = null, measure = null, keepSpeed = false } = {}) {
    await page.waitForFunction(() => window.__battle && !document.querySelector('.bt-loading'), { timeout: 60000, polling: 50 });
    // 撮る戦闘は、操作と撮影が間に合うように開発用のつまみで 1/5 の速さにする（swiftshader は遅い）
    if (shotPrefix) await page.evaluate(() => { window.__battle.timeScale = 0.2; });
    if (shotPrefix) battleStartMem = await page.evaluate(() => ({ ...window.__battle.renderer.info.memory }));
    if (shotPrefix) await save(page, `${shotPrefix}-start`);
    else if (!keepSpeed && !(await page.evaluate(() => !!window.__battle?.battle.result))) await click(page, '.bt-speed'); // 撮る戦闘は ×1、ほかは ×2（keepSpeed ならそのまま）
    await tapAt(page, 195, 380); // 前へ
    if (measure) fps[measure] = await rafRate(page);
    let usedScheme = false, usedUlt = false, usedRally = false, usedSkill = false, lastTap = Date.now();
    const deadline = Date.now() + 300000;
    while (Date.now() < deadline) {
      const st = await page.evaluate(() => {
        const b = window.__battle?.battle;
        if (!b) return { gone: true };
        return {
          tick: b.tick, result: !!b.result,
          scheme: !!document.querySelector('.bt-scheme:not(.disabled)'),
          ult: !!document.querySelector('.bt-ult.ready'),
          rally: !!document.querySelector('.bt-rally.ready'),
          skill: !!document.querySelector('.bt-skill.ready'),
        };
      });
      if (process.env.E2E_DEBUG) log('battle', JSON.stringify(st));
      if (st.gone || st.result) break;
      if (shotPrefix && st.tick >= 150 && !shots.includes(`final-${shotPrefix}-mid.png`)) await save(page, `${shotPrefix}-mid`);
      if (!usedScheme && st.scheme && st.tick >= 10) {
        // 計略（仕掛けた場所で発動。場所のタップはいらない）、続けて光っていれば必殺技（必殺技のあとは計略の鬼が使えなくなることがあるので、この順）
        usedScheme = true;
        await click(page, '.bt-scheme:not(.disabled)', null, 3000).catch(() => false);
        const t0 = await tick(page);
        let ultShotAt = null;
        if (!usedUlt && (await page.$eval('.bt-ult', (b) => b.classList.contains('ready')))) {
          usedUlt = true;
          // 押す前に鬼が倒れて光らなくなったら、あきらめる
          if (await click(page, '.bt-ult.ready', null, 3000).catch(() => false)) ultShotAt = (await tick(page)) + 2;
        }
        if (process.env.E2E_DEBUG) log('after ultimate+scheme', t0, ultShotAt);
        if (shotPrefix && ultShotAt !== null) {
          // 見つけたその場で、文字がはっきり見えるところ（0.5秒）に止める（撮るのに時間がかかるため）。撮ったらまた動かす
          await page.waitForFunction(() => {
            const big = [...document.querySelectorAll('.battle-screen div')].find((d) => d.textContent.endsWith('！') && d.getAnimations().length);
            if (!big) return false;
            // 止めるのはその文字の動きだけ（ページじゅうの動きを止めて動かしなおすと、終わった戦闘の画面がメモリに残る）
            window.__shotAnims = big.getAnimations({ subtree: true });
            for (const an of window.__shotAnims) { an.currentTime = Math.min(500, an.effect?.getTiming().duration ?? 500); an.pause(); }
            return true;
          }, { timeout: 30000, polling: 20 });
          await save(page, `${shotPrefix}-ultimate`);
          await page.evaluate(() => { for (const a of window.__shotAnims ?? []) a.play(); window.__shotAnims = null; });
        }
        if (shotPrefix) { await waitTick(page, t0 + 62); await save(page, `${shotPrefix}-scheme`); }
        if (shotPrefix) await page.evaluate(() => { if (window.__battle) window.__battle.timeScale = 1; });
      } else if (!usedRally && st.rally && st.tick >= 60) {
        // 号令：全軍、砦へ！（受け付けられると号令中のボタンが光る）
        usedRally = true;
        if (await click(page, '.bt-rally-btn[data-stance="siege"]', null, 3000).catch(() => false)) {
          // 待つのに使った要素の手がかり（handle）は捨てる（残すと、戦闘の画面ごとメモリに残ってしまう）
          const on = await page.waitForSelector('.bt-rally-btn.active', { timeout: 10000 }).then((h) => { h?.dispose(); return true; }, () => false);
          if (!on && !(await page.evaluate(() => !!window.__battle?.battle.result))) errors.push('battle: rally was not accepted');
          if (shotPrefix) await save(page, `${shotPrefix}-rally`);
        }
      } else if (!usedSkill && st.skill && st.tick >= 80) {
        // 陣形技：カードを開いて、使えるものを1つ
        usedSkill = true;
        if (await click(page, '.bt-skill.ready', null, 3000).catch(() => false)) {
          if (shotPrefix) await save(page, `${shotPrefix}-skills`);
          await click(page, '.bt-skill-card.ready', null, 3000).catch(() => false);
        }
      } else if (!usedUlt && st.ult && st.tick >= 36) {
        usedUlt = true;
        await click(page, '.bt-ult.ready', null, 3000).catch(() => false);
        if (shotPrefix) { await waitTick(page, (await tick(page)) + 16); await save(page, `${shotPrefix}-ultimate`); }
      } else if (Date.now() - lastTap > 4000) {
        await tapAt(page, 195, TAP_YS[tapN++ % TAP_YS.length]);
        lastTap = Date.now();
      }
      await sleep(300);
    }
    // 終わった瞬間の 3D のメモリ（この戦闘の renderer）
    const mem = await page.evaluate(() => {
      const r = window.__battle?.renderer;
      const b = window.__battle?.battle;
      return r ? { ...r.info.memory, programs: r.info.programs?.length ?? 0, winner: b.result?.winner, reason: b.result?.reason, ticks: b.result?.ticks } : null;
    });
    await page.waitForSelector('.rs-screen', { timeout: 30000 });
    await sleep(400);
    return mem;
  }

  // 残っているキャンバスの数とヒープ。ヒープのスナップショットを撮って数える
  // （スナップショットは完全な GC のあとなので、ゴミになったキャンバスは数えない。queryObjects は回収前のゴミも数えてしまう）
  async function heapMB(page) {
    await sleep(500);
    const cdp = await page.createCDPSession();
    await cdp.send('HeapProfiler.enable');
    // 回収前のゴミを数えないよう、先に GC を強制する（2回）
    await cdp.send('HeapProfiler.collectGarbage');
    await cdp.send('HeapProfiler.collectGarbage');
    const chunks = [];
    cdp.on('HeapProfiler.addHeapSnapshotChunk', (e) => chunks.push(e.chunk));
    await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
    const snap = JSON.parse(chunks.join(''));
    const meta = snap.snapshot.meta;
    const nf = meta.node_fields.length, typeI = meta.node_fields.indexOf('type'), nameI = meta.node_fields.indexOf('name');
    const nativeType = meta.node_types[0].indexOf('native');
    let canvases = 0;
    for (let i = 0; i < snap.nodes.length; i += nf) {
      if (snap.nodes[i + typeI] === nativeType && /^(Detached )?<canvas[ >]/.test(snap.strings[snap.nodes[i + nameI]])) canvases++;
    }
    await cdp.send('Performance.enable');
    const { metrics } = await cdp.send('Performance.getMetrics');
    await cdp.detach();
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    return { canvases, heapMB: Math.round((m.JSHeapUsedSize / 1048576) * 10) / 10, nodes: m.Nodes, listeners: m.JSEventListeners };
  }

  // ---------- 1) ひとりで遊ぶ：ステージ1を3回 ----------
  let page = await newPage('stage');
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 30000 });
  await passIntro(page); // はじめての訪問：オープニング動画
  await passStart(page, 'start');
  await page.waitForFunction(() => window.__title?.renderer, { timeout: 30000, polling: 100 });
  await sleep(500);
  fps.title = await rafRate(page, 3000);
  const firstTitleMem = await page.evaluate(() => ({ ...window.__title.renderer.info.memory }));
  await save(page, 'title');
  await click(page, '.menu-btn', '遊び方');
  await save(page, 'howto-1');
  // スワイプでめくる
  await page.mouse.move(320, 400); await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(320 - k * 25, 402);
  await page.mouse.up(); await sleep(400);
  const counter = await page.$eval('.ht-count', (e) => e.textContent);
  if (counter !== '2 / 16') errors.push(`howto swipe: counter ${counter}`);
  // 5 動きの優先・6 計略の場所・9 号令・11 陣形技・12 吹っ飛ばし技・13 地形・14 城攻め
  for (let i = 3; i <= 16; i++) { await click(page, '.ht-next'); if ([5, 6, 9, 11, 12, 13, 14].includes(i)) await save(page, `howto-${i}`); }
  // 最後のページの「オープニングを見る」：タップの画面なしで流れる → スキップ → スタートの絵 → メニュー
  await click(page, '.ht-replay', 'オープニングを見る');
  await passIntro(page, { autoplay: true });
  await passStart(page);
  await click(page, '.menu-btn', 'ひとりで遊ぶ');
  await save(page, 'stages');
  await click(page, '.ss-card[data-stage="s1"]');
  await page.waitForSelector('.strategy-screen');
  await sleep(400);
  // 軍師：slot 9 のヒーラー
  await click(page, '.st-piece[data-slot="9"]');
  await click(page, '.st-act', '軍師にする');
  await click(page, '.st-sheet-close');
  // 遠距離2体を近接に（近接5体で必殺技バーサーカー）
  for (const slot of [6, 7]) {
    await click(page, `.st-piece[data-slot="${slot}"]`);
    await click(page, '.st-role-btn.role-melee');
    await click(page, '.st-sheet-close');
  }
  // 動きの優先：先頭の近接を砦優先、弓の1体を砦守り
  await click(page, '.st-piece[data-slot="0"]');
  await click(page, '.st-stance-btn', '砦攻め');
  await click(page, '.st-sheet-close');
  await click(page, '.st-piece[data-slot="7"]');
  await click(page, '.st-stance-btn', '砦守り');
  await click(page, '.st-sheet-close');
  // 落石：近接2体を割り振る → そろうと地図が開く → 戦場のまん中より少し敵寄りをタップ → 決定
  await click(page, '.st-scheme[data-scheme="rakuseki"]');
  await click(page, '.st-piece[data-slot="1"]');
  await click(page, '.st-piece[data-slot="2"]');
  const mapHandle = await page.waitForSelector('.st-place.open .st-place-map', { timeout: 5000 }).catch(() => { errors.push('strategy: placement map did not open'); return null; });
  const mm = await mapHandle?.boundingBox();
  await mapHandle?.dispose();
  if (mm) await tapAt(page, mm.x + mm.width / 2, mm.y + mm.height * 0.4);
  await save(page, 'strategy-place');
  await click(page, '.st-place-done');
  await save(page, 'strategy');
  await click(page, '.st-assign-done');
  const placed = await page.evaluate(() => document.querySelectorAll('.st-minimap .mm-scheme').length);
  if (placed !== 1) errors.push(`strategy: ${placed} scheme icons on the small map`);
  const goDisabled = await page.$eval('.st-go', (b) => b.disabled);
  if (goDisabled) errors.push('strategy: 出陣 disabled after setup');
  await click(page, '.st-go');
  memory.push({ battle: 1, ...(await playBattle(page, { shotPrefix: 'battle' })) });
  Object.assign(memory[0], await heapMB(page));
  await save(page, 'result');
  for (const n of [2, 3]) {
    // 2回目は 1倍の解像度でもコマ数を測る
    if (n === 2) await page.setViewport({ ...VIEW, deviceScaleFactor: 1 });
    await click(page, '.rs-buttons .menu-btn', 'もう一度');
    memory.push({ battle: n, ...(await playBattle(page, { measure: n === 2 ? 'battle-dpr1' : 'battle' })) });
    if (n === 2) await page.setViewport(VIEW);
    Object.assign(memory[n - 1], await heapMB(page));
  }
  // 捨てた戦闘のキャンバスが残っていない／ヒープが増え続けない
  for (const m of memory) if (m.canvases > 1) errors.push(`memory: battle ${m.battle} left ${m.canvases} canvases`);
  if (memory[2].heapMB - memory[0].heapMB > 2) errors.push(`memory: heap grew ${memory[0].heapMB} → ${memory[2].heapMB} MB`);
  await click(page, '.menu-btn', 'ステージ選択');
  await save(page, 'stages-after');

  // 戻ってきても鬼が描けるか：ステージ選択 → タイトル（3Dの絵）→ ステージ1 → 戦闘
  // （使い回しのモデルは前の renderer から外してあるので、新しい renderer がもう一度送れていることを確かめる）
  await click(page, '.ss-back');
  await page.waitForFunction(() => window.__title?.renderer.info.render.calls > 0, { timeout: 30000, polling: 100 });
  if (await page.$('.fs-start')) errors.push('return: went back to the start art instead of the menu');
  const titleMem = await page.evaluate(() => ({ ...window.__title.renderer.info.memory }));
  if (!(titleMem.geometries >= firstTitleMem.geometries && titleMem.textures >= firstTitleMem.textures && titleMem.geometries > 0)) {
    errors.push(`return: title 3D memory ${JSON.stringify(titleMem)} vs first ${JSON.stringify(firstTitleMem)}`);
  }
  await save(page, 'title-return');
  await click(page, '.menu-btn', 'ひとりで遊ぶ');
  await page.$eval('.ss-card[data-stage="s1"]', (e) => e.scrollIntoView({ block: 'center' }));
  await click(page, '.ss-card[data-stage="s1"]');
  await page.waitForSelector('.strategy-screen');
  await click(page, '.st-go');
  await page.waitForFunction(() => window.__battle && !document.querySelector('.bt-loading') && window.__battle.renderer.info.render.calls > 0, { timeout: 60000, polling: 100 });
  const returnMem = await page.evaluate(() => ({ ...window.__battle.renderer.info.memory }));
  if (returnMem.geometries < battleStartMem.geometries || returnMem.textures < battleStartMem.textures) {
    errors.push(`return: battle 3D memory ${JSON.stringify(returnMem)} < first battle start ${JSON.stringify(battleStartMem)}`);
  }
  await save(page, 'battle-return');
  memory.push({ battle: 'return', ...(await playBattle(page)) });
  Object.assign(memory[3], await heapMB(page));
  if (memory[3].canvases > 1) errors.push(`memory: return battle left ${memory[3].canvases} canvases`);
  await page.close();

  // ---------- 2) 作戦リンク：作る → 試し合戦 → コード ----------
  page = await newPage('sender');
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 30000 });
  // 2回目の訪問：オープニングは出ず、動画も読まない
  if (await page.$('.op-screen')) errors.push('seen visit: intro shown again');
  if (!(await page.$('.fs-start'))) errors.push('seen visit: start screen not shown directly');
  if (videoRequests.has('sender')) errors.push('seen visit: intro video was requested');
  await passStart(page);
  await click(page, '.menu-btn', '果たし状で対戦');
  await save(page, 'code-sheet');
  await click(page, '.menu-btn', '果たし状を書く');
  await page.$eval('.mk-name-input', (e) => { e.value = ''; });
  await page.type('.mk-name-input', 'ながしの猫');
  await save(page, 'make');
  await click(page, '.mk-map', '森');
  await page.waitForSelector('.strategy-screen');
  await click(page, '.st-go');
  await playBattle(page);
  await save(page, 'result-sender');
  const code = await page.$$eval('.cp-field', (fs) => fs[fs.length - 1].value);
  const link = await page.$$eval('.cp-field', (fs) => fs[0].value);
  if (!/^[A-Za-z0-9]+$/.test(code)) errors.push(`sender: bad code ${code.slice(0, 30)}`);
  if (!link.includes(`#c-${code}`)) errors.push('sender: link does not contain the code');
  await page.close();

  // ---------- 3) 受け手：リンクを開く → 青で作戦 → 戦闘 → 結果 ----------
  page = await newPage('receiver');
  await page.goto(`${url}#c-${code}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 30000 });
  await save(page, 'challenge-intro');
  if (await page.$('.fs-start')) errors.push('receiver: start art shown instead of the challenge');
  // 「果たし状が届きました」→ 開く → 手紙 →「受けて立つ」
  const arrived = await page.$eval('.hj-headline', (e) => e.textContent).catch(() => null);
  if (arrived !== '果たし状が届きました') errors.push(`receiver: headline ${arrived}`);
  await click(page, '.menu-btn', '開く');
  await page.waitForSelector('.hj-letter');
  const letterText = await page.$eval('.hj-letter', (e) => e.textContent);
  if (!letterText.includes('ながしの猫') || !letterText.includes('「森」')) errors.push(`receiver: letter text ${letterText.slice(0, 60)}`);
  await save(page, 'challenge-letter');
  await click(page, '.menu-btn', '受けて立つ');
  await page.waitForSelector('.strategy-screen.team-blue, .strategy-screen');
  await save(page, 'strategy-blue');
  await click(page, '.st-go');
  await page.waitForFunction(() => window.__battle && !document.querySelector('.bt-loading'), { timeout: 60000 });
  // 受け手の戦闘は ×3 で（×1 → ×2 → ×3）。ボタンの字と、刻みが ×1（20刻み/秒）より速く進むことを見る
  await click(page, '.bt-speed');
  await click(page, '.bt-speed');
  const speedLabel = await page.$eval('.bt-speed', (e) => e.textContent);
  if (speedLabel !== '×3') errors.push(`receiver: speed button shows ${speedLabel}, want ×3`);
  await tapAt(page, 195, 380);
  fps['battle-blue'] = await rafRate(page);
  {
    const t0 = await tick(page), w0 = Date.now();
    await new Promise((r) => setTimeout(r, 2000));
    const rate = ((await tick(page)) - t0) / ((Date.now() - w0) / 1000);
    console.log('receiver ×3: ticks/s', Math.round(rate * 10) / 10);
    const done = await page.evaluate(() => !!window.__battle?.battle.result);
    // 1フレーム最大8刻み：とても遅い環境（8 × fps が ×1 の速さに届かない）では比べない
    if (!done && fps['battle-blue'] * 8 > 40 && rate < 26) errors.push(`receiver: ×3 runs ${rate.toFixed(1)} ticks/s (×1 is 20)`);
  }
  await waitTick(page, 280);
  await save(page, 'battle-blue');
  await playBattle(page, { keepSpeed: true });
  await save(page, 'result-challenge');
  await page.close();

  // ---------- 4) 壊れたリンク ----------
  page = await newPage('broken');
  const broken = `${code.slice(0, 10)}${code[10] === 'Z' ? 'Y' : 'Z'}${code.slice(11)}`;
  await page.goto(`${url}#c-${broken}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 30000 });
  const notice = await page.$eval('.tt-notice', (e) => e.textContent).catch(() => null);
  if (notice !== '果たし状のリンクが壊れています') errors.push(`broken link: notice ${notice}`);
  // お知らせがあるときはスタートの絵をとばして、お知らせつきのメニューへ
  if (await page.$('.fs-start')) errors.push('broken link: start art shown instead of the menu with the notice');
  // お知らせがロゴの文字と重ならない
  const overlap = await page.evaluate(() => {
    const a = document.querySelector('.tt-notice')?.getBoundingClientRect();
    const b = document.querySelector('.tt-logo-img')?.getBoundingClientRect();
    return a && b ? a.bottom > b.top && a.top < b.bottom : null;
  });
  if (overlap) errors.push('broken link: notice overlaps logo');
  await save(page, 'broken');
  await page.close();

  // ---------- 5) 古い版（計画5まで）のリンク ----------
  page = await newPage('old');
  await page.goto(`${url}#c-${V1_CODE}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 30000 });
  const oldNotice = await page.$eval('.tt-notice', (e) => e.textContent).catch(() => null);
  if (oldNotice !== '古い作戦コードです') errors.push(`old link: notice ${oldNotice}`);
  if (await page.$('.fs-start')) errors.push('old link: start art shown instead of the menu with the notice');
  await page.close();

  // ---------- 6) はじめての端末で果たし状のリンク：オープニングは出さず、動画も読まない ----------
  {
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport(VIEW);
    let asked = false;
    p.on('request', (r) => { if (/intro\/intro\.mp4/.test(r.url())) asked = true; });
    p.on('pageerror', (e) => errors.push(`fresh-challenge pageerror: ${e.message}`));
    await p.goto(`${url}#c-${code}`, { waitUntil: 'load' });
    await p.waitForFunction('window.__ready === true', { timeout: 30000 });
    if (await p.$('.op-screen')) errors.push('fresh challenge link: intro shown');
    if (!(await p.$('.ch-screen'))) errors.push('fresh challenge link: challenge screen not shown');
    await sleep(500);
    if (asked) errors.push('fresh challenge link: intro video was requested');
    await ctx.close();
  }

  console.log('\n===== final e2e =====');
  console.log('screens:', shots.join(', '));
  console.log('fps (requestAnimationFrame/s, swiftshader):', JSON.stringify(fps));
  console.log('3D memory at start — first title:', JSON.stringify(firstTitleMem), 'first battle:', JSON.stringify(battleStartMem));
  console.log('memory after each battle:');
  for (const m of memory) console.log('  ', JSON.stringify(m));
  console.log('small tap targets (<44px):', smallTargets.size ? '' : 'none');
  for (const [s, where] of smallTargets) console.log('  ', where, s);
  console.log('errors:', errors.length ? '' : 'none');
  for (const e of errors) console.log('  ', e);
  return errors.length === 0;
}

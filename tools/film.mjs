// 画面を動画用に撮る道具：ページの時計（requestAnimationFrame・setTimeout・performance.now・Date.now・CSS アニメ）を
// 止めて、こちらから 1コマずつ進める。遅い環境（SwiftShader で 2fps）でも、30fps のなめらかな動きが撮れる。
// 使い方（puppeteer のページで）：
//   await installFilmClock(page);            // page.goto の前に
//   ... page.goto, 準備ができるまで待つ（ふつうの時計のまま）
//   await takeOver(page);                    // ここから時計はこちらが進める
//   await advance(page, 1000 / 30);          // 1コマ進める（タイマー・rAF・CSS アニメ）
//   const jpg = await frameJpeg(page, clip); // JPEG で撮る
// 時計を止めたあとは waitForFunction（rAF やタイマーで待つ）を使わず、advanceUntil で進めながら待つ。

function filmClock() {
  const realRAF = window.requestAnimationFrame.bind(window);
  const realST = window.setTimeout.bind(window), realCT = window.clearTimeout.bind(window);
  const realSI = window.setInterval.bind(window), realCI = window.clearInterval.bind(window);
  const realPerf = performance.now.bind(performance), realDate = Date.now.bind(Date);
  let virtual = false, vnow = 0, dateBase = 0;
  const rafs = new Map();
  let rafId = 1;
  const timers = new Map();
  let timerId = 1e7;
  // 撮るときに WebGL の絵が消えないように
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs = {}) {
    if (type === 'webgl2' || type === 'webgl') attrs = { ...attrs, preserveDrawingBuffer: true };
    return getContext.call(this, type, attrs);
  };
  window.requestAnimationFrame = (cb) => {
    const id = rafId++;
    rafs.set(id, cb);
    if (!virtual) realRAF((t) => { if (!virtual && rafs.has(id)) { rafs.delete(id); cb(t); } });
    return id;
  };
  window.cancelAnimationFrame = (id) => { rafs.delete(id); };
  const addTimer = (fn, ms, args, every) => {
    const id = timerId++;
    timers.set(id, { at: vnow + Math.max(0, Number(ms) || 0), fn, args, every: every ? Math.max(1, Number(ms) || 0) : 0, order: id });
    return id;
  };
  window.setTimeout = (fn, ms, ...args) => (virtual ? addTimer(fn, ms, args, false) : realST(fn, ms, ...args));
  window.setInterval = (fn, ms, ...args) => (virtual ? addTimer(fn, ms, args, true) : realSI(fn, ms, ...args));
  window.clearTimeout = (id) => { if (timers.has(id)) timers.delete(id); else realCT(id); };
  window.clearInterval = (id) => { if (timers.has(id)) timers.delete(id); else realCI(id); };
  performance.now = () => (virtual ? vnow : realPerf());
  Date.now = () => (virtual ? dateBase + vnow : realDate());
  const starts = new WeakMap();
  const done = new WeakSet();
  // 止めたアニメは自分では終わらない（onfinish・animationend が来ない）ので、終わりに着いたら finish() で終わらせる
  function syncAnimations() {
    for (const a of document.getAnimations()) {
      if (done.has(a)) continue;
      let s = starts.get(a);
      if (s === undefined) { s = vnow - (a.currentTime ?? 0); starts.set(a, s); }
      const t = (vnow - s) * (a.playbackRate || 1);
      const end = a.effect?.getComputedTiming?.().endTime;
      if (Number.isFinite(end) && t >= end) {
        done.add(a);
        try { a.finish(); } catch { a.currentTime = end; }
        continue;
      }
      if (a.playState !== 'paused') a.pause();
      a.currentTime = t;
    }
  }
  function runTimers(until) {
    for (;;) {
      let next = null;
      for (const [id, t] of timers) if (t.at <= until && (!next || t.at < next[1].at || (t.at === next[1].at && t.order < next[1].order))) next = [id, t];
      if (!next) return;
      const [id, t] = next;
      vnow = Math.max(vnow, t.at);
      if (t.every) { t.at += t.every; t.order = timerId++; } else timers.delete(id);
      try { typeof t.fn === 'function' ? t.fn(...t.args) : (0, eval)(t.fn); } catch (e) { console.error(e); }
    }
  }
  window.__film = {
    takeOver() { if (virtual) return; vnow = realPerf(); dateBase = realDate() - vnow; virtual = true; syncAnimations(); },
    now: () => vnow,
    // ms だけ進める。step ごとに rAF を1回まわす（step を省けば ms で1回）
    advance(ms, step = ms) {
      const end = vnow + ms;
      while (vnow < end - 1e-6) {
        const to = Math.min(end, vnow + step);
        runTimers(to);
        vnow = to;
        const cbs = [...rafs.entries()];
        rafs.clear();
        for (const [, cb] of cbs) { try { cb(vnow); } catch (e) { console.error(e); } }
      }
      syncAnimations();
      return vnow;
    },
  };
}

export async function installFilmClock(page) {
  await page.evaluateOnNewDocument(filmClock);
}
export const takeOver = (page) => page.evaluate(() => window.__film.takeOver());
export const advance = (page, ms, step) => page.evaluate((a, b) => window.__film.advance(a, b), ms, step ?? ms);
// cond（ページの中の式）が真になるまで step ずつ進める。進めた ms を返す
export async function advanceUntil(page, cond, { step = 1000 / 30, max = 20000 } = {}) {
  let spent = 0;
  while (spent < max) {
    if (await page.evaluate(cond)) return spent;
    await advance(page, step);
    spent += step;
  }
  throw new Error(`advanceUntil: timed out (${cond})`);
}
export const frameJpeg = (page, clip, quality = 92) => page.screenshot({ type: 'jpeg', quality, ...(clip ? { clip } : {}) });

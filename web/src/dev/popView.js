// 開発用：ポップな字の確認。index.html?view=pop
//  すべての計略・ボーナス・必殺技・陣形の名前を、ポップな字で並べる。
//  字ごとに「その字が Mochiy Pop One にあるか」を調べる（なければ代わりの字で描かれて、幅が代わりの字の種類で変わる）
import { CARD_CATALOG } from '../game/discovery.js';
import { loadPopFont } from '../ui/popFont.js';

async function missingGlyphs(text) {
  const c = document.createElement('canvas').getContext('2d');
  const w = (ch, fam) => { c.font = `40px ${fam}`; return c.measureText(ch).width; };
  const miss = [];
  for (const ch of new Set([...text])) {
    // 字が無ければ、代わりの字（serif と monospace）で描かれて幅がちがう。あれば同じ
    if (w(ch, '"Mochiy Pop One", serif') !== w(ch, '"Mochiy Pop One", monospace')) miss.push(ch);
  }
  return miss;
}

export async function mount(query) {
  loadPopFont();
  const app = document.getElementById('app');
  app.style.cssText = 'overflow:auto;background:#fdf7ef;color:#3a3550';
  const kinds = { scheme: '計略', generalBonus: '将ボーナス', formationBonus: '陣形ボーナス', ultimate: '必殺技', formation: '陣形' };
  const box = document.createElement('div');
  box.style.cssText = 'padding:14px;display:flex;flex-direction:column;gap:10px';
  const status = document.createElement('div');
  status.style.cssText = 'font:700 14px system-ui,sans-serif';
  box.appendChild(status);
  for (const [kind, label] of Object.entries(kinds)) {
    const h = document.createElement('div');
    h.textContent = label;
    h.style.cssText = 'font:800 13px system-ui,sans-serif;color:#8a7cc0;margin-top:4px';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px 14px';
    for (const c of CARD_CATALOG.filter((x) => x.kind === kind)) {
      const s = document.createElement('span');
      s.textContent = c.name;
      s.style.cssText = 'font-family:var(--pop-font);font-weight:400;font-size:24px;color:#ffe14a;-webkit-text-stroke:7px #e8455a;paint-order:stroke fill;text-shadow:0 3px 0 #a82a3a;white-space:nowrap';
      row.appendChild(s);
    }
    box.append(h, row);
  }
  app.appendChild(box);
  try { await document.fonts.load('40px "Mochiy Pop One"', [...new Set(CARD_CATALOG.map((c) => c.name).join(''))].join('')); } catch { /* 読めなければ代わりの字 */ }
  await document.fonts.ready;
  const text = CARD_CATALOG.map((c) => c.name).join('') + '新発見！鬼合戦必殺技';
  const miss = await missingGlyphs(text);
  const loaded = [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Mochiy Pop One' && f.status === 'loaded');
  status.textContent = `${loaded ? 'Mochiy Pop One 読みこみ済み' : '※ポップな字が読めていません（代わりの字）'}／名前 ${CARD_CATALOG.length} 個／字 ${new Set([...text]).size} 種／足りない字：${miss.length ? miss.join('') : 'なし'}`;
  console.log('pop-glyphs', JSON.stringify({ loaded, missing: miss }));
  window.__popMissing = miss;
  window.__ready = true;
}

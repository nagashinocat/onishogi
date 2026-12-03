// 開発用：鬼を大きく見せる小窓（ui/oniStage.js）の確認。
//  index.html?view=oniStage&key=red-melee&looks=pole-red-oni,top-flower,hair-pink&name=ごん太&tag=tag-gold&potion=poison
//  looks はカンマ区切りの景品 id（置き場所は景品から決まる）。cycle=1 … 全部の景品を2秒ごとに順に出す。
//  w=360&h=520 … 小窓の大きさ。nogl=1 … 3D なしの駒を確かめる。paint=1 … 法被を戦場と同じ塗りで（殻とくらべる）
import { mountOniStage } from '../ui/oniStage.js';
import { PRIZES, prizeOf } from '../game/wardrobe.js';

function parseLooks(text) {
  const looks = {};
  for (const id of (text || '').split(',').filter(Boolean)) {
    const p = prizeOf(id);
    if (p) looks[p.slot] = id;
  }
  return looks;
}

export function mount(root, query) {
  if (query.get('nogl')) {
    // WebGL の生成を失敗させる（駒への切りかえを確かめる）
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/.test(type) ? null : orig.call(this, type, ...a); };
  }
  root.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#fdf1e0';
  const box = document.createElement('div');
  box.style.cssText = `width:${query.get('w') || 360}px;height:${query.get('h') || 520}px`;
  root.appendChild(box);
  const key = query.get('key') || 'red-melee';
  const looks = parseLooks(query.get('looks'));
  const stage = mountOniStage(box, { key, looks, name: query.get('name') ?? '', tagStyle: query.get('tag') || null, potion: query.get('potion') || null, paintHappi: !!query.get('paint') });
  globalThis.__stage = stage;
  if (query.get('cycle')) {
    let i = 0;
    const list = PRIZES.filter((p) => p.slot !== 'tag');
    const next = () => {
      const p = list[i++ % list.length];
      stage.set({ looks: { ...looks, [p.slot]: p.id }, name: p.name });
    };
    next();
    setInterval(next, 2000);
  }
  // 画面に出て数フレーム描けたら撮影してよい
  setTimeout(() => { window.__ready = true; }, query.get('nogl') ? 300 : 2500);
}

// 開発用：場面だけを出す。index.html?view=scene&map=<id>&team=<red|blue>
import { createScene } from '../render/scene.js';

export function mount(root, query) {
  const mapId = query.get('map') || 'heigen';
  const viewTeam = query.get('team') === 'blue' ? 'blue' : 'red';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  root.appendChild(canvas);
  const sc = createScene(canvas, { mapId, viewTeam });
  const draw = (t) => { sc.render(t / 1000); requestAnimationFrame(draw); };
  requestAnimationFrame(draw);
  addEventListener('resize', sc.resize);
  sc.resize();
  sc.render(0);
  window.__scene = sc;
  window.__ready = true;
}

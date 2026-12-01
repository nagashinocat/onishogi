// 開発用：着せかえ（render/dressup.js）の確認。index.html?view=dress&set=<a|b|plain>&yaw=0.35&back=1&t=0.6
//  8体（赤・青 × 4役職）を並べ、1体ごとにちがう景品を着せて名札をつける（set=b は別の組み合わせ、plain はなし）
//  back=1 … うしろから（戦場の自軍の見え方）。t … 提灯の揺れの時刻。only=red-melee … 1体だけ大きく
//  looks=hachi-hinomaru,happi-blue … 8体みな同じ景品を着せる（カンマ区切りの景品 id、名札なし）。
//  rest=1 … 構えをつけない。zoom=3&cy=0.9 … 1体だけのとき、カメラを寄せる倍率と見る高さ（はちまきの日の丸の位置を見るときなど）
import * as THREE from 'three';
import { loadOniModels, riggedTemplate, instantiate } from '../render/units.js';
import { applyPose, computePose } from '../render/rig.js';
import { applyDress, createDressCache, createNameTag } from '../render/dressup.js';
import { prizeOf } from '../game/wardrobe.js';

const ALL = ['red-melee', 'red-balance', 'red-ranged', 'red-healer', 'blue-melee', 'blue-balance', 'blue-ranged', 'blue-healer'];
const SETS = {
  a: [
    [{ hachimaki: 'hachi-hinomaru', happi: 'happi-blue', weapon: 'weapon-plum', hip: 'hip-oni', tag: null }, 'ごん太'],
    [{ hachimaki: 'hachi-red', mask: 'mask-fox', pole: 'pole-red-oni', tag: 'tag-urushi' }, 'おにまる'],
    [{ hair: 'hair-pink', horn: 'horn-sakura', happi: 'happi-purple', hip: 'hip-sakura', tag: 'tag-sakura' }, 'もも'],
    [{ hair: 'hair-silver', mask: 'mask-hyottoko', horn: 'horn-kouhaku', pole: 'pole-white-sakura', tag: 'tag-gold' }, 'くすりん'],
    [{ hachimaki: 'hachi-purple', happi: 'happi-red', weapon: 'weapon-gold', pole: 'pole-pink-sakura' }, 'あお吉'],
    [{ hair: 'hair-green', mask: 'mask-gold-fox', top: 'top-ribbon', tag: 'tag-urushi' }, 'たて坊'],
    [{ hair: 'hair-purple', horn: 'horn-bell', happi: 'happi-gold', pole: 'pole-gold-oni', tag: 'tag-sakura' }, 'ひゅん'],
    [{ hair: 'hair-gold', top: 'top-kasa', mask: 'mask-hyottoko', hip: 'hip-oni', tag: 'tag-gold' }, 'ぷく'],
  ],
  b: [
    [{ top: 'top-flower', hair: 'hair-purple' }, 'はな'],
    [{ top: 'top-kasa', weapon: 'weapon-gold' }, 'かさ'],
    [{ top: 'top-gold-flower', weapon: 'weapon-plum' }, 'きん'],
    [{ top: 'top-ribbon', hair: 'hair-pink', weapon: 'weapon-gold' }, 'りぼん'],
    [{ top: 'top-gold-flower', hair: 'hair-gold' }, 'こがね'],
    [{ top: 'top-flower', pole: 'pole-gold-oni', weapon: 'weapon-gold' }, 'ちょうちん'],
    [{ top: 'top-kasa', weapon: 'weapon-plum', hip: 'hip-sakura' }, 'たび'],
    [{ top: 'top-ribbon', pole: 'pole-red-oni', weapon: 'weapon-gold' }, 'ぽんぽこ'],
  ],
};

export async function mount(root, query) {
  const models = await loadOniModels();
  const only = query.get('only');
  const ORDER = only ? [only] : ALL;
  const same = query.get('looks');
  const sameLooks = {};
  for (const id of (same || '').split(',').filter(Boolean)) { const p = prizeOf(id); if (p) sameLooks[p.slot] = id; }
  const set0 = same ? ALL.map(() => [sameLooks, '']) : SETS[query.get('set') || 'a'] ?? null;
  const set = set0 && only ? [set0[Math.max(0, ALL.indexOf(only))]] : set0;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  root.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf6efe0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8e4d0, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(2, 5, 6);
  scene.add(sun);
  const portrait = innerHeight > innerWidth;
  const cols = only ? 1 : portrait ? 2 : 4, rows = Math.ceil(ORDER.length / cols);
  const colW = 2.05, rowH = 3.25;
  const aspect = innerWidth / innerHeight;
  const zoom = only ? Number(query.get('zoom') ?? 1) : 1;
  const cy = Number(query.get('cy') ?? 0.2);
  const halfH = (only ? 1.7 : Math.max(rows * rowH / 2, cols * colW / 2 / aspect) + 0.6) / zoom;
  const cam = new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 0.1, 50);
  cam.position.set(0, cy + (query.has('cy') ? 0 : 2.4), 12); cam.lookAt(0, cy, 0); // cy を指すときは真横から
  const back = !!query.get('back');
  const yaw = Number(query.get('yaw') ?? 0.35) + (back ? Math.PI : 0);
  const t = Number(query.get('t') ?? 0.6);
  const cache = createDressCache();
  const handles = [];
  ORDER.forEach((key, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const tpl = riggedTemplate(models, key);
    const inst = instantiate(tpl);
    inst.object.position.set((c - (cols - 1) / 2) * colW, (rows - 1) / 2 * rowH - r * rowH - 0.3, 0);
    inst.object.rotation.y = yaw;
    scene.add(inst.object);
    if (key.endsWith('healer')) inst.mesh.material = tpl.potionMaterials[i < 4 ? 'poison' : 'bomb'];
    if (!query.get('rest')) applyPose(inst, computePose({ t: 0.9 }), tpl.cfg.side); // rest=1 … 骨を動かさない（モデルの座標で測るとき）
    if (!set) return;
    const [looks, name] = set[i];
    const h = applyDress(inst, tpl, looks, { cache });
    handles.push(h);
    if (same) return;
    const tag = createNameTag(name, looks.tag ?? null);
    tag.sprite.scale.multiplyScalar(0.8);
    tag.sprite.position.set(inst.object.position.x, inst.object.position.y + (h.top ?? 0.95) + 0.3, 0);
    scene.add(tag.sprite);
  });
  for (const h of handles) h.update(t);
  renderer.render(scene, cam);
  window.__ready = true;
}

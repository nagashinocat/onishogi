// 開発用：図鑑をすぐ開く。index.html?view=zukan&tab=scheme&detail=scheme:kakei&found=scheme:kishuu,generalBonus:kyuso&fresh=1&owned=all|id,…
import { showScreen } from '../router.js';
import { discover, forgetDiscovered } from '../game/discovery.js';
import { loadWardrobe, saveWardrobe, PRIZES } from '../game/wardrobe.js';

export function mount(query) {
  if (query.get('fresh')) forgetDiscovered();
  for (const k of (query.get('found') || '').split(',').filter(Boolean)) {
    const [kind, ...id] = k.split(':');
    discover(kind, id.join(':'));
  }
  // &owned=all|id,id… で持っている景品を決める（&tab=dress&prize=id でその景品の3D表示）
  if (query.get('owned')) {
    const st = loadWardrobe();
    st.owned = query.get('owned') === 'all' ? PRIZES.map((p) => p.id) : query.get('owned').split(',').filter((id) => PRIZES.some((p) => p.id === id));
    saveWardrobe(st);
  }
  showScreen('zukan', { tab: query.get('tab'), prize: query.get('prize'), detail: query.get('detail'), onReady: () => { window.__ready = true; } });
}

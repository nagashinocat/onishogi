// 開発用：図鑑をすぐ開く。index.html?view=zukan&tab=scheme&detail=scheme:kakei&found=scheme:kishuu,generalBonus:kyuso&fresh=1
import { showScreen } from '../router.js';
import { discover, forgetDiscovered } from '../game/discovery.js';

export function mount(query) {
  if (query.get('fresh')) forgetDiscovered();
  for (const k of (query.get('found') || '').split(',').filter(Boolean)) {
    const [kind, ...id] = k.split(':');
    discover(kind, id.join(':'));
  }
  showScreen('zukan', { tab: query.get('tab'), detail: query.get('detail'), onReady: () => { window.__ready = true; } });
}

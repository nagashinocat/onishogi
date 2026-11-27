// 開発用：作戦画面をすぐ開く。index.html?view=strategy&map=tanimichi&team=red|blue&bad=1
//  bad … エラーのある軍（毒の薬師2体・ヒーラーの将）で開く
import { showScreen } from '../router.js';
import { newArmy, setPotion, setRole } from '../game/strategyModel.js';

export function mount(query) {
  const myTeam = query.get('team') === 'blue' ? 'blue' : 'red';
  let army;
  if (query.get('bad')) {
    army = newArmy();
    army = setPotion(army, 8, 'poison');
    army = setPotion(army, 9, 'poison');
    army = setRole(army, army.general, 'healer');
  }
  showScreen('strategy', {
    mapId: query.get('map') || 'tanimichi',
    myTeam,
    army,
    onReady: (api) => { window.__strategy = api; window.__ready = true; },
  });
}

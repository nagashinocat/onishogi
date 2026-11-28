// 開発用：作戦画面をすぐ開く。index.html?view=strategy&map=tanimichi&team=red|blue&bad=1
//  bad … エラーのある軍（毒の薬師2体・ヒーラーの将）で開く
import { showScreen } from '../router.js';
import { forgetDiscovered, discover } from '../game/discovery.js';
import { newArmy, setPotion, setRole } from '../game/strategyModel.js';
import { STAGES } from '../game/stages.js';

//  fresh … 見つけた記録を消してから。found=scheme:kishuu,… … 見つけたことにする
export function mount(query) {
  if (query.get('fresh')) forgetDiscovered();
  for (const k of (query.get('found') || '').split(',').filter(Boolean)) {
    const [kind, ...id] = k.split(':');
    discover(kind, id.join(':'));
  }
  const myTeam = query.get('team') === 'blue' ? 'blue' : 'red';
  let army;
  if (query.get('bad')) {
    army = newArmy();
    army = setPotion(army, 8, 'poison');
    army = setPotion(army, 9, 'poison');
    army = setRole(army, army.general, 'healer');
  }
  const stage = query.get('stage') ? STAGES[Number(query.get('stage')) - 1] : null; // &stage=6 … ステージの作戦画面
  if (stage) {
    showScreen('strategy', { mapId: stage.mapId, stage, myTeam: 'red', opponent: stage.enemy, cpuScript: stage.script, onReady: (api) => { window.__strategy = api; window.__ready = true; } });
    return;
  }
  showScreen('strategy', {
    mapId: query.get('map') || 'tanimichi',
    myTeam,
    army,
    onReady: (api) => { window.__strategy = api; window.__ready = true; },
  });
}

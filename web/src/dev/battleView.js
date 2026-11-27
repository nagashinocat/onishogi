// 開発用：戦闘画面をデモの軍ですぐ開く。index.html?view=battle&team=red|blue&map=heigen&tick=N&pause=1&auto=1
//  tick  … その刻みまで一気に進めてから表示する
//  pause … 一時停止した状態で開く（撮影用）
//  auto  … 自分の側にも決まった指示（移動・計略・必殺技）を出す
//  bad   … 相手の軍をこわして、始められなかったときの画面を出す
//  fresh … 見つけた記録を消してから（「新発見！」の確認用）
// ステージ（Task 7）ができたら &stage=... もここで受ける。
import { showScreen } from '../router.js';
import { forgetDiscovered } from '../game/discovery.js';
import { presetFormation } from '../../../src/sim/formations.js';

const potionsFor = (slots, strategist, kinds = {}) => slots.map((r, i) => (r === 'healer' && i !== strategist ? kinds[i] ?? 'heal' : null));

// 自分の軍：近接5体で必殺技（バーサーカー）、落石と鬨の声
const MELEE_SLOTS = ['melee', 'melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'healer', 'healer'];
export const DEMO_MINE = {
  slots: MELEE_SLOTS, formation: presetFormation('gyorin'), general: 5, strategist: 9,
  schemes: [{ id: 'rakuseki', slots: [0, 1] }, { id: 'toki', slots: [6, 8] }],
  potions: potionsFor(MELEE_SLOTS, 9),
};
// 相手の軍：遠距離が多く、火計を使う
const RANGED_SLOTS = ['ranged', 'ranged', 'ranged', 'ranged', 'balance', 'balance', 'melee', 'melee', 'healer', 'healer'];
export const DEMO_ENEMY = {
  slots: RANGED_SLOTS, formation: presetFormation('kakuyoku'), general: 4, strategist: 9,
  schemes: [{ id: 'kakei', slots: [0, 1, 2] }],
  potions: potionsFor(RANGED_SLOTS, 9, { 8: 'poison' }),
};

// 赤から見た台本（相手が青なら鏡写しにする）
const ENEMY_SCRIPT_RED = [
  { tick: 20, kind: 'move', x: 10, y: 21 },
  { tick: 140, kind: 'scheme', scheme: 0, x: 10, y: 22 },
];
const MY_SCRIPT_RED = [
  { tick: 10, kind: 'move', x: 9, y: 22 },
  { tick: 40, kind: 'scheme', scheme: 0, x: 10, y: 24 },
  { tick: 120, kind: 'scheme', scheme: 1, x: 10, y: 12 },
  { tick: 60, kind: 'ultimate', role: 'melee' },
];
const mirror = (os) => os.map((o) => (o.kind === 'ultimate' ? { ...o } : { ...o, x: 20 - o.x, y: 40 - o.y }));

export function mount(query) {
  if (query.get('fresh')) forgetDiscovered();
  const myTeam = query.get('team') === 'blue' ? 'blue' : 'red';
  const enemy = myTeam === 'red' ? 'blue' : 'red';
  const setup = { seed: Number(query.get('seed') || 5), mapId: query.get('map') || 'heigen', [myTeam]: DEMO_MINE, [enemy]: DEMO_ENEMY };
  if (query.get('bad')) setup[enemy] = null; // 失敗したときの画面の確認用
  showScreen('battle', {
    setup,
    myTeam,
    cpuScript: enemy === 'red' ? ENEMY_SCRIPT_RED : mirror(ENEMY_SCRIPT_RED),
    autoOrders: query.get('auto') ? (myTeam === 'red' ? MY_SCRIPT_RED : mirror(MY_SCRIPT_RED)) : undefined,
    fastForward: Number(query.get('tick') || 0),
    paused: !!query.get('pause'),
    onReady: ({ loop, scene }) => { window.__loop = loop; window.__scene = scene; window.__ready = true; },
  });
}

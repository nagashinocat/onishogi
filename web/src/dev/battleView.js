// 開発用：戦闘画面をデモの軍ですぐ開く。index.html?view=battle&team=red|blue&map=heigen&tick=N&pause=1&auto=1
//  tick  … その刻みまで一気に進めてから表示する
//  pause … 一時停止した状態で開く（撮影用）
//  auto  … 自分の側にも決まった指示（移動・計略・必殺技）を出す
//  skills=1 … 陣形技のカードを開いた状態にする（撮影用）
//  bad   … 相手の軍をこわして、始められなかったときの画面を出す
//  fresh … 見つけた記録を消してから（「新発見！」の確認用）
//  found … 見つけたことにするカード（kind:id をカンマ区切り）
//  army=rich … 自分の軍を、陣形ボーナスがたくさん成立する並びにする（開戦エフェクトの確認用）
//  stage=N … ステージ N の敵軍と台本で（自分は最初の軍）。team=blue なら同じ軍を点対称にして青から見る
//  dress=all … 自軍の10体みんなに着せかえと名前（端末の保存は使わない・書かない。撮影とフレームの重さの比べ用）
//  dress=none … 着せかえも名前もなし（くらべる元）。&tags=0 で名札だけ消す。省けば端末に保存した着せかえ
import { showScreen } from '../router.js';
import { forgetDiscovered, discover } from '../game/discovery.js';
import { presetFormation } from '../../../src/sim/formations.js';
import { STAGES } from '../game/stages.js';
import { newArmy } from '../game/strategyModel.js';
import { initialWardrobe } from '../game/wardrobe.js';

// 10体みんな、ちがう着せかえ（戦場で見える髪・提灯ざお・頭の飾り・名札と、近くで見る物も）
const DEMO_NAMES = ['ごん太', 'おにまる', 'もも', 'くすりん', 'あお吉', 'たて坊', 'ひゅん', 'ぷく', 'つの丸', 'しまじろう'];
const HAIRS = ['hair-pink', null, 'hair-silver', 'hair-green', null, 'hair-purple', 'hair-gold', null, 'hair-pink', 'hair-silver'];
const POLES = ['pole-red-oni', 'pole-white-sakura', 'pole-pink-sakura', 'pole-gold-oni'];
const TOPS = [null, 'top-flower', null, 'top-ribbon', 'top-kasa', null, 'top-gold-flower', 'top-flower', null, 'top-ribbon'];
const TAGS = [null, 'tag-urushi', 'tag-sakura', 'tag-gold'];
const EXTRA = [
  { happi: 'happi-blue', hachimaki: 'hachi-hinomaru' }, { mask: 'mask-fox', hip: 'hip-oni' }, { horn: 'horn-kouhaku', happi: 'happi-purple' },
  { mask: 'mask-hyottoko', weapon: 'weapon-gold' }, { hachimaki: 'hachi-red', weapon: 'weapon-plum' }, { horn: 'horn-bell' },
  { happi: 'happi-red', horn: 'horn-sakura' }, { mask: 'mask-gold-fox' }, { hachimaki: 'hachi-purple', hip: 'hip-sakura' }, { happi: 'happi-gold' },
];
function demoWardrobe(query) {
  const st = initialWardrobe();
  if (query.get('dress') === 'none') return st;
  st.names = DEMO_NAMES.slice();
  st.looks = DEMO_NAMES.map((_, i) => {
    const l = { pole: POLES[i % POLES.length], ...EXTRA[i] };
    if (HAIRS[i]) l.hair = HAIRS[i];
    if (TOPS[i]) l.top = TOPS[i];
    if (TAGS[i % 4]) l.tag = TAGS[i % 4];
    return l;
  });
  st.tagsOn = query.get('tags') !== '0';
  return st;
}

const potionsFor = (slots, strategist, kinds = {}) => slots.map((r, i) => (r === 'healer' && i !== strategist ? kinds[i] ?? 'heal' : null));

// 自分の軍：近接5体で必殺技（バーサーカー）、落石と鬨の声
const MELEE_SLOTS = ['melee', 'melee', 'melee', 'melee', 'melee', 'balance', 'balance', 'ranged', 'healer', 'healer'];
export const DEMO_MINE = {
  slots: MELEE_SLOTS, formation: presetFormation('gyorin'), general: 5, strategist: 9,
  schemes: [{ id: 'rakuseki', slots: [0, 1], at: { dx: 0, dy: 24 } }, { id: 'toki', slots: [6, 8], at: { dx: 0, dy: 12 } }],
  potions: potionsFor(MELEE_SLOTS, 9),
};
// 相手の軍：遠距離が多く、火計を使う
const RANGED_SLOTS = ['ranged', 'ranged', 'ranged', 'ranged', 'balance', 'balance', 'melee', 'melee', 'healer', 'healer'];
export const DEMO_ENEMY = {
  slots: RANGED_SLOTS, formation: presetFormation('kakuyoku'), general: 4, strategist: 9,
  schemes: [{ id: 'kakei', slots: [0, 1, 2], at: { dx: 0, dy: 22 } }],
  potions: potionsFor(RANGED_SLOTS, 9, { 8: 'poison' }),
};

// 盾無双・ツーマンセル×3・弓衆・鉄壁が成立し、将に人の輪がつく
const RICH_SLOTS = ['balance', 'balance', 'balance', 'melee', 'melee', 'ranged', 'ranged', 'ranged', 'healer', 'healer'];
export const DEMO_RICH = {
  slots: RICH_SLOTS,
  formation: { name: '自由', offsets: [
    { dx: -1.5, dy: 2 }, { dx: 0, dy: 2 }, { dx: 1.5, dy: 2 }, { dx: -3, dy: 1 }, { dx: -1.6, dy: 0.6 },
    { dx: -1.5, dy: -2 }, { dx: 0, dy: -2 }, { dx: 1.5, dy: -2 }, { dx: 0, dy: 0.8 }, { dx: 3, dy: 0 },
  ] },
  general: 4, strategist: 9, schemes: [], potions: potionsFor(RICH_SLOTS, 9),
};

// 赤から見た台本（相手が青なら鏡写しにする）
export const ENEMY_SCRIPT_RED = [
  { tick: 20, kind: 'move', x: 10, y: 21 },
  { tick: 140, kind: 'scheme', scheme: 0 },
];
export const MY_SCRIPT_RED = [
  { tick: 10, kind: 'move', x: 9, y: 22 },
  { tick: 40, kind: 'scheme', scheme: 0 },
  { tick: 120, kind: 'scheme', scheme: 1 },
  { tick: 60, kind: 'ultimate', role: 'melee' },
];
// 計略は仕掛けた場所で発動するので、鏡写しにするのは移動だけ
export const mirror = (os) => os.map((o) => (o.kind === 'move' ? { ...o, x: 20 - o.x, y: 40 - o.y } : { ...o }));

export function mount(query) {
  if (query.get('fresh')) forgetDiscovered();
  for (const k of (query.get('found') || '').split(',').filter(Boolean)) {
    const i = k.indexOf(':');
    discover(k.slice(0, i), k.slice(i + 1));
  }
  const myTeam = query.get('team') === 'blue' ? 'blue' : 'red';
  const wardrobe = query.get('dress') ? demoWardrobe(query) : undefined;
  const enemy = myTeam === 'red' ? 'blue' : 'red';
  const stage = query.get('stage') ? STAGES[Number(query.get('stage')) - 1] : null;
  if (stage) {
    // 台本は青の座標。自分が青なら、敵（ステージの軍）は赤にいるので移動だけ点対称にする
    const script = enemy === 'blue' ? stage.script : mirror(stage.script);
    showScreen('battle', {
      setup: { seed: Number(query.get('seed') || 1), mapId: stage.mapId, [myTeam]: newArmy(), [enemy]: stage.enemy },
      myTeam,
      cpuScript: script,
      autoOrders: query.get('auto') ? [{ tick: 0, kind: 'move', ...(myTeam === 'red' ? { x: 10, y: 38 } : { x: 10, y: 2 }) }] : undefined,
      fastForward: Number(query.get('tick') || 0),
      paused: !!query.get('pause'),
      wardrobe,
      onReady: ({ loop, scene }) => { window.__loop = loop; window.__scene = scene; window.__ready = true; },
    });
    return;
  }
  const setup = { seed: Number(query.get('seed') || 5), mapId: query.get('map') || 'heigen', [myTeam]: query.get('army') === 'rich' ? DEMO_RICH : DEMO_MINE, [enemy]: DEMO_ENEMY };
  // &ftype=kenjou … 自軍（rich の自分で並べた陣形）に陣形の型をつける（開戦の演出の確認用）
  if (query.get('ftype')) setup[myTeam] = { ...setup[myTeam], formationType: query.get('ftype') };
  if (query.get('bad')) setup[enemy] = null; // 失敗したときの画面の確認用
  showScreen('battle', {
    setup,
    myTeam,
    cpuScript: enemy === 'red' ? ENEMY_SCRIPT_RED : mirror(ENEMY_SCRIPT_RED),
    autoOrders: query.get('auto') ? (myTeam === 'red' ? MY_SCRIPT_RED : mirror(MY_SCRIPT_RED)) : undefined,
    fastForward: Number(query.get('tick') || 0),
    paused: !!query.get('pause'),
    wardrobe,
    onReady: ({ loop, scene }) => { window.__loop = loop; window.__scene = scene; window.__ready = true; },
  });
}

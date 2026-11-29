// 6つのステージ：敵の軍（青）と、敵の指示の台本。移動の座標は青のシミュレーションの座標
// （青の砦は (10, 38)、青の陣は y≈32 から始まり、y が小さいほうへ攻めてくる）。
// 台本の行：{ tick, kind: 'move', x, y } / { tick, kind: 'scheme', scheme: 計略の番号 }（場所は軍の schemes[i].at）
//          / { tick, kind: 'ultimate', role } / { tick, kind: 'rally', stance } / { tick, kind: 'formationSkill', skill }
// 陣形の dx・dy は青から見た向き（前が +dy）。シミュレーションが赤の点対称に写す。
// 計略の場所（at）と動きの優先（stances）も青から見た向き。相手（プレイヤー）には戦闘中に見せない。
import { presetFormation } from '../../../src/sim/formations.js';
import { deepFreeze } from '../../../src/sim/constants.js';

// slots と potions の短い書き方：{ melee: [..], ... } ではなく役職の配列。ヒーラーの薬は heal、ただし potions で上書き、軍師は null
// stances は { slot: 優先 } の短い書き方（書かない鬼は 'auto'）
function army({ slots, formation, general, strategist = null, schemes = [], potions = {}, stances = {}, formationType = null }) {
  return {
    slots,
    formation: presetFormation(formation),
    general,
    strategist,
    schemes,
    potions: slots.map((r, i) => (r === 'healer' && i !== strategist ? potions[i] ?? 'heal' : null)),
    stances: slots.map((_, i) => stances[i] ?? 'auto'),
    // 陣形の型（18章）：データで決める（自分で並べた陣形の軍だけ）。いまのステージはどれも決まった陣形なので型なし
    formationType,
  };
}

// 仕掛ける場所：青のシミュレーションの座標 (x, y) を、自軍（青）から見た at にする（青は (10−dx, 40−dy) に置かれる）
const at = (x, y) => ({ dx: 10 - x, dy: 40 - y });

const M = 'melee';
const B = 'balance';
const R = 'ranged';
const H = 'healer';

export const STAGES = deepFreeze([
  {
    id: 's1',
    name: 'はじめての合戦',
    mapId: 'heigen',
    story: '見わたすかぎりの平原。小手しらべに、となり村の鬼たちが攻めてきた。まずは正面からぶつかってみよう。',
    enemyTeam: 'blue',
    // 素直な鶴翼。計略は使わず、全員が敵兵優先で正面からぶつかってくる（将は弓の1体で、まわりも手薄）
    // （計画8 Task 3：吹っ飛ばし技が入ると、魚鱗・将がバランスのままでは 56% でステージ2〜4より難しかった）
    enemy: army({
      slots: [M, M, M, B, B, R, R, R, H, H],
      formation: 'kakuyoku',
      general: 6,
      stances: Object.fromEntries([...Array(10).keys()].map((i) => [i, 'attack'])),
    }),
    script: [
      { tick: 0, kind: 'move', x: 10, y: 27 },
      { tick: 1400, kind: 'move', x: 8, y: 24 },
      { tick: 2000, kind: 'move', x: 12, y: 20 },
      { tick: 2400, kind: 'move', x: 10, y: 2 },
    ],
  },
  {
    id: 's2',
    name: '一本道の攻防',
    mapId: 'tanimichi',
    story: '岩壁にはさまれた一本道。盾の鬼たちが谷の出口に逆茂木を立て、通さぬ構えだ。',
    enemyTeam: 'blue',
    // 盾（バランス）が5体。逆茂木の3体は谷の出口（青の側）で待ち、すぐに柵を立てる。将は近接（slot 6）で、柵の前で構える
    // （計画6・7の調整：将が後ろにいるとステージ1と同じくらいやさしかった。そのあと将を逆茂木の1体（slot 7）にしたが、
    // 持ち場へ向かう鬼も隠れるようにしたら将が見つからず、ステージ3より難しくなった（52%）ので近接にした）。
    // 先頭の盾と近接（将）は将のそば（味方守り）、ほかは自動。
    // 計画8 Task 3：吹っ飛ばし技で柵の前の押しあいが崩れ、鶴翼では 97% とやさしすぎたので魚鱗（90%）
    enemy: army({
      slots: [B, B, R, R, B, B, M, B, H, H],
      formation: 'gyorin',
      general: 6,
      strategist: 9,
      schemes: [{ id: 'sakamogi', slots: [4, 5, 7], at: at(10, 25.5) }],
      stances: { 0: 'guardAlly', 6: 'guardAlly' },
    }),
    script: [
      { tick: 0, kind: 'move', x: 10, y: 30 },
      // 谷の出口（青の側）を柵でふさぐ
      { tick: 120, kind: 'scheme', scheme: 0 },
      { tick: 400, kind: 'move', x: 9, y: 30.5 },
      { tick: 1000, kind: 'move', x: 11, y: 30 },
      // 長く持ちこたえたら、全軍で打って出る
      { tick: 1500, kind: 'move', x: 10, y: 2 },
      { tick: 1500, kind: 'rally', stance: 'attack' },
    ],
  },
  {
    id: 's3',
    name: '見下ろす弓',
    mapId: 'takadai',
    story: '戦場の両側に高台がある。敵は弓の鬼を集め、自分の側の高台に陣どった。高いところからの矢は遠くまで届く。',
    enemyTeam: 'blue',
    // 弓（遠距離）が4体。後ろの列に並べ、高台の上から撃つ。弓は将のそばを離れず（味方守り）、1体は砦の守り。
    // 落石の近接2体は高台のふもとで待ちかまえ、寄ってきた相手に岩を落とす
    enemy: army({
      slots: [M, M, B, B, B, R, R, R, R, H],
      formation: 'gyorin',
      // 将は前のバランス（計画8 Task 3：slot 3 のままだとステージ4と同じ 65% だった）
      general: 2,
      strategist: 9,
      schemes: [{ id: 'rakuseki', slots: [0, 1], at: at(15, 20) }],
      stances: { 5: 'guardAlly', 6: 'guardAlly', 7: 'guardAlly', 8: 'guardFort' },
    }),
    script: [
      // 陣の中心を青の側の高台（x 12〜18、y 23〜27）の上へ。後ろの列の弓は高台の奥の縁に並ぶ
      { tick: 0, kind: 'move', x: 15, y: 26 },
      // 高台のふもとに寄ってきた相手へ落石（詠唱 3 秒）
      { tick: 300, kind: 'scheme', scheme: 0 },
      { tick: 500, kind: 'move', x: 13, y: 25 },
      { tick: 1000, kind: 'move', x: 10, y: 2 },
    ],
  },
  {
    id: 's4',
    name: '森にひそむもの',
    mapId: 'mori',
    story: '深い森が戦場をおおう。木々のあいだに何かがひそんでいる……。森の中では、近づくまで敵の姿が見えない。',
    enemyTeam: 'blue',
    // 伏兵の近接2体は森の中ほど（青の側）にひそみ、火計の弓3体は森の奥（赤の側）で、入ってきた相手を待つ。
    // 近接の2体（slot 6・8）は将と並んで戦う
    enemy: army({
      slots: [M, M, R, R, B, B, M, R, M, H],
      formation: 'gyorin',
      general: 5,
      strategist: 9,
      schemes: [
        { id: 'fukuhei', slots: [0, 1], at: at(10, 21) },
        { id: 'kakei', slots: [2, 3, 7], at: at(10, 18) },
      ],
      stances: { 4: 'guardAlly' },
    }),
    script: [
      { tick: 0, kind: 'move', x: 10, y: 25 },
      // 森の中ほどに伏兵をひそませる
      { tick: 30, kind: 'scheme', scheme: 0 },
      // 森に入ってきた相手を焼く（森では火が大きく広がる。詠唱 3 秒）
      { tick: 150, kind: 'scheme', scheme: 1 },
      { tick: 600, kind: 'move', x: 10, y: 2 },
    ],
  },
  {
    id: 's5',
    name: '水の陣',
    mapId: 'kawa',
    story: '大きな川をはさんでのにらみ合い。深い川は橋か浅瀬でしか渡れず、浅瀬では足が遅くなる。敵の軍師は水の流れを知りつくしているという。',
    enemyTeam: 'blue',
    // 近接5体（将を除く）でバーサーカー。薬師3体で毒煙。
    // 水攻めの近接3体は川の向こう岸（青の側）で、毒煙の薬師は手前の岸で待ちかまえる
    enemy: army({
      slots: [M, M, M, M, B, M, H, H, H, H],
      // 偃月（計画6・7の調整：魚鱗だと城攻めより難しかった）
      formation: 'engetsu',
      general: 4,
      strategist: 9,
      potions: { 8: 'poison' },
      schemes: [
        { id: 'mizuzeme', slots: [0, 1, 2], at: at(10, 23) },
        { id: 'dokuen', slots: [6, 7, 8], at: at(10, 17.5) },
      ],
      stances: { 3: 'guardAlly', 5: 'guardAlly' },
    }),
    script: [
      { tick: 0, kind: 'move', x: 10, y: 26 },
      // 手前の岸に毒煙
      { tick: 160, kind: 'scheme', scheme: 1 },
      // 川を渡ってくる相手を押し流す（詠唱が長いので早めに）
      { tick: 200, kind: 'scheme', scheme: 0 },
      // 近接がそろっているうちに必殺技
      { tick: 240, kind: 'ultimate', role: 'melee' },
      { tick: 600, kind: 'move', x: 10, y: 2 },
      { tick: 600, kind: 'rally', stance: 'attack' },
    ],
  },
  {
    id: 's6',
    name: '城攻め',
    mapId: 'shiro',
    story: '夜の城下。敵は城壁と堀に守られた城にこもった。門を破らなければ砦には届かない。門の前に群がると、上から何かが降ってくるらしい。城を守る側なら、砦守りだけでは門の外の弓は止まらない。剣（敵兵優先）で打って出よう。',
    enemyTeam: 'blue',
    // 籠城：全軍が砦の守り（城壁の内側から出ない）。鶴翼に広がって、門から入ってくる相手を三方から囲む。
    // 落石の近接2体と火計の弓3体は門のすぐ内側に控え、門に群がる相手へ落とす（火と岩は門の前の橋も焼き、落とすこともある）。
    // 門の前に群がった相手を、近接5体の必殺技で押し返す（落石は門のすぐ内側、火計はその奥。計画6・7の調整で少し動かした）
    enemy: army({
      slots: [M, M, M, M, M, R, R, R, B, H],
      formation: 'kakuyoku',
      general: 8,
      strategist: 9,
      schemes: [
        { id: 'rakuseki', slots: [0, 1], at: at(10, 28) },
        { id: 'kakei', slots: [5, 6, 7], at: at(10, 29.5) },
      ],
      stances: Object.fromEntries([...Array(9).keys()].map((i) => [i, 'guardFort'])),
    }),
    script: [
      { tick: 0, kind: 'move', x: 10, y: 30 },
      // 門に群がったところへ落石、続けて火計（どちらも詠唱 3 秒）
      { tick: 150, kind: 'scheme', scheme: 0 },
      { tick: 190, kind: 'scheme', scheme: 1 },
      // 門の前の押しあいが続いたところで、近接の必殺技（計画6・7の調整：門が長くもつようになったので 230 → 300）
      { tick: 300, kind: 'ultimate', role: 'melee' },
      // 持ちこたえたら、打って出る
      { tick: 1800, kind: 'move', x: 10, y: 2 },
      { tick: 1800, kind: 'rally', stance: 'attack' },
    ],
  },
]);

// 出てくる条件：前のステージのクリア（書いていないステージは、はじめから遊べる）
export const STAGE_UNLOCK = deepFreeze({ s6: 's5' });
const STAGE_NO = ['一', '二', '三', '四', '五', '六'];
export const stageNumber = (i) => STAGE_NO[i] ?? String(i + 1);

export function isStageUnlocked(stage, clears = []) {
  const need = STAGE_UNLOCK[stage?.id];
  return !need || [...clears].includes(need);
}
// まだ出ていないステージの、出かたの説明（出ているなら ''）
export function stageUnlockText(stage) {
  const need = STAGE_UNLOCK[stage?.id];
  if (!need) return '';
  const i = STAGES.findIndex((s) => s.id === need);
  return `其の${stageNumber(i)}をクリアすると出ます`;
}

export function stageById(id) {
  return STAGES.find((s) => s.id === id) ?? null;
}

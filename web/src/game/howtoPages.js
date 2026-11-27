// 遊び方のページ（文と図の種類）。数字はシミュレーションの決まりから作る。図は screens/howto.js が描く。
import { MOVE_ORDER_COOLDOWN, TICKS_PER_SEC, TIME_LIMIT_TICKS, ULTIMATE_RULES } from '../../../src/sim/constants.js';

const MOVE_SEC = MOVE_ORDER_COOLDOWN / TICKS_PER_SEC;
const LIMIT_MIN = TIME_LIMIT_TICKS / TICKS_PER_SEC / 60;

export const HOWTO_PAGES = Object.freeze([
  {
    part: '作戦', title: '編成', art: 'roles',
    lines: [
      '10体の鬼で軍を作ります。役職は4つ。',
      '近接→バランス→遠距離→近接の順に強い。',
      'ヒーラーは薬を投げて戦います。',
    ],
  },
  {
    part: '作戦', title: '陣形', art: 'formation',
    lines: [
      '鬼を指でドラッグして並べます。',
      '並べかたで陣形ボーナスが光ります。',
    ],
  },
  {
    part: '作戦', title: '将と軍師', art: 'general',
    lines: [
      '将（王冠）が討たれたら負け。',
      'ヒーラーは将にできません。',
      '敵の将は、戦いが終わるまで秘密。',
      '軍師（扇）は戦わずに計略を使います。',
    ],
  },
  {
    part: '作戦', title: '計略と薬', art: 'scheme',
    lines: [
      '計略には軍師と、割り振った鬼が必要。',
      '軍師か鬼が倒れると、その計略は使えない。',
      '薬は回復・毒・火薬。毒と火薬は1体まで。',
      '瓶の色でわかります（毒は緑、火薬は黒）。',
    ],
  },
  {
    part: '作戦', title: '必殺技', art: 'ultimate',
    lines: [
      `将・軍師をのぞいて同じ役職が${ULTIMATE_RULES.minCount}体いると、`,
      'その役職の必殺技を1回だけ使えます。',
      `押す時に${ULTIMATE_RULES.minCount}体とも生き残っている必要あり。`,
    ],
  },
  {
    part: '戦闘', title: 'タップで移動', art: 'tap',
    lines: [
      '戦場をタップすると、全軍がそこへ。',
      `次の移動の指示まで${MOVE_SEC}秒待ちます。`,
    ],
  },
  {
    part: '戦闘', title: '計略と必殺技', art: 'buttons',
    lines: [
      '計略のボタンを押して、場所をタップ。',
      '必殺技は、ボタンが光ったら押せます。',
    ],
  },
  {
    part: '戦闘', title: '勝ち方', art: 'win',
    lines: [
      '敵の将を討つ・砦を落とす・全滅させる、',
      'のどれかで勝ち。',
      `${LIMIT_MIN}分たったら、残りの体力が`,
      '多いほうの勝ちです。',
    ],
  },
]);

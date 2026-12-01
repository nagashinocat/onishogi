// 遊び方のページ（文と図の種類）。数字はシミュレーションの決まりから作る。図は screens/howto.js が描く。
import {
  MOVE_ORDER_COOLDOWN, TICKS_PER_SEC, TIME_LIMIT_TICKS, ULTIMATE_RULES, RALLY_DURATION, RALLY_COOLDOWN, TERRAIN_RULES, AUTO_SKILLS,
  FORMATION_TYPE_RULES,
} from '../../../src/sim/constants.js';
import { PULL_COST } from './fukubiki.js';

const MOVE_SEC = MOVE_ORDER_COOLDOWN / TICKS_PER_SEC;
const RALLY_SEC = RALLY_DURATION / TICKS_PER_SEC;
const RALLY_WAIT_SEC = RALLY_COOLDOWN / TICKS_PER_SEC;
const LIMIT_MIN = TIME_LIMIT_TICKS / TICKS_PER_SEC / 60;
const POWER_SEC = AUTO_SKILLS.powerShot.cooldownTicks / TICKS_PER_SEC;

// BGM・法螺貝の録音の音色（web/public/audio）の出どころ
export const HOWTO_CREDIT = '音色：FluidR3 GM（Frank Wen）CC BY 3.0（creativecommons.org/licenses/by/3.0/）・必要な音だけ切り出して使用';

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
      `自分で並べると、役職や守りを${FORMATION_TYPE_RULES.minCount}体で`,
      '「陣形の型」を1つ選べます。',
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
    part: '作戦', title: '動きの優先', art: 'stance',
    lines: [
      '鬼をタップ：剣＝敵兵、旗＝砦攻め、',
      '盾＝砦守り、ハート＝味方守り。',
      '自動なら、前は攻め・後ろは守り。',
      '軍を分けると、まとまった敵に弱い。',
    ],
  },
  {
    part: '作戦', title: '計略の場所', art: 'place',
    lines: [
      '計略の鬼がそろったら、地図をタップ。',
      'そこが計略を仕掛ける場所です。',
      '担当の鬼は、開戦するとそこで待ちます。',
      '相手には場所は見えません。',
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
    part: '戦闘', title: '号令', art: 'rally',
    lines: [
      '号令のボタンで、全軍の優先を',
      `${RALLY_SEC}秒だけ切り替えます。`,
      `次の号令まで${RALLY_WAIT_SEC}秒待ちます。`,
    ],
  },
  {
    part: '戦闘', title: '計略と必殺技', art: 'buttons',
    lines: [
      '計略のボタンで、仕掛けた場所に発動！',
      '必殺技は、ボタンが光ったら押せます。',
    ],
  },
  {
    part: '戦闘', title: '陣形技', art: 'skill',
    lines: [
      '「陣形技」を押すと、技のカードが並ぶ。',
      '陣形ボーナスごとに1回ずつ使えます。',
      '陣形がくずれると使えません。',
    ],
  },
  {
    part: '戦闘', title: '吹っ飛ばし技', art: 'knock',
    lines: [
      '鬼は、ボタンなしで自動で技を出す。',
      `近接：まわりに敵${AUTO_SKILLS.spin.triggerCount}体で回転斬り「ブンッ！」`,
      'バランス：前の敵を盾押し「ドンッ！」',
      `弓：${POWER_SEC}秒に1回、強射「ドーン！」`,
    ],
  },
  {
    part: '戦闘', title: '地形', art: 'terrain',
    lines: [
      '深い川は橋で渡る。浅瀬は渡れるが遅い。',
      '橋は爆弾・落石・火計で落とせる。',
      '坂の上から下への近接攻撃は強い。',
      `茂みの中は${TERRAIN_RULES.bushSightRange}mより遠くから見えない。`,
    ],
  },
  {
    part: '戦闘', title: '城攻め', art: 'castle',
    lines: [
      '城攻めの砦は城壁の中。入り口は門だけ。',
      '自分の門は通れる。敵の門は叩いて壊す。',
      `門は体力${TERRAIN_RULES.gateHp}。壊れたらだれでも通れる。`,
      '守るなら：門の外の弓には剣で打って出よう。',
    ],
  },
  {
    part: '戦闘', title: '小判と福引', art: 'fukubiki',
    lines: [
      `勝つと小判がもらえる。${PULL_COST}で福引1回！`,
      '景品は見た目だけ（強さは変わらない）',
      '名前と着せかえは自分の画面だけ。',
      '作戦コードには入りません。',
    ],
  },
  {
    part: '戦闘', title: '勝ち方', art: 'win',
    lines: [
      '敵の将を討つ・砦を落とす・全滅で勝ち。',
      `${LIMIT_MIN}分たったら、残りの体力が`,
      '多いほうの勝ちです。',
      HOWTO_CREDIT, // 遊び方のいちばん最後：BGM の録音の音色のクレジット（CC BY 3.0 の表示）
    ],
  },
]);

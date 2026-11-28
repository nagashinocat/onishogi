// 旧い既定の軍（近接3・バランス3・遠距離2・ヒーラー2）。計略の数え方を調べるテストで、組み方を決めておくために使う
import { newArmy as freshArmy, setRole } from '../../web/src/game/strategyModel.js';

const ROLES = ['melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'healer', 'healer'];

export function classicArmy() {
  let a = freshArmy();
  ROLES.forEach((r, i) => { a = setRole(a, i, r); });
  return a;
}

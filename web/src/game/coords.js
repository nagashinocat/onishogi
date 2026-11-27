// 表示の座標（自分の砦が下、x は 0〜20、y は 0〜40）とシミュレーションの座標の変換。
// 青は戦場を180°回して表示するので (20-x, 40-y)。
import { snapPoint } from '../../../src/sim/movement.js';

export const FIELD = Object.freeze({ width: 20, length: 40 });

export function toSim(team, x, y) {
  return team === 'blue' ? { x: FIELD.width - x, y: FIELD.length - y } : { x, y };
}

// 点対称なので逆変換も同じ式
export function fromSim(team, x, y) {
  return toSim(team, x, y);
}

export function snapOrder(x, y) {
  return snapPoint(FIELD, x, y);
}

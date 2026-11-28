// 戦いの速さのボタン：×1 → ×2 → ×3 → ×1
export const SPEEDS = Object.freeze([1, 2, 3]);
export function nextSpeed(speed) {
  const i = SPEEDS.indexOf(speed);
  return SPEEDS[(i + 1) % SPEEDS.length];
}

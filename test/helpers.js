// テスト用の補助：軍に薬を足す（ヒーラー（軍師を除く）の slot は 'heal'、それ以外は null）
export function withPotions(army) {
  return {
    ...army,
    potions: army.slots.map((r, i) => (r === 'healer' && army.strategist !== i ? 'heal' : null)),
  };
}

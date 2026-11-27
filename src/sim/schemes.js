// 計略のデータ表。振る舞いは Task 8 で足す。

export const SCHEMES = {
  kakei: { id: 'kakei', name: '火計', req: { ranged: 3 }, castTicks: 60, radius: 4, durationTicks: 100, dps: 8 },
  rakuseki: { id: 'rakuseki', name: '落石', req: { melee: 2 }, castTicks: 60, radius: 3, damage: 60, slowTicks: 60 },
};

// 敵の指示の台本（{ tick, kind, ... } の配列、敵側のシミュレーションの座標）を、刻みごとに出す CPU。
// 台本は作るときに写しを取るので、あとで元の配列を書き換えても変わらない。

const isOrder = (o) => o !== null && typeof o === 'object' && Number.isInteger(o.tick) && o.tick >= 0;

export function createCpu(script = []) {
  const byTick = new Map();
  for (const o of Array.isArray(script) ? script : []) {
    if (!isOrder(o)) continue;
    const { tick, ...order } = o;
    if (!byTick.has(tick)) byTick.set(tick, []);
    byTick.get(tick).push(Object.freeze(order));
  }
  // 返すのは毎回新しい写し（呼んだ側が書き換えても台本は変わらない）
  return { ordersAt: (tick) => (byTick.get(tick) ?? []).map((o) => ({ ...o })) };
}

// 陣形。Task 4 で残りの名前つき陣形と初期配置を足す。

// 陣形の配置エリア（自陣の前向きを +dy とする）
export const FORMATION_AREA = { maxAbsDx: 7, minDy: -4, maxDy: 4, minGap: 0.8 };

export const FORMATION_PRESETS = {
  // 魚鱗：先頭が前（+dy）に突き出す三角形
  gyorin: {
    id: 'gyorin',
    name: '魚鱗',
    offsets: [
      { dx: 0, dy: 4 },
      { dx: -0.75, dy: 2.5 }, { dx: 0.75, dy: 2.5 },
      { dx: -1.5, dy: 1 }, { dx: 0, dy: 1 }, { dx: 1.5, dy: 1 },
      { dx: -2.25, dy: -0.5 }, { dx: -0.75, dy: -0.5 }, { dx: 0.75, dy: -0.5 }, { dx: 2.25, dy: -0.5 },
    ],
  },
};

export function presetFormation(id) {
  const p = FORMATION_PRESETS[id];
  return { name: p.name, offsets: p.offsets.map((o) => ({ dx: o.dx, dy: o.dy })) };
}

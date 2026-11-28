// 不具合の再現（plan 5 Task 1）：公開版の既定の軍でステージ1を遊び、敵の砦をタップし続ける。
// 直す前は、砦の前（8〜10m）に立つ敵の将とだけ戦い、砦への攻撃は0回のまま将を討って終わっていた。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattleLoop, displayOrder } from '../../web/src/game/battleLoop.js';
import { STAGES } from '../../web/src/game/stages.js';
import { createCpu } from '../../web/src/game/cpu.js';
import { presetFormation } from '../../src/sim/formations.js';
import { FORTS } from '../../src/sim/maps.js';

// 公開版（plan 4）の既定の軍：魚鱗、近接3・バランス3（将は slot 4）・遠距離2・ヒーラー2（回復）
const PUBLISHED_DEFAULT = Object.freeze({
  slots: ['melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'healer', 'healer'],
  formation: presetFormation('gyorin'),
  general: 4,
  strategist: null,
  schemes: [],
  potions: [null, null, null, null, null, null, null, null, 'heal', 'heal'],
});

test('ステージ1：敵の砦をタップし続けると、砦の近くまで来た鬼が砦を攻撃する', () => {
  const stage = STAGES[0];
  const loop = createBattleLoop({ setup: { seed: 1, mapId: stage.mapId, red: PUBLISHED_DEFAULT, blue: stage.enemy }, myTeam: 'red', cpu: createCpu(stage.script) });
  const b = loop.battle;
  let fortHits = 0;
  while (!b.result) {
    // 表示の座標（赤は表示＝シミュレーション）で敵の砦をタップ。移動指示は 200 刻みごとに出せる
    if (b.tick % 200 === 0) loop.pushOrder(displayOrder('red', 'move', FORTS.blue.x, FORTS.blue.y));
    const { events } = loop.step();
    fortHits += events.filter((e) => e.type === 'attack' && e.to === 'fort:blue').length;
  }
  assert.ok(fortHits > 0, `砦への攻撃 ${fortHits} 回、結果 ${JSON.stringify(b.result)}`);
  assert.ok(b.forts.blue.hp < 600);
});

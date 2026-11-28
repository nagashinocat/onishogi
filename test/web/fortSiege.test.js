// 不具合の再現（plan 5 Task 1）：公開版の既定の軍でステージ1を遊び、砦を攻めさせる。
// 直す前は、砦の前（8〜10m）に立つ敵の将とだけ戦い、砦への攻撃は0回のまま将を討って終わっていた。
// 計画6で「敵の砦をタップ＝砦攻め」の暫定ルールを取り除き、砦優先の号令（rally: siege）に置きかえた。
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

// 直す前の場面：敵は砦の前（9m）に立つ将だけ。号令「全軍、砦へ！」で、守る将がいても砦を叩く
test('ステージ1：砦の前に敵の将だけが立つ場面で「全軍、砦へ！」の号令をかけると、砦の近くまで来た鬼が砦を攻撃する', () => {
  const stage = STAGES[0];
  const run = (rally) => {
    const loop = createBattleLoop({ setup: { seed: 1, mapId: stage.mapId, red: PUBLISHED_DEFAULT, blue: stage.enemy }, myTeam: 'red', cpu: null });
    const b = loop.battle;
    for (const u of b.units) {
      if (u.team !== 'blue') continue;
      if (u.isGeneral) { u.x = FORTS.blue.x; u.y = FORTS.blue.y - 9; u.hp = 1e9; u.maxHp = 1e9; u.holdUntil = Infinity; u.atk = 0; }
      else { u.alive = false; u.hp = 0; }
    }
    b.forts.blue.hp = 1e9;
    let fortHits = 0;
    let status = null;
    for (let t = 0; t < 1200; t++) {
      if (t % 200 === 0) loop.pushOrder(displayOrder('red', 'move', FORTS.blue.x, FORTS.blue.y));
      if (rally && t === 300) loop.pushOrder({ kind: 'rally', stance: 'siege' });
      const { events } = loop.step();
      fortHits += events.filter((e) => e.type === 'attack' && e.to === 'fort:blue').length;
      if (t === 300) status = loop.recordedOrders.find((o) => o.kind === 'rally');
    }
    return { fortHits, status };
  };
  const without = run(false);
  const withRally = run(true);
  assert.ok(withRally.status, '号令が記録される');
  assert.ok(withRally.fortHits > without.fortHits, `号令あり ${withRally.fortHits} 回 / なし ${without.fortHits} 回`);
});

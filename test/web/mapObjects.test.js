import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBattle } from '../../src/sim/battle.js';
import { newArmy } from '../../web/src/game/strategyModel.js';
import { createMapObjects, showHpBar, hpFraction } from '../../web/src/render/mapObjects.js';
import { fromSim } from '../../web/src/game/coords.js';
import { displayToWorld } from '../../web/src/render/sceneMath.js';

function fakeCanvasDocument() {
  const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
  return { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
}

function setup(viewTeam) {
  globalThis.document ??= fakeCanvasDocument();
  const battle = createBattle({ seed: 1, mapId: 'shiro', red: newArmy(), blue: newArmy() });
  const group = new THREE.Group();
  const worldOf = (x, y, lift = 0) => { const d = fromSim(viewTeam, x, y); const w = displayToWorld(d.x, d.y); return { x: w.x, y: lift, z: w.z }; };
  const mo = createMapObjects({ group, worldOf, rand: () => 0.5, lacquer: true });
  return { battle, group, mo };
}

test('橋と門：どちらの軍から見ても4つとも描き、門の体力のバーはいつも、橋は削られてから出す', () => {
  for (const team of ['red', 'blue']) {
    const { battle, mo } = setup(team);
    mo.sync(battle);
    assert.equal(mo.views.size, 4, team);
    for (const v of mo.views.values()) assert.equal(v.bar.group.visible, v.kind === 'gate', `${team} ${v.kind}`);
    const bridge = battle.objects.find((o) => o.kind === 'bridge');
    bridge.hp = bridge.maxHp / 4;
    mo.sync(battle);
    const v = mo.views.get(bridge.id);
    assert.equal(v.bar.group.visible, true);
    assert.ok(Math.abs(v.bar.fill.scale.x - 2.2 * 0.25) < 1e-9);
  }
  assert.equal(showHpBar({ kind: 'bridge', hp: 0, maxHp: 100 }), false);
  assert.equal(hpFraction({ hp: 200, maxHp: 400 }), 0.5);
});

test('橋と門：自分の門は手前（ワールドの +z 側）に描く', () => {
  for (const team of ['red', 'blue']) {
    const { battle, mo } = setup(team);
    mo.sync(battle);
    const gates = [...mo.views.values()].filter((v) => v.kind === 'gate');
    const mine = gates.find((v) => v.o.team === team), theirs = gates.find((v) => v.o.team !== team);
    assert.ok(mine.root.position.z > 0 && theirs.root.position.z < 0, team);
  }
});

test('橋が落ちると沈んで消え、門が壊れると倒れた扉が残る。捨てると GPU に何も残らない', () => {
  const { battle, group, mo } = setup('red');
  mo.sync(battle);
  const gpu = new Set();
  const up = (o) => { if (!gpu.has(o)) { gpu.add(o); o.addEventListener('dispose', (e) => gpu.delete(e.target)); } };
  const render = () => group.traverse((o) => {
    if (o.geometry && !o.isSprite) up(o.geometry); // スプライトの形は three.js の共有のもの
    for (const m of [o.material].flat().filter(Boolean)) { up(m); if (m.map) up(m.map); }
  });
  render();
  const bridge = battle.objects.find((o) => o.kind === 'bridge');
  const gate = battle.objects.find((o) => o.kind === 'gate');
  mo.hit(gate.id);
  battle.objects = battle.objects.filter((o) => o !== bridge && o !== gate);
  mo.sync(battle);
  assert.equal(mo.views.get(bridge.id).state, 'falling');
  assert.equal(mo.views.get(gate.id).state, 'falling');
  for (let i = 0; i < 60; i++) { mo.update(1 / 30); render(); }
  assert.equal(mo.views.has(bridge.id), false, 'bridge removed');
  assert.equal(mo.views.get(gate.id).state, 'broken');
  assert.ok(mo.views.get(gate.id).root.parent === group);
  mo.dispose();
  assert.equal(group.children.length, 0);
  assert.deepEqual([...gpu].map((o) => o.type), []);
});

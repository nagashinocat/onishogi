import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { displayToWorld, worldToDisplay, zoneToDisplay, fitCamera, rayToDisplay, FIELD_CORNERS } from '../../web/src/render/sceneMath.js';

test('表示座標 ↔ ワールド座標は往復で戻り、自分の砦(y小)がカメラ側(+Z)', () => {
  for (const [x, y] of [[0, 0], [20, 40], [3.25, 7.5], [10, 20]]) {
    const w = displayToWorld(x, y);
    const d = worldToDisplay(w.x, w.z);
    assert.ok(Math.abs(d.x - x) < 1e-9 && Math.abs(d.y - y) < 1e-9);
  }
  assert.ok(displayToWorld(10, 2).z > displayToWorld(10, 38).z);
  assert.equal(displayToWorld(10, 20).x, 0);
});

test('青の見た目では地形が (20-x, 40-y) に回る', () => {
  const z = { type: 'wall', x0: 0, y0: 14, x1: 7, y1: 26 };
  assert.deepEqual(zoneToDisplay('red', z), z);
  assert.deepEqual(zoneToDisplay('blue', z), { ...z, x0: 13, y0: 14, x1: 20, y1: 26 });
  const h = { type: 'high', x0: 2, y0: 13, x1: 8, y1: 17 };
  assert.deepEqual(zoneToDisplay('blue', h), { ...h, x0: 12, y0: 23, x1: 18, y1: 27 });
});

test('縦画面(390x844)でも他の比率でも戦場の四隅が画面に収まる', () => {
  for (const aspect of [390 / 844, 0.5, 0.75, 1.6]) {
    const cam = new THREE.PerspectiveCamera(38, aspect, 0.1, 200);
    fitCamera(cam, aspect, FIELD_CORNERS);
    cam.updateMatrixWorld(true);
    for (const p of FIELD_CORNERS) {
      const n = new THREE.Vector3(p.x, p.y, p.z).project(cam);
      assert.ok(Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1, `aspect ${aspect}: ${n.x},${n.y}`);
    }
  }
});

test('自分側の手前の辺が画面下、奥の辺が上に映る', () => {
  const aspect = 390 / 844;
  const cam = new THREE.PerspectiveCamera(38, aspect, 0.1, 200);
  fitCamera(cam, aspect, FIELD_CORNERS);
  cam.updateMatrixWorld(true);
  const near = displayToWorld(10, 0), far = displayToWorld(10, 40);
  const nn = new THREE.Vector3(near.x, 0, near.z).project(cam);
  const nf = new THREE.Vector3(far.x, 0, far.z).project(cam);
  assert.ok(nn.y < nf.y);
});

test('rayToDisplay: 画面中心の下向きの光線は地面の表示座標になる。上向きは null', () => {
  const aspect = 390 / 844;
  const cam = new THREE.PerspectiveCamera(38, aspect, 0.1, 200);
  fitCamera(cam, aspect, FIELD_CORNERS);
  cam.updateMatrixWorld(true);
  // 四隅を投影して、逆に pick すると元の座標に戻る
  for (const [x, y] of [[0, 0], [20, 40], [5, 12.5], [14, 31]]) {
    const w = displayToWorld(x, y);
    const n = new THREE.Vector3(w.x, 0, w.z).project(cam);
    const r = rayToDisplay(cam, n.x, n.y);
    assert.ok(Math.abs(r.x - x) < 1e-6 && Math.abs(r.y - y) < 1e-6, `${x},${y} -> ${r.x},${r.y}`);
  }
  const up = new THREE.PerspectiveCamera(38, aspect, 0.1, 200);
  up.position.set(0, 1, 0);
  up.lookAt(0, 5, -10);
  up.updateMatrixWorld(true);
  assert.equal(rayToDisplay(up, 0, 0), null);
});

test('上 90px・下 154px を空けた領域(844px 高)に戦場がほぼ収まり、縦にしっかり大きい', () => {
  const aspect = 390 / 844;
  const cam = new THREE.PerspectiveCamera(38, aspect, 0.1, 200);
  fitCamera(cam, aspect, FIELD_CORNERS);
  let minPx = Infinity, maxPx = -Infinity;
  for (const p of FIELD_CORNERS) {
    const n = new THREE.Vector3(p.x, p.y, p.z).project(cam);
    const py = (1 - n.y) / 2 * 844;
    minPx = Math.min(minPx, py); maxPx = Math.max(maxPx, py);
  }
  assert.ok(minPx >= 89 && maxPx <= 845 - 154, `${minPx}..${maxPx}`);
  assert.ok(maxPx - minPx >= 480, `高さ ${maxPx - minPx}px`);
});

test('戦闘画面の低い見下ろし角（BATTLE_PITCH）でも、戦場が上下の帯を除いた領域に収まる', async () => {
  const { BATTLE_PITCH } = await import('../../web/src/render/sceneMath.js');
  for (const aspect of [390 / 844, 0.5, 0.75]) {
    const cam = new THREE.PerspectiveCamera(38, aspect, 0.1, 200);
    fitCamera(cam, aspect, FIELD_CORNERS, { pitchDeg: BATTLE_PITCH });
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const deg = Math.asin(-dir.y) * 180 / Math.PI;
    assert.ok(deg >= BATTLE_PITCH[0] - 1e-6 && deg <= BATTLE_PITCH[1] + 1e-6, `pitch ${deg}`);
    for (const p of FIELD_CORNERS) {
      const n = new THREE.Vector3(p.x, p.y, p.z).project(cam);
      const py = (1 - n.y) / 2 * 844;
      assert.ok(Math.abs(n.x) <= 1 && py >= 89 && py <= 845 - 154, `aspect ${aspect}: ${n.x},${py}`);
    }
  }
});

test('高台・壁の上に触れたときは、その高さの面で当てる（地面(y=0)で当てると手前にずれる）', async () => {
  const { intersectTerrain, makeHeightAt } = await import('../../web/src/render/sceneMath.js');
  const origin = { x: 0, y: 20, z: 20 };
  const dir = new THREE.Vector3(0, -Math.sin(Math.PI / 4), -Math.cos(Math.PI / 4)).normalize();
  const flat = intersectTerrain(origin, dir);
  const zones = [{ type: 'high', x0: 0, y0: 0, x1: 20, y1: 40 }];
  const hAt = makeHeightAt(zones, { high: 1.2, wall: 2.4 });
  const high = intersectTerrain(origin, dir, hAt);
  // 高さ 1.2 の面に当たる点は、光線の上でその高さにある点
  const t = (1.2 - origin.y) / dir.y;
  const expect = worldToDisplay(origin.x + dir.x * t, origin.z + dir.z * t);
  assert.ok(Math.abs(high.y - expect.y) < 1e-9);
  assert.ok(Math.abs(high.y - flat.y) > 0.5); // 実際にずれる
  // 平地なら今まで通り
  const same = intersectTerrain(origin, dir, makeHeightAt([], { high: 1.2, wall: 2.4 }));
  assert.ok(Math.abs(same.y - flat.y) < 1e-9);
  // 壁は高さ 2.4
  assert.equal(makeHeightAt([{ type: 'wall', x0: 1, y0: 1, x1: 2, y1: 2 }], { high: 1.2, wall: 2.4 })(1.5, 1.5), 2.4);
  assert.equal(makeHeightAt([{ type: 'wall', x0: 1, y0: 1, x1: 2, y1: 2 }], { high: 1.2, wall: 2.4 })(5, 5), 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeWeights, bottleMask, computePose, seamTriangles, splitSeams, ACTION_SECONDS, SKILL_SECONDS, KNOCK_SECONDS, actionSeconds } from '../../web/src/render/rig.js';
import { RIG_CONFIG, MODEL_KEYS, BONE, fallbackConfig } from '../../web/src/render/rigConfig.js';

const dominant = (w, i) => {
  let best = 0;
  for (let k = 1; k < 4; k++) if (w.weights[i * 4 + k] > w.weights[i * 4 + best]) best = k;
  return w.indices[i * 4 + best];
};

function weightsAt(key, points) {
  const pos = new Float32Array(points.flat());
  return computeWeights(pos, RIG_CONFIG[key]);
}

test('8体ぶんの設定があり、武器側は弓だけ x>0', () => {
  assert.equal(MODEL_KEYS.length, 8);
  for (const team of ['red', 'blue']) {
    for (const role of ['melee', 'balance', 'ranged', 'healer']) {
      const c = RIG_CONFIG[`${team}-${role}`];
      assert.ok(c, `${team}-${role}`);
      assert.equal(c.side, role === 'ranged' ? 1 : -1);
      // 武器側の腕のカプセルは、武器側の x にある
      const tip = c.armR[c.armR.length - 1][1];
      assert.ok(Math.sign(tip[0]) === c.side);
    }
  }
});

test('重みは1頂点4つまで、合計1、0以上', () => {
  for (const key of MODEL_KEYS) {
    const pts = [];
    for (let x = -0.9; x <= 0.9; x += 0.3) for (let y = -0.95; y <= 0.95; y += 0.19) for (let z = -0.5; z <= 0.5; z += 0.25) pts.push([x, y, z]);
    const w = weightsAt(key, pts);
    assert.equal(w.indices.length, pts.length * 4);
    for (let i = 0; i < pts.length; i++) {
      let s = 0;
      for (let k = 0; k < 4; k++) { assert.ok(w.weights[i * 4 + k] >= 0); s += w.weights[i * 4 + k]; }
      assert.ok(Math.abs(s - 1) < 1e-5, `${key} sum ${s}`);
    }
  }
});

test('足は根、おなかは胴、頭のてっぺんは頭、武器の先は武器側の腕', () => {
  for (const key of MODEL_KEYS) {
    const c = RIG_CONFIG[key];
    const tip = c.armR[c.armR.length - 1][1];
    const off = c.armL[c.armL.length - 1][1];
    const w = weightsAt(key, [[0.25, -0.92, 0], [0, -0.4, 0.35], [0, 0.7, 0], tip, off, [0.05, 0.45, 0.3]]);
    assert.equal(dominant(w, 0), BONE.root, `${key} feet`);
    assert.equal(dominant(w, 1), BONE.spine, `${key} belly`);
    assert.equal(dominant(w, 2), BONE.head, `${key} head`);
    assert.equal(dominant(w, 3), BONE.armR, `${key} weapon tip`);
    assert.equal(dominant(w, 4), BONE.armL, `${key} off hand`);
    assert.equal(dominant(w, 5), BONE.head, `${key} face`);
  }
});

test('振り上げた金棒の近くでも、頭のまん中寄りの髪は頭の骨に残る', () => {
  const w = weightsAt('red-melee', [[-0.25, 0.5, 0.1], [-0.2, 0.75, -0.1]]);
  assert.equal(dominant(w, 0), BONE.head);
  assert.equal(dominant(w, 1), BONE.head);
});

test('薬瓶の範囲はヒーラーだけ', () => {
  const c = RIG_CONFIG['red-healer'];
  const m = bottleMask(new Float32Array([...c.bottle.center, 0, 0.7, 0]), c);
  assert.equal(m[0], 1);
  assert.equal(m[1], 0);
  assert.equal(bottleMask(new Float32Array([0, 0, 0]), RIG_CONFIG['red-melee'])[0], 0);
  assert.ok(fallbackConfig('healer').bottle);
  assert.equal(fallbackConfig('melee').bottle, null);
});

const base = { t: 1.3, phase: 0, move: 0, action: null, hit: 0, death: null, special: null };

test('攻撃の動き：近接は振りかぶってから振り下ろす', () => {
  const at = (p) => computePose({ ...base, action: { role: 'melee', p } });
  const idle = computePose(base);
  const windup = at(0.3);
  const strike = at(0.62);
  assert.ok(windup.armR.x < idle.armR.x - 0.5, 'windup raises the club back');
  assert.ok(strike.armR.x > idle.armR.x + 0.8, 'strike swings forward/down');
  const end = at(1);
  assert.ok(Math.abs(end.armR.x - idle.armR.x) < 1e-6);
});

test('攻撃の動き：バランスは突いて盾を構え、弓は引いて放ち、ヒーラーは瓶を振って撒く', () => {
  const idle = computePose(base);
  const bal = computePose({ ...base, action: { role: 'balance', p: 0.45 } });
  assert.ok(bal.armR.pz > 0.1, 'thrust forward');
  assert.ok(bal.armL.x > idle.armL.x + 0.3, 'shield raised');
  const draw = computePose({ ...base, action: { role: 'ranged', p: 0.45 } });
  assert.ok(draw.armL.pz < -0.05, 'string hand pulled back');
  const heal = computePose({ ...base, action: { role: 'healer', p: 0.3 } });
  const heal2 = computePose({ ...base, action: { role: 'healer', p: 0.75 } });
  assert.notEqual(heal.armR.z, idle.armR.z);
  assert.ok(heal2.armR.x > idle.armR.x + 0.5, 'throw');
  for (const r of ['melee', 'balance', 'ranged', 'healer']) assert.ok(ACTION_SECONDS[r] > 0.2);
});

test('移動は跳ね、被弾は縮み、倒れると転がって薄くなる、必殺技は回る', () => {
  const ys = [0, 0.1, 0.2, 0.3].map((t) => computePose({ ...base, t, move: 1 }).rootY);
  assert.ok(Math.max(...ys) > 0.1);
  const hit = computePose({ ...base, hit: 1 });
  assert.ok(hit.squash.y < 0.95 && hit.squash.x > 1);
  const d0 = computePose({ ...base, death: 0 });
  const d1 = computePose({ ...base, death: 1 });
  assert.equal(d0.opacity, 1);
  assert.equal(d1.opacity, 0);
  assert.ok(Math.abs(d1.roll) > 1.2);
  const s = computePose({ ...base, special: 0.5 });
  assert.ok(Math.abs(s.spin) > 1);
  for (const v of Object.values(computePose({ ...base, move: 0.5, hit: 0.3, special: 0.2, action: { role: 'ranged', p: 0.2 } }))) {
    if (typeof v === 'number') assert.ok(Number.isFinite(v));
  }
});

test('吹っ飛ばし技の動き：回転斬りはくるっと1回転、盾押しは盾を前に構えて踏みこむ、強射は長く引きしぼって放つ', () => {
  const idle = computePose(base);
  const spin = (p) => computePose({ ...base, action: { role: 'melee', p, kind: 'spin' } });
  assert.ok(Math.abs(spin(1).spin - Math.PI * 2) < 1e-6, 'one full turn at the end');
  assert.ok(spin(0.4).spin > 1 && spin(0.4).spin < Math.PI * 2, 'turning');
  assert.ok(spin(0.4).armR.z > idle.armR.z + 0.5 && spin(0.4).armL.z > idle.armL.z + 0.5, 'arms out while turning');
  const shove = computePose({ ...base, action: { role: 'balance', p: 0.45, kind: 'shove' } });
  assert.ok(shove.armL.x > idle.armL.x + 0.8, 'shield braced forward');
  assert.ok(shove.lean > idle.lean + 0.15, 'lunges forward');
  const hold = computePose({ ...base, action: { role: 'ranged', p: 0.3, kind: 'powerShot' } }); // 光っているあいだ（放つ前）
  const normal = computePose({ ...base, action: { role: 'ranged', p: 0.45 } });
  assert.ok(hold.armL.pz < normal.armL.pz - 0.05, 'pulls harder than a normal shot');
  for (const k of ['spin', 'shove', 'powerShot']) assert.ok(SKILL_SECONDS[k] > 0.4);
  assert.equal(actionSeconds('melee', 'spin'), SKILL_SECONDS.spin);
  assert.equal(actionSeconds('melee', null), ACTION_SECONDS.melee);
  assert.equal(actionSeconds('healer', 'heal'), ACTION_SECONDS.healer);
});

test('吹っ飛ばされる動き：回転斬り・強射はころんと後ろへ宙返り、盾押しはのけぞって滑る', () => {
  const idle = computePose(base);
  const tumble = (p, kind = 'spin') => computePose({ ...base, knock: { kind, p } });
  assert.ok(tumble(0.5).lean < idle.lean - 1.5, 'flipping backward');
  assert.ok(Math.abs(tumble(1).lean - idle.lean) < 1e-6 || Math.abs(tumble(1).lean - idle.lean + Math.PI * 2) < 1e-6, 'lands upright');
  assert.ok(tumble(0.5, 'powerShot').lean < idle.lean - 1.5);
  const slide = computePose({ ...base, knock: { kind: 'shove', p: 0.3 } });
  assert.ok(slide.lean < idle.lean - 0.2 && slide.lean > -1.2, 'leans back while sliding');
  for (const k of ['spin', 'shove', 'powerShot']) assert.ok(KNOCK_SECONDS[k] > 0.2 && KNOCK_SECONDS[k] < 0.8);
});

test('髪らしい色の頂点は、武器のカプセルの中でも首より上なら頭に残る（色の手がかりは髪の高さだけ）', () => {
  const c = RIG_CONFIG['red-melee'];
  const pts = [[-0.55, 0.4, 0.1], [-0.42, -0.05, 0.2]];
  const pos = new Float32Array(pts.flat());
  const plain = computeWeights(pos, c);
  assert.equal(dominant(plain, 0), BONE.armR);
  const hair = computeWeights(pos, c, new Float32Array([1, 1]));
  assert.equal(dominant(hair, 0), BONE.head);
  assert.equal(dominant(hair, 1), BONE.armR, 'rope wrap on the handle is below hairMinY');
});

test('頭と腕を直接つなぐ三角形だけが継ぎ目として取りのぞかれる', () => {
  // 頂点 0=頭 1=武器側の腕 2=胴 3=反対の腕
  const indices = new Uint16Array([BONE.head, 0, 0, 0, BONE.armR, 0, 0, 0, BONE.spine, 0, 0, 0, BONE.armL, 0, 0, 0]);
  const weights = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const index = [0, 1, 2, /* 頭-腕 */ 1, 2, 3, /* 腕-胴 */ 0, 2, 2, /* 頭-胴 */ 0, 3, 2 /* 頭-反対の腕 */];
  assert.deepEqual(seamTriangles(index, indices, weights), [0, 3]);
});

test('継ぎ目は消さずに切りはなす：持ち主と違う側の頂点を複製して、持ち主の重みを写す', () => {
  // 頂点 0=頭 1=武器側の腕 2=腕 3=胴。三角形 0-1-2 は腕が持ち主、0-3-1 は頭（と胴）が持ち主
  const indices = new Uint16Array([BONE.head, 0, 0, 0, BONE.armR, 0, 0, 0, BONE.armR, 0, 0, 0, BONE.spine, 0, 0, 0]);
  const weights = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const positions = new Float32Array([0, 0.5, 0, 0.1, 0.5, 0, 0.2, 0.5, 0, 0, 0.3, 0]);
  const r = splitSeams([0, 1, 2, 0, 3, 1], indices, weights, positions, 0);
  assert.equal(r.seams, 2);
  // 1つめ：頭の頂点 0 を腕の重みの複製(4)に
  assert.deepEqual(r.index.slice(0, 3), [4, 1, 2]);
  // 2つめ：頭が持ち主なので、腕の頂点 1 を頭の重みの複製(5)に
  assert.deepEqual(r.index.slice(3), [0, 3, 5]);
  assert.deepEqual(r.sources, [0, 1]);
  assert.equal(r.skinIndex[0], BONE.armR);
  assert.equal(r.skinIndex[4], BONE.head);
  // 首より下（minY 未満）の継ぎ目はそのまま
  assert.equal(splitSeams([0, 1, 2], indices, weights, positions, 0.6).sources.length, 0);
});

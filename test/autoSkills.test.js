import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, stepBattle } from '../src/sim/battle.js';
import { presetFormation } from '../src/sim/formations.js';
import { AUTO_SKILLS as A } from '../src/sim/constants.js';
import { damage } from '../src/sim/combat.js';
import { passableFor } from '../src/sim/maps.js';
import { AUTO_SKILL_NAMES, resolveAutoSkills } from '../src/sim/autoSkills.js';
import { eventVisibleTo, visibleEnemyIds, visibleHits } from '../src/sim/visibility.js';
import { withPotions } from './helpers.js';

const SLOTS = ['melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer'];
const ARMY = withPotions({ slots: SLOTS, formation: presetFormation('houen'), general: 0, strategist: 9, schemes: [] });
const mk = (mapId = 'heigen') => {
  const b = createBattle({ seed: 1, mapId, red: ARMY, blue: ARMY });
  // 全員を遠くの隅に置いて止める（攻撃力 0 は技も出さない）。使う鬼だけ live() で戻す
  b.units.forEach((x, i) => { x.atk0 = x.atk; x.atk = 0; x.holdUntil = Infinity; put(x, 0.5 + (i % 10) * 2, x.team === 'red' ? 0.5 : 39.5); });
  return b;
};
const u = (b, team, slot) => b.units.find((x) => x.team === team && x.slot === slot);
const put = (x, px, py) => { x.x = px; x.y = py; x.prevX = px; x.prevY = py; };
const live = (x, px, py) => { x.atk = x.atk0; x.holdUntil = 0; put(x, px, py); return x; };
// 置くだけ（技は出さない、当たる側）
const target = (x, px, py) => { put(x, px, py); return x; };
const stag = (x) => x.effects.filter((e) => e.source === 'auto:stagger');
const evs = (b, skill) => b.events.filter((e) => e.type === 'autoSkill' && (!skill || e.skill === skill));
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

// 回転斬りは計画8 Task 3 のバランス調整で 外へ 3 → 2 m、待ち 8 → 12 秒（ほかは17章のまま）
test('AUTO_SKILLS：17章の数値と名前（回転斬りはバランス調整のあと）', () => {
  assert.deepEqual([A.spin.triggerRadius, A.spin.triggerCount, A.spin.radius, A.spin.damageMul, A.spin.knockbackDist, A.spin.cooldownTicks], [2, 2, 2.5, 0.6, 2, 240]);
  assert.deepEqual([A.shove.allyRadius, A.shove.frontReach, A.shove.stepDist, A.shove.halfWidth * 2, A.shove.knockbackDist, A.shove.damageMul, A.shove.cooldownTicks], [2, 1.5, 1.5, 2, 4, 0.5, 200]);
  assert.deepEqual([A.powerShot.damageMul, A.powerShot.knockbackDist, A.powerShot.cooldownTicks], [1.3, 5, 200]);
  assert.deepEqual([A.spin.staggerTicks, A.powerShot.staggerTicks, A.shove.staggerTicks], [6, 6, 10]);
  assert.equal(AUTO_SKILL_NAMES.spin, '回転斬り');
  assert.ok(Object.isFrozen(A.spin));
});

test('回転斬り：まわり2mに敵2体で出て、2.5m以内の全員に×0.6、外へ2m、よろけ6刻み、待ち12秒', () => {
  const b = mk();
  const m = live(u(b, 'red', 0), 10, 20);
  const e1 = target(u(b, 'blue', 3), 10, 21.5); // 前 1.5m
  const e2 = target(u(b, 'blue', 4), 11, 20); // 横 1m
  const e3 = target(u(b, 'blue', 5), 10, 17.75); // 後ろ 2.25m（きっかけには数えないが当たる）
  const far = target(u(b, 'blue', 6), 13, 20); // 3m：当たらない
  const hp = [e1, e2, e3, far].map((e) => e.hp);
  const expect = [e1, e2, e3].map((e) => damage({ ...m, firstHitMul: 1 }, e, b.map) * 0.6);
  const fired = resolveAutoSkills(b);
  assert.deepEqual([...fired], [m.id]);
  [e1, e2, e3].forEach((e, i) => close(hp[i] - e.hp, expect[i], `hit ${i}`));
  assert.equal(far.hp, hp[3]);
  // 外へ 2m（もとの距離＋2）
  assert.deepEqual([e1.x, e1.y], [10, 23.5]);
  assert.deepEqual([e2.x, e2.y], [13, 20]);
  assert.deepEqual([e3.x, e3.y], [10, 15.75]);
  for (const e of [e1, e2, e3]) assert.deepEqual(stag(e).map((x) => [x.kind, x.untilTick]), [['root', b.tick + 1 + 6]]);
  const ev = evs(b, 'spin');
  assert.equal(ev.length, 1);
  assert.deepEqual(ev[0].hits.map((h) => h.to).sort(), [e1.id, e2.id, e3.id].sort());
  assert.equal(ev[0].team, 'red');
  assert.equal(ev[0].unit, m.id);
  // 待ち時間：240 刻みのあいだは出ない
  put(e1, 10, 21); put(e2, 11, 20);
  b.tick += 239;
  assert.equal(resolveAutoSkills(b).size, 0);
  b.tick += 1;
  assert.deepEqual([...resolveAutoSkills(b)], [m.id]);
});

test('回転斬り：敵1体では出ない。見えない敵はきっかけに数えない（でも当たる）', () => {
  const b = mk();
  const m = live(u(b, 'red', 0), 10, 20);
  target(u(b, 'blue', 3), 10, 21.5);
  assert.equal(resolveAutoSkills(b).size, 0);
  const hidden = target(u(b, 'blue', 4), 11, 20);
  hidden.hiddenRadius = 0.5; // 0.5m より遠くから見えない
  assert.equal(resolveAutoSkills(b).size, 0, '見えない敵はきっかけにならない');
  target(u(b, 'blue', 5), 9, 20);
  const hp = hidden.hp;
  assert.deepEqual([...resolveAutoSkills(b)], [m.id]);
  assert.ok(hidden.hp < hp, '見えない敵にも当たる');
});

test('吹っ飛ばしは壁の手前で止まる（谷道の崖）', () => {
  const b = mk('tanimichi');
  live(u(b, 'red', 0), 9, 20);
  const e = target(u(b, 'blue', 3), 8, 20); // 左の崖（x < 7）へ飛ばされる
  target(u(b, 'blue', 4), 10, 20);
  resolveAutoSkills(b);
  assert.ok(e.x >= 7 && e.x < 8, `x ${e.x}`);
  assert.ok(passableFor(b.map, b.objects, e.x, e.y, e.team));
});

// 回転斬り・盾押しは、柵・城壁・崖・閉じた敵の門の向こうの敵には当たらない（吹っ飛ばしも）。門が壊れれば当たる（計画8 Task 3 の直し1）
const gateOf = (b, team) => b.objects.find((o) => o.kind === 'gate' && o.team === team);
test('回転斬り：閉じた敵の門の向こうの敵には当たらず、きっかけにも数えない。門が壊れれば当たる（青も鏡写し）', () => {
  for (const team of ['red', 'blue']) {
    const b = mk('shiro');
    const foe = team === 'red' ? 'blue' : 'red';
    // 赤から見た座標で置き、青のときは点対称に写す（門は赤 y 13・青 y 27）
    const P = (x, y) => (team === 'red' ? [x, y] : [20 - x, 40 - y]);
    const m = live(u(b, team, 0), ...P(10, 26.2)); // 青の門（y 26.5〜27.5）のすぐ外
    const in1 = target(u(b, foe, 3), ...P(10, 27.9)); // 門の内側 1.7m
    const in2 = target(u(b, foe, 4), ...P(10.8, 27.9)); // 門の内側 1.9m
    const out = target(u(b, foe, 5), ...P(10, 24.8)); // 同じ側 1.4m
    const hp = [in1.hp, in2.hp, out.hp];
    // 届く敵は1体だけなので出ない
    assert.equal(resolveAutoSkills(b).size, 0, `${team} closed`);
    assert.deepEqual([in1.hp, in2.hp, out.hp], hp);
    // 門が壊れると3体とも届く
    gateOf(b, foe).hp = 0;
    assert.deepEqual([...resolveAutoSkills(b)], [m.id], `${team} broken`);
    for (const e of [in1, in2, out]) assert.ok(e.hp < hp[[in1, in2, out].indexOf(e)], `${team} hit`);
  }
});

test('回転斬り：自軍の門は通れるのでふさがない。敵の門は、敵の城の中から見てもふさぐ', () => {
  const b = mk('shiro');
  const m = live(u(b, 'blue', 0), 10, 28); // 青の近接が自分の門の内側
  const across = target(u(b, 'red', 3), 10, 26.2); // 門の外（青は自分の門を通れるので、ふさがない）
  const inside = target(u(b, 'red', 4), 11, 28.5); // 同じ側
  resolveAutoSkills(b);
  assert.equal(evs(b, 'spin').length, 1);
  assert.deepEqual(evs(b, 'spin')[0].hits.map((h) => h.to).sort(), [across.id, inside.id].sort());
  // 赤の門（y 12.5〜13.5）の向こう：赤は自分の門を通れるが、青からは閉じた敵の門
  const b2 = mk('shiro');
  const m2 = live(u(b2, 'blue', 0), 10, 12); // 赤の城の内側（門 y 12.5〜13.5 の手前）に入りこんだ青
  const a1 = target(u(b2, 'red', 3), 10, 13.9); // 門の向こう 1.9m
  const a2 = target(u(b2, 'red', 4), 11, 11.5); // 同じ側
  const hp = a1.hp;
  resolveAutoSkills(b2);
  assert.equal(evs(b2, 'spin').length, 0, '届く敵は1体');
  assert.equal(a1.hp, hp);
  assert.ok(m && m2 && a2);
});

test('回転斬り・盾押し：敵の柵・自軍の柵の向こうの敵には当たらない（柵はだれも通れない）', () => {
  for (const owner of ['red', 'blue']) {
    const b = mk();
    b.objects.push({ id: 900, kind: 'fence', team: owner, x: 10, y: 21, halfW: 3, halfT: 0.3, hp: 150, explode: false });
    const m = live(u(b, 'red', 0), 10, 20.2);
    const e1 = target(u(b, 'blue', 3), 10, 21.8); // 柵の向こう
    const e2 = target(u(b, 'blue', 4), 11, 21.9); // 柵の向こう
    const hp = [e1.hp, e2.hp];
    assert.equal(resolveAutoSkills(b).size, 0, `spin ${owner}`);
    // 盾押し：正面 1.2m だが柵の向こう
    const sh = live(u(b, 'red', 3), 12, 20.2);
    const e3 = target(u(b, 'blue', 5), 12, 21.4);
    assert.equal(resolveAutoSkills(b).size, 0, `shove ${owner}`);
    assert.deepEqual([e1.hp, e2.hp], hp);
    assert.ok(m && sh && e3);
    // 柵が壊れれば出る
    b.objects.find((o) => o.id === 900).hp = 0;
    b.objects.splice(b.objects.findIndex((o) => o.id === 900), 1);
    assert.equal(resolveAutoSkills(b).size, 2, `broken ${owner}`);
  }
});

test('盾押し：閉じた敵の門の向こうの正面の敵には出ない（踏みこまない・待ち時間も使わない）。門が壊れれば出る', () => {
  const b = mk('shiro');
  const sh = live(u(b, 'red', 3), 10, 25.6);
  const e = target(u(b, 'blue', 0), 10, 26.9); // 青の門の中（前 1.3m）
  assert.equal(resolveAutoSkills(b).size, 0);
  assert.deepEqual([sh.x, sh.y], [10, 25.6]);
  assert.ok(!(sh.autoSkillReadyAt > b.tick));
  gateOf(b, 'blue').hp = 0;
  assert.deepEqual([...resolveAutoSkills(b)], [sh.id]);
  assert.ok(e.y > 26.9);
});

test('強射は矢なので、門・柵の向こうの敵にもふつうの遠距離と同じに撃つ', () => {
  const b = mk('shiro');
  const r = live(u(b, 'red', 6), 10, 22);
  const e = target(u(b, 'blue', 3), 10, 29);
  const hp = e.hp;
  resolveAutoSkills(b);
  assert.equal(evs(b, 'powerShot').length, 1);
  assert.ok(e.hp < hp);
  assert.ok(r);
});

test('盾押し：すぐ前1.5mの敵で出て、前へ1.5m踏みこみ、正面の敵を前へ4m、×0.5、よろけ10刻み、待ち10秒（青は向きが逆）', () => {
  for (const team of ['red', 'blue']) {
    const b = mk();
    const s = team === 'red' ? 1 : -1;
    const foe = team === 'red' ? 'blue' : 'red';
    const sh = live(u(b, team, 3), 10, 20);
    const e1 = target(u(b, foe, 0), 10, 20 + s * 1);
    const e2 = target(u(b, foe, 1), 10.75, 20 + s * 2.25); // 正面の範囲（前 2.5・横 1）のはしっこ
    const side = target(u(b, foe, 2), 11.5, 20 + s * 1); // 横 1.5：当たらない
    const hp = [e1.hp, e2.hp, side.hp];
    resolveAutoSkills(b);
    close(hp[0] - e1.hp, damage({ ...sh, firstHitMul: 1 }, e1, b.map) * 0.5, `${team} e1`);
    assert.ok(e2.hp < hp[1]);
    assert.equal(side.hp, hp[2]);
    assert.deepEqual([e1.x, e1.y], [10, 20 + s * 5]);
    assert.deepEqual([e2.x, e2.y], [10.75, 20 + s * 6.25]);
    assert.deepEqual([sh.x, sh.y], [10, 20 + s * 1.5]);
    assert.deepEqual(stag(e1).map((x) => x.untilTick), [b.tick + 1 + 10]);
    assert.equal(sh.autoSkillReadyAt, b.tick + 200);
  }
});

test('盾押し：後ろの敵ではでない。2m以内の味方が直近に敵から攻撃され、正面（前2.5m・幅2m）に見えている敵がいれば出る（自分の被弾・古い被弾は数えない）', () => {
  const b = mk();
  const sh = live(u(b, 'red', 3), 10, 20);
  target(u(b, 'blue', 0), 10, 19);
  const e = target(u(b, 'blue', 1), 10, 22); // 前 2m：すぐ前（1.5m）ではないが、正面の範囲
  assert.equal(resolveAutoSkills(b).size, 0, '後ろの敵・2m前の敵だけ');
  sh.lastEnemyHitAt = b.tick;
  assert.equal(resolveAutoSkills(b).size, 0, '自分の被弾');
  const ally = target(u(b, 'red', 4), 11.5, 20);
  ally.lastEnemyHitAt = b.tick - A.shove.allyRecentTicks - 1;
  assert.equal(resolveAutoSkills(b).size, 0, '古い被弾');
  ally.lastEnemyHitAt = b.tick - A.shove.allyRecentTicks;
  assert.deepEqual([...resolveAutoSkills(b)], [sh.id]);
  assert.equal(sh.y, 21.5, '前へ踏みこむ');
  assert.equal(e.y, 26, '正面の敵を押し返す');
});

test('盾押し：味方が攻撃されても、正面に見えている敵がいなければ出ない（踏みこまない・待ち時間も使わない）', () => {
  const b = mk();
  const sh = live(u(b, 'red', 3), 10, 20);
  const ally = target(u(b, 'red', 4), 11.5, 20);
  ally.lastEnemyHitAt = b.tick;
  target(u(b, 'blue', 0), 12.5, 20.5); // 味方のそばの敵（正面の外）
  const hidden = target(u(b, 'blue', 1), 10, 22); // 正面だが見えない
  hidden.hiddenRadius = 0.5;
  const hp = hidden.hp;
  assert.equal(resolveAutoSkills(b).size, 0);
  assert.deepEqual([sh.x, sh.y], [10, 20]);
  assert.equal(sh.autoSkillReadyAt ?? 0, 0);
  assert.equal(hidden.hp, hp);
  assert.equal(evs(b, 'shove').length, 0);
});

test('盾押し：見えない敵は「すぐ前の敵」のきっかけにならない', () => {
  const b = mk();
  live(u(b, 'red', 3), 10, 20);
  const e = target(u(b, 'blue', 0), 10, 21.25);
  e.hiddenRadius = 0.5;
  assert.equal(resolveAutoSkills(b).size, 0);
});

test('applyUnitHits：敵からの一撃で lastEnemyHitAt が入る', () => {
  const b = mk();
  const m = live(u(b, 'red', 0), 10, 20);
  const e = target(u(b, 'blue', 3), 10, 21);
  b.tick = 5;
  m.attackReadyAt = 0;
  stepBattle(b, {});
  assert.ok(b.events.some((x) => x.type === 'attack' && x.from === m.id && x.to === e.id));
  assert.equal(e.lastEnemyHitAt, 5);
});

test('強射：射程内の見えている敵に×1.3、敵自身の砦の方へ5m、よろけ6刻み、待ち10秒', () => {
  for (const team of ['red', 'blue']) {
    const b = mk();
    const s = team === 'red' ? 1 : -1;
    const foe = team === 'red' ? 'blue' : 'red';
    const r = live(u(b, team, 6), 10, 20);
    const e = target(u(b, foe, 0), 10, 20 + s * 6);
    const hp = e.hp;
    assert.deepEqual([...resolveAutoSkills(b)], [r.id]);
    close(hp - e.hp, damage({ ...r, firstHitMul: 1 }, e, b.map) * 1.3, team);
    assert.deepEqual([e.x, e.y], [10, 20 + s * 11]);
    assert.deepEqual(stag(e).map((x) => x.untilTick), [b.tick + 1 + 6]);
    assert.equal(r.autoSkillReadyAt, b.tick + 200);
  }
  // 斜め：砦（10, 38）へ向かう向きに 5m
  const b = mk();
  live(u(b, 'red', 6), 10, 20);
  const e = target(u(b, 'blue', 0), 14, 26);
  resolveAutoSkills(b);
  const d = Math.sqrt(4 * 4 + 12 * 12);
  assert.ok(Math.abs(e.x - (14 - (4 / d) * 5)) <= 1 / 512, `x ${e.x}`);
  assert.ok(Math.abs(e.y - (26 + (12 / d) * 5)) <= 1 / 512, `y ${e.y}`);
});

test('強射：射程の外・見えない敵には出ない', () => {
  const b = mk();
  live(u(b, 'red', 6), 10, 20);
  const e = target(u(b, 'blue', 0), 10, 30);
  assert.equal(resolveAutoSkills(b).size, 0, '射程の外');
  put(e, 10, 26);
  e.hiddenRadius = 0.5;
  assert.equal(resolveAutoSkills(b).size, 0, '見えない');
});

test('出さない鬼：持ち場（post）・軍師・ヒーラー・倒れた鬼・待ち伏せ中・よろけ中', () => {
  const b = mk();
  const m = live(u(b, 'red', 0), 10, 20);
  target(u(b, 'blue', 3), 10, 21);
  target(u(b, 'blue', 4), 11, 20);
  m.post = { scheme: 0 };
  assert.equal(resolveAutoSkills(b).size, 0, 'post');
  m.post = null;
  m.isStrategist = true;
  assert.equal(resolveAutoSkills(b).size, 0, '軍師');
  m.isStrategist = false;
  m.alive = false;
  assert.equal(resolveAutoSkills(b).size, 0, '倒れた');
  m.alive = true;
  m.holdUntil = b.tick + 1;
  assert.equal(resolveAutoSkills(b).size, 0, '待ち伏せ中');
  m.holdUntil = 0;
  m.effects.push({ kind: 'root', value: 1, untilTick: b.tick + 3, source: 'auto:stagger' });
  assert.equal(resolveAutoSkills(b).size, 0, 'よろけ中');
  m.effects = [];
  assert.equal(resolveAutoSkills(b).size, 1);
  // ヒーラー（攻撃力なし）は出さない
  const b2 = mk();
  const h = live(u(b2, 'red', 9), 10, 20);
  h.isStrategist = false;
  target(u(b2, 'blue', 3), 10, 21);
  target(u(b2, 'blue', 4), 11, 20);
  assert.equal(resolveAutoSkills(b2).size, 0, 'ヒーラー');
});

test('技を出した刻みは、ふつうの攻撃をしない（stepBattle）', () => {
  const b = mk();
  const m = live(u(b, 'red', 0), 10, 20);
  const e1 = target(u(b, 'blue', 3), 10, 21);
  target(u(b, 'blue', 4), 11, 20);
  m.attackReadyAt = 0;
  stepBattle(b, {});
  const t = b.tick - 1;
  assert.equal(evs(b, 'spin').length, 1);
  // 当たりの attack の出来事は技の1回ずつだけ（ふつうの一撃は重ならない）
  const atk = b.events.filter((x) => x.type === 'attack' && x.from === m.id && x.tick === t);
  assert.equal(atk.length, 2);
  assert.ok(e1.y > 21);
});

test('同じ刻みにおたがいを吹っ飛ばす：両軍の技を同じ状態から決め、同時に当てる（鏡写し）', () => {
  const b = mk();
  // 赤の近接2体と青の近接2体が点対称に向かいあう
  const r0 = live(u(b, 'red', 0), 9.5, 19.5);
  const r1 = live(u(b, 'red', 1), 10.5, 19.5);
  const b0 = live(u(b, 'blue', 0), 10.5, 20.5);
  const b1 = live(u(b, 'blue', 1), 9.5, 20.5);
  const fired = resolveAutoSkills(b);
  assert.deepEqual([...fired].sort((x, y) => x - y), [r0.id, r1.id, b0.id, b1.id].sort((x, y) => x - y));
  for (const [r, bl] of [[r0, b0], [r1, b1]]) {
    assert.equal(bl.x, 20 - r.x);
    assert.equal(bl.y, 40 - r.y);
    assert.equal(bl.hp, r.hp);
  }
});

test('出来事 autoSkill の見え方：自軍は全部、見えている敵の技は全部、見えない敵の技は自軍への当たりがあれば名前だけ、なければ出さない', () => {
  const b = mk();
  const m = live(u(b, 'blue', 0), 10, 20);
  target(u(b, 'red', 3), 10, 19);
  target(u(b, 'red', 4), 11, 20);
  resolveAutoSkills(b);
  const ev = evs(b, 'spin')[0];
  assert.deepEqual(eventVisibleTo(ev, 'blue', b), { show: true, coords: true });
  assert.deepEqual(eventVisibleTo(ev, 'red', b), { show: true, coords: true });
  m.hiddenRadius = 0.5;
  assert.deepEqual(eventVisibleTo(ev, 'red', b), { show: true, coords: false });
  assert.deepEqual(eventVisibleTo({ ...ev, hits: [] }, 'red', b), { show: false, coords: false });
});

test('持ち場の鬼が吹っ飛ばされたら、隠れたまま持ち場へ歩いて戻る（場所は変わらない・鏡写し）', () => {
  const POST = withPotions({
    slots: ['melee', 'melee', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer', 'melee', 'balance'],
    formation: presetFormation('gyorin'), general: 2, strategist: 9,
    schemes: [{ id: 'kakei', slots: [4, 5, 6], at: { dx: 0, dy: 15 } }],
  });
  const b = createBattle({ seed: 1, mapId: 'heigen', red: POST, blue: POST });
  const park = (x) => {
    x.atk = 0; x.holdUntil = Infinity;
    if (x.team === 'red') put(x, 0.5 + x.slot * 2, 0.5); else put(x, 19.5 - x.slot * 2, 39.5);
  };
  const posted = (team) => b.units.filter((x) => x.team === team && x.post);
  const others = b.units.filter((x) => !x.post);
  const atk = new Map(others.map((x) => [x.id, x.atk]));
  others.forEach(park);
  const mirror = () => {
    for (let k = 0; k < 10; k++) {
      const r = u(b, 'red', k);
      const bl = u(b, 'blue', k);
      assert.ok(bl.x === 20 - r.x && bl.y === 40 - r.y && bl.hp === r.hp, `tick ${b.tick} slot ${k}`);
    }
  };
  for (let t = 0; t < 200; t++) { stepBattle(b, {}); mirror(); }
  const place = { ...b.schemePlaces.red[0] };
  const placeBlue = { ...b.schemePlaces.blue[0] };
  for (const x of posted('red')) assert.ok(dist(x, place) <= 1.5, '着いている');
  // 敵の近接が持ち場のそば（戦場の中央の側）で回転斬り（両軍とも鏡写しに）。持ち場の鬼は自軍の側へ飛ばされる
  const sb = u(b, 'blue', 8);
  const sr = u(b, 'red', 8);
  sb.atk = atk.get(sb.id); sb.holdUntil = 0; put(sb, place.x, place.y + 1.5);
  sr.atk = atk.get(sr.id); sr.holdUntil = 0; put(sr, 20 - place.x, 40 - place.y - 1.5);
  stepBattle(b, {});
  mirror();
  assert.equal(evs(b, 'spin').length, 2);
  const away = Math.max(...posted('red').map((x) => dist(x, place)));
  assert.ok(away > 2, `吹っ飛ばされた ${away}`);
  park(sb); park(sr);
  for (let t = 0; t < 120; t++) {
    stepBattle(b, {});
    mirror();
    const seen = visibleEnemyIds(b, 'blue');
    for (const x of posted('red')) assert.ok(!seen.has(x.id), `tick ${b.tick} 見えた`);
  }
  for (const x of posted('red')) assert.ok(dist(x, place) <= 1.5, `戻った ${dist(x, place)}`);
  assert.deepEqual(b.schemePlaces.red[0], place);
  assert.deepEqual(b.schemePlaces.blue[0], placeBlue);
  assert.ok(posted('red').every((x) => x.post && x.holdUntil > b.tick));
});

test('visibleHits：自軍の技の当たりから、見えない敵への当たりを除く（敵の技の当たりは自分の鬼なので全部）', () => {
  const b = mk();
  live(u(b, 'red', 0), 10, 20);
  target(u(b, 'blue', 3), 10, 21);
  target(u(b, 'blue', 4), 11, 20);
  const hidden = target(u(b, 'blue', 5), 9, 20);
  resolveAutoSkills(b);
  const ev = evs(b, 'spin')[0];
  assert.equal(ev.hits.length, 3);
  hidden.hiddenRadius = 0.5;
  assert.deepEqual(visibleHits(ev, 'red', b).map((h) => h.to).sort(), [u(b, 'blue', 3).id, u(b, 'blue', 4).id].sort());
  assert.equal(visibleHits(ev, 'blue', b).length, 3);
});

test('visibleHits：その刻みに倒した敵への当たりは、当たったときに見えていれば残す（見えていなければ除く）', () => {
  const b = mk();
  live(u(b, 'red', 0), 10, 20);
  const dies = target(u(b, 'blue', 3), 10, 21);
  target(u(b, 'blue', 4), 11, 20);
  const hiddenDies = target(u(b, 'blue', 5), 9, 20);
  hiddenDies.hiddenRadius = 0.5; // 当たる前から見えない
  dies.hp = 0.01;
  hiddenDies.hp = 0.01;
  resolveAutoSkills(b);
  assert.equal(dies.alive, false);
  assert.equal(hiddenDies.alive, false);
  const ev = evs(b, 'spin')[0];
  assert.deepEqual(ev.hits.map((h) => [h.to, h.seen]).sort((p, q) => p[0] - q[0]),
    [[dies.id, true], [u(b, 'blue', 4).id, true], [hiddenDies.id, false]].sort((p, q) => p[0] - q[0]));
  assert.deepEqual(visibleHits(ev, 'red', b).map((h) => h.to).sort(), [dies.id, u(b, 'blue', 4).id].sort());
  // 生きている敵は「いま」見えるかで決める（当たったあとに隠れたら除く：いまの場所が分かってしまう）
  u(b, 'blue', 4).hiddenRadius = 0.5;
  assert.deepEqual(visibleHits(ev, 'red', b).map((h) => h.to), [dies.id]);
});

test('visibleHits：出来事がない・hits がないときは空の配列（投げない）', () => {
  const b = mk();
  assert.deepEqual(visibleHits(null, 'red', b), []);
  assert.deepEqual(visibleHits(undefined, 'red', b), []);
  assert.deepEqual(visibleHits({ type: 'autoSkill', team: 'red' }, 'red', b), []);
});

test('よろけ：残っているよろけより短い技が当たっても、短くならない', () => {
  const b = mk();
  live(u(b, 'red', 0), 10, 20);
  const e1 = target(u(b, 'blue', 3), 10, 21);
  target(u(b, 'blue', 4), 11, 20);
  e1.effects.push({ kind: 'root', value: 1, untilTick: b.tick + 50, source: 'auto:stagger' });
  e1.effects = e1.effects.filter((x) => x.source !== 'auto:stagger' || x.untilTick === b.tick + 50);
  resolveAutoSkills(b);
  assert.deepEqual(stag(e1).map((x) => x.untilTick), [b.tick + 50]);
});

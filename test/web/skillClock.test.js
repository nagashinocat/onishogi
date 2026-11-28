// 吹っ飛ばし技の時計（17章）：×1・×2・×3 のどれでも、強射の「光る → 矢 → 着弾 → 吹っ飛ぶ・光る・ドーン！の字・ドーンの音」が
// ひとつの時計（エフェクトの時計 = 戦いの速さで進む）でそろう。回転斬り・盾押しも、回る・飛ぶのが同じ時計で進む
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBattle } from '../../src/sim/battle.js';
import { resolveAutoSkills } from '../../src/sim/autoSkills.js';
import { presetFormation } from '../../src/sim/formations.js';
import { visibleEnemyIds } from '../../src/sim/visibility.js';
import { visibleEvents } from '../../web/src/game/battleLoop.js';
import { nextSpeed, SPEEDS } from '../../web/src/game/speed.js';
import {
  eventSounds, skillSoundPlan, createSkillSoundClock, powerShotChargeName, SFX_NAMES, POWER_IMPACT, POWER_WINDUP, buildSfx,
} from '../../web/src/audio/sfx.js';
import { KNOCK_SECONDS } from '../../web/src/render/rig.js';
import { withPotions } from '../helpers.js';

function stub() {
  const store = {};
  const f = function () {};
  return new Proxy(f, {
    get(_, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.iterator) return function* () {};
      if (k in store) return store[k];
      return stub();
    },
    set(_, k, v) { store[k] = v; return true; },
    apply() { return stub(); },
  });
}
globalThis.document ??= stub();
globalThis.innerWidth ??= 390;
globalThis.innerHeight ??= 844;
const { createEffects } = await import('../../web/src/render/effects.js');
const { createUnitViews, prepareOniTemplates, snapshotUnits } = await import('../../web/src/render/units.js');

const SLOTS = ['melee', 'melee', 'melee', 'balance', 'balance', 'balance', 'ranged', 'ranged', 'ranged', 'healer'];
const ARMY = withPotions({ slots: SLOTS, formation: presetFormation('houen'), general: 0, strategist: 9, schemes: [] });
const put = (x, px, py) => { x.x = px; x.y = py; x.prevX = px; x.prevY = py; };
const u = (b, team, slot) => b.units.find((x) => x.team === team && x.slot === slot);

// 赤の弓（slot 6）が強射、または赤の近接（slot 0）が回転斬り。ほかの鬼は遠くで止まっている
function scene(skill) {
  const b = createBattle({ seed: 1, mapId: 'heigen', red: ARMY, blue: ARMY });
  b.units.forEach((x, i) => { x.atk0 = x.atk; x.atk = 0; x.holdUntil = Infinity; put(x, 0.5 + (i % 10) * 2, x.team === 'red' ? 0.5 : 39.5); });
  const m = u(b, 'red', skill === 'powerShot' ? 6 : 0);
  m.atk = m.atk0; m.holdUntil = 0; put(m, 10, 20);
  const foe = u(b, 'blue', 3); put(foe, 10, skill === 'powerShot' ? 24 : 21.5);
  if (skill === 'spin') put(u(b, 'blue', 4), 11.5, 20); // 回転斬りは、まわりに2体から
  const prev = snapshotUnits(b.units);
  const visBefore = visibleEnemyIds(b, 'red');
  resolveAutoSkills(b);
  const events = b.events.filter((e) => e.type === 'autoSkill');
  assert.deepEqual(events.map((e) => e.skill), [skill]);
  return { b, m, foe, prev, visBefore, shown: visibleEvents(events, 'red', b) };
}

// battle.js の1フレームと同じ順番：刻みの出来事 → fx.onEvents・音 → fx.update(dt × 速さ) → units.update（fx の時計）→ 予約した音
function run(skill, speed, { fps = 60, frames = 90 } = {}) {
  const s = scene(skill);
  const models = prepareOniTemplates(new Map());
  const impacts = [];
  const fx = createEffects(new THREE.Group(), 'red', { onPowerImpact: (t) => impacts.push(t) });
  const views = createUnitViews(new THREE.Group(), models, s.b, 'red');
  const played = [];
  let real = 10;
  const sounds = createSkillSoundClock((name) => played.push({ name, real }));
  const curr = snapshotUnits(s.b.units);
  const vis = visibleEnemyIds(s.b, 'red');
  views.update(s.prev, s.prev, 1, [], real, s.visBefore, fx.clock(), fx.clock());
  const t0 = real;
  const out = { impactReal: null, knockReal: null, hitReal: null, actionEndReal: null, knockEndReal: null, played, t0 };
  const dt = 1 / fps;
  for (let k = 0; k < frames; k++) {
    real += dt;
    const events = k === 0 ? s.shown : [];
    const fxAt = fx.clock();
    if (k === 0) {
      fx.onEvents(events, s.b, vis);
      const byId = new Map(s.b.units.map((x) => [x.id, x]));
      for (const [name] of eventSounds(events, { own: 'red', byId, seen: (x) => x.team === 'red' || vis.has(x.id) })) {
        for (const [n, delay] of skillSoundPlan(name, speed)) sounds.add(n, fxAt + delay);
      }
    }
    const before = impacts.length;
    fx.update(dt * speed);
    if (impacts.length > before && out.impactReal === null) out.impactReal = real;
    views.update(s.prev, curr, 1, events, real, vis, fx.clock(), fxAt);
    sounds.flush(fx.clock());
    const tv = views.views.get(s.foe.id);
    const cv = views.views.get(s.m.id);
    if (out.knockReal === null && tv.knockPose.p > 0 && tv.knock) out.knockReal = real;
    if (out.hitReal === null && tv.skillHitAt <= fx.clock()) out.hitReal = real;
    if (out.knockReal !== null && out.knockEndReal === null && tv.knock === null) out.knockEndReal = real;
    if (k > 0 && out.actionEndReal === null && cv.action === null) out.actionEndReal = real;
  }
  views.dispose();
  fx.dispose();
  return out;
}

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a.toFixed(3)} vs ${b.toFixed(3)}`);

for (const speed of [1, 2, 3]) {
  test(`強射 ×${speed}：吹っ飛ぶ・光る・ドーンの音が、矢の届くとき（POWER_IMPACT / ${speed} 秒）にそろう`, () => {
    const dt = 1 / 60;
    const r = run('powerShot', speed);
    assert.ok(r.impactReal !== null, 'the arrow lands');
    close(r.impactReal - r.t0, POWER_IMPACT / speed, dt + 1e-9, 'arrow lands on the battle clock');
    assert.ok(r.knockReal !== null && r.hitReal !== null, 'the target tumbles and flashes');
    close(r.knockReal, r.impactReal, 1e-9, 'tumble starts when the arrow lands');
    close(r.hitReal, r.impactReal, 1e-9, 'hit flash starts when the arrow lands');
    const boom = r.played.find((p) => p.name === 'powerShotHit');
    assert.ok(boom, 'boom sound plays');
    close(boom.real, r.impactReal, 1e-9, 'boom sound when the arrow lands');
    // 溜めの音は、速さに合わせた短いもの（溜めの光と同じ長さ）。ドーンは着弾の予約だけで、溜めの音には入っていない
    const charge = r.played.find((p) => p.name.startsWith('powerShotCharge'));
    assert.equal(charge?.name, powerShotChargeName(speed));
    close(charge.real, r.t0 + dt, 1e-9, 'charge sound right away');
    assert.equal(r.played.filter((p) => p.name === 'powerShotHit').length, 1);
    // 吹っ飛ぶ長さも、戦いの速さで縮む
    close(r.knockEndReal - r.knockReal, KNOCK_SECONDS.powerShot / speed, dt + 1e-9, 'tumble length follows the battle speed');
  });
}

test('強射：フレームが遅い（エフェクトの時計が 0.1 秒で止まる）ときも、吹っ飛ぶ・ドーンは矢と同じフレーム', () => {
  for (const speed of [1, 2, 3]) {
    const r = run('powerShot', speed, { fps: 12, frames: 30 });
    assert.ok(r.impactReal !== null);
    close(r.knockReal, r.impactReal, 1e-9, `tumble ×${speed}`);
    close(r.played.find((p) => p.name === 'powerShotHit').real, r.impactReal, 1e-9, `boom ×${speed}`);
  }
});

test('回転斬り ×1・×2・×3：回る・吹っ飛ぶは技の刻みにはじまり、長さは戦いの速さで縮む', () => {
  const dt = 1 / 60;
  for (const speed of [1, 2, 3]) {
    const r = run('spin', speed);
    close(r.knockReal, r.t0 + dt, 1e-9, `spin tumble starts at once ×${speed}`);
    close(r.knockEndReal - r.knockReal, KNOCK_SECONDS.spin / speed, dt + 1e-9, `spin tumble length ×${speed}`);
    assert.ok(r.actionEndReal !== null, 'spin action ends');
    assert.deepEqual(r.played.map((p) => p.name), ['spin'], `spin sound plays at once (no wait) ×${speed}`);
  }
});

test('音の予定：強射は溜め（速さに合わせて短く）と、POWER_IMPACT 後のドーン。ほかの音はすぐ', () => {
  assert.deepEqual(skillSoundPlan('powerShot', 1), [['powerShotCharge', 0], ['powerShotHit', POWER_IMPACT]]);
  assert.deepEqual(skillSoundPlan('powerShot', 2), [['powerShotCharge2', 0], ['powerShotHit', POWER_IMPACT]]);
  assert.deepEqual(skillSoundPlan('powerShot', 3), [['powerShotCharge3', 0], ['powerShotHit', POWER_IMPACT]]);
  assert.deepEqual(skillSoundPlan('powerShotHit', 3), [['powerShotHit', 0]]);
  assert.deepEqual(skillSoundPlan('spin', 3), [['spin', 0]]);
  for (const n of ['powerShotCharge', 'powerShotCharge2', 'powerShotCharge3', 'powerShot']) assert.ok(SFX_NAMES.includes(n), n);
  // 溜めの音の長さ：光る長さ（POWER_WINDUP / 速さ）に、放つヒュッの分だけ
  const lens = [1, 2, 3].map((k) => buildSfx(powerShotChargeName(k), stub(), stub(), 0));
  assert.ok(lens[0] > lens[1] && lens[1] > lens[2], `shorter at higher speed: ${lens}`);
  assert.ok(lens[2] < POWER_WINDUP / 3 + 0.2);
  // 予約の時計：時刻が来たものだけ、入れた順に鳴らす。止まっているあいだ（時計が進まない）は鳴らさない
  const got = [];
  const q = createSkillSoundClock((n) => got.push(n));
  q.add('b', 1.0); q.add('a', 0.5); q.add('c', 2);
  q.flush(0.4); assert.deepEqual(got, []);
  q.flush(0.4); assert.deepEqual(got, []);
  q.flush(1.0); assert.deepEqual(got, ['a', 'b']);
  q.flush(5); assert.deepEqual(got, ['a', 'b', 'c']);
});

test('速さのボタン：×1 → ×2 → ×3 → ×1', () => {
  assert.deepEqual(SPEEDS, [1, 2, 3]);
  let s = 1;
  const seen = [];
  for (let i = 0; i < 4; i++) { s = nextSpeed(s); seen.push(s); }
  assert.deepEqual(seen, [2, 3, 1, 2]);
});

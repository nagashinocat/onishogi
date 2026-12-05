import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grantKoban, withoutKobanMark } from '../../web/src/game/kobanGrant.js';
import { loadWardrobe } from '../../web/src/game/wardrobe.js';
import { isCleared, createMemoryStorage } from '../../web/src/game/clears.js';

const battle = {
  units: [
    { id: 'r0', team: 'red', slot: 0, role: 'melee', isGeneral: false, alive: true, kills: 1 },
    { id: 'b0', team: 'blue', slot: 0, role: 'melee', isGeneral: true, alive: false, kills: 0 },
  ],
  events: [{ tick: 1, type: 'kill', from: 'r0', to: 'b0' }],
};
const mk = () => ({ ws: createMemoryStorage(), cs: createMemoryStorage() });
const koban = (s) => loadWardrobe(s.ws).koban;
const opts = (s) => ({ wardrobeStorage: s.ws, clearsStorage: s.cs });
const stage = { id: 'test-stage-x' };

test('同じ params を2回開いても1度だけ足す', () => {
  const s = mk();
  const params = { stage, battle, myTeam: 'red' };
  assert.equal(grantKoban(params, 'win', opts(s)), 70);
  assert.equal(grantKoban(params, 'win', opts(s)), 70);
  assert.equal(koban(s), 70);
});

test('「もう一度」の params では、また足す（初クリアではないので 30）', () => {
  const s = mk();
  const first = { stage, battle, myTeam: 'red' };
  grantKoban(first, 'win', opts(s));
  const rematch = withoutKobanMark({ ...first, kobanGiven: first.kobanGiven });
  assert.equal('kobanGiven' in rematch, false);
  assert.equal(grantKoban({ ...rematch }, 'win', opts(s)), 30);
  assert.equal(koban(s), 100);
});

test('初クリアは markCleared の前に見る（1回目 +40、クリアの印がつく）', () => {
  const s = mk();
  assert.equal(isCleared(stage.id, s.cs), false);
  assert.equal(grantKoban({ stage, battle: { units: [], events: [] }, myTeam: 'red' }, 'win', opts(s)), 60);
  assert.equal(isCleared(stage.id, s.cs), true);
});

test('負けは5・果たし状の勝ちは20', () => {
  const s = mk();
  assert.equal(grantKoban({ stage, battle, myTeam: 'red' }, 'lose', opts(s)), 5);
  assert.equal(grantKoban({ challenge: {}, battle, myTeam: 'red' }, 'win', opts(s)), 20);
});

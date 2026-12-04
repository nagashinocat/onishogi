// 戦場の名札をいつ見せるか（game/nameTags.js）：タップの当たり、出す長さ、早めに消す、名乗り、tagsOn
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNamedUnit, createTagShow, tapAction, TAG_HOLD, ROLL_CALL, TAG_FADE, TAG_POP, TAP_RADIUS_PX } from '../../web/src/game/nameTags.js';

const c = (id, x, y, o = {}) => ({ id, x, y, own: true, named: true, alive: true, ...o });

test('pickNamedUnit：半径以内のいちばん近い自軍・名前あり・生きている鬼。相手・名前なし・死んだ鬼は見ない', () => {
  const cands = [c(1, 100, 100), c(2, 120, 100), c(3, 105, 100, { own: false }), c(4, 104, 100, { named: false }), c(5, 103, 100, { alive: false })];
  assert.equal(pickNamedUnit(cands, 112, 100), 2);
  assert.equal(pickNamedUnit(cands, 106, 100), 1, '相手・名前なし・死んだ鬼がもっと近くても選ばない');
  assert.equal(pickNamedUnit(cands, 100 + TAP_RADIUS_PX - 1, 100), 2);
  assert.equal(pickNamedUnit(cands, 120 + TAP_RADIUS_PX + 1, 100), null, '半径の外');
  assert.equal(pickNamedUnit([c(7, 0, 0, { own: false })], 0, 0), null, '相手は名札を出さない');
  // 1体に点が2つ（頭・胴）でも、近いほうの点で決まる
  assert.equal(pickNamedUnit([c(1, 0, 0), c(1, 0, 60), c(2, 0, 40)], 0, 55), 1);
  assert.equal(TAP_RADIUS_PX, 44);
});

test('createTagShow：タップで TAG_HOLD 秒出て TAG_FADE 秒で消える。出るときは TAG_POP 秒で濃くなる', () => {
  const s = createTagShow({ tagsOn: true });
  assert.equal(s.alpha(1, 0), 0);
  assert.equal(s.any(0), false);
  assert.equal(s.tap(1, 10), true);
  assert.ok(s.alpha(1, 10 + TAG_POP / 2) > 0 && s.alpha(1, 10 + TAG_POP / 2) < 1);
  assert.equal(s.alpha(1, 11), 1);
  assert.equal(s.alpha(1, 10 + TAG_HOLD), 1);
  const mid = s.alpha(1, 10 + TAG_HOLD + TAG_FADE / 2);
  assert.ok(mid > 0.4 && mid < 0.6);
  assert.equal(s.any(10 + TAG_HOLD + TAG_FADE - 0.01), true);
  assert.equal(s.alpha(1, 10 + TAG_HOLD + TAG_FADE), 0);
  assert.equal(s.any(10 + TAG_HOLD + TAG_FADE + 0.01), false);
});

test('createTagShow：同じ鬼をもう一度タップすると早めに消え、ほかの鬼はそれぞれの時計で出る', () => {
  const s = createTagShow({ tagsOn: true });
  s.tap(1, 0);
  s.tap(2, 0.5);
  assert.equal(s.tap(1, 1), false, '出ている札のタップは消す');
  assert.ok(s.alpha(1, 1 + TAG_FADE / 2) < 1);
  assert.equal(s.alpha(1, 1 + TAG_FADE), 0);
  assert.equal(s.alpha(2, 1 + TAG_FADE), 1, 'ほかの札は出たまま');
  assert.equal(s.alpha(2, 0.5 + TAG_HOLD + TAG_FADE), 0);
  // 消えたあとにまたタップすれば、また出る
  assert.equal(s.tap(1, 5), true);
  assert.equal(s.alpha(1, 6), 1);
  assert.equal(s.tap(null, 6), false);
});

test('createTagShow：始まりの名乗りは名前のある札をみな ROLL_CALL 秒出す。名乗り中のタップはその札を消す', () => {
  const s = createTagShow({ tagsOn: true });
  s.rollCall([1, 2, 3], 100);
  assert.equal(s.rollFrom, 100);
  for (const id of [1, 2, 3]) assert.equal(s.alpha(id, 101), 1);
  assert.equal(s.alpha(4, 101), 0);
  s.tap(2, 101);
  assert.equal(s.alpha(2, 101 + TAG_FADE), 0);
  assert.equal(s.alpha(1, 100 + ROLL_CALL), 1);
  assert.equal(s.alpha(1, 100 + ROLL_CALL + TAG_FADE), 0);
  assert.equal(s.any(100 + ROLL_CALL + TAG_FADE + 0.01), false);
});

test('createTagShow：tagsOn が false なら、名乗りもタップも何も出さない', () => {
  const s = createTagShow({ tagsOn: false });
  s.rollCall([1, 2], 0);
  assert.equal(s.tap(1, 0.5), false);
  assert.equal(s.alpha(1, 1), 0);
  assert.equal(s.alpha(2, 1), 0);
  assert.equal(s.any(1), false);
});

test('tapAction：自軍の名前のある鬼に当たれば名札だけ（移動しない）。当たらなければ今までどおり移動。カードが開いていれば閉じるだけ', () => {
  assert.equal(tapAction({ hitNamed: true, canOrder: true }), 'name', '当たり → 名札だけ、移動の指示は出さない');
  assert.equal(tapAction({ hitNamed: false, canOrder: true }), 'order', '外れ（名前のない自軍・相手・地面）→ 今までどおり移動');
  assert.equal(tapAction({ hitNamed: true, canOrder: false }), 'name', '一時停止中・試合のあとも名札は出せる');
  assert.equal(tapAction({ hitNamed: false, canOrder: false }), 'none');
  assert.equal(tapAction({ hitNamed: true, canOrder: true, skillsOpen: true }), 'close-skills', 'カードを閉じるタップは名札を出さない');
  assert.equal(tapAction({ hitNamed: false, canOrder: true, skillsOpen: true }), 'close-skills');
  assert.equal(tapAction({ hitNamed: true, canOrder: false, skillsOpen: true }), 'name');
});

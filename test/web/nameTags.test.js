// 戦場の名札をいつ見せるか（game/nameTags.js）：タップの当たり、出す長さ、早めに消す、名乗り、tagsOn
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNamedUnit, createTagShow, tapAction, TAG_HOLD, ROLL_CALL, TAG_FADE, TAG_POP, TAP_HALF_W_PX, TAP_PAD_PX } from '../../web/src/game/nameTags.js';

// 足 (x, y) から頭 (x, y - 40) まで、高さ 40 px の鬼
const c = (id, x, y, o = {}) => ({ id, fx: x, fy: y, hx: x, hy: y - 40, own: true, named: true, alive: true, ...o });

test('pickNamedUnit：当たりは体（足から頭までのたて長の楕円）だけ。体の横は外れ。自軍・名前あり・生きている鬼だけ、近いほう', () => {
  const u = c(1, 100, 200);
  assert.equal(pickNamedUnit([u], 100, 180), 1, '体のまん中');
  assert.equal(pickNamedUnit([u], 100, 200 + TAP_PAD_PX - 1), 1, '足もと');
  assert.equal(pickNamedUnit([u], 100, 160 - TAP_PAD_PX + 1), 1, '頭のてっぺん');
  assert.equal(pickNamedUnit([u], 100 + TAP_HALF_W_PX - 1, 180), 1, '体の横はし');
  assert.equal(pickNamedUnit([u], 100 + TAP_HALF_W_PX + 2, 180), null, '体のすぐ横は外れ（移動になる）');
  assert.equal(pickNamedUnit([u], 100, 160 - TAP_PAD_PX - 4), null, '頭の上は外れ');
  assert.equal(pickNamedUnit([u], 100, 200 + TAP_PAD_PX + 4), null, '足の下は外れ');
  assert.equal(pickNamedUnit([u], 118, 162), null, '楕円の角の外は外れ');
  const cands = [c(1, 100, 200), c(2, 120, 200), c(3, 108, 200, { own: false }), c(4, 108, 200, { named: false }), c(5, 108, 200, { alive: false })];
  assert.equal(pickNamedUnit(cands, 113, 180), 2, 'となりあう2体は近いほう');
  assert.equal(pickNamedUnit(cands, 107, 180), 1, '相手・名前なし・死んだ鬼がもっと近くても選ばない');
  assert.equal(pickNamedUnit([c(7, 0, 0, { own: false })], 0, -20), null, '相手は名札を出さない');
  assert.ok(TAP_HALF_W_PX >= 20 && TAP_HALF_W_PX <= 24);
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

test('createTagShow：消えるとちゅう・出るとちゅうのタップは、いまの薄さから続ける（0 からやり直さない）', () => {
  const s = createTagShow({ tagsOn: true });
  s.tap(1, 0);
  const t = TAG_HOLD + TAG_FADE / 2; // 消えるとちゅう
  const a = s.alpha(1, t);
  assert.ok(a > 0.3 && a < 0.7);
  assert.equal(s.tap(1, t), true, '消えるとちゅうのタップは、また出す');
  assert.ok(Math.abs(s.alpha(1, t) - a) < 1e-9, 'いまの薄さから');
  assert.ok(s.alpha(1, t + 0.01) > a, '濃くなっていく');
  assert.equal(s.alpha(1, t + TAG_POP), 1);
  // 出るとちゅうに消す：いまの薄さから下がる
  s.tap(2, 10);
  const b = s.alpha(2, 10 + TAG_POP / 2);
  s.tap(2, 10 + TAG_POP / 2);
  assert.ok(Math.abs(s.alpha(2, 10 + TAG_POP / 2) - b) < 1e-9);
  assert.ok(s.alpha(2, 10 + TAG_POP / 2 + 0.01) < b);
});

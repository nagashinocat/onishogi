// 戦場の名札をいつ見せるか（DOM・three なし）。
//  ふだんは隠す。自軍の名前のある鬼をタップすると、その鬼の札が HOLD 秒出て、FADE 秒で消える（実時間。×2・×3 でも同じ長さ）。
//  同じ鬼をもう一度タップすると早めに消す。ほかの鬼をタップすると、その鬼の札も出る（それぞれの時計で、いくつでも）。
//  戦いの始まりには、名前のある札をみな ROLL_CALL 秒だけ出す（出陣の名乗り）。tagsOn が false なら、何も出さない
export const TAG_HOLD = 3; // タップで出した札の長さ（秒）
export const ROLL_CALL = 2.5; // 始まりの名乗りの長さ（秒）
export const TAG_FADE = 0.35; // 消えるときの長さ（秒）
export const TAG_POP = 0.15; // 出るときの長さ（秒）
export const TAP_HALF_W_PX = 22; // タップの当たり：体のまわりのたて長の楕円の、横の半分（CSS 画素）
export const TAP_PAD_PX = 6; // 楕円の上下のゆとり（足の下・頭の上、CSS 画素）

// cands：{ id, fx, fy（足）, hx, hy（頭のてっぺん）、画面の CSS 画素, own, named, alive } の並び。
// 当たりは足から頭までのたて長の楕円（横の半分 halfW、上下に pad のゆとり）。楕円の中の、自軍・名前あり・生きている鬼のうち、
// 楕円の中心にいちばん近い（楕円で測った近さ）もの。なければ null
export function pickNamedUnit(cands, px, py, halfW = TAP_HALF_W_PX, pad = TAP_PAD_PX) {
  let best = null, bd = 1;
  for (const c of cands) {
    if (!c || !c.own || !c.named || !c.alive) continue;
    const ax = c.hx - c.fx, ay = c.hy - c.fy;
    const len = Math.hypot(ax, ay) || 1;
    const ux = ax / len, uy = ay / len; // 足 → 頭
    const cx = (c.fx + c.hx) / 2, cy = (c.fy + c.hy) / 2;
    const dx = px - cx, dy = py - cy;
    const along = dx * ux + dy * uy, across = dx * -uy + dy * ux;
    const d = (along / (len / 2 + pad)) ** 2 + (across / halfW) ** 2;
    if (d <= bd) { bd = d; best = c.id; }
  }
  return best;
}

// 札ごとの「いつまで出すか」。alpha(id, now) は 0..1（出る・消えるあいだは途中の値）
export function createTagShow({ tagsOn = true } = {}) {
  const until = new Map(); // id → { from, to }（出しはじめ・消えはじめの時刻）
  let rollFrom = null;
  let last = -Infinity; // いちばん遅く消えおわる時刻（any を毎フレーム軽く答える）
  const keep = (to) => { last = Math.max(last, to + TAG_FADE); };
  function alphaOf(id, now) {
    const s = until.get(id);
    if (!s) return 0;
    if (now >= s.to + TAG_FADE) { until.delete(id); return 0; }
    if (now < s.from) return 0;
    const pop = Math.min(1, (now - s.from) / TAG_POP);
    const fade = now <= s.to ? 1 : 1 - (now - s.to) / TAG_FADE;
    return Math.max(0, Math.min(pop, fade));
  }
  return {
    // 始まりの名乗り（ids：名前のある自軍の鬼）
    rollCall(ids, now) {
      if (!tagsOn) return;
      rollFrom = now;
      for (const id of ids) until.set(id, { from: now, to: now + ROLL_CALL });
      keep(now + ROLL_CALL);
    },
    // タップ：出ていれば早めに消す（消えはじめる）、出ていなければ出す。戻り値は出したら true
    // 出る・消えるとちゅうのタップは、いまの薄さから続ける（0 からやり直してちらつかない）
    tap(id, now) {
      if (!tagsOn || id === null || id === undefined) return false;
      const s = until.get(id);
      const a = s ? alphaOf(id, now) : 0;
      if (s && now < s.to) { s.to = now - (1 - a) * TAG_FADE; return false; } // 出ている（出るところも）→ いまの薄さから消す
      until.set(id, { from: now - a * TAG_POP, to: now + TAG_HOLD });
      keep(now + TAG_HOLD);
      return true;
    },
    alpha: alphaOf,
    // いま出ている札があるか（なければ名札の並べかえを省ける）
    any(now) {
      return now < last;
    },
    get rollFrom() { return rollFrom; },
    clear() { until.clear(); last = -Infinity; },
  };
}

// 戦場のタップで何をするか（battle.js）：
//  開いた陣形技のカードがあれば閉じるだけ（指示が出せるとき）。自軍の名前のある鬼に当たれば名札だけ（移動の指示は出さない：
//  自分の軍の上へ動かしても意味がない）。当たらなければ今までどおり（指示が出せれば移動）。
//  hitNamed：その点の近くに自軍の名前のある鬼がいるか。戻り値 'close-skills' | 'name' | 'order' | 'none'
export function tapAction({ hitNamed = false, canOrder = false, skillsOpen = false } = {}) {
  if (canOrder && skillsOpen) return 'close-skills';
  if (hitNamed) return 'name';
  return canOrder ? 'order' : 'none';
}

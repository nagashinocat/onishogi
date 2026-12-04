// 戦場の名札をいつ見せるか（DOM・three なし）。
//  ふだんは隠す。自軍の名前のある鬼をタップすると、その鬼の札が HOLD 秒出て、FADE 秒で消える（実時間。×2・×3 でも同じ長さ）。
//  同じ鬼をもう一度タップすると早めに消す。ほかの鬼をタップすると、その鬼の札も出る（それぞれの時計で、いくつでも）。
//  戦いの始まりには、名前のある札をみな ROLL_CALL 秒だけ出す（出陣の名乗り）。tagsOn が false なら、何も出さない
export const TAG_HOLD = 3; // タップで出した札の長さ（秒）
export const ROLL_CALL = 2.5; // 始まりの名乗りの長さ（秒）
export const TAG_FADE = 0.35; // 消えるときの長さ（秒）
export const TAG_POP = 0.15; // 出るときの長さ（秒）
export const TAP_RADIUS_PX = 44; // タップの当たりの半径（CSS 画素）

// cands：{ id, x, y（画面の CSS 画素：頭・胴の点）, own, named, alive } の並び（点は1体にいくつあってもよい）。
// (px, py) から radius 以内の、自軍・名前あり・生きている鬼のうち、いちばん近いものの id。なければ null
export function pickNamedUnit(cands, px, py, radius = TAP_RADIUS_PX) {
  let best = null, bd = radius * radius;
  for (const c of cands) {
    if (!c || !c.own || !c.named || !c.alive) continue;
    const d = (c.x - px) ** 2 + (c.y - py) ** 2;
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
  return {
    // 始まりの名乗り（ids：名前のある自軍の鬼）
    rollCall(ids, now) {
      if (!tagsOn) return;
      rollFrom = now;
      for (const id of ids) until.set(id, { from: now, to: now + ROLL_CALL });
      keep(now + ROLL_CALL);
    },
    // タップ：出ていれば早めに消す（消えはじめる）、出ていなければ出す。戻り値は出したら true
    tap(id, now) {
      if (!tagsOn || id === null || id === undefined) return false;
      const s = until.get(id);
      if (s && now < s.to) { s.to = now; return false; } // 出ている（出るところも）→ 消しはじめる
      until.set(id, { from: now, to: now + TAG_HOLD });
      keep(now + TAG_HOLD);
      return true;
    },
    alpha(id, now) {
      const s = until.get(id);
      if (!s) return 0;
      if (now >= s.to + TAG_FADE) { until.delete(id); return 0; }
      if (now < s.from) return 0;
      const pop = Math.min(1, (now - s.from) / TAG_POP);
      const fade = now <= s.to ? 1 : 1 - (now - s.to) / TAG_FADE;
      return Math.max(0, Math.min(pop, fade));
    },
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

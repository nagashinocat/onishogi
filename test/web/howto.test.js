import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOWTO_PAGES, HOWTO_CREDIT } from '../../web/src/game/howtoPages.js';
import { MOVE_ORDER_COOLDOWN, TICKS_PER_SEC, TIME_LIMIT_TICKS, ULTIMATE_RULES } from '../../src/sim/constants.js';

test('遊び方：作戦と戦闘の両方の章があり、決められた話題をすべて説明する', () => {
  const parts = new Set(HOWTO_PAGES.map((p) => p.part));
  assert.deepEqual([...parts], ['作戦', '戦闘']);
  const all = HOWTO_PAGES.map((p) => `${p.title} ${p.lines.join(' ')}`).join(' ');
  for (const word of ['編成', '陣形', '将', '軍師', '計略', '薬', '必殺技', 'タップ', '勝ち']) {
    assert.ok(all.includes(word), `「${word}」の説明がない`);
  }
  const sakusen = HOWTO_PAGES.filter((p) => p.part === '作戦').map((p) => p.title + p.lines.join('')).join('');
  for (const w of ['編成', '陣形', '将', '軍師', '計略', '薬', '必殺技']) assert.ok(sakusen.includes(w), `作戦の章に「${w}」がない`);
  const sentou = HOWTO_PAGES.filter((p) => p.part === '戦闘').map((p) => p.title + p.lines.join('')).join('');
  for (const w of ['タップ', '計略', '必殺技', '勝ち']) assert.ok(sentou.includes(w), `戦闘の章に「${w}」がない`);
});

test('遊び方：計画6のしくみ（動きの優先・計略の場所・号令・陣形技）のページがある', async () => {
  const { RALLY_DURATION, RALLY_COOLDOWN } = await import('../../src/sim/constants.js');
  const stance = pageText('動きの優先');
  for (const w of ['剣', '旗', '盾', 'ハート', '自動']) assert.ok(stance.includes(w), `動きの優先に「${w}」がない`);
  assert.ok(pageText('計略の場所').includes('地図をタップ'));
  const rally = pageText('号令');
  assert.ok(rally.includes(`${RALLY_DURATION / TICKS_PER_SEC}秒`) && rally.includes(`${RALLY_COOLDOWN / TICKS_PER_SEC}秒`));
  assert.ok(pageText('陣形技').includes('1回ずつ'));
  assert.ok(pageText('陣形').includes('「陣形の型」を1つ選べます'));
  // 計略は場所をタップしない（仕掛けた場所で発動）
  assert.ok(!pageText('計略と必殺技').includes('場所をタップ'));
  assert.ok(HOWTO_PAGES.find((p) => p.title === '号令').part === '戦闘' && HOWTO_PAGES.find((p) => p.title === '計略の場所').part === '作戦');
});

test('遊び方：数字はシミュレーションの決まりと同じ', () => {
  const all = HOWTO_PAGES.map((p) => p.lines.join(' ')).join(' ');
  assert.ok(all.includes(`${MOVE_ORDER_COOLDOWN / TICKS_PER_SEC}秒`));
  assert.ok(all.includes(`${TIME_LIMIT_TICKS / TICKS_PER_SEC / 60}分`));
  assert.ok(all.includes(`${ULTIMATE_RULES.minCount}体`));
});

test('遊び方：各ページは短く（4行まで・1行21字まで＝390pxの画面で1行に収まる）、図の種類がある', () => {
  assert.ok(HOWTO_PAGES.length >= 6 && HOWTO_PAGES.length <= 16); // 16 個の点が 375px の画面に収まる（22px ずつ＝352px）
  for (const p of HOWTO_PAGES) {
    assert.ok(p.title && p.title.length <= 12, p.title);
    assert.ok(p.lines.length >= 1 && p.lines.length <= 4, p.title);
    for (const l of p.lines) if (l !== HOWTO_CREDIT) assert.ok([...l].length <= 21, `${p.title}: ${l}`);
    assert.equal(typeof p.art, 'string');
  }
  assert.equal(new Set(HOWTO_PAGES.map((p) => p.art)).size, HOWTO_PAGES.length);
});

test('遊び方：吹っ飛ばし技（17章）の3つを1ページで。数字は決まりから', async () => {
  const { AUTO_SKILLS } = await import('../../src/sim/constants.js');
  const p = HOWTO_PAGES.find((x) => x.title === '吹っ飛ばし技');
  assert.ok(p && p.part === '戦闘');
  const t = p.lines.join('');
  for (const w of ['自動', '回転斬り', 'ブンッ！', '盾押し', 'ドンッ！', '強射', 'ドーン！']) assert.ok(t.includes(w), `「${w}」がない`);
  assert.ok(t.includes(`敵${AUTO_SKILLS.spin.triggerCount}体`));
  assert.ok(t.includes(`${AUTO_SKILLS.powerShot.cooldownTicks / TICKS_PER_SEC}秒に1回`));
  assert.equal(HOWTO_PAGES.length, 16);
});

const pageText = (title) => {
  const p = HOWTO_PAGES.find((x) => x.title === title);
  assert.ok(p, `「${title}」のページがない`);
  return p.lines.join('');
};

test('遊び方：遊んでいて引っかかる決まりを、そのまま書いている', () => {
  // 勝ち方：将・砦・全滅の3つと、時間切れ
  const win = pageText('勝ち方');
  for (const w of ['将を討つ', '砦を落とす', '全滅']) assert.ok(win.includes(w), `勝ち方に「${w}」がない`);
  // 必殺技：将・軍師をのぞいて同じ役職が5体、押す時に5体とも生き残っていること
  const ult = pageText('必殺技');
  assert.ok(ult.includes('将・軍師をのぞいて'));
  assert.ok(ult.includes(`押す時に${ULTIMATE_RULES.minCount}体とも生き残っている`));
  // 計略：軍師が要る、軍師か割り振った鬼が倒れると使えない
  const sch = pageText('計略と薬');
  assert.ok(sch.includes('計略には軍師と、割り振った鬼が必要'));
  assert.ok(sch.includes('軍師か鬼が倒れると、その計略は使えない'));
  // 薬：毒と火薬は1体まで
  assert.ok(sch.includes('毒と火薬は1体まで'));
  // 将：ヒーラーは将にできない
  assert.ok(pageText('将と軍師').includes('ヒーラーは将にできません'));
});

test('遊び方：計画7の地形（深い川・浅瀬・橋・坂・茂み）と城攻め（城壁・門）のページがある', async () => {
  const { TERRAIN_RULES } = await import('../../src/sim/constants.js');
  const t = pageText('地形');
  for (const w of ['深い川', '浅瀬', '橋', '落', '坂', '茂み', `${TERRAIN_RULES.bushSightRange}m`]) assert.ok(t.includes(w), `地形に「${w}」がない`);
  const c = pageText('城攻め');
  for (const w of ['城壁', '門', `${TERRAIN_RULES.gateHp}`]) assert.ok(c.includes(w), `城攻めに「${w}」がない`);
  assert.equal(HOWTO_PAGES.find((p) => p.title === '地形').part, '戦闘');
  assert.equal(HOWTO_PAGES.at(-1).title, '勝ち方');
});

test('遊び方：号令の図の文字は、戦闘画面の号令ボタンと同じ（rallyLabel）', async () => {
  const { readFileSync } = await import('node:fs');
  const { rallyLabel } = await import('../../web/src/game/text.js');
  const src = readFileSync(new URL('../../web/src/screens/howto.js', import.meta.url), 'utf8');
  const art = src.slice(src.indexOf('  rally() {'), src.indexOf('  skill() {'));
  assert.ok(art.includes('rallyLabel(k)'), '号令の図が rallyLabel を使っていない');
  for (const old of ["'砦守れ'", "'味方守れ'", "'かかれ'"]) assert.ok(!art.includes(old), `号令の図に古い文字 ${old} が残っている`);
  assert.deepEqual(['attack', 'siege', 'guardFort', 'guardAlly'].map(rallyLabel), ['かかれ！', '砦へ！', '砦を守れ', '味方を守れ']);
});

test('遊び方：動きの優先のページは、軍を分けると弱いことを1行で伝える', () => {
  assert.ok(pageText('動きの優先').includes('軍を分けると、まとまった敵に弱い'));
});

test('城攻めの守りかたのヒント：門の外の弓には剣（敵兵優先）で打って出る（遊び方とステージ6）', async () => {
  const { stageById } = await import('../../web/src/game/stages.js');
  assert.ok(pageText('城攻め').includes('門の外の弓には剣で打って出よう'));
  assert.ok(stageById('s6').story.includes('剣（敵兵優先）で打って出よう'));
});

test('遊び方：いちばん最後の行は音色のクレジット', () => {
  assert.equal(HOWTO_CREDIT, '音色：FluidR3 GM（Frank Wen）CC BY 3.0（creativecommons.org/licenses/by/3.0/）・必要な音だけ切り出して使用');
  assert.equal(HOWTO_PAGES.at(-1).lines.at(-1), HOWTO_CREDIT);
  assert.equal(HOWTO_PAGES.flatMap((p) => p.lines).filter((l) => l === HOWTO_CREDIT).length, 1);
});

test('遊び方：小判・福引・着せかえのページ（計画10）。景品は見た目だけ・名前は自分の画面だけ。最後のページは勝ち方のまま', async () => {
  const { PULL_COST } = await import('../../web/src/game/fukubiki.js');
  const p = HOWTO_PAGES.find((x) => x.title === '小判と福引');
  assert.ok(p, '「小判と福引」のページがない');
  assert.equal(p.part, '戦闘');
  const t = p.lines.join('');
  for (const w of ['小判', '福引', '景品', '見た目だけ', '強さは変わらない', '名前と着せかえは自分の画面だけ', '作戦コードには入りません', `${PULL_COST}`]) assert.ok(t.includes(w), `「${w}」がない`);
  assert.equal(HOWTO_PAGES.at(-1).title, '勝ち方');
  assert.equal(HOWTO_PAGES.indexOf(p), HOWTO_PAGES.length - 2);
});

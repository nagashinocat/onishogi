// 結果の画面：勝ち・負け・引き分けと決まり手、両軍の将の正体と相手の陣形、次の行き先。
//   ステージ … 勝てばクリアの印。「次のステージ」「作戦を変える」（openStage）
//   果たし状 … 「Xで共有」（相手の将を書いた文面と、同じ果たし状のリンク）
//   送る側   … 試し合戦の軍と指示から果たし状（作戦リンク・作戦コード）を作り、「果たし状を送る」・コピー・「Xで共有」
// params: { result, myTeam, setup?, battle?, recordedOrders?, discovered?（この試合で見つけたカード）, cpu?, cpuScript?, stage?, challenge?, sender?, onReady? }
import '../ui/menu.css';
import '../ui/festival.css';
import { showScreen } from '../router.js';
import { state } from '../state.js';
import { loadWardrobe } from '../game/wardrobe.js';
import { heroLines } from '../game/heroes.js';
import { grantKoban } from '../game/kobanGrant.js';
import { resultReasonText, roleName, ROLE_GLYPH } from '../game/text.js';
import { STAGES } from '../game/stages.js';
import {
  encodeChallenge, challengeLink, tweetUrl, challengeTweet, senderTweet, displayName,
} from '../game/share.js';
import { el, button, copyField, shareLink } from '../ui/sheet.js';
import { sealChar } from '../game/hatashijo.js';
import { shareBaseUrl } from '../config.js';
import { openStage } from './stageSelect.js';
import { discoveriesFromStageClear, isStageReward, challengeArmyForSending } from '../game/discovery.js';
import { cardEl, openCardDetail } from '../ui/cards.js';
import { mountPetals } from '../ui/petals.js';
import { openMakeChallenge, openChallengeStrategy, openSenderStrategy } from './challenge.js';

const CROWN_SVG = '<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14 L4 4 L9 9 L12 2 L15 9 L20 4 L22 14 Z" fill="#ffd23f" stroke="#a8741a" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const other = (team) => (team === 'red' ? 'blue' : 'red');

export function outcomeOf(result, myTeam) {
  if (!result || result.winner === 'draw') return 'draw';
  return result.winner === myTeam ? 'win' : 'lose';
}

// 将の名前（例「バランスの鬼」）
export const generalLabel = (role) => `${roleName(role)}の鬼`;

// 両軍の将と陣形（戦いの記録から。なければ setup の軍から）
function generalsOf(battle, setup, team) {
  const army = battle?.armies?.[team] ?? setup?.[team];
  if (!army) return null;
  const unit = battle?.units?.find((u) => u.team === team && u.isGeneral);
  return {
    role: unit?.role ?? army.slots[army.general],
    alive: unit ? unit.alive : null,
    formation: army.formation.name,
  };
}

function generalCard(info, team, mine) {
  const card = el('div', `rs-gen ${mine ? 'mine' : 'theirs'} team-${team}`);
  card.append(el('div', 'rs-gen-who', mine ? 'あなたの将' : '相手の将'));
  const spot = el('div', 'rs-gen-spot');
  const token = el('div', `rs-gen-token role-${info.role}`);
  const crown = el('span', 'rs-gen-crown');
  crown.innerHTML = CROWN_SVG;
  token.append(crown, el('span', 'rs-gen-glyph', ROLE_GLYPH[info.role] ?? '?'));
  spot.append(token);
  card.append(spot, el('div', 'rs-gen-name', generalLabel(info.role)));
  if (info.alive !== null) card.append(el('div', `rs-gen-state${info.alive ? '' : ' down'}`, info.alive ? '生きのこった' : '討たれた'));
  const f = el('div', 'rs-gen-form');
  f.append(el('span', 'rs-gen-form-label', '陣形'), el('span', 'rs-gen-form-name', `「${info.formation}」`));
  card.append(f);
  return card;
}

// 「果たし状ができた！」：小さな上包みの果たし状と、差出人の判
function sentHead(name) {
  const head = el('div', 'rs-sent-head');
  const mini = el('div', 'rs-sent-letter');
  mini.setAttribute('aria-hidden', 'true');
  mini.append(el('span', 'rs-sent-letter-title', '果たし状'), el('span', 'rs-sent-seal', sealChar(name)));
  head.append(mini, el('div', 'rs-share-title', '果たし状ができた！'));
  return head;
}

// 「果たし状を送る」：送れる端末では送り先を選ぶ画面（Web Share）、だめならリンクをコピー
function sendButton(text, link) {
  const wrap = el('div', 'rs-send');
  const note = el('div', 'cp-note rs-send-note');
  const b = button('果たし状を送る', 'menu-btn primary fs-btn red rs-send-btn', async () => {
    note.textContent = '';
    try {
      if (navigator.share) {
        await navigator.share({ title: '果たし状', text, url: link });
        return;
      }
    } catch (e) {
      if (e?.name === 'AbortError') return; // 送るのをやめた
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${link}`);
      note.textContent = '果たし状のリンクをコピーしました。友だちに貼って送ってください';
    } catch {
      note.textContent = '下のリンクをコピーして送ってください';
    }
  });
  wrap.append(b, note);
  return wrap;
}

export function mount(root, params = {}) {
  const { result = null, myTeam = 'red', stage = null, challenge = null, sender = null, setup = null, battle = null } = params;
  const enemy = other(myTeam);
  const outcome = outcomeOf(result, myTeam);
  state.result = result;
  // 小判：この結果ごとに1度だけ足す（初クリアは markCleared の前に見る）
  // クリアの記録も grantKoban が（初クリアの判定のあとで）つける
  const koban = grantKoban(params, outcome);
  // この試合で見つけたカード＋ステージをクリアして覚えた敵の計略
  const found = [...(params.discovered ?? [])];
  const rewards = [];
  if (stage && outcome === 'win') {
    try {
      for (const c of discoveriesFromStageClear(stage)) (isStageReward(stage, c) ? rewards : found).push(c);
    } catch (e) { console.error(e); }
  }

  const screen = el('div', `menu-screen rs-screen fs-screen rs-${outcome}`);
  mountPetals(screen, 5);
  const card = el('div', 'rs-card fs-panel');
  if (stage) card.append(el('div', 'rs-stage', stage.name));
  else if (challenge) card.append(el('div', 'rs-stage', `${displayName(challenge.name)}からの果たし状`));
  else if (sender) card.append(el('div', 'rs-stage', '果たし状を書くための試し合戦'));
  card.append(
    el('div', 'rs-big', { win: '勝利！', lose: '敗北', draw: '引き分け' }[outcome]),
    el('div', 'rs-reason', resultReasonText(result?.reason, outcome)),
  );
  if (stage && outcome === 'win') card.append(el('div', 'rs-cleared', 'ステージクリア'));
  const kobanRow = el('div', 'rs-koban');
  kobanRow.append(el('span', 'rs-koban-coin'), el('span', 'rs-koban-text', `小判 +${koban}`));
  card.append(kobanRow);

  // ---- 名前での活躍（名前が1つもなければ出ない） ----
  let lines = [];
  try { lines = heroLines(battle, myTeam, loadWardrobe()); } catch (e) { console.error(e); }
  if (lines.length) {
    const box = el('div', 'rs-heroes');
    for (const l of lines) box.append(el('div', 'rs-hero', l)); // textContent で入れる
    card.append(box);
  }

  // ---- 将の正体 ----
  const mineInfo = generalsOf(battle, setup, myTeam);
  const theirInfo = generalsOf(battle, setup, enemy);
  if (mineInfo && theirInfo) {
    const gens = el('div', 'rs-gens');
    gens.append(generalCard(mineInfo, myTeam, true), generalCard(theirInfo, enemy, false));
    card.append(el('div', 'rs-sub', '将の正体'), gens);
  }

  // ---- 見つけたカード ----
  const cardRow = (list) => {
    const row = el('div', 'rs-found');
    for (const c of list) row.append(cardEl(c, { size: 's', onClick: () => openCardDetail(screen, c, true) }));
    return row;
  };
  // 初めてのクリアだけ：ほうびの計略
  if (rewards.length) {
    const box = el('div', 'rs-reward');
    box.append(el('div', 'rs-reward-title', 'ほうび'), cardRow(rewards), el('div', 'rs-reward-note', '新しい計略を使えるようになりました'));
    card.append(box);
  }
  if (found.length) card.append(el('div', 'rs-sub', `新しく見つけたカード ${found.length}枚`), cardRow(found));

  // ---- 送る側：果たし状（作戦リンク） ----
  if (sender && setup) {
    const box = el('div', 'rs-share');
    try {
      // 見つけていない計略は果たし状に入れない（ふつうは作戦画面で外れている）
      const sent = challengeArmyForSending(setup[myTeam], params.recordedOrders ?? []);
      const payload = encodeChallenge({ army: sent.army, mapId: setup.mapId, orders: sent.orders, name: sender.name });
      const link = challengeLink(shareBaseUrl(), payload);
      box.append(
        sentHead(sender.name),
        el('div', 'rs-share-note', '相手に見えるのは、戦場とあなたの名前だけ。軍と指示は戦いの中で明かされます。'),
        sendButton(senderTweet(sender.name), link),
        copyField('果たし状のリンク', link),
        copyField('作戦コード（リンクが開けないときは、タイトルの「果たし状で対戦」に貼ってもらう）', payload, { multiline: true }),
        shareLink('Xで共有', tweetUrl(senderTweet(sender.name), link)),
      );
    } catch (e) {
      console.error(e);
      box.append(el('div', 'rs-share-note', '果たし状を書けませんでした'));
    }
    card.append(box);
  }

  // ---- 果たし状を受けて戦った：Xで共有 ----
  if (challenge && theirInfo) {
    try {
      const link = challengeLink(shareBaseUrl(), encodeChallenge(challenge));
      card.append(shareLink('Xで共有', tweetUrl(challengeTweet(outcome, challenge.name, generalLabel(theirInfo.role)), link)));
    } catch (e) {
      console.error(e);
    }
  }

  // ---- 行き先 ----
  const buttons = el('div', 'rs-buttons');
  const add = (text, cls, fn) => buttons.append(button(text, cls, fn));
  const next = stage && outcome === 'win' ? STAGES[STAGES.findIndex((s) => s.id === stage.id) + 1] : null;
  if (next) add('次のステージ', 'menu-btn primary fs-btn red', () => openStage(next));
  if (setup) {
    add('もう一度', `menu-btn${next || sender ? '' : ' primary fs-btn red'}`, () => {
      const { result: _r, battle: _b, recordedOrders: _o, onReady: _c, discovered: _d, kobanGiven: _k, ...rest } = params;
      showScreen('battle', { ...rest, setup: { ...setup, seed: Math.floor(Math.random() * 0x7fffffff) } });
    });
  }
  const changePlan = () => {
    if (stage) openStage(stage);
    else if (challenge) openChallengeStrategy(challenge, setup?.[myTeam]);
    else if (sender) openSenderStrategy({ mapId: setup?.mapId, name: sender.name, army: setup?.[myTeam] });
    else showScreen('title');
  };
  add('作戦を変える', 'menu-btn', changePlan);
  if ((stage && outcome === 'win') || challenge) {
    add('果たし状を書く', 'menu-btn', () => openMakeChallenge(screen, { army: setup?.[myTeam], mapId: setup?.mapId }));
  }
  const row = el('div', 'rs-row');
  if (stage) row.append(button('ステージ選択', 'menu-btn small', () => showScreen('stageSelect')));
  row.append(button('タイトルへ', 'menu-btn small', () => showScreen('title')));
  buttons.append(row);
  card.append(buttons);

  screen.append(card);
  root.appendChild(screen);
  params.onReady?.();
  return () => screen.remove();
}

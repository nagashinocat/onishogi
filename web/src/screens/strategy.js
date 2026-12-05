// 作戦画面：陣形（指で動かす）、陣形の型と名前、鬼ごとの役職・薬・将・軍師・動きの優先、計略の割り振りと仕掛ける場所。
// 動きの優先：駒に小さなマーク（剣・旗・盾・ハート）。自動の駒は、陣形で決まる優先を薄く出し、前後の境目を薄い線で示す。
// 計略の場所：計略を選んで鬼をそろえたら、戦場の小さな地図をタップして置く（地図に計略のアイコン）。
// params: { mapId?, stage?, challenge?, sender?, myTeam?, army?, opponent?, cpu?, cpuScript?, seed?, onReady? }
//   challenge … 受け取った果たし状（もどると果たし状の画面へ）
//   sender    … { name }：果たし状を書く試し合戦（もどるとタイトルへ）
//   army     … 編集する軍（なければ state.army、それもなければ newArmy()）
//   opponent … 相手の軍（なければ defaultOpponent()。Task 8 でステージの軍が来る）
// 計略はカード：見つけた計略だけ選べる。見つけていない計略は裏向き（？？？とヒント）で押せない。
// 陣形ボーナスは見つけたものだけ名前を出す（見つけていなくても効果は出る）。
// 陣形の型（18章）：自分で並べた陣形のとき、そろっている型をカードで出し、1つをタップで選ぶ（もう一度で外す）。あと1体の型は薄く
// 名前・着せかえ：自分の軍の鬼だけ（この画面はいつも自分の軍を作る：ステージ・果たし状を受ける・果たし状を作る。相手の軍はここでは編集しない）。
//   slot 番号につき、端末の中だけに保存する（Army・作戦コードには入れない）。鬼の設定の「名前」と「着せかえ」、駒の下に名前。
// 「出陣」で showScreen('battle', { setup, myTeam, cpu, cpuScript, stage, challenge })。
import '../ui/festival.css';
import '../ui/strategy.css';
import { showScreen } from '../router.js';
import { state } from '../state.js';
import {
  newArmy, defaultOpponent, setRole, setPotion, moveSlot, applyPreset, setFormationName, setGeneral, setStrategist,
  toggleSchemeSlot, removeScheme, schemeMissing, summary, PRESET_IDS, NAME_MAX,
  setStance, stanceOf, autoBoundaryDy, setSchemeAt, schemeHasPlace, STANCE_IDS, setFormationType, formationTypeChoices,
} from '../game/strategyModel.js';
import { stanceIcon, STANCE_ICONS } from '../ui/stanceIcons.js';
import { strategySchemeCards, isKnown, cardOf, withoutLockedSchemes, lockedNotice, discoveriesFromArmy } from '../game/discovery.js';
import { sfx } from '../audio/sfx.js';
import { cardIconSvg, cardArtSvg, cardBackSvg, KIND_COLORS } from '../ui/cardArt.js';
import { openCardDetail, createDiscoveryPop } from '../ui/cards.js';
import { miniMap } from '../ui/miniMap.js';
import {
  ROLE_GLYPH, roleName, potionName, schemeName, formationName, reqKeyName, stanceShortName, stanceNote, schemePlaceNote, formationTypeShort,
} from '../game/text.js';
import { FORMATION_AREA } from '../../../src/sim/formations.js';
import { qualifyingFormationTypes, FORMATION_TYPE_NAMES } from '../../../src/sim/formationTypes.js';
import { MAPS } from '../../../src/sim/maps.js';
import { SCHEMES } from '../../../src/sim/schemes.js';
import { ROLES } from '../../../src/sim/constants.js';
import { el } from '../ui/dom.js';
import { mountPetals } from '../ui/petals.js';
import { loadWardrobe, updateWardrobe, setName } from '../game/wardrobe.js';
import { typeName } from '../game/dressModel.js';
import { openDressSheet } from '../ui/dressSheet.js';

const POTION_IDS = ['heal', 'poison', 'bomb'];
const DRAG_SLOP_PX = 6;
const MARGIN_M = 0.7; // 配置エリアのまわりの余白（駒がはみ出さないように）

const CROWN_SVG = '<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14 L4 4 L9 9 L12 2 L15 9 L20 4 L22 14 Z" fill="#ffd23f" stroke="#a8741a" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const FAN_SVG = '<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M12 15 L2 5 A12 12 0 0 1 22 5 Z" fill="#fff4f8" stroke="#7a5aa8" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 15 L7 2 M12 15 L12 1 M12 15 L17 2" stroke="#7a5aa8" stroke-width="1.2"/></svg>';


const reqText = (id) => {
  const t = Object.entries(SCHEMES[id].req).map(([k, n]) => `${reqKeyName(k, { short: true })}${n}`).join('・');
  const maps = SCHEMES[id].maps;
  return maps ? `${t}（${maps.map((m) => MAPS[m].name).join('・')}だけ）` : t;
};

// 見つけた陣形ボーナスだけ（見つけていないものは名前を出さない）
const knownBonuses = (sum) => sum.formationBonuses.filter((fb) => isKnown('formationBonus', fb.id));

function setSchemeTag(tag, id) {
  tag.innerHTML = cardIconSvg('scheme', id);
  tag.title = schemeName(id);
}

export function mount(root, params = {}) {
  const mapId = params.mapId ?? params.stage?.mapId ?? 'heigen';
  const map = Object.hasOwn(MAPS, mapId) ? MAPS[mapId] : MAPS.heigen;
  const myTeam = params.myTeam === 'blue' ? 'blue' : 'red';
  // 見つけていない計略が入っていたら外す（前の記録の軍や、果たし状を作りなおすときの軍）
  const unlocked = withoutLockedSchemes(params.army ?? state.army ?? newArmy());
  let army = unlocked.army;
  // 計画5までの軍（優先を持たない）は、すべて自動にする
  if (!Array.isArray(army.stances) || army.stances.length !== 10) army = { ...army, stances: Array(10).fill('auto') };
  // 前の記録の軍で、選んでいた型がもうそろっていなければ外す（型を持たない軍は型なし）
  const keptType = typeof army.formationType === 'string' && qualifyingFormationTypes(army).includes(army.formationType) ? army.formationType : null;
  if (keptType !== army.formationType) army = { ...army, formationType: keptType };
  let sheetSlot = null; // 下から出る設定の対象
  let ward = loadWardrobe(); // 名前・着せかえ（端末の中だけ）
  const wardDirty = new Set(); // 名前を打っている途中の変更で、まだ保存されていない鬼の番号
  let dress = null; // 開いている着せかえの画面
  // 保存の直前に読みなおして、打った名前だけを書く（着せかえ・小判などは上書きしない）
  const flushWard = () => {
    if (!wardDirty.size) return;
    const slots = [...wardDirty];
    wardDirty.clear();
    const names = ward.names;
    ward = updateWardrobe((st) => slots.reduce((s, k) => setName(s, k, names[k]), st));
  };
  let assignId = null; // 計略の割り振り中の計略 id
  let placeId = null; // 場所を決めている計略 id（地図のシートが開く）
  let shownType = army.formationType ?? null; // 前に描いたときの型（並べかえで外れたことを知らせる）
  let lostType = null; // 並べかえなどで外れた型（次に型を選ぶまで知らせる）

  const screen = el('div', `strategy-screen fs-screen team-${myTeam}`);
  mountPetals(screen, 4);
  root.appendChild(screen);
  const pop = createDiscoveryPop(screen);
  let gone = false;
  // 隠れた計略の必要な鬼がそろったら、その場で「新発見！」。同時に見つけたぶんは1回のポップと1回の音にまとめる
  function checkDiscovery() {
    const found = discoveriesFromArmy(army);
    if (found.length) { pop.pushCombined(found); sfx.play('discovery'); }
  }

  // ---- 上：もどる・題・戦場 ----
  const head = el('div', 'st-head');
  const back = el('button', 'st-back fs-back', 'もどる');
  back.addEventListener('click', () => {
    if (params.challenge) showScreen('challenge', { challenge: params.challenge });
    else if (params.sender) showScreen('title');
    else showScreen('stageSelect', { myTeam });
  });
  const titleBox = el('div', 'st-title');
  const sub = params.sender ? '果たし状にする軍を作ろう' : params.challenge ? '果たし状に勝つ作戦を' : '陣形と計略を決めよう';
  titleBox.append(el('div', 'st-title-main fs-title', '作戦'), el('div', 'st-title-sub', sub));
  const mapBox = el('div', 'st-map');
  const mapText = el('div', 'st-map-text');
  mapText.append(el('div', 'st-map-label', '戦場'), el('div', 'st-map-name', map.name));
  mapBox.append(mapText, miniMap(map.id, myTeam));
  head.append(back, titleBox, mapBox);

  // ---- 陣形の編集 ----
  const field = el('div', 'st-field');
  const area = el('div', 'st-area');
  const front = el('div', 'st-dir st-dir-front', '▲ 敵陣のほう');
  const fort = el('div', 'st-dir st-dir-fort', '自軍の砦 ▼');
  field.append(front, area, fort);
  const pieces = [];
  for (let slot = 0; slot < 10; slot++) {
    const p = el('div', 'st-piece');
    p.dataset.slot = String(slot);
    const glyph = el('span', 'st-glyph');
    const mark = el('span', 'st-mark');
    const potion = el('span', 'st-potion');
    const tag = el('span', 'st-tag');
    const stance = el('span', 'st-stance');
    const pname = el('span', 'st-pname'); // 鬼の名前（あるときだけ。textContent で入れる）
    p.append(glyph, mark, potion, tag, stance, pname);
    area.appendChild(p);
    pieces.push({ p, glyph, mark, potion, tag, stance, pname });
  }
  // 自動の駒の前後の境目（薄い線）。前は敵兵優先、後ろは味方守り優先
  const boundary = el('div', 'st-boundary');
  boundary.append(el('span', 'st-boundary-label', '▲攻め・▼守り（自動）'));
  area.appendChild(boundary);

  // ---- 陣形の型・名前（割り振り中はここに案内が出る） ----
  const tools = el('div', 'st-tools');
  const presetRow = el('div', 'st-presets');
  for (const id of PRESET_IDS) {
    const b = el('button', 'st-preset', formationName(id));
    b.dataset.preset = id;
    b.addEventListener('click', () => {
      army = applyPreset(army, id);
      nameInput.value = army.formation.name;
      render();
    });
    presetRow.appendChild(b);
  }
  const nameRow = el('label', 'st-name');
  const nameInput = el('input', 'st-name-input');
  nameInput.type = 'text';
  nameInput.maxLength = NAME_MAX;
  nameInput.value = army.formation.name;
  nameInput.placeholder = '陣形の名前';
  const nameCount = el('span', 'st-name-count');
  nameInput.addEventListener('input', () => {
    army = setFormationName(army, nameInput.value);
    if (nameInput.value !== army.formation.name) nameInput.value = army.formation.name;
    render();
  });
  nameRow.append(el('span', 'st-name-label', '陣形の名前'), nameInput, nameCount);
  const assignBar = el('div', 'st-assign');
  tools.append(presetRow, nameRow, assignBar);

  // ---- 下：ボーナス・必殺技・計略 ----
  const scroll = el('div', 'st-scroll');
  const bonusCard = el('section', 'st-card st-bonus');
  const typeCard = el('section', 'st-card st-types');
  const schemeCard = el('section', 'st-card st-schemes');
  scroll.append(bonusCard, typeCard, schemeCard);
  if (unlocked.removed.length) {
    const notice = el('div', 'st-notice', lockedNotice(unlocked.removed));
    notice.setAttribute('role', 'status');
    scroll.prepend(notice);
  }

  const foot = el('div', 'st-foot');
  const errorBox = el('div', 'st-errors');
  const go = el('button', 'st-go fs-btn red', '出陣');
  foot.append(errorBox, go);

  // ---- 鬼の設定（下から出る） ----
  const backdrop = el('div', 'st-backdrop');
  const sheet = el('div', 'st-sheet');
  backdrop.addEventListener('click', () => { sheetSlot = null; render(); });

  // ---- 計略を仕掛ける場所（下から出る地図） ----
  const placeBackdrop = el('div', 'st-backdrop st-place-backdrop');
  const placeSheet = el('div', 'st-sheet st-place');
  placeBackdrop.addEventListener('click', () => { placeId = null; render(); });

  screen.append(head, field, tools, scroll, foot, backdrop, sheet, placeBackdrop, placeSheet);

  // ---- 配置エリアの大きさ（m → px） ----
  const { maxAbsDx, minDy, maxDy } = FORMATION_AREA;
  const W_M = maxAbsDx * 2 + MARGIN_M * 2;
  const H_M = maxDy - minDy + MARGIN_M * 2;
  let scale = 24;
  function layout() {
    const r = field.getBoundingClientRect();
    const labels = 48; // 上下の字（16px ずつ）と木の枠のすきま（strategy.css の .st-field の gap）
    scale = Math.max(8, Math.min((r.width - 24) / W_M, (r.height - labels) / H_M));
    area.style.width = `${W_M * scale}px`;
    area.style.height = `${H_M * scale}px`;
    area.style.setProperty('--m', `${scale}px`);
    placePieces();
  }
  const toPx = (o) => ({ x: (o.dx + maxAbsDx + MARGIN_M) * scale, y: (maxDy - o.dy + MARGIN_M) * scale });
  const toOffset = (x, y) => ({ dx: x / scale - MARGIN_M - maxAbsDx, dy: maxDy + MARGIN_M - y / scale });
  const setPiecePx = (i, { x, y }) => {
    pieces[i].p.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  };
  // ドラッグ中の駒は指についていく（drag.view）。ほかは軍の位置
  function placePieces() {
    army.formation.offsets.forEach((o, i) => {
      if (drag && drag.slot === i && drag.view) setPiecePx(i, drag.view);
      else setPiecePx(i, toPx(o));
    });
  }

  // ---- 駒の操作：ドラッグで移動、タップで設定（割り振り中は計略に出し入れ） ----
  let drag = null;
  area.addEventListener('pointerdown', (e) => {
    if (drag) return; // 2本目の指は無視する
    const p = e.target.closest('.st-piece');
    if (!p) return;
    e.preventDefault();
    const slot = Number(p.dataset.slot);
    const r = area.getBoundingClientRect();
    const c = toPx(army.formation.offsets[slot]);
    // つかんだ点と駒の中心のずれを保つ（動かしはじめに跳ねないように）
    drag = { slot, id: e.pointerId, x0: e.clientX, y0: e.clientY, gx: e.clientX - r.left - c.x, gy: e.clientY - r.top - c.y, moved: false, view: null };
    area.setPointerCapture(e.pointerId);
    p.classList.add('dragging');
  });
  area.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < DRAG_SLOP_PX) return;
    drag.moved = true;
    const r = area.getBoundingClientRect();
    const o = toOffset(e.clientX - r.left - drag.gx, e.clientY - r.top - drag.gy);
    const clamped = {
      dx: Math.min(maxAbsDx, Math.max(-maxAbsDx, o.dx)),
      dy: Math.min(maxDy, Math.max(minDy, o.dy)),
    };
    // 見た目は指についていく。近すぎて置けない場所なら、軍は最後に置けた位置のまま（離すとそこへ戻る）
    drag.view = toPx(clamped);
    const next = moveSlot(army, drag.slot, clamped.dx, clamped.dy);
    drag.blocked = next === army && !sameSpot(army, drag.slot, clamped);
    pieces[drag.slot].p.classList.toggle('blocked', drag.blocked);
    if (next !== army) {
      army = next;
      render();
    } else {
      setPiecePx(drag.slot, drag.view);
    }
  });
  const sameSpot = (a, slot, o) => {
    const cur = a.formation.offsets[slot];
    return Math.abs(cur.dx - o.dx) < 1 / 256 && Math.abs(cur.dy - o.dy) < 1 / 256;
  };
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { slot, moved } = drag;
    pieces[slot].p.classList.remove('dragging', 'blocked');
    drag = null;
    if (moved || e.type === 'pointercancel') {
      placePieces(); // 最後に置けた位置へ
      return;
    }
    if (assignId) {
      const before = schemeMissing(army, assignId).length;
      army = toggleSchemeSlot(army, assignId, slot);
      // 鬼がそろった瞬間、まだ場所がなければ地図を開く
      if (before > 0 && schemeMissing(army, assignId).length === 0 && !schemeHasPlace(army, assignId)) placeId = assignId;
    } else sheetSlot = slot;
    render();
  };
  area.addEventListener('pointerup', endDrag);
  area.addEventListener('pointercancel', endDrag);

  go.addEventListener('click', () => {
    army = withoutLockedSchemes(army).army; // 念のため、出陣の前にもう一度
    if (summary(army, map.id).errors.length > 0) { render(); return; }
    state.army = army;
    const enemy = myTeam === 'red' ? 'blue' : 'red';
    const seed = params.seed ?? Math.floor(Math.random() * 0x7fffffff);
    const setup = { seed, mapId: map.id, [myTeam]: army, [enemy]: params.opponent ?? defaultOpponent() };
    showScreen('battle', {
      setup, myTeam, cpu: params.cpu, cpuScript: params.cpuScript ?? [], stage: params.stage, challenge: params.challenge, sender: params.sender,
    });
  });

  // ---- 描きなおし ----
  function renderPieces(sum) {
    const assigned = new Map();
    for (const s of army.schemes) for (const i of s.slots) assigned.set(i, s.id);
    const cur = assignId ? army.schemes.find((s) => s.id === assignId) : null;
    const lit = new Set();
    for (const fb of knownBonuses(sum)) if (!fb.id.startsWith('preset:')) for (const i of fb.slots) lit.add(i);
    pieces.forEach(({ p, glyph, mark, potion, tag, stance, pname }, i) => {
      const role = army.slots[i];
      p.className = `st-piece role-${role}`;
      if (drag && drag.slot === i) p.classList.add('dragging');
      if (drag && drag.slot === i && drag.blocked) p.classList.add('blocked');
      if (sheetSlot === i) p.classList.add('selected');
      if (lit.has(i)) p.classList.add('lit');
      glyph.textContent = ROLE_GLYPH[role] ?? '?';
      const isGen = army.general === i;
      const isStr = army.strategist === i;
      mark.innerHTML = isGen ? CROWN_SVG : isStr ? FAN_SVG : '';
      mark.className = `st-mark${isGen ? ' crown' : isStr ? ' fan' : ''}`;
      const pot = army.potions[i];
      potion.className = pot ? `st-potion potion-${pot}` : 'st-potion';
      tag.replaceChildren();
      tag.removeAttribute('title');
      tag.className = 'st-tag';
      if (assignId) {
        const member = cur && cur.slots.includes(i);
        if (member) {
          p.classList.add('member');
          setSchemeTag(tag, assignId);
          tag.className = 'st-tag on';
        } else if (toggleSchemeSlot(army, assignId, i) === army) {
          p.classList.add('dim');
        } else {
          p.classList.add('can');
        }
      } else if (assigned.has(i)) {
        // 計略のカードの小さな印を角に出す（名前を全部出すと隣の鬼に重なる。頭の1文字は落石と落とし穴のようにかぶる）
        setSchemeTag(tag, assigned.get(i));
        tag.className = 'st-tag';
      }
      // 動きの優先のマーク。自動なら陣形で決まる優先を薄く。軍師は戦わないので出さない
      const st = stanceOf(army, i);
      stance.innerHTML = isStr ? '' : STANCE_ICONS[st.stance] ?? '';
      stance.className = `st-stance${st.auto ? ' auto' : ''}`;
      pname.textContent = ward.names[i] ?? '';
      p.classList.toggle('named', !!ward.names[i]);
      p.style.zIndex = ward.names[i] ? String(30 - i) : ''; // 名前は下に出るので、前の（上の）駒ほど前に
      p.setAttribute('aria-label', `${ward.names[i] ? `${ward.names[i]}、` : ''}${roleName(role)}${isGen ? '（将）' : ''}${isStr ? '（軍師）' : ''}`);
    });
    placePieces();
    // 境目は、自動の駒があるときだけ
    const anyAuto = army.stances.some((x, i) => x === 'auto' && army.strategist !== i);
    boundary.style.display = anyAuto ? '' : 'none';
    boundary.style.top = `${toPx({ dx: 0, dy: autoBoundaryDy(army) }).y}px`;
  }

  function renderTools(sum) {
    // 型どおりに並んでいる陣形のボタンを光らせる
    const shaped = new Set(sum.formationBonuses.filter((fb) => fb.id.startsWith('preset:')).map((fb) => fb.id.slice(7)));
    for (const b of presetRow.children) b.classList.toggle('on', shaped.has(b.dataset.preset));
    nameCount.textContent = `${[...army.formation.name].length}/${NAME_MAX}`;
    tools.classList.toggle('assigning', !!assignId);
    assignBar.replaceChildren();
    if (!assignId) return;
    const missing = schemeMissing(army, assignId);
    const info = el('div', 'st-assign-info');
    const nameRow = el('div', 'st-assign-name', `${schemeName(assignId)}：鬼をタップして割り振る`);
    info.append(nameRow);
    const placed = schemeHasPlace(army, assignId);
    const needText = missing.length ? `あと ${missing.join('・')}` : placed ? 'そろいました！' : 'そろった！「場所」を決めよう';
    info.append(el('div', `st-assign-need${missing.length || !placed ? '' : ' done'}`, needText));
    const placeBtn = el('button', `st-assign-place${schemeHasPlace(army, assignId) ? ' set' : ''}`, '場所');
    placeBtn.type = 'button';
    placeBtn.addEventListener('click', () => { placeId = assignId; render(); });
    const remove = el('button', 'st-assign-remove', '外す');
    remove.addEventListener('click', () => { army = removeScheme(army, assignId); assignId = null; render(); });
    const done = el('button', 'st-assign-done', '完了');
    done.addEventListener('click', () => {
      const s = army.schemes.find((x) => x.id === assignId);
      if (s && s.slots.length === 0) army = removeScheme(army, assignId);
      assignId = null;
      render();
    });
    const more = el('button', 'st-assign-more', '？');
    more.type = 'button';
    more.setAttribute('aria-label', 'カードを見る');
    more.addEventListener('click', () => openCardDetail(screen, cardOf('scheme', assignId), true));
    assignBar.append(info, more, placeBtn, remove, done);
  }

  function renderBonus(sum) {
    bonusCard.replaceChildren();
    bonusCard.append(el('h2', 'st-h', '陣形ボーナス'));
    const list = el('div', 'st-chips');
    const counts = new Map();
    const ids = new Map();
    for (const fb of knownBonuses(sum)) {
      counts.set(fb.name, (counts.get(fb.name) || 0) + 1);
      ids.set(fb.name, fb.id);
    }
    if (counts.size === 0) list.append(el('span', 'st-none', 'まだありません（並べかたで光ります）'));
    for (const [name, n] of counts) {
      const chip = el('button', 'st-chip lit');
      chip.type = 'button';
      const card = cardOf('formationBonus', ids.get(name));
      const ic = el('span', 'st-chip-icon');
      ic.innerHTML = cardIconSvg('formationBonus', card.id);
      chip.append(ic, el('span', '', n > 1 ? `${name}×${n}` : name));
      chip.addEventListener('click', () => openCardDetail(screen, card, true));
      list.append(chip);
    }
    bonusCard.append(list);
    const ult = el('div', `st-ult${sum.ultimate ? ' on' : ''}`);
    ult.append(el('span', 'st-ult-label', '必殺技'));
    ult.append(el('span', 'st-ult-name', sum.ultimate ? sum.ultimate.name : 'なし（同じ役職を将・軍師のほかに5体で使えます）'));
    bonusCard.append(ult);
  }

  // 陣形の型：そろっている型のカード（選んだカードが光る）と、あと1体の手がかり
  let typeTapped = false;
  function renderTypes() {
    typeCard.replaceChildren();
    const t = formationTypeChoices(army);
    // 自分でタップしたのでなく型が外れたら、そのことを出す（ドラッグの途中で外れることもあるので、次に選ぶまで残す）
    if (shownType !== null && t.selected === null && !typeTapped) lostType = shownType;
    if (t.selected !== null) lostType = null;
    shownType = t.selected;
    typeTapped = false;
    const h = el('h2', 'st-h', '陣形の型');
    if (!t.preset && t.choices.length > 1) h.append(el('span', 'st-h-note', '1つ選べます'));
    typeCard.append(h);
    if (lostType) typeCard.append(el('div', 'st-type-lost', `${FORMATION_TYPE_NAMES[lostType]}が外れました（条件がそろわなくなりました）`));
    if (t.preset) {
      typeCard.append(el('div', 'st-none st-type-none', '決まった陣形には型はつきません（鬼を動かすと自分の陣形に）'));
      return;
    }
    const row = el('div', 'st-type-row');
    for (const c of t.choices) {
      const on = t.selected === c.id;
      const b = el('button', `st-type${on ? ' on' : ''}`);
      b.type = 'button';
      b.dataset.type = c.id;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      const ic = el('span', 'st-type-icon');
      ic.innerHTML = cardIconSvg('formationBonus', `type:${c.id}`);
      const text = el('span', 'st-type-text');
      text.append(el('span', 'st-type-name', c.name), el('span', 'st-type-effect', formationTypeShort(c.id).effect));
      b.append(ic, text);
      b.addEventListener('click', () => { army = setFormationType(army, c.id); typeTapped = true; lostType = null; sfx.play('tap'); render(); });
      row.append(b);
    }
    for (const c of t.near) row.append(el('span', 'st-type-near', `あと1体で${c.name}`));
    if (row.childElementCount === 0) row.append(el('span', 'st-none', '同じ役職か、守りの鬼を4体そろえると型がつきます'));
    typeCard.append(row);
    if (t.choices.length > 0 && t.selected === null) typeCard.append(el('div', 'st-type-tip', 'タップして型を選ぼう'));
  }

  function renderSchemes() {
    schemeCard.replaceChildren();
    const h = el('h2', 'st-h', '計略');
    if (army.strategist === null) h.append(el('span', 'st-h-note', '軍師を決めると組めます'));
    schemeCard.append(h);
    if (strategySchemeCards(army, map.id).some((c) => !c.known)) {
      schemeCard.append(el('div', 'st-scheme-tip', '？は、鬼の役職や薬を変えてみると見つかるかも'));
    }
    const grid = el('div', 'st-scheme-grid');
    const { frame, deep, bg } = KIND_COLORS.scheme;
    for (const { id, card, known, usable } of strategySchemeCards(army, map.id)) {
      const inArmy = army.schemes.some((s) => s.id === id);
      const b = el('button', `st-scheme${known ? '' : ' locked'}`);
      b.dataset.scheme = id;
      b.style.setProperty('--frame', frame);
      b.style.setProperty('--deep', deep);
      b.style.setProperty('--bg', bg);
      const art = el('span', 'st-scheme-art');
      art.innerHTML = known ? cardArtSvg(card) : cardBackSvg('scheme');
      b.append(art);
      if (!known) {
        // 見つけていない計略：裏向き。名前と条件は出さず、ヒントだけ
        b.append(el('span', 'st-scheme-name', '？？？'), el('span', 'st-scheme-hint', card.hint));
        b.disabled = true;
        grid.append(b);
        continue;
      }
      b.append(el('span', 'st-scheme-name', schemeName(id)), el('span', 'st-scheme-req', reqText(id)));
      if (inArmy) {
        const missing = schemeMissing(army, id);
        const placed = schemeHasPlace(army, id);
        b.classList.add(missing.length || !placed ? 'partial' : 'set');
        b.append(el('span', 'st-scheme-state', missing.length ? `あと${missing.join('・')}` : placed ? 'そろった・場所OK' : '場所を決めて'));
      }
      if (assignId === id) b.classList.add('active');
      if (!usable) b.disabled = true;
      b.addEventListener('click', () => {
        sheetSlot = null;
        assignId = assignId === id ? null : id;
        render();
      });
      grid.append(b);
    }
    schemeCard.append(grid);
  }

  function renderSheet() {
    const open = sheetSlot !== null;
    sheet.classList.toggle('open', open);
    backdrop.classList.toggle('open', open);
    if (!open) return;
    const i = sheetSlot;
    const role = army.slots[i];
    const isGen = army.general === i;
    const isStr = army.strategist === i;
    sheet.replaceChildren();
    const top = el('div', 'st-sheet-top');
    const t = el('div', 'st-sheet-title', `${roleName(role)}の鬼`);
    if (isGen) t.append(el('span', 'st-badge gen', '将'));
    if (isStr) t.append(el('span', 'st-badge str', '軍師'));
    const close = el('button', 'st-sheet-close', '閉じる');
    close.addEventListener('click', () => { sheetSlot = null; render(); });
    top.append(t, close);
    sheet.append(top);

    // 名前（6文字まで）と着せかえ。名前は slot 番号につくので、役職を変えても残る
    const nameBox = el('div', 'st-sheet-row st-oname-row');
    nameBox.append(el('div', 'st-sheet-label', '名前（6文字まで）'));
    const nameLine = el('div', 'st-oname-line');
    const nameIn = el('input', 'st-oname-input');
    nameIn.type = 'text';
    nameIn.value = ward.names[i] ?? '';
    nameIn.placeholder = `${roleName(role)}の鬼`;
    nameIn.autocomplete = 'off';
    nameIn.setAttribute('aria-label', '鬼の名前');
    nameIn.enterKeyHint = 'done';
    const applyName = () => {
      const r = typeName(nameIn.value, nameIn.selectionStart ?? nameIn.value.length);
      if (r.value !== nameIn.value) {
        nameIn.value = r.value;
        nameIn.setSelectionRange(r.caret, r.caret);
      }
      ward = setName(ward, i, r.value);
      wardDirty.add(i);
      pieces.forEach(({ p, pname }, k) => { pname.textContent = ward.names[k] ?? ''; p.classList.toggle('named', !!ward.names[k]); p.style.zIndex = ward.names[k] ? String(30 - k) : ''; });
    };
    let composing = false;
    nameIn.addEventListener('compositionstart', () => { composing = true; });
    nameIn.addEventListener('compositionend', () => { composing = false; applyName(); });
    nameIn.addEventListener('input', () => { if (!composing) applyName(); });
    nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameIn.blur(); });
    nameIn.addEventListener('blur', () => { nameIn.value = ward.names[i] ?? ''; flushWard(); });
    const dressBtn = el('button', 'st-dress-btn', '着せかえ');
    dressBtn.type = 'button';
    dressBtn.addEventListener('click', () => {
      flushWard();
      if (dress) return;
      dress = openDressSheet(screen, {
        slotIndex: i,
        role,
        team: myTeam,
        potion: role === 'healer' && !isStr ? army.potions[i] : null, // 薬師は薬の色の瓶
        onClose: () => { dress = null; if (!gone) { ward = loadWardrobe(); render(); } },
      });
    });
    nameLine.append(nameIn, dressBtn);
    nameBox.append(nameLine);
    sheet.append(nameBox);

    const row = (label, buttons) => {
      const r = el('div', 'st-sheet-row');
      r.append(el('div', 'st-sheet-label', label));
      const g = el('div', 'st-seg');
      g.append(...buttons);
      r.append(g);
      sheet.append(r);
    };
    row('役職', ROLES.map((r) => {
      const b = el('button', `st-seg-btn st-role-btn role-${r}${r === role ? ' on' : ''}`);
      b.append(el('span', 'st-seg-glyph', ROLE_GLYPH[r]), el('span', '', roleName(r)));
      b.addEventListener('click', () => { army = setRole(army, i, r); render(); });
      return b;
    }));
    if (role === 'healer' && !isStr) {
      row('薬', POTION_IDS.map((p) => {
        const b = el('button', `st-seg-btn${army.potions[i] === p ? ' on' : ''}`);
        b.append(el('span', `st-dot potion-${p}`), el('span', '', potionName(p)));
        b.addEventListener('click', () => { army = setPotion(army, i, p); render(); });
        return b;
      }));
    } else if (role === 'healer') {
      sheet.append(el('div', 'st-sheet-note', '軍師は薬を持ちません'));
    }

    if (!isStr) {
      const cur = army.stances[i] ?? 'auto';
      row('動きの優先', STANCE_IDS.map((x) => {
        const b = el('button', `st-seg-btn st-stance-btn stance-${x}${x === cur ? ' on' : ''}`);
        b.dataset.stance = x;
        const ic = el('span', 'st-stance-icon');
        ic.innerHTML = stanceIcon(x);
        b.append(ic, el('span', '', stanceShortName(x)));
        b.addEventListener('click', () => { army = setStance(army, i, x); render(); });
        return b;
      }));
      const st = stanceOf(army, i);
      sheet.append(el('div', 'st-sheet-note st-stance-note', cur === 'auto'
        ? `自動：いまは${stanceShortName(st.stance)}（${stanceNote('auto')}）`
        : stanceNote(cur)));
    }

    const acts = el('div', 'st-sheet-acts');
    const genBtn = el('button', `st-act gen${isGen ? ' on' : ''}`, isGen ? 'この鬼が将' : '将にする');
    genBtn.disabled = isGen || role === 'healer';
    genBtn.addEventListener('click', () => { army = setGeneral(army, i); render(); });
    const strBtn = el('button', `st-act str${isStr ? ' on' : ''}`, isStr ? '軍師を外す' : '軍師にする');
    strBtn.disabled = isGen;
    strBtn.addEventListener('click', () => { army = setStrategist(army, isStr ? null : i); render(); });
    acts.append(genBtn, strBtn);
    sheet.append(acts);
    const notes = [];
    if (role === 'healer' && !isGen) notes.push('ヒーラーは将にできません');
    if (isGen) notes.push('将は軍師にできません');
    if (!isStr) notes.push('軍師は戦わず、計略を使います');
    sheet.append(el('div', 'st-sheet-note', notes.join('　')));
  }

  // 計略を仕掛ける場所：地図（地形つき）をタップ。自軍の計略のアイコンを出し、いま決めている計略は効きめの広さも
  function renderPlace() {
    const open = placeId !== null && army.schemes.some((x) => x.id === placeId);
    if (!open) placeId = null;
    placeSheet.classList.toggle('open', open);
    placeBackdrop.classList.toggle('open', open);
    if (!open) { placeSheet.replaceChildren(); return; }
    placeSheet.replaceChildren();
    const top = el('div', 'st-sheet-top');
    top.append(el('div', 'st-sheet-title', `「${schemeName(placeId)}」を仕掛ける場所`));
    const close = el('button', 'st-sheet-close st-place-done', '決定');
    close.disabled = !schemeHasPlace(army, placeId);
    close.addEventListener('click', () => { placeId = null; render(); });
    top.append(close);
    const body = el('div', 'st-place-body');
    const schemes = army.schemes.map((x) => ({ id: x.id, at: x.at, active: x.id === placeId }));
    const mm = miniMap(map.id, myTeam, 'st-place-map', {
      schemes,
      onTap: (at) => { army = setSchemeAt(army, placeId, at.dx, at.dy); sfx.play('tap'); render(); },
    });
    const side = el('div', 'st-place-side');
    side.append(
      el('div', 'st-place-hint', schemeHasPlace(army, placeId) ? '地図をタップすると置きなおせます' : '地図をタップして置こう'),
      el('div', 'st-place-note', '担当の鬼は開戦と同時にここへ向かい、待ちかまえます。戦闘中に「発動」でここに仕掛けます'),
    );
    const extra = schemePlaceNote(placeId);
    if (extra) side.append(el('div', 'st-place-note st-place-extra', extra));
    side.append(el('div', 'st-place-legend', '▲敵の砦　▼自軍の砦'));
    body.append(mm, side);
    placeSheet.append(top, body);
  }

  function renderFoot(sum) {
    errorBox.replaceChildren();
    for (const e of sum.errors) errorBox.append(el('div', 'st-error', e));
    foot.classList.toggle('has-errors', sum.errors.length > 0);
    go.disabled = sum.errors.length > 0;
  }

  function render() {
    flushWard();
    if (mounted) checkDiscovery();
    const sum = summary(army, map.id);
    renderPieces(sum);
    renderTools(sum);
    renderBonus(sum);
    renderTypes();
    renderSchemes();
    renderSheet();
    renderPlace();
    renderFoot(sum);
    // 上の小さな地図にも、計略の場所のアイコン
    const small = miniMap(map.id, myTeam, 'st-minimap', { schemes: army.schemes.map((x) => ({ id: x.id, at: x.at })) });
    mapBox.lastChild.replaceWith(small);
  }

  let mounted = false;
  const ro = new ResizeObserver(() => layout());
  ro.observe(field);
  render();
  layout();
  mounted = true;
  // 開いたときにすでにそろっていたら（果たし状・前の軍）、画面が出たあとに1回だけ
  const mountTimer = setTimeout(() => { if (!gone) checkDiscovery(); }, 350);
  if (typeof params.onReady === 'function') params.onReady({ getArmy: () => army });

  return () => {
    gone = true;
    flushWard();
    dress?.close();
    clearTimeout(mountTimer);
    ro.disconnect();
    pop.dispose();
    screen.remove();
  };
}

// 着せかえ（福引の景品）の3D：見本（docs/design/dressup/dressup.spike.js v2/v4）を本物にしたもの。
// 戦場（units.js）・作戦画面の着せかえ・福引の当たり画面・図鑑の3D小窓が、みなこの applyDress と createNameTag を使う。
//  dressFit(tpl)                      … モデルから置き場所を読む（tpl ごとに1回）
//  applyDress(inst, tpl, looks, opts) … 景品を着せる → { update(t), dispose(), top, lanterns }
//  createDressCache()                 … 同じ景品の形・画像を、何体かで使い回す置き場（戦闘ごとに1つ。最後に dispose）
//  createNameTag(name, tagStyle, opts) … 名札のスプライト（opts.compact：戦場の、字に合わせた細い札）
//  layoutTags(views, camera, smooth)  … 名札が画面の上で重ならないようにずらす
// 盾の紋の塗りかえはしない（盾はもとの紋のまま）。強さには一切関わらない
import * as THREE from 'three';
import { prizeOf } from '../game/wardrobe.js';
import { createBin, bake } from './dress/common.js';
import { dressFit } from './dress/fit.js';
import { happiShell, happiFrame, happiTexture, hachimakiShell, hachimakiKnot, HAPPI_TOP, HAPPI_OPEN, HAPPI_CZ } from './dress/shells.js';
import { sideMask, hornDeco, topDeco, plumStuds } from './dress/props.js';
import { hipLantern, backPoleLantern } from './dress/lantern.js';
import { hairMaterial, goldWeaponMaterial, happiMaterial, cloneShaded } from './dress/materials.js';
import { createNameTag, layoutTags, TAG_ASPECT } from './dress/tags.js';

export { dressFit, createNameTag, layoutTags, TAG_ASPECT, cloneShaded };

// tpl ごとの番号（置き場の鍵に使う）
const tplIds = new WeakMap();
let nextTplId = 1;
const tplId = (tpl) => { if (!tplIds.has(tpl)) tplIds.set(tpl, nextTplId++); return tplIds.get(tpl); };

// 景品1つぶんの元（モデルの座標に置いた物）：{ parts: [{ bone, obj, hang?, shell? }], top }
function buildProto(tpl, prize) {
  const fit = dressFit(tpl);
  const look = prize.look;
  const role = tpl.key.split('-')[1];
  switch (prize.slot) {
    case 'happi':
      return { parts: [{ shell: true, obj: happiShell(tpl, look) }], top: null };
    case 'hachimaki': {
      const accent = look.kind === 'hinomaru' ? 0xe8384f : 0xffffff;
      return { parts: [{ shell: true, obj: hachimakiShell(tpl, fit, look.color, accent) }, { bone: 'head', obj: hachimakiKnot(fit, look.color, look.kind === 'hinomaru' ? accent : null) }], top: null };
    }
    case 'mask':
      return { parts: [{ bone: 'head', obj: sideMask(fit, look) }], top: null };
    case 'horn':
      return { parts: [{ bone: 'head', obj: hornDeco(fit, look) }], top: null };
    case 'hip':
      return { parts: hipLantern(tpl, fit, look), top: null };
    case 'pole':
      return backPoleLantern(tpl, fit, look);
    case 'top': {
      const d = topDeco(fit, look, tpl.cfg.side);
      return { parts: [{ bone: 'head', obj: d.obj }], top: d.top };
    }
    case 'weapon':
      return { parts: look.plum ? [{ bone: 'armR', obj: plumStuds(tpl.cfg, role) }] : [], top: null };
    default:
      return { parts: [], top: null };
  }
}

// 動かない小物は材質ごとに1つの形にまとめる（描く回数を減らす）。
// つるす物は「つるす点」を原点にした入れ物（pivot）に入れる。pivot の向きを毎フレーム直す
function wrapHangers(proto) {
  for (const part of proto.parts) {
    if (!part.hang) {
      if (!part.shell && !part.baked) part.obj = bake(part.obj);
      continue;
    }
    const pivot = new THREE.Group();
    pivot.position.copy(part.obj.position);
    part.obj.position.set(0, 0, 0);
    pivot.add(part.obj);
    pivot.userData.tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), part.hang.dir.clone().normalize());
    part.obj = pivot;
  }
  return proto;
}

export function createDressCache() {
  const bin = createBin();
  const protos = new Map();
  const paints = new Map();
  const maps = new Map();
  return {
    // 戦場の塗りの法被（happiMaterial に渡す値）。布の画像は景品ごとに1つ（モデルが変わっても同じ）、裾の高さはモデルごと
    happiPaint(tpl, prize) {
      const key = `${tplId(tpl)}|${prize.id}`;
      let p = paints.get(key);
      if (!p) {
        let map = maps.get(prize.id);
        if (!map) { map = bin.item(happiTexture(prize.look, 512, 128)); maps.set(prize.id, map); }
        const f = happiFrame(tpl);
        p = { map, hem: f.hem, shR: f.shR, shL: f.shL, top: HAPPI_TOP, open: HAPPI_OPEN, cz: HAPPI_CZ, team: tpl.key.split('-')[0], gold: !!prize.look.gold };
        paints.set(key, p);
      }
      return p;
    },
    proto(tpl, prize) {
      const key = `${tplId(tpl)}|${prize.id}`;
      let p = protos.get(key);
      if (!p) {
        p = wrapHangers(buildProto(tpl, prize));
        for (const part of p.parts) bin.adopt(part.obj);
        protos.set(key, p);
      }
      return p;
    },
    dispose() {
      bin.dispose();
      protos.clear();
      paints.clear();
      maps.clear();
    },
  };
}

// 骨の静止の位置（モデルの座標）。骨は静止で回転なしなので、親の位置を足していくだけ
function boneRest(inst) {
  const b = inst.bind;
  const root = b.root.clone();
  const spine = root.clone().add(b.spine);
  return { root, spine, head: spine.clone().add(b.head), armR: spine.clone().add(b.armR), armL: spine.clone().add(b.armL) };
}

// 着せる順：体に沿う物 → 頭の物 → 提灯 → 材質の塗りかえ
const ORDER = ['happi', 'hachimaki', 'mask', 'horn', 'hip', 'pole', 'top', 'weapon'];

const _q = new THREE.Quaternion(), _sway = new THREE.Quaternion(), _e = new THREE.Euler();

// looks：{ hair?, pole?, top?, hachimaki?, happi?, mask?, horn?, hip?, weapon? }（景品の id）。知らない id は無視。
// opts.cache：createDressCache() の置き場（何体かで形・画像を使い回す。そのときは置き場の dispose で捨てる）
// opts.only：着せる置き場所の一覧（例 ['hair','pole','top','weapon']）。省くと全部。戦場は見える物だけ描くのに使う。
//   only のとき 'weapon' は材質の塗りかえ（金）だけで、梅の紋の鋲（小物）は付けない
// opts.paintHappi：法被を殻（形）にせず、体の材質に塗る（戦場用。描く回数が増えない。厚みとえりの立体はない）
export function applyDress(inst, tpl, looks, opts = {}) {
  const own = opts.cache ? null : createDressCache();
  const cache = opts.cache ?? own;
  const bin = createBin(); // この鬼だけの物（髪・武器の材質）
  const original = inst.mesh.material;
  const attached = [];
  const hangers = [];
  const lanterns = []; // 背中の提灯ざおの提灯（名札がよける）{ pivot, r, len }
  let top = null;
  const pick = (slot) => {
    const p = prizeOf(looks?.[slot]);
    return p && p.slot === slot ? p : null;
  };
  const only = opts.only ? new Set(opts.only) : null;
  const want = (slot) => !only || only.has(slot);
  const rest = boneRest(inst);
  for (const slot of ORDER) {
    if (!want(slot) || (only && slot === 'weapon') || (slot === 'happi' && opts.paintHappi)) continue;
    const prize = pick(slot);
    if (!prize) continue;
    const proto = cache.proto(tpl, prize);
    for (const part of proto.parts) {
      const obj = part.obj.clone(true);
      if (part.shell) {
        inst.mesh.parent.add(obj);
        obj.bind(inst.mesh.skeleton, inst.mesh.bindMatrix);
      } else {
        obj.position.sub(rest[part.bone]);
        inst.bones[part.bone].add(obj);
        if (part.hang) hangers.push({ pivot: obj, tilt: part.obj.userData.tilt, amp: part.hang.amp, phase: part.hang.phase });
        if (part.hang?.size) lanterns.push({ pivot: obj, ...part.hang.size });
      }
      attached.push(obj);
    }
    if (proto.top !== null) top = Math.max(top ?? -Infinity, proto.top);
  }
  const fit = dressFit(tpl);
  // 材質の塗りかえの順：法被 → 髪 → 金の武器（どれも前の材質の塗りかえに足す）
  const happi = opts.paintHappi && want('happi') ? pick('happi') : null;
  if (happi) inst.mesh.material = bin.material(happiMaterial(inst.mesh.material, cache.happiPaint(tpl, happi)));
  const hair = want('hair') ? pick('hair') : null;
  if (hair) inst.mesh.material = bin.material(hairMaterial(inst.mesh.material, hair.look.color, fit.hairColor, tpl.cfg.hairMinY ?? 0));
  if (want('weapon') && pick('weapon')?.look.gold) inst.mesh.material = bin.material(goldWeaponMaterial(inst.mesh.material));
  const dressed = inst.mesh.material;

  // 提灯をモデルの下向きに向けなおして、少し揺らす（骨が回っても下にぶら下がる）
  function update(t = 0) {
    for (const h of hangers) {
      _q.identity();
      for (let o = h.pivot.parent; o && o !== inst.mesh; o = o.parent) _q.premultiply(o.quaternion);
      _e.set(Math.sin(t * 1.9 + h.phase) * h.amp, 0, Math.sin(t * 1.3 + h.phase + 1) * h.amp * 1.3);
      _sway.setFromEuler(_e);
      h.pivot.quaternion.copy(_q.invert()).multiply(h.tilt).multiply(_sway);
    }
  }
  update(0);

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const o of attached) o.removeFromParent();
    attached.length = 0;
    hangers.length = 0;
    lanterns.length = 0;
    if (dressed !== original) inst.mesh.material = original;
    bin.dispose();
    if (own) own.dispose();
  }

  return { update, dispose, top, lanterns, material: dressed };
}

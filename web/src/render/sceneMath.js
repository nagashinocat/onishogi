// scene.js から切り出した、描画に依存しない座標計算。
// 表示の座標：x は 0〜20（左→右）、y は 0〜40（自分の砦が y=0 側＝画面の下）。
// ワールド座標（three.js）：戦場の中心が原点、+X が右、+Z がカメラ側、+Y が上。
import * as THREE from 'three';

export const FIELD = Object.freeze({ width: 20, length: 40 });

export function displayToWorld(x, y) {
  return { x: x - FIELD.width / 2, z: FIELD.length / 2 - y };
}

export function worldToDisplay(wx, wz) {
  return { x: wx + FIELD.width / 2, y: FIELD.length / 2 - wz };
}

// 地形(シミュレーション座標)を、見ている側の表示座標の長方形にする。青は180°回す。
export function zoneToDisplay(viewTeam, z) {
  if (viewTeam !== 'blue') return { ...z };
  return { ...z, x0: FIELD.width - z.x1, x1: FIELD.width - z.x0, y0: FIELD.length - z.y1, y1: FIELD.length - z.y0 };
}

export const FIELD_CORNERS = Object.freeze([
  { x: -10, y: 0, z: 20 }, { x: 10, y: 0, z: 20 },
  { x: -10, y: 0, z: -20 }, { x: 10, y: 0, z: -20 },
]);

// 戦闘画面の上下の操作パネルのぶんを空けた領域（画面の高さに対する割合）。844px で上 90px／下 154px。
export const FRAME = Object.freeze({ top: 90 / 844, bottom: 154 / 844 });

function maxNdc(camera, points) {
  camera.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let minY = Infinity, maxY = -Infinity, maxX = 0;
  for (const p of points) {
    v.set(p.x, p.y, p.z).project(camera);
    minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
    maxX = Math.max(maxX, Math.abs(v.x));
  }
  return { minY, maxY, maxX };
}

// 点がすべて「上下の余白を除いた領域」に収まる中で最も大きく映るよう、見下ろし角と距離を決める。
// 左右対称で、領域の中央に寄せる。画面の比率が変わっても全体が収まる。
// 戦闘画面の見下ろし角（度）。低めにして、鬼の顔や武器が見えるようにする
export const BATTLE_PITCH = Object.freeze([50, 50]);

// pitchDeg：見下ろし角を探す範囲 [最小, 最大]（度）
export function fitCamera(camera, aspect, points, { top = FRAME.top, bottom = FRAME.bottom, margin = 0.96, pitchDeg = [52, 78] } = {}) {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  const yMax = 1 - 2 * top, yMin = -1 + 2 * bottom;
  const yMid = (yMax + yMin) / 2;
  let best = null;
  for (let deg = pitchDeg[0]; deg <= pitchDeg[1]; deg += 2) {
    const pitch = deg * Math.PI / 180;
    const dir = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
    let tz = 0;
    const place = (dist) => {
      const target = new THREE.Vector3(0, 0, tz);
      camera.position.copy(target).addScaledVector(dir, dist);
      camera.lookAt(target);
    };
    let dist = 20;
    for (let i = 0; i < 6; i++) {
      let lo = 8, hi = 500;
      for (let k = 0; k < 40; k++) {
        const mid = (lo + hi) / 2;
        place(mid);
        const m = maxNdc(camera, points);
        const ok = m.maxX <= margin && m.minY >= yMin && m.maxY <= yMax;
        if (ok) hi = mid; else lo = mid;
      }
      dist = hi;
      place(dist);
      const m = maxNdc(camera, points);
      const half = dist * Math.tan(camera.fov * Math.PI / 360) / Math.sin(pitch);
      tz -= ((m.minY + m.maxY) / 2 - yMid) * half; // 内容が領域の上に寄っていれば注視点を奥へ
    }
    if (!best || dist < best.dist) best = { dist, pitch, tz };
  }
  const dir = new THREE.Vector3(0, Math.sin(best.pitch), Math.cos(best.pitch));
  const target = new THREE.Vector3(0, 0, best.tz);
  camera.position.copy(target).addScaledVector(dir, best.dist);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  return best.dist;
}

// 光線(origin, direction)が、高さ heightAt(表示x, 表示y) の地面に当たる場所を表示座標で返す（高台・壁の上に触れたときのずれを直す）。
// まず y=0 の面との交点を出し、その場所の高さの面でもう一度当てる、を数回くり返す。当たらなければ null。
export function intersectTerrain(origin, direction, heightAt = null, iterations = 4) {
  if (direction.y >= -1e-6) return null;
  let h = 0;
  let hit = null;
  for (let i = 0; i < (heightAt ? iterations : 1); i++) {
    const t = (h - origin.y) / direction.y;
    if (t < 0) return hit;
    hit = worldToDisplay(origin.x + direction.x * t, origin.z + direction.z * t);
    if (!heightAt) break;
    const nh = heightAt(hit.x, hit.y) || 0;
    if (Math.abs(nh - h) < 1e-6) break;
    h = nh;
  }
  return hit;
}

// 表示座標の地形(zones は zoneToDisplay 済み)から、その場所の高さを返す関数を作る。壁 > 高台 > 平地。
export function makeHeightAt(zones, { high, wall }) {
  return (x, y) => {
    let h = 0;
    for (const z of zones) {
      if (!(z.x0 <= x && x <= z.x1 && z.y0 <= y && y <= z.y1)) continue;
      if (z.type === 'wall') h = Math.max(h, wall);
      else if (z.type === 'high') h = Math.max(h, high);
    }
    return h;
  };
}

// NDC (-1〜1) の点から出る光線が地面に当たる場所を表示座標で返す。当たらなければ null。
export function rayToDisplay(camera, ndcX, ndcY, heightAt = null) {
  camera.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  ray.setFromCamera({ x: ndcX, y: ndcY }, camera);
  return intersectTerrain(ray.ray.origin, ray.ray.direction, heightAt);
}

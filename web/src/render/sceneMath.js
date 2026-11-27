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

const PITCH = 61 * Math.PI / 180; // 水平からの見下ろし角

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

// 点がすべて画面に収まる最小の距離にカメラを置く（斜め見下ろし・左右対称・上下は中央寄せ）。
export function fitCamera(camera, aspect, points, margin = 0.94) {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  const dir = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
  let tz = 0;
  const place = (dist) => {
    const target = new THREE.Vector3(0, 0, tz);
    camera.position.copy(target).addScaledVector(dir, dist);
    camera.lookAt(target);
  };
  let dist = 20;
  for (let i = 0; i < 6; i++) {
    let lo = 10, hi = 400;
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      place(mid);
      const m = maxNdc(camera, points);
      if (m.maxX <= margin && m.minY >= -margin && m.maxY <= margin) hi = mid; else lo = mid;
    }
    dist = hi;
    place(dist);
    const m = maxNdc(camera, points);
    // 画面の上下の余りを均す：内容が上に寄っていれば(c>0)、注視点を奥(-Z)へ動かす
    const half = dist * Math.tan(camera.fov * Math.PI / 360) / Math.sin(PITCH);
    tz -= (m.minY + m.maxY) / 2 * half;
  }
  place(dist);
  return dist;
}

// NDC (-1〜1) の点から出る光線が地面(y=0)に当たる場所を表示座標で返す。当たらなければ null。
export function rayToDisplay(camera, ndcX, ndcY) {
  camera.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  ray.setFromCamera({ x: ndcX, y: ndcY }, camera);
  const { origin, direction } = ray.ray;
  if (direction.y >= -1e-6) return null;
  const t = -origin.y / direction.y;
  if (t < 0) return null;
  return worldToDisplay(origin.x + direction.x * t, origin.z + direction.z * t);
}

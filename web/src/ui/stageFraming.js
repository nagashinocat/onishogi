// 鬼を大きく見せる小窓のカメラの寄り方（DOM・3D なしで決まる）。
// 足もと（高さ0）から、頭の飾り・提灯ざおの先・名札までが、縦長でも横長でも入る距離と、ねらう高さ（足もとから m）を返す
export const STAGE_FOV = 28; // 縦の画角（度）
const FEET_MARGIN = 0.1; // 足もとの下の余白（背の高さの割合）
const TAG_MARGIN = 0.3; // 名札ぶんの余白（同）
const POLE_RISE = 0.3; // 提灯ざおの先が頭より上に出る分（同）
const TOP_RISE = 0.18; // 頭の飾りが頭より上に出る分（同）
const BODY_W = 0.5; // 体の横幅（背の高さの割合）。ざおの提灯・提灯ざおで広がる

const num = (v, d) => (Number.isFinite(v) && v > 0 ? v : d);

export function stageFraming(heightM, hasPole, hasTop, aspect) {
  const h = num(heightM, 1.9);
  const a = num(aspect, 0.6);
  const up = h * (1 + (hasPole ? POLE_RISE : 0) + (hasTop ? TOP_RISE : 0) + TAG_MARGIN);
  const down = h * FEET_MARGIN;
  const needH = up + down;
  const needW = h * BODY_W * (hasPole ? 1.5 : 1.2);
  const tanV = Math.tan((STAGE_FOV * Math.PI) / 360);
  // 縦と横の両方が収まる距離（どちらか厳しいほう）
  const dist = Math.max(needH / (2 * tanV), needW / (2 * tanV * a));
  return { dist, lookY: (up - down) / 2 };
}

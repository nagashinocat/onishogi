// 鬼の材質の上にかける塗りかえ：髪の色・金の武器。もとの材質（薬師の薬の材質も）の塗りかえ（onBeforeCompile）を先に呼んでから足す。
// 塗るのは色の画像と頂点色をかけたあと（color_fragment のあと）なので、画像つきのモデルにも、頂点色だけの代わりの形にも効く
import * as THREE from 'three';

// もとの材質の塗りかえごと写す（clone() は onBeforeCompile を写さない）
export function cloneShaded(base) {
  const m = base.clone();
  m.onBeforeCompile = base.onBeforeCompile;
  m.customProgramCacheKey = base.customProgramCacheKey;
  m.userData = { ...base.userData };
  return m;
}

// base の塗りかえのあとに、extend(shader) を足した新しい材質
function extendMaterial(base, tag, extend) {
  const m = base.clone();
  const prevCompile = base.onBeforeCompile;
  const prevKey = base.customProgramCacheKey;
  m.onBeforeCompile = (shader, r) => {
    prevCompile.call(base, shader, r);
    extend(shader);
  };
  m.customProgramCacheKey = () => `${prevKey.call(base)}|${tag}`;
  m.userData = { ...base.userData, dressBase: base.userData?.dressBase ?? base };
  return m;
}

// 瓶の印（bottleMask）は、薬の材質がもう宣言していれば重ねて宣言しない
function bottleVarying(shader, name) {
  const decl = shader.vertexShader.includes('attribute float bottleMask;') ? '' : 'attribute float bottleMask;\n';
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${decl}varying float ${name};`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${name} = bottleMask;`);
}

// 骨 k の重み（頂点シェーダーの式）
const boneWeight = (k) => `((skinIndex.x == ${k}.0 ? skinWeight.x : 0.0) + (skinIndex.y == ${k}.0 ? skinWeight.y : 0.0) + (skinIndex.z == ${k}.0 ? skinWeight.z : 0.0) + (skinIndex.w == ${k}.0 ? skinWeight.w : 0.0))`;

// 髪の色：その鬼の髪の色（ref：てっぺんの色、線形）に近いところだけを塗りかえる。
// 髪の高さ（minY）より上・頭の骨・瓶の範囲の外だけ（薬師の瓶の首の縄にうつさない）
export function hairMaterial(base, tint, ref, minY = 0.0) {
  const color = new THREE.Color(tint);
  const uRef = new THREE.Vector3(...ref);
  const key = `oni-hair-${color.getHexString()}-${ref.map((v) => v.toFixed(3)).join(',')}-${minY}`;
  return extendMaterial(base, key, (shader) => {
    shader.uniforms.uHair = { value: color };
    shader.uniforms.uHairRef = { value: uRef };
    shader.uniforms.uHairMinY = { value: minY };
    bottleVarying(shader, 'vHairBottle');
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uHairMinY;\nvarying float vHairOn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvHairOn = smoothstep(uHairMinY - 0.03, uHairMinY + 0.03, position.y) * smoothstep(0.3, 0.6, ${boneWeight(2)});`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHair;\nuniform vec3 uHairRef;\nvarying float vHairOn;\nvarying float vHairBottle;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // 明るさをそろえて、色合いが髪に近いか（影でも当たるように）
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          float lr = dot(uHairRef, vec3(0.3, 0.59, 0.11));
          vec3 a = diffuseColor.rgb / max(l, 0.02), b = uHairRef / max(lr, 0.02);
          float k = vHairOn * (1.0 - step(0.5, vHairBottle)) * (1.0 - smoothstep(0.3, 0.5, length(a - b))) * smoothstep(0.05, 0.12, l);
          diffuseColor.rgb = mix(diffuseColor.rgb, uHair * (l / lr) * 0.95, k);
        }`);
  });
}

// 金の武器：武器を持つ腕（armR）の黒い鉄・茶色の木を金に塗る（瓶は塗らない）
export function goldWeaponMaterial(base) {
  return extendMaterial(base, 'oni-gold-weapon', (shader) => {
    bottleVarying(shader, 'vGoldBottle');
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vArm;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvArm = ${boneWeight(3)} * smoothstep(-0.25, -0.1, position.y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vArm;\nvarying float vGoldBottle;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float hi = max(max(c.r, c.g), c.b), lo = min(min(c.r, c.g), c.b);
          float sat = hi > 0.0 ? (hi - lo) / hi : 0.0;
          // 黒い鉄（暗い）か、茶色の木（赤 > 緑 > 青、くすんだ）
          float dark = 1.0 - smoothstep(0.22, 0.32, hi);
          float brown = step(c.b, c.g) * step(c.g, c.r) * smoothstep(0.15, 0.3, (c.g - c.b) / max(hi, 0.01)) * (1.0 - smoothstep(0.62, 0.72, hi)) * step(0.2, sat);
          float k = smoothstep(0.5, 0.9, vArm) * max(dark, brown) * (1.0 - step(0.5, vGoldBottle));
          float l = dot(c, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = mix(c, vec3(1.0, 0.58, 0.06) * (0.8 + 3.0 * l), k);
        }`);
  });
}

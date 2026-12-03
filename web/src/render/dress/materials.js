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
  // 色・基準色・高さは uniform で渡すので、キーは一定（色ごとにプログラムを作らない）
  return extendMaterial(base, 'oni-hair', (shader) => {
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

// 法被を体の材質に塗る（戦場用：殻の形を足さないので、描く回数が増えない）。殻（shells.js の happiShell）と同じ決まりで、
// 胴（頭の骨・腕は外し、肩のまわりの袖は入れる）の、裾（角度ごとの縄のてっぺん）から TOP まで、前のあきを除いて塗る。
// 縄・黄色（腰みの）は塗らず、肌か暗めの色だけ塗る（殻の keep と同じ見分けを、画素ごとに）。布の模様は殻と同じ画像を同じ u・v で引く。
// paint：{ map（happiTexture）, hem（Float32Array(HEM_BINS)）, shR, shL（肩、モデルの座標）, top, open, cz, team, gold }。
// 値はすべて uniform なので、キーは一定（法被の色・紋・モデルごとにプログラムを作らない）
export function happiMaterial(base, paint) {
  const bins = paint.hem.length;
  return extendMaterial(base, `oni-happi${bins}`, (shader) => {
    shader.uniforms.uHappiMap = { value: paint.map };
    shader.uniforms.uHappiHem = { value: paint.hem };
    shader.uniforms.uHappiShR = { value: paint.shR };
    shader.uniforms.uHappiShL = { value: paint.shL };
    shader.uniforms.uHappiBox = { value: new THREE.Vector4(paint.top, paint.open, paint.cz, paint.team === 'blue' ? 1 : 0) };
    shader.uniforms.uHappiGlow = { value: new THREE.Color(paint.gold ? 0x3a2400 : 0x000000).multiplyScalar(paint.gold ? 0.2 : 0) };
    bottleVarying(shader, 'vHappiBottle');
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHappiShR;\nuniform vec3 uHappiShL;\nvarying vec3 vHappiPos;\nvarying float vHappiOn;\nvarying float vHappiPit;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          // 頭の骨は外す。腕は外すが、肩のまわり（袖）は入れる。わきの下（腕と胴の境目）は少し暗く
          float headW = ${boneWeight(2)};
          float armW = ${boneWeight(3)} + ${boneWeight(4)};
          float sleeve = step(min(distance(position, uHappiShR), distance(position, uHappiShL)), 0.24);
          vHappiOn = (1.0 - step(0.6, headW)) * max(1.0 - step(0.35, armW), sleeve);
          vHappiPit = step(0.1, armW) * (1.0 - step(0.6, armW));
          vHappiPos = position;
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uHappiMap;
uniform float uHappiHem[${bins}];
uniform vec4 uHappiBox;
uniform vec3 uHappiGlow;
varying vec3 vHappiPos;
varying float vHappiOn;
varying float vHappiPit;
varying float vHappiBottle;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float happiK = 0.0;
        {
          float a = atan(vHappiPos.x, vHappiPos.z - uHappiBox.z);
          int bin = int(clamp(floor((a + PI) / PI2 * ${bins}.0), 0.0, ${bins - 1}.0));
          float hem = uHappiHem[bin];
          float y = vHappiPos.y;
          // 色の見分け（画像の値に近い sRGB で。殻の isRope・isYellow・isSkin と同じ）
          vec3 c = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
          float hi = max(max(c.r, c.g), c.b), lo = min(min(c.r, c.g), c.b);
          float rope = step(0.45, hi) * step((hi - lo) / max(hi, 0.001), 0.45) * step(c.b, c.r);
          float yellow = step(0.6, c.r) * step(0.4, c.g) * step(c.b, 0.35) * step(0.4, c.r - c.b);
          float skinR = step(0.45, c.r) * step(c.g, 0.4) * step(c.b, 0.4) * step(0.3, c.r - c.g);
          float skinB = step(0.45, c.b) * step(c.r, 0.4) * step(0.25, c.b - c.r);
          float skin = mix(skinR, skinB, uHappiBox.w);
          float cloth = (1.0 - max(rope, yellow)) * max(skin, 1.0 - step(0.75, hi));
          happiK = step(0.5, vHappiOn) * step(hem - 0.01, y) * step(y, uHappiBox.x) * step(uHappiBox.y, abs(a))
            * cloth * (1.0 - step(0.5, vHappiBottle));
          vec2 huv = vec2(fract(a / PI2 + 1.0), clamp((y - hem) / (uHappiBox.x - hem), 0.0, 1.0));
          // 裾・えりのふち・わきの下を少し暗く（殻のふちの影の代わり）
          float shade = 1.0 - 0.2 * vHappiPit - 0.12 * (1.0 - smoothstep(hem, hem + 0.05, y))
            - 0.1 * (1.0 - smoothstep(uHappiBox.y, uHappiBox.y + 0.06, abs(a)));
          diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uHappiMap, huv).rgb * shade, happiK);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uHappiGlow * happiK;');
  });
}

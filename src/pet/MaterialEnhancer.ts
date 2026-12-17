import * as THREE from 'three';
import type { LightingConfig, MaterialPartId, RenderStyleId } from '../types';
import { bakeSkinGeometryAttributes } from './SkinGeometryBaker';

export type MaterialCategory = 'face' | 'eye' | 'skin' | 'hair' | 'fx' | 'metal' | 'cloth';

export function resolveRenderStyle(style?: RenderStyleId): RenderStyleId {
  return style === 'classic' || style === 'cel' ? style : 'enhanced';
}

export function renderStyleToUniform(style?: RenderStyleId): number {
  const s = resolveRenderStyle(style);
  return s === 'classic' ? 0.0 : s === 'cel' ? 1.0 : 2.0;
}

export interface PartUniformGroup {
  uPartBright: { value: number };
  uPartSat: { value: number };
  uPartRim: { value: number };
  uPartSpec: { value: number };
  uPartGlow: { value: number };
}

export interface SharedMaterialUniforms {
  uRenderStyle: { value: number };
  uRimStrength: { value: number };
  uRimColor: { value: THREE.Color };
  uSkinSoft: { value: number };
  uContrast: { value: number };
  uSaturation: { value: number };
  uSpecular: { value: number };
  uGlow: { value: number };
  uKeyDir: { value: THREE.Vector3 };
  uSpecColor: { value: THREE.Color };
  parts: Record<MaterialPartId, PartUniformGroup>;
}

interface CategoryProfile {
  part: MaterialPartId;
  skinWeight: number;
  rimWeight: number;
  specWeight: number;
  specPower: number;
  glowWeight: number;
  baseShininess: number;
}

const CATEGORY_PROFILES: Record<MaterialCategory, CategoryProfile> = {
  face: { part: 'face', skinWeight: 1.0, rimWeight: 0.28, specWeight: 0.0, specPower: 32, glowWeight: 0.05, baseShininess: 2 },
  eye: { part: 'eye', skinWeight: 0.0, rimWeight: 0.0, specWeight: 0.35, specPower: 64, glowWeight: 0.45, baseShininess: 24 },
  skin: { part: 'skin', skinWeight: 0.75, rimWeight: 0.56, specWeight: 0.05, specPower: 28, glowWeight: 0.0, baseShininess: 4 },
  hair: { part: 'hair', skinWeight: 0.0, rimWeight: 0.95, specWeight: 0.65, specPower: 28, glowWeight: 0.06, baseShininess: 22 },
  fx: { part: 'accent', skinWeight: 0.0, rimWeight: 0.0, specWeight: 0.0, specPower: 48, glowWeight: 0.9, baseShininess: 32 },
  metal: { part: 'accent', skinWeight: 0.0, rimWeight: 1.15, specWeight: 1.15, specPower: 58, glowWeight: 0.12, baseShininess: 42 },
  cloth: { part: 'cloth', skinWeight: 0.0, rimWeight: 0.72, specWeight: 0.25, specPower: 26, glowWeight: 0.0, baseShininess: 12 }
};

// Original v2 soft-anime profile weights (commit e340f6f) for the selectable 'classic' render style.
const CLASSIC_PROFILES: Record<MaterialCategory, CategoryProfile> = {
  face: { part: 'face', skinWeight: 1.0, rimWeight: 0.22, specWeight: 0.0, specPower: 32, glowWeight: 0.05, baseShininess: 2 },
  eye: { part: 'eye', skinWeight: 0.15, rimWeight: 0.0, specWeight: 0.35, specPower: 64, glowWeight: 0.45, baseShininess: 24 },
  skin: { part: 'skin', skinWeight: 0.85, rimWeight: 0.42, specWeight: 0.06, specPower: 28, glowWeight: 0.0, baseShininess: 4 },
  hair: { part: 'hair', skinWeight: 0.15, rimWeight: 0.95, specWeight: 0.65, specPower: 38, glowWeight: 0.06, baseShininess: 22 },
  fx: { part: 'accent', skinWeight: 0.0, rimWeight: 0.9, specWeight: 0.7, specPower: 48, glowWeight: 0.9, baseShininess: 32 },
  metal: { part: 'accent', skinWeight: 0.0, rimWeight: 1.15, specWeight: 1.15, specPower: 58, glowWeight: 0.12, baseShininess: 42 },
  cloth: { part: 'cloth', skinWeight: 0.08, rimWeight: 0.72, specWeight: 0.25, specPower: 26, glowWeight: 0.0, baseShininess: 12 }
};

interface CelStyle {
  saturation: number;
  emission: number;
  shadow: [number, number, number];
  strength: number;
  softness: number;
  highlight: [number, number, number];
  ink?: { thickness: number; color: number[]; alpha: number };
}

const CEL: Record<MaterialCategory, CelStyle> = {
  face: {
    saturation: 0.88, emission: 0.08, shadow: [0.99, 0.85, 0.82], strength: 0.30, softness: 0.34, highlight: [1, 0.92, 0.86],
    ink: { thickness: 0.00042, color: [0.66, 0.38, 0.40], alpha: 0.56 }
  },
  skin: {
    saturation: 0.89, emission: 0.08, shadow: [0.96, 0.74, 0.70], strength: 0.46, softness: 0.24, highlight: [1, 0.88, 0.81],
    ink: { thickness: 0.00050, color: [0.66, 0.38, 0.40], alpha: 0.60 }
  },
  hair: {
    emission: 0.10, shadow: [0.86, 0.45, 0.59], strength: 0.48, softness: 0.13, highlight: [1, 0.82, 0.70],
    saturation: 1.02, ink: { thickness: 0.00054, color: [0.56, 0.20, 0.34], alpha: 0.68 }
  },
  cloth: {
    emission: 0.04, shadow: [0.82, 0.87, 0.97], strength: 0.40, softness: 0.14, highlight: [0.84, 0.91, 1],
    saturation: 1.00, ink: { thickness: 0.00062, color: [0.24, 0.24, 0.32], alpha: 0.70 }
  },
  metal: {
    emission: 0.04, shadow: [0.70, 0.67, 0.76], strength: 0.78, softness: 0.10, highlight: [1, 0.75, 0.41],
    saturation: 1.02, ink: { thickness: 0.00068, color: [0.26, 0.22, 0.28], alpha: 0.74 }
  },
  eye: { saturation: 1.04, emission: 0.26, shadow: [1, 1, 1], strength: 0, softness: 0.2, highlight: [1, 0.68, 0.23] },
  fx: { saturation: 1.06, emission: 0.55, shadow: [1, 1, 1], strength: 0, softness: 0.2, highlight: [1, 1, 1] }
};

const FACE_DETAIL = /^(kou|she|shetou|mei|jie)\b|睫毛|眉|口/i;
const BANG_INK = { thickness: 0.00044, color: [0.58, 0.22, 0.35], alpha: 0.62 };
const RIBBON_INK = { thickness: 0.00040, color: [0.28, 0.28, 0.38], alpha: 0.55 };

export const MATERIAL_PART_IDS: MaterialPartId[] = ['face', 'eye', 'skin', 'hair', 'cloth', 'accent'];

export function classifyMaterial(name: string, texName = ''): MaterialCategory {
  const n = (name || '').trim();
  const low = n.toLowerCase();
  const tex = (texName || '').toLowerCase();
  if (FACE_DETAIL.test(n)) return 'face';

  if (
    low.includes('eye') ||
    low.includes('emo') ||
    n.includes('目') ||
    n.includes('瞳') ||
    tex.includes('eye')
  ) {
    return 'eye';
  }
  if (
    low.startsWith('face') ||
    low === 'cheek' ||
    low.startsWith('bai') ||
    n.includes('顔')
  ) {
    return 'face';
  }
  if (n.includes('肌肤') || n.includes('肌') || low.includes('skin') || low.includes('body_skin')) {
    return 'skin';
  }
  if (n.includes('声痕') || n.includes('环饰') || low.includes('蓝al') || low.includes('fx') || low.includes('glow')) {
    return 'fx';
  }
  if (
    n.includes('金属') ||
    n.includes('发饰') ||
    n.includes('颈饰') ||
    n.includes('装甲') ||
    n.includes('靴') ||
    n.includes('鞋') ||
    low.includes('metal') ||
    low.includes('armor') ||
    low.includes('gem')
  ) {
    return 'metal';
  }
  if (
    n.includes('发') ||
    n.includes('髪') ||
    low.includes('hair') ||
    low.includes('bang') ||
    tex.includes('hair') ||
    tex.includes('bang')
  ) {
    return 'hair';
  }
  return 'cloth';
}

export function isOverlayMaterial(mat: THREE.Material, cat?: MaterialCategory): boolean {
  const name = (mat.name || '').trim();
  const resolvedCat = cat ?? classifyMaterial(name);
  return (
    mat.opacity < 0.95 ||
    /\+|^(bai|emo|cheek)/i.test(name) ||
    (resolvedCat === 'face' && !/^(face|顔)$/i.test(name))
  );
}

function makePartUniforms(): PartUniformGroup {
  return {
    uPartBright: { value: 1.0 },
    uPartSat: { value: 1.0 },
    uPartRim: { value: 1.0 },
    uPartSpec: { value: 1.0 },
    uPartGlow: { value: 1.0 }
  };
}

export function createSharedMaterialUniforms(): SharedMaterialUniforms {
  return {
    uRenderStyle: { value: 2.0 },
    uRimStrength: { value: 0.95 },
    uRimColor: { value: new THREE.Color(0xfff0f6) },
    uSkinSoft: { value: 0.52 },
    uContrast: { value: 1.08 },
    uSaturation: { value: 1.14 },
    uSpecular: { value: 1.05 },
    uGlow: { value: 0.7125 },
    uKeyDir: { value: new THREE.Vector3(0.4, 0.7, 0.6).normalize() },
    uSpecColor: { value: new THREE.Color(0xfff8f2) },
    parts: {
      face: makePartUniforms(),
      eye: makePartUniforms(),
      skin: makePartUniforms(),
      hair: makePartUniforms(),
      cloth: makePartUniforms(),
      accent: makePartUniforms()
    }
  };
}

function bounded(value: number | undefined, fallback: number, min: number, max: number): number {
  return THREE.MathUtils.clamp(value == null || Number.isNaN(value) ? fallback : value, min, max);
}

export function updateSharedMaterialUniforms(
  uniforms: SharedMaterialUniforms,
  cfg: LightingConfig,
  keyDirWorld: THREE.Vector3
): void {
  const w = bounded(cfg.warmth, 0.06, -1, 1);
  uniforms.uRenderStyle.value = renderStyleToUniform(cfg.renderStyle);
  uniforms.uRimStrength.value = bounded(cfg.rim, 0.95, 0, 2.2);
  uniforms.uSkinSoft.value = bounded(cfg.skinSoft, 0.52, 0, 1);
  uniforms.uContrast.value = bounded(cfg.contrast, 1.08, 0.75, 1.35);
  uniforms.uSaturation.value = bounded(cfg.saturation, 1.14, 0.6, 1.4);
  uniforms.uSpecular.value = bounded(cfg.specular, 1.05, 0, 2.0);
  uniforms.uGlow.value = 0.45 + uniforms.uSpecular.value * 0.25;
  const lengthSq = keyDirWorld.lengthSq();
  if (Number.isFinite(lengthSq) && lengthSq > 0) uniforms.uKeyDir.value.copy(keyDirWorld).normalize();

  const rimCol = new THREE.Color(0xfff0f7);
  const specCol = new THREE.Color(0xfffaf4);
  if (w > 0) {
    rimCol.lerp(new THREE.Color(0xffdcb8), w * 0.7);
    specCol.lerp(new THREE.Color(0xffe0bc), w * 0.6);
  } else if (w < 0) {
    rimCol.lerp(new THREE.Color(0xc4e2ff), -w * 0.75);
    specCol.lerp(new THREE.Color(0xd2e6ff), -w * 0.6);
  }
  uniforms.uRimColor.value.copy(rimCol);
  uniforms.uSpecColor.value.copy(specCol);

  for (const partId of MATERIAL_PART_IDS) {
    const p = cfg.parts?.[partId];
    const u = uniforms.parts[partId];
    u.uPartBright.value = bounded(p?.brightness, 1.0, 0.6, 1.5);
    u.uPartSat.value = bounded(p?.saturation, 1.0, 0.5, 1.6);
    u.uPartRim.value = bounded(p?.rim, 1.0, 0.0, 2.0);
    u.uPartSpec.value = bounded(p?.specular, 1.0, 0.0, 2.0);
    u.uPartGlow.value = bounded(p?.glow, 1.0, 0.0, 2.0);
  }
}

const FRAG_UNIFORM_DECL = /* glsl */ `
uniform float uRenderStyle;
uniform float uRimStrength;
uniform vec3 uRimColor;
uniform float uSkinSoft;
uniform float uContrast;
uniform float uSaturation;
uniform float uSpecular;
uniform float uGlow;
uniform vec3 uKeyDir;
uniform vec3 uSpecColor;
uniform vec3 uShadowTint;
uniform float uShadowStrength;
uniform float uShadowSoftness;
uniform vec3 uHighlightTint;
uniform float uCatSkinWeight;
uniform float uCatSatScale;
uniform float uFormStrength;
uniform float uSssStrength;
uniform float uSatinStrength;
uniform float uMicroSpecStrength;
uniform float uSkinShading;
uniform float uFaceRatio;
uniform float uMatcapWeight;
uniform float uNavelFix;
uniform float uCatRimWeight;
uniform float uCatSpecWeight;
uniform float uCatSpecPower;
uniform float uCatGlowWeight;
uniform float uClassicSkinWeight;
uniform float uClassicRimWeight;
uniform float uClassicSpecWeight;
uniform float uClassicSpecPower;
uniform float uClassicGlowWeight;
uniform float uPartBright;
uniform float uPartSat;
uniform float uPartRim;
uniform float uPartSpec;
uniform float uPartGlow;

float faceFloor(float x, float f, float k) {
  float d = x - f;
  return 0.5 * (x + f + sqrt(d * d + k * k));
}

vec3 faceShadeNormal(vec3 n) {
  return normalize(vec3(
    n.x * 0.80,
    faceFloor(n.y, -0.04, 0.08) * 0.25 + 0.30,
    faceFloor(n.z, 0.44, 0.10)
  ));
}
`;

const DIRECT_SKIN_GRADIENT_SRC =
  'vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;';

const DIRECT_SKIN_GRADIENT_PATCH = /* glsl */ `
  vec3 gradIrr = getGradientIrradiance( geometryNormal, directLight.direction );
  if ( uSkinShading > 0.0 ) {
    if ( uRenderStyle > 1.5 ) {
      // Smoothly soften PMX face's nose/mouth/chin normal creases so head turns stay luminous and crease-free.
      vec3 effNorm = uFaceRatio > 0.5
        ? faceShadeNormal( geometryNormal )
        : geometryNormal;
      float rawNdl = dot( effNorm, directLight.direction );
      float skinWrap = mix( 0.56, 0.76, uSkinSoft );
      float wrapped = clamp( ( rawNdl + skinWrap ) / ( 1.0 + skinWrap ), 0.0, 1.0 );
      float diffFloor = mix( 0.54, 0.78, uFaceRatio );
      float directional = mix( diffFloor, 1.0, smoothstep( 0.04, 0.90, wrapped ) );
      // Gate back-facing lights so rimLight accents grazing edges instead of flooding front skin.
      float hemiGate = smoothstep( -0.52, 0.22, rawNdl );
      gradIrr = mix( gradIrr, vec3( directional * hemiGate ), uSkinShading );
    }
  }
  vec3 irradiance = gradIrr * directLight.color;
`;

const DIR_LIGHT_SHADOW_COND_SRC =
  'directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
const DIR_LIGHT_SHADOW_FACE_GATE =
  'directLight.visible && receiveShadow && uFaceRatio < 0.5 ) ? getShadow( directionalShadowMap[ i ]';
const DIR_LIGHT_SHADOW_DETAIL_GATE =
  'false ) ? getShadow( directionalShadowMap[ i ]';
const DIR_LIGHT_SHADOW_LINE_SRC =
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
const DIR_LIGHT_SHADOW_ARMPIT_PATCH =
  'directLight.color *= ( directLight.visible && receiveShadow ) ? mix( getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ), 1.0, vArmMask * 0.55 ) : 1.0;';

const FRAG_NAVEL_FIX = /* glsl */ `
#include <map_fragment>
#ifdef USE_MAP
if (uNavelFix > 0.0 && uRenderStyle > 1.5) {
  // Tight front-navel UV crescent on T_R2T1AimisiMd10011Up01_D (u in [0, 0.075], v in [0.58, 0.78]).
  // Mirror seam at u = 0.008 keeps full weight so both belly halves blend seamlessly.
  float maskU = 1.0 - smoothstep(0.048, 0.076, vMapUv.x);
  float maskV = smoothstep(0.575, 0.615, vMapUv.y) * (1.0 - smoothstep(0.745, 0.785, vMapUv.y));
  float bellyMask = maskU * maskV;
  if (bellyMask > 0.001) {
    vec3 c = diffuseColor.rgb;
    float minC = min(c.r, min(c.g, c.b));
    float brightFabric = smoothstep(0.36, 0.56, minC);
    float pinkExcess = smoothstep(-0.008, 0.036, c.r - c.g);
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec3 coolSuit = lum * vec3(0.958, 0.992, 1.045);
    diffuseColor.rgb = mix(c, coolSuit, uNavelFix * bellyMask * brightFabric * pinkExcess);
  }
}
#endif
`;

const FRAG_INJECT = /* glsl */ `
{
  vec3 nView = normalize(normal);
  vec3 vDir = normalize(vViewPosition);
  float ndv = clamp(dot(nView, vDir), 0.0, 1.0);
  vec3 keyView = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
  vec3 graded;

  if (uRenderStyle < 0.5) {
    // Mode 0: Classic soft anime look (original v2 from commit e340f6f)
    vec3 c0 = gl_FragColor.rgb * uPartBright;
    float luma0 = dot(c0, vec3(0.2126, 0.7152, 0.0722));
    float shadowFactor0 = smoothstep(0.55, 0.04, luma0);
    c0 += c0 * vec3(1.0, 0.85, 0.82) * shadowFactor0 * uSkinSoft * uClassicSkinWeight * 0.58;

    float fresnel0 = pow(1.0 - ndv, 2.75);
    float rimBand0 = smoothstep(0.16, 0.86, fresnel0);
    float effRimW0 = max(uClassicRimWeight, 0.25 * step(1.01, uPartRim));
    c0 += uRimColor * rimBand0 * uRimStrength * uPartRim * effRimW0 * 0.42;

    vec3 halfVec0 = vDir + keyView;
    halfVec0 *= inversesqrt(max(dot(halfVec0, halfVec0), 1e-6));
    float specTerm0 = pow(max(dot(nView, halfVec0), 0.0), uClassicSpecPower);
    float effSpecW0 = uClassicSpecWeight * uPartSpec + max(0.0, uPartSpec - 1.0) * 0.14;
    c0 += uSpecColor * specTerm0 * uSpecular * effSpecW0 * 0.26;

    float effGlow0 = uClassicGlowWeight * uPartGlow + max(0.0, uPartGlow - 1.0) * 0.22;
    c0 += c0 * uGlow * effGlow0 * 0.34;

    vec3 pivot0 = vec3(0.22);
    c0 = max(vec3(0.0), (c0 - pivot0) * uContrast + pivot0);
    float l20 = dot(c0, vec3(0.2126, 0.7152, 0.0722));
    graded = max(vec3(0.0), mix(vec3(l20), c0, uSaturation * uPartSat));
  } else if (uRenderStyle < 1.5) {
    // Mode 1: Lightweight Wuthering Waves cel-shading (Git v1.1 / commit 1c828cb v3)
    float ndl1 = dot(nView, keyView);
    float celSoft1 = uFaceRatio > 0.5 ? 0.36 : uShadowSoftness;
    float celStr1 = uFaceRatio > 0.5 ? 0.30 : (uFormStrength > 0.8 ? 0.44 : uShadowStrength);
    float celShadow1 = 1.0 - smoothstep(-0.02 - celSoft1, -0.02 + celSoft1, ndl1);
    float skinSoft1 = uSkinSoft * uCatSkinWeight;
    float depth1 = celShadow1 * celStr1 * (1.0 - skinSoft1 * 0.35);
    vec3 lit1 = gl_FragColor.rgb * mix(vec3(1.0), uShadowTint, depth1);
    lit1 += lit1 * uHighlightTint * (0.20 * celShadow1 * skinSoft1);

    float fresnel1 = pow(1.0 - ndv, 2.75);
    float rimBand1 = smoothstep(0.38, 0.88, fresnel1);
    float rimW1 = uFaceRatio > 0.5 ? 0.22 : (uFormStrength > 0.8 ? 0.42 : uCatRimWeight);
    lit1 += uRimColor * rimBand1 * uRimStrength * uPartRim * rimW1 * 0.26;

    vec3 halfVec1 = vDir + keyView;
    halfVec1 *= inversesqrt(max(dot(halfVec1, halfVec1), 1e-6));
    if (uFormStrength > 0.0) {
      float halfNdl1 = clamp(ndl1 * 0.5 + 0.5, 0.0, 1.0);
      float facing1 = smoothstep(0.16, 0.90, halfNdl1);
      float form1 = mix(0.84, 1.07, facing1) * mix(0.92, 1.02, smoothstep(0.08, 0.72, ndv));
      float formW1 = uFaceRatio > 0.5 ? 0.36 : 1.0;
      if (formW1 < 1.0) form1 = mix(0.94, 1.03, facing1);
      lit1 *= mix(1.0, form1, formW1 * (1.0 - uSkinSoft * 0.25));

      float dist1 = (ndl1 - 0.04) / 0.30;
      float sss1 = exp(-dist1 * dist1);
      float sssW1 = uFaceRatio > 0.5 ? 0.11 : 0.22;
      lit1 += lit1 * vec3(1.0, 0.54, 0.46) * sss1 * sssW1 * (0.75 + 0.45 * uSkinSoft);
      float satin1 = pow(max(dot(nView, halfVec1), 0.0), 12.0) * smoothstep(0.05, 0.65, ndl1);
      float satinW1 = uFaceRatio > 0.5 ? 0.03 : 0.14;
      lit1 += vec3(1.0, 0.94, 0.89) * satin1 * satinW1;
    }
    float sheen1 = pow(max(dot(nView, halfVec1), 0.0), uCatSpecPower);
    float band1 = smoothstep(0.32, 0.68, sheen1);
    float specW1 = uFormStrength > 0.8 ? 0.06 : uCatSpecWeight;
    lit1 += uHighlightTint * uSpecColor * band1 * uSpecular * uPartSpec * specW1 * 0.26;

    float glow1 = uGlow * uPartGlow * uCatGlowWeight;
    lit1 *= (vec3(1.0) + glow1 * uHighlightTint) * uPartBright;
    graded = max(vec3(0.0), (lit1 - 0.18) * uContrast + 0.18);
    float luma1 = dot(graded, vec3(0.2126, 0.7152, 0.0722));
    float catSat1 = uFaceRatio > 0.5 ? 0.85 : (uFormStrength > 0.8 ? 0.86 : uCatSatScale);
    graded = max(vec3(0.0), mix(vec3(luma1), graded, uSaturation * uPartSat * catSat1));
  } else {
    // Mode 2: Enhanced 2026-12-17 WuWa shader (v6: shadow map + baked AO + 3-stop SSS + velvet micro-tooth)
    vec3 shadeNorm = uFaceRatio > 0.5
      ? faceShadeNormal(nView)
      : nView;
    float ndl = dot(shadeNorm, keyView);

    #ifdef ANIME_HAS_SKIN_GEO
      vec2 skinGeo = vSkinGeo;
    #else
      vec2 skinGeo = vec2(1.0, 0.0);
    #endif
    float skinAO = clamp(skinGeo.x, 0.32, 1.0);
    float skinCurv = clamp(skinGeo.y, -1.0, 1.0);

    float castShadow = 1.0;
    #if defined( ANIME_SKIN_CAST_SHADOW ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      if (receiveShadow && uFaceRatio < 0.5) {
        DirectionalLightShadow dShadow = directionalLightShadows[ 0 ];
        castShadow = getShadow(
          directionalShadowMap[ 0 ],
          dShadow.shadowMapSize,
          1.0,
          dShadow.shadowBias,
          dShadow.shadowRadius,
          vDirectionalShadowCoord[ 0 ]
        );
      }
    #endif

    #ifdef ANIME_COMBAT_ARMPIT
      float castPullWeight = mix(0.26, 0.12, vArmMask);
    #else
      float castPullWeight = mix(0.26, 0.0, uFaceRatio);
    #endif
    float skinShadowPull = (uFormStrength > 0.0)
      ? ((1.0 - skinAO) * mix(0.28, 0.12, uFaceRatio) + (1.0 - castShadow) * castPullWeight)
      : 0.0;
    float effNdl = ndl - skinShadowPull;

    // Ascending edges keep smoothstep defined across GLSL drivers.
    float celShadow = 1.0 - smoothstep(-0.02 - uShadowSoftness, -0.02 + uShadowSoftness, effNdl);
    float skinSoft = uSkinSoft * uCatSkinWeight;
    float depth = celShadow * uShadowStrength * (1.0 - skinSoft * 0.32);
    vec3 lit = gl_FragColor.rgb * mix(vec3(1.0), uShadowTint, depth);
    // Warm reflected light follows the skin texture, including its dark details.
    lit += lit * uHighlightTint * (0.18 * celShadow * skinSoft);

    float fresnel = pow(1.0 - ndv, 2.75);
    float rimBand = smoothstep(0.38, 0.88, fresnel);
    float skinRimGate = (uFormStrength > 0.0)
      ? (mix(0.35, 1.0, skinAO) * smoothstep(-0.65, 0.35, -ndl + 0.35))
      : 1.0;
    lit += uRimColor * rimBand * uRimStrength * uPartRim * uCatRimWeight * skinRimGate * 0.26;

    vec3 halfVec = vDir + keyView;
    halfVec *= inversesqrt(max(dot(halfVec, halfVec), 1e-6));
    if (uFormStrength > 0.0) {
      float halfNdl = clamp(effNdl * 0.5 + 0.5, 0.0, 1.0);
      float facing = smoothstep(0.14, 0.88, halfNdl);
      float skyGrad = mix(0.95, 1.04, clamp(nView.y * 0.5 + 0.5, 0.0, 1.0));
      float bodyForm = mix(0.84, 1.08, facing) * mix(0.91, 1.03, smoothstep(0.08, 0.72, ndv)) * skyGrad;
      float faceForm = mix(0.94, 1.04, facing) * mix(0.97, 1.02, smoothstep(0.10, 0.75, ndv));
      float form = mix(bodyForm, faceForm, uFaceRatio);
      lit *= mix(1.0, form, uFormStrength * (1.0 - uSkinSoft * 0.22));

      // Warm chromatic cavity & contact AO (cleavage, collarbone, under-chin, garter edge).
      // Concave curvature is muted on face so nostrils & mouth corners never darken when turning.
      float cavity = clamp((1.0 - skinAO) + max(0.0, -skinCurv) * mix(0.26, 0.0, uFaceRatio), 0.0, 1.0);
      vec3 cavityTint = mix(vec3(0.95, 0.72, 0.68), vec3(0.99, 0.86, 0.83), uFaceRatio);
      #ifdef ANIME_COMBAT_ARMPIT
        float cavityWeight = mix(0.62, 0.44, vArmMask);
      #else
        float cavityWeight = mix(0.62, 0.34, uFaceRatio);
      #endif
      lit *= mix(vec3(1.0), cavityTint, cavity * cavityWeight);

      // Re-warm cast shadows on skin/face so PCF shadows stay translucent peach rather than cool grey.
      float shadowOcc = 1.0 - castShadow;
      vec3 castWarm = mix(vec3(1.15, 0.97, 0.92), vec3(1.18, 1.05, 1.01), uFaceRatio);
      lit *= mix(vec3(1.0), castWarm, shadowOcc * mix(0.62, 0.52, uFaceRatio));

      // WuWa 3-stop SSS terminator band (boosted on convex curves & shadow penumbra).
      float distanceToBand = (effNdl - 0.03) / 0.27;
      float penumbraSss = 4.0 * castShadow * (1.0 - castShadow) * mix(0.55, 0.36, uFaceRatio);
      float curvBoost = 1.0 + max(0.0, skinCurv) * 0.35;
      float sssBand = clamp(exp(-distanceToBand * distanceToBand) * curvBoost + penumbraSss, 0.0, 1.35);
      lit += lit * vec3(1.0, 0.50, 0.40) * sssBand * uSssStrength * (0.78 + 0.42 * uSkinSoft);

      // Subtle luminous lavender-rose sky-bounce in deepest turning shadow for warm-vs-cool depth.
      float deepShadow = smoothstep(-0.10, -0.60, effNdl) * (1.0 - ndv * 0.45);
      lit = mix(lit, lit * vec3(0.95, 0.93, 1.03), deepShadow * mix(0.14, 0.05, uFaceRatio));

      // Dual-lobe skin specular: broad velvet satin + curvature-gated hydrated micro-lustre.
      float ndh = max(dot(shadeNorm, halfVec), 0.0);
      float shadowVis = mix(0.28, 1.0, castShadow) * mix(0.38, 1.0, skinAO);
      float satin = pow(ndh, 11.0) * smoothstep(0.04, 0.66, ndl) * shadowVis;
      float microSpec = pow(ndh, 40.0) * smoothstep(0.18, 0.78, ndl) * shadowVis
        * (0.45 + 0.75 * max(0.0, skinCurv));
      lit += vec3(1.0, 0.94, 0.89) * satin * uSatinStrength;
      lit += vec3(1.0, 0.97, 0.95) * microSpec * uMicroSpecStrength * uSpecular * uPartSpec;

      // Distance-adaptive anti-aliased sub-pixel porcelain-velvet micro-tooth for close-up views.
      #ifdef USE_MAP
        vec2 uvDeriv = fwidth(vMapUv);
        float texelFootprint = max(uvDeriv.x, uvDeriv.y);
        float closeMask = 1.0 - smoothstep(0.0012, 0.0045, texelFootprint);
        if (closeMask > 0.001) {
          vec2 p = vMapUv * 290.0;
          float g1 = sin(p.x * 1.13 + sin(p.y * 0.97)) * cos(p.y * 1.07 - cos(p.x * 0.89));
          float g2 = sin((p.x + p.y) * 1.63) * cos((p.x - p.y) * 1.49);
          float velvetTooth = (g1 * 0.6 + g2 * 0.4) * closeMask * mix(0.013, 0.007, uFaceRatio);
          lit *= (1.0 + velvetTooth);
        }
      #endif
    }
    float sheen = pow(max(dot(nView, halfVec), 0.0), uCatSpecPower);
    float band = smoothstep(0.32, 0.68, sheen);
    lit += uHighlightTint * uSpecColor * band * uSpecular * uPartSpec * uCatSpecWeight * 0.26;

    // Preserve the authored iris star and FX hue by illuminating the texture itself.
    float glow = uGlow * uPartGlow * uCatGlowWeight;
    lit *= (vec3(1.0) + glow * uHighlightTint) * uPartBright;
    graded = max(vec3(0.0), (lit - 0.18) * uContrast + 0.18);
    float luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
    graded = max(vec3(0.0), mix(vec3(luma), graded, uSaturation * uPartSat * uCatSatScale));
  }

  // Leave HDR highlights intact for Three.js tone mapping.
  gl_FragColor.rgb = graded;
}
#include <tonemapping_fragment>
`;

export function enhancePmxMaterials(
  mesh: THREE.SkinnedMesh,
  shared: SharedMaterialUniforms,
  maxAnisotropy = 8
): void {
  const geom = (mesh as { geometry?: THREE.BufferGeometry }).geometry;
  if (geom?.attributes?.position && geom?.attributes?.normal && !geom.attributes.aSkinGeo) {
    bakeSkinGeometryAttributes(mesh, (mat, texHint) => {
      const cat = classifyMaterial(mat.name, texHint);
      return { cat, overlay: isOverlayMaterial(mat, cat) };
    });
  }
  const hasSkinGeo = Boolean(geom?.attributes?.aSkinGeo);
  if ((mesh as { isMesh?: boolean }).isMesh) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    let savedGroupCount = -1;
    mesh.onBeforeShadow = (_renderer, _obj, _cam, _shadowCam, _geometry, _depthMat, group) => {
      const g = group as unknown as { count: number; materialIndex?: number } | null;
      if (!g || !Array.isArray(mesh.material)) return;
      const m = mesh.material[g.materialIndex ?? 0];
      if (m && (m.userData.__castShadow === false || m.opacity < 0.95)) {
        savedGroupCount = g.count;
        g.count = 0;
      } else {
        savedGroupCount = -1;
      }
    };
    mesh.onAfterShadow = (_renderer, _obj, _cam, _shadowCam, _geometry, _depthMat, group) => {
      const g = group as unknown as { count: number; materialIndex?: number } | null;
      if (g && savedGroupCount >= 0) {
        g.count = savedGroupCount;
        savedGroupCount = -1;
      }
    };
  }

  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const aniso = Math.max(1, Math.min(maxAnisotropy, 8));

  for (const mat of mats) {
    if (!mat) continue;
    const anyMat = mat as THREE.MeshPhongMaterial & {
      map?: THREE.Texture | null;
      userData: Record<string, unknown>;
    };
    const mmdMeta = anyMat.userData?.MMD as { mapFileName?: string } | undefined;
    const texSrc =
      (anyMat.map?.image as { currentSrc?: string; src?: string } | undefined)?.currentSrc ||
      (anyMat.map?.image as { src?: string } | undefined)?.src ||
      anyMat.map?.name ||
      mmdMeta?.mapFileName ||
      '';
    const cat = classifyMaterial(mat.name, texSrc);
    const prof = CATEGORY_PROFILES[cat];
    const partU = shared.parts[prof.part];
    const style = CEL[cat];
    const name = (mat.name || '').trim();
    const overlay = isOverlayMaterial(mat, cat);
    const face = !overlay && cat === 'face';
    const skin = !overlay && cat === 'skin';
    const isSkinOrFace = skin || face;
    const isCombatBellySuit =
      !overlay &&
      cat === 'cloth' &&
      name === '上半身' &&
      /Up01_D/i.test(`${texSrc} ${mmdMeta?.mapFileName || ''}`);
    const isCombatArmpitSkin =
      skin &&
      name === '上半身肌肤' &&
      /Up01_D/i.test(`${texSrc} ${mmdMeta?.mapFileName || ''}`);
    const skipDirShadow = cat === 'face' || cat === 'eye';
    const navelFix = isCombatBellySuit ? 0.65 : 0.0;

    let ink = style.ink;
    if (cat === 'hair' && /前发|呆毛|bang/i.test(name)) ink = BANG_INK;
    if (cat === 'cloth' && /飘带|缎带|下带子/.test(name)) ink = RIBBON_INK;
    mat.userData.outlineParameters = !overlay && !name.includes('裙内') && ink
      ? { visible: true, ...ink, color: [...ink.color] }
      : { visible: false };
    // Overlays, FX holograms, eyes, facial details, and inner skirt linings never cast opaque shadows.
    mat.userData.__castShadow = !overlay && cat !== 'eye' && cat !== 'fx' && !name.includes('裙内');
    // Closed body/skin volumes render back-faces into the shadow map so front-face acne is impossible,
    // while thin open sheets (bangs, hair, skirts, ribbons) keep DoubleSide to cast crisp shadows.
    const isThinSheet = cat === 'hair' || /裙|袖|飘带|缎带|下带子|蝴蝶结|衣领/.test(name);
    mat.shadowSide = isThinSheet ? THREE.DoubleSide : THREE.BackSide;

    if (anyMat.map) {
      anyMat.map.anisotropy = aniso;
      anyMat.map.needsUpdate = true;
    }

    if (!overlay && 'shininess' in anyMat && typeof anyMat.shininess === 'number') {
      anyMat.shininess = prof.baseShininess;
    }
    if (!overlay && (cat === 'face' || cat === 'skin')) {
      if ('specular' in anyMat && anyMat.specular instanceof THREE.Color) {
        anyMat.specular.setRGB(0.04, 0.035, 0.035);
      }
    }

    if (!anyMat.userData.__animeEnhanced) {
      if (anyMat.emissive && typeof anyMat.emissive.clone === 'function' && typeof anyMat.emissive.multiplyScalar === 'function') {
        anyMat.userData.__origEmissive = anyMat.emissive.clone();
        anyMat.emissive.multiplyScalar(style.emission);
      }
      const classicProf = CLASSIC_PROFILES[cat];
      const matcapWeightUniform = { value: cat === 'skin' || cat === 'face' ? 0.0 : 1.0 };
      anyMat.userData.__matcapWeight = matcapWeightUniform;
      anyMat.userData.__animeEnhanced = true;
      anyMat.userData.__animeCat = cat;
      anyMat.userData.__animePart = prof.part;
      const prevCompile = mat.onBeforeCompile;
      const cacheKey = `anime-pmx-v7-${cat}-${overlay ? 'ov' : 'base'}-${hasSkinGeo ? 'geo' : 'nogeo'}-${navelFix > 0 ? 'navel' : 'std'}-${isCombatArmpitSkin ? 'armpit' : 'std'}`;
      mat.customProgramCacheKey = () => cacheKey;
      mat.onBeforeCompile = (shader, renderer) => {
        if (prevCompile) prevCompile.call(mat, shader, renderer);
        if (!shader.fragmentShader.includes('#include <tonemapping_fragment>')) return;
        if (!shader.fragmentShader.includes('vViewPosition')) return;

        let useSkinGeo = false;
        let useCombatArmpit = false;
        if (hasSkinGeo && typeof shader.vertexShader === 'string' && shader.vertexShader.includes('#include <begin_vertex>')) {
          const armVaryingDecl = isCombatArmpitSkin ? 'varying float vArmMask;\n' : '';
          const armVaryingInit = isCombatArmpitSkin
            ? 'vArmMask = smoothstep(0.75, 1.00, abs(position.x)) * (1.0 - smoothstep(2.20, 2.45, abs(position.x))) * smoothstep(13.95, 14.20, position.y) * (1.0 - smoothstep(16.20, 16.45, position.y)) * smoothstep(-1.15, -0.90, position.z);\n'
            : '';
          shader.vertexShader =
            'attribute vec2 aSkinGeo;\nvarying vec2 vSkinGeo;\n' +
            armVaryingDecl +
            shader.vertexShader.replace('#include <begin_vertex>', `vSkinGeo = aSkinGeo;\n${armVaryingInit}#include <begin_vertex>`);
          useSkinGeo = true;
          useCombatArmpit = isCombatArmpitSkin;
        }

        Object.assign(shader.uniforms, {
          uRenderStyle: shared.uRenderStyle,
          uRimStrength: shared.uRimStrength,
          uRimColor: shared.uRimColor,
          uSkinSoft: shared.uSkinSoft,
          uContrast: shared.uContrast,
          uSaturation: shared.uSaturation,
          uSpecular: shared.uSpecular,
          uGlow: shared.uGlow,
          uKeyDir: shared.uKeyDir,
          uSpecColor: shared.uSpecColor,
          uShadowTint: { value: new THREE.Color(...style.shadow) },
          uShadowStrength: { value: overlay ? 0 : style.strength },
          uShadowSoftness: { value: style.softness },
          uHighlightTint: { value: new THREE.Color(...style.highlight) },
          uCatSkinWeight: { value: overlay ? 0 : prof.skinWeight },
          uCatSatScale: { value: cat === 'face' && overlay ? 1 : style.saturation },
          uFormStrength: { value: skin ? 1.0 : face ? 0.44 : 0 },
          uSssStrength: { value: skin ? 0.30 : face ? 0.16 : 0 },
          uSatinStrength: { value: skin ? 0.15 : face ? 0.05 : 0 },
          uMicroSpecStrength: { value: skin ? 0.17 : face ? 0.06 : 0 },
          uSkinShading: { value: isSkinOrFace ? 1.0 : 0.0 },
          uFaceRatio: { value: face ? 1.0 : 0.0 },
          uMatcapWeight: matcapWeightUniform,
          uNavelFix: { value: navelFix },
          uCatRimWeight: { value: overlay ? 0 : prof.rimWeight },
          uCatSpecWeight: { value: overlay ? 0 : prof.specWeight },
          uCatSpecPower: { value: prof.specPower },
          uCatGlowWeight: { value: overlay ? 0 : prof.glowWeight },
          uClassicSkinWeight: { value: classicProf.skinWeight },
          uClassicRimWeight: { value: classicProf.rimWeight },
          uClassicSpecWeight: { value: classicProf.specWeight },
          uClassicSpecPower: { value: classicProf.specPower },
          uClassicGlowWeight: { value: classicProf.glowWeight },
          uPartBright: partU.uPartBright,
          uPartSat: partU.uPartSat,
          uPartRim: partU.uPartRim,
          uPartSpec: partU.uPartSpec,
          uPartGlow: partU.uPartGlow
        });

        let frag = shader.fragmentShader;
        if (skipDirShadow && frag.includes('#include <lights_fragment_begin>')) {
          const baseLightsChunk = THREE.ShaderChunk.lights_fragment_begin;
          if (baseLightsChunk.includes(DIR_LIGHT_SHADOW_COND_SRC)) {
            const replacement = face ? DIR_LIGHT_SHADOW_FACE_GATE : DIR_LIGHT_SHADOW_DETAIL_GATE;
            frag = frag.replace(
              '#include <lights_fragment_begin>',
              baseLightsChunk.replace(DIR_LIGHT_SHADOW_COND_SRC, replacement)
            );
          }
        } else if (useCombatArmpit && frag.includes('#include <lights_fragment_begin>')) {
          const baseLightsChunk = THREE.ShaderChunk.lights_fragment_begin;
          if (baseLightsChunk.includes(DIR_LIGHT_SHADOW_LINE_SRC)) {
            frag = frag.replace(
              '#include <lights_fragment_begin>',
              baseLightsChunk.replace(DIR_LIGHT_SHADOW_LINE_SRC, DIR_LIGHT_SHADOW_ARMPIT_PATCH)
            );
          }
        }
        if (frag.includes(DIRECT_SKIN_GRADIENT_SRC)) {
          frag = frag.replace(DIRECT_SKIN_GRADIENT_SRC, DIRECT_SKIN_GRADIENT_PATCH);
        }
        if (frag.includes('outgoingLight += matcapColor.rgb;')) {
          frag = frag.replace('outgoingLight += matcapColor.rgb;', 'outgoingLight += matcapColor.rgb * uMatcapWeight;');
        }
        if (navelFix > 0 && frag.includes('#include <map_fragment>')) {
          frag = frag.replace('#include <map_fragment>', FRAG_NAVEL_FIX);
        }
        frag = frag.replace('#include <tonemapping_fragment>', FRAG_INJECT);

        shader.fragmentShader =
          (useSkinGeo ? '#define ANIME_HAS_SKIN_GEO\nvarying vec2 vSkinGeo;\n' : '') +
          (skin ? '#define ANIME_SKIN_CAST_SHADOW\n' : '') +
          (useCombatArmpit ? '#define ANIME_COMBAT_ARMPIT\nvarying float vArmMask;\n' : '') +
          FRAG_UNIFORM_DECL +
          frag;
      };
      mat.needsUpdate = true;
    }
  }
}

export function applyRenderStyleToMesh(
  mesh: THREE.SkinnedMesh | null | undefined,
  style?: RenderStyleId,
  forceRecompile = false
): void {
  if (!mesh) return;
  const resolved = resolveRenderStyle(style);
  const wantShadow = resolved === 'enhanced';
  if ((mesh as { isMesh?: boolean }).isMesh) {
    mesh.castShadow = wantShadow;
    mesh.receiveShadow = wantShadow;
  }
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const mat of mats) {
    if (!mat) continue;
    const anyMat = mat as THREE.MeshPhongMaterial & { userData: Record<string, unknown> };
    const cat = anyMat.userData.__animeCat as MaterialCategory | undefined;
    const origEmissive = anyMat.userData.__origEmissive as THREE.Color | undefined;
    if (cat && origEmissive && anyMat.emissive && typeof anyMat.emissive.copy === 'function') {
      anyMat.emissive.copy(origEmissive);
      if (resolved !== 'classic') {
        anyMat.emissive.multiplyScalar(CEL[cat].emission);
      }
    }
    const matcapUniform = anyMat.userData.__matcapWeight as { value: number } | undefined;
    if (cat && matcapUniform) {
      matcapUniform.value = resolved === 'enhanced' && (cat === 'skin' || cat === 'face') ? 0.0 : 1.0;
    }
    if (forceRecompile) {
      mat.needsUpdate = true;
    }
  }
}

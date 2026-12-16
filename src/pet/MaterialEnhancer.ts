import * as THREE from 'three';
import type { LightingConfig, MaterialPartId } from '../types';

export type MaterialCategory = 'face' | 'eye' | 'skin' | 'hair' | 'fx' | 'metal' | 'cloth';

export interface PartUniformGroup {
  uPartBright: { value: number };
  uPartSat: { value: number };
  uPartRim: { value: number };
  uPartSpec: { value: number };
  uPartGlow: { value: number };
}

export interface SharedMaterialUniforms {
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
  face: { part: 'face', skinWeight: 1.0, rimWeight: 0.22, specWeight: 0.0, specPower: 32, glowWeight: 0.05, baseShininess: 2 },
  eye: { part: 'eye', skinWeight: 0.0, rimWeight: 0.0, specWeight: 0.35, specPower: 64, glowWeight: 0.45, baseShininess: 24 },
  skin: { part: 'skin', skinWeight: 0.75, rimWeight: 0.42, specWeight: 0.06, specPower: 28, glowWeight: 0.0, baseShininess: 4 },
  hair: { part: 'hair', skinWeight: 0.0, rimWeight: 0.95, specWeight: 0.65, specPower: 28, glowWeight: 0.06, baseShininess: 22 },
  fx: { part: 'accent', skinWeight: 0.0, rimWeight: 0.0, specWeight: 0.0, specPower: 48, glowWeight: 0.9, baseShininess: 32 },
  metal: { part: 'accent', skinWeight: 0.0, rimWeight: 1.15, specWeight: 1.15, specPower: 58, glowWeight: 0.12, baseShininess: 42 },
  cloth: { part: 'cloth', skinWeight: 0.0, rimWeight: 0.72, specWeight: 0.25, specPower: 26, glowWeight: 0.0, baseShininess: 12 }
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
    saturation: 0.85, emission: 0.08, shadow: [0.98, 0.83, 0.80], strength: 0.30, softness: 0.36, highlight: [1, 0.9, 0.84],
    ink: { thickness: 0.00042, color: [0.66, 0.38, 0.40], alpha: 0.56 }
  },
  skin: {
    saturation: 0.86, emission: 0.08, shadow: [0.94, 0.72, 0.69], strength: 0.44, softness: 0.24, highlight: [1, 0.86, 0.79],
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
uniform float uCatRimWeight;
uniform float uCatSpecWeight;
uniform float uCatSpecPower;
uniform float uCatGlowWeight;
uniform float uPartBright;
uniform float uPartSat;
uniform float uPartRim;
uniform float uPartSpec;
uniform float uPartGlow;
`;

const FRAG_INJECT = /* glsl */ `
{
  vec3 nView = normalize(normal);
  vec3 vDir = normalize(vViewPosition);
  float ndv = clamp(dot(nView, vDir), 0.0, 1.0);

  vec3 keyView = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
  float ndl = dot(nView, keyView);
  // Ascending edges keep smoothstep defined across GLSL drivers.
  float celShadow = 1.0 - smoothstep(-0.02 - uShadowSoftness, -0.02 + uShadowSoftness, ndl);
  float skinSoft = uSkinSoft * uCatSkinWeight;
  float depth = celShadow * uShadowStrength * (1.0 - skinSoft * 0.35);
  vec3 lit = gl_FragColor.rgb * mix(vec3(1.0), uShadowTint, depth);
  // Warm reflected light follows the skin texture, including its dark details.
  lit += lit * uHighlightTint * (0.20 * celShadow * skinSoft);

  float fresnel = pow(1.0 - ndv, 2.75);
  float rimBand = smoothstep(0.38, 0.88, fresnel);
  lit += uRimColor * rimBand * uRimStrength * uPartRim * uCatRimWeight * 0.26;

  vec3 halfVec = vDir + keyView;
  halfVec *= inversesqrt(max(dot(halfVec, halfVec), 1e-6));
  if (uFormStrength > 0.0) {
    float halfNdl = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
    float facing = smoothstep(0.16, 0.90, halfNdl);
    float form = mix(0.84, 1.07, facing) * mix(0.92, 1.02, smoothstep(0.08, 0.72, ndv));
    if (uFormStrength < 1.0) form = mix(0.94, 1.03, facing);
    lit *= mix(1.0, form, uFormStrength * (1.0 - uSkinSoft * 0.25));

    // Squaring by multiplication keeps the negative half of the Gaussian defined in GLSL.
    float distanceToBand = (ndl - 0.04) / 0.30;
    float sssBand = exp(-distanceToBand * distanceToBand);
    lit += lit * vec3(1.0, 0.54, 0.46) * sssBand * uSssStrength * (0.75 + 0.45 * uSkinSoft);
    float satin = pow(max(dot(nView, halfVec), 0.0), 12.0) * smoothstep(0.05, 0.65, ndl);
    lit += vec3(1.0, 0.94, 0.89) * satin * uSatinStrength;
  }
  float sheen = pow(max(dot(nView, halfVec), 0.0), uCatSpecPower);
  float band = smoothstep(0.32, 0.68, sheen);
  lit += uHighlightTint * uSpecColor * band * uSpecular * uPartSpec * uCatSpecWeight * 0.26;

  // Preserve the authored iris star and FX hue by illuminating the texture itself.
  float glow = uGlow * uPartGlow * uCatGlowWeight;
  lit *= (vec3(1.0) + glow * uHighlightTint) * uPartBright;
  vec3 graded = max(vec3(0.0), (lit - 0.18) * uContrast + 0.18);
  float luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
  graded = max(vec3(0.0), mix(vec3(luma), graded, uSaturation * uPartSat * uCatSatScale));

  // Leave HDR highlights intact for Three.js NeutralToneMapping.
  gl_FragColor.rgb = graded;
}
#include <tonemapping_fragment>
`;

export function enhancePmxMaterials(
  mesh: THREE.SkinnedMesh,
  shared: SharedMaterialUniforms,
  maxAnisotropy = 8
): void {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const aniso = Math.max(1, Math.min(maxAnisotropy, 8));

  for (const mat of mats) {
    if (!mat) continue;
    const anyMat = mat as THREE.MeshPhongMaterial & {
      map?: THREE.Texture | null;
      userData: Record<string, unknown>;
    };
    const texSrc =
      (anyMat.map?.image as { currentSrc?: string; src?: string } | undefined)?.currentSrc ||
      (anyMat.map?.image as { src?: string } | undefined)?.src ||
      anyMat.map?.name ||
      '';
    const cat = classifyMaterial(mat.name, texSrc);
    const prof = CATEGORY_PROFILES[cat];
    const partU = shared.parts[prof.part];
    const style = CEL[cat];
    const name = mat.name.trim();
    const overlay = mat.opacity < 0.95 || /\+|^(bai|emo|cheek)/i.test(name)
      || (cat === 'face' && !/^(face|顔)$/i.test(name));
    const face = !overlay && cat === 'face';
    const skin = !overlay && cat === 'skin';
    let ink = style.ink;
    if (cat === 'hair' && /前发|呆毛|bang/i.test(name)) ink = BANG_INK;
    if (cat === 'cloth' && /飘带|缎带|下带子/.test(name)) ink = RIBBON_INK;
    mat.userData.outlineParameters = !overlay && !name.includes('裙内') && ink
      ? { visible: true, ...ink, color: [...ink.color] }
      : { visible: false };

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
      anyMat.emissive?.multiplyScalar(style.emission);
      anyMat.userData.__animeEnhanced = true;
      anyMat.userData.__animeCat = cat;
      anyMat.userData.__animePart = prof.part;
      const prevCompile = mat.onBeforeCompile;
      mat.customProgramCacheKey = () => `anime-pmx-v3-${cat}`;
      mat.onBeforeCompile = (shader, renderer) => {
        if (prevCompile) prevCompile.call(mat, shader, renderer);
        if (!shader.fragmentShader.includes('#include <tonemapping_fragment>')) return;
        if (!shader.fragmentShader.includes('vViewPosition')) return;

        Object.assign(shader.uniforms, {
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
          uFormStrength: { value: skin ? 1 : face ? 0.36 : 0 },
          uSssStrength: { value: skin ? 0.22 : face ? 0.11 : 0 },
          uSatinStrength: { value: skin ? 0.14 : face ? 0.03 : 0 },
          uCatRimWeight: { value: overlay ? 0 : prof.rimWeight },
          uCatSpecWeight: { value: overlay ? 0 : prof.specWeight },
          uCatSpecPower: { value: prof.specPower },
          uCatGlowWeight: { value: overlay ? 0 : prof.glowWeight },
          uPartBright: partU.uPartBright,
          uPartSat: partU.uPartSat,
          uPartRim: partU.uPartRim,
          uPartSpec: partU.uPartSpec,
          uPartGlow: partU.uPartGlow
        });

        shader.fragmentShader =
          FRAG_UNIFORM_DECL +
          shader.fragmentShader.replace('#include <tonemapping_fragment>', FRAG_INJECT);
      };
      mat.needsUpdate = true;
    }
  }
}

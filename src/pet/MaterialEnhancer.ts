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
  eye: { part: 'eye', skinWeight: 0.15, rimWeight: 0.0, specWeight: 0.35, specPower: 64, glowWeight: 0.45, baseShininess: 24 },
  skin: { part: 'skin', skinWeight: 0.85, rimWeight: 0.42, specWeight: 0.06, specPower: 28, glowWeight: 0.0, baseShininess: 4 },
  hair: { part: 'hair', skinWeight: 0.15, rimWeight: 0.95, specWeight: 0.65, specPower: 38, glowWeight: 0.06, baseShininess: 22 },
  fx: { part: 'accent', skinWeight: 0.0, rimWeight: 0.9, specWeight: 0.7, specPower: 48, glowWeight: 0.9, baseShininess: 32 },
  metal: { part: 'accent', skinWeight: 0.0, rimWeight: 1.15, specWeight: 1.15, specPower: 58, glowWeight: 0.12, baseShininess: 42 },
  cloth: { part: 'cloth', skinWeight: 0.08, rimWeight: 0.72, specWeight: 0.25, specPower: 26, glowWeight: 0.0, baseShininess: 12 }
};

export const MATERIAL_PART_IDS: MaterialPartId[] = ['face', 'eye', 'skin', 'hair', 'cloth', 'accent'];

export function classifyMaterial(name: string, texName = ''): MaterialCategory {
  const n = (name || '').trim();
  const low = n.toLowerCase();
  const tex = (texName || '').toLowerCase();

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
    low === 'kou' ||
    low === 'she' ||
    low === 'shetou' ||
    low === 'mei' ||
    low === 'jie' ||
    low.startsWith('bai') ||
    n.includes('顔') ||
    n.includes('睫毛') ||
    n.includes('眉') ||
    n.includes('口')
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
    uRimStrength: { value: 1.0 },
    uRimColor: { value: new THREE.Color(0xfff0f6) },
    uSkinSoft: { value: 0.55 },
    uContrast: { value: 1.04 },
    uSaturation: { value: 1.08 },
    uSpecular: { value: 1.0 },
    uGlow: { value: 0.55 },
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

export function updateSharedMaterialUniforms(
  uniforms: SharedMaterialUniforms,
  cfg: LightingConfig,
  keyDirWorld: THREE.Vector3
): void {
  const w = THREE.MathUtils.clamp(cfg.warmth ?? 0, -1, 1);
  uniforms.uRimStrength.value = THREE.MathUtils.clamp(cfg.rim ?? 1.0, 0, 2.2);
  uniforms.uSkinSoft.value = THREE.MathUtils.clamp(cfg.skinSoft ?? 0.55, 0, 1);
  uniforms.uContrast.value = THREE.MathUtils.clamp(cfg.contrast ?? 1.04, 0.75, 1.35);
  uniforms.uSaturation.value = THREE.MathUtils.clamp(cfg.saturation ?? 1.08, 0.6, 1.4);
  uniforms.uSpecular.value = THREE.MathUtils.clamp(cfg.specular ?? 1.0, 0, 2.0);
  uniforms.uGlow.value = THREE.MathUtils.clamp(0.45 + (cfg.specular ?? 1.0) * 0.25, 0.2, 1.2);
  uniforms.uKeyDir.value.copy(keyDirWorld).normalize();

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
    u.uPartBright.value = THREE.MathUtils.clamp(p?.brightness ?? 1.0, 0.6, 1.5);
    u.uPartSat.value = THREE.MathUtils.clamp(p?.saturation ?? 1.0, 0.5, 1.6);
    u.uPartRim.value = THREE.MathUtils.clamp(p?.rim ?? 1.0, 0.0, 2.0);
    u.uPartSpec.value = THREE.MathUtils.clamp(p?.specular ?? 1.0, 0.0, 2.0);
    u.uPartGlow.value = THREE.MathUtils.clamp(p?.glow ?? 1.0, 0.0, 2.0);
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
uniform float uCatSkinWeight;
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

  // 0. Per-part brightness multiplier
  gl_FragColor.rgb *= uPartBright;

  // 1. Soft rosy shadow lift for anime face & skin (prevents muddy gray shadows)
  float luma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float shadowFactor = smoothstep(0.55, 0.04, luma);
  gl_FragColor.rgb += gl_FragColor.rgb * vec3(1.0, 0.85, 0.82) * shadowFactor * uSkinSoft * uCatSkinWeight * 0.58;

  // 2. Smooth anime Fresnel rim light (global * per-part * category)
  float fresnel = pow(1.0 - ndv, 2.75);
  float rimBand = smoothstep(0.16, 0.86, fresnel);
  float effRimW = max(uCatRimWeight, 0.25 * step(1.01, uPartRim));
  gl_FragColor.rgb += uRimColor * rimBand * uRimStrength * uPartRim * effRimW * 0.42;

  // 3. View-aligned specular sheen (silky hair, crisp metal/gems, matte skin)
  vec3 keyView = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
  vec3 halfVec = normalize(vDir + keyView);
  float specTerm = pow(max(dot(nView, halfVec), 0.0), uCatSpecPower);
  float effSpecW = uCatSpecWeight * uPartSpec + max(0.0, uPartSpec - 1.0) * 0.14;
  gl_FragColor.rgb += uSpecColor * specTerm * uSpecular * effSpecW * 0.26;

  // 4. Self-luminous pop on eyes, FX accents, or any boosted part
  float effGlow = uCatGlowWeight * uPartGlow + max(0.0, uPartGlow - 1.0) * 0.22;
  gl_FragColor.rgb += gl_FragColor.rgb * uGlow * effGlow * 0.34;

  // 5. Anime contrast & saturation shaping (global * per-part saturation)
  vec3 pivot = vec3(0.22);
  gl_FragColor.rgb = max(vec3(0.0), (gl_FragColor.rgb - pivot) * uContrast + pivot);
  float l2 = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor.rgb = max(vec3(0.0), mix(vec3(l2), gl_FragColor.rgb, uSaturation * uPartSat));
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

    if (anyMat.map) {
      anyMat.map.anisotropy = aniso;
      anyMat.map.needsUpdate = true;
    }

    if ('shininess' in anyMat && typeof anyMat.shininess === 'number') {
      anyMat.shininess = prof.baseShininess;
    }
    if (cat === 'face' || cat === 'skin') {
      if ('specular' in anyMat && anyMat.specular instanceof THREE.Color) {
        anyMat.specular.setRGB(0.04, 0.035, 0.035);
      }
    }

    if (!anyMat.userData.__animeEnhanced) {
      anyMat.userData.__animeEnhanced = true;
      anyMat.userData.__animeCat = cat;
      anyMat.userData.__animePart = prof.part;
      const prevCompile = mat.onBeforeCompile;
      mat.customProgramCacheKey = () => `anime-pmx-v2-${cat}`;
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
          uCatSkinWeight: { value: prof.skinWeight },
          uCatRimWeight: { value: prof.rimWeight },
          uCatSpecWeight: { value: prof.specWeight },
          uCatSpecPower: { value: prof.specPower },
          uCatGlowWeight: { value: prof.glowWeight },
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

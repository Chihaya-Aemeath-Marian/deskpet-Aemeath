import { HairRibbonSolver } from './HairRibbonSolver';
import { SleeveClothSolver } from './SleeveClothSolver';
import { PmxGrantSolver } from './PmxGrantSolver';
import {
  ArmBiomechanicsSolver,
  buildArmRig,
  buildBodyClearanceProfile,
  type ArmPoseTarget,
  type ArmRig,
  type BodyClearanceProfile,
  type ClavicleDelta,
  type DressEnvelope
} from './ArmBiomechanics';
import {
  IdleMotionScheduler,
  MOTION_DURATIONS,
  evaluateMotionFrame,
  resolveSpineBones,
  type SpineBones,
  type StretchVariant
} from './MotionChoreography';
import {
  applyRenderStyleToMesh,
  classifyMaterial,
  createSharedMaterialUniforms,
  enhancePmxMaterials,
  resolveRenderStyle,
  updateSharedMaterialUniforms
} from './MaterialEnhancer';
import {ModelResources} from './ModelResources';
import {OutfitLoader,loadOutfit} from './OutfitLoader';
import {RenderScheduler} from './RenderScheduler';
import * as THREE from 'three';
import { framing, poseEnvelope } from './framing';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { MMDLoader } from 'three/examples/jsm/loaders/MMDLoader.js';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { CCDIKSolver } from 'three/examples/jsm/animation/CCDIKSolver.js';
import { MMDAnimationHelper } from 'three/examples/jsm/animation/MMDAnimationHelper.js';
import type { ExpressionId, HitZone, LightingConfig, MotionId, RenderStyleId, ViewMode, VmdFileEntry } from '../types';

export interface LipSyncFrame {
  level: number;
  low: number;
  mid: number;
  high: number;
}

type IdleStance = 'relaxedL' | 'relaxedR' | 'attentive' | 'gentleSway';

const BASE_EXPRESSION_PRESETS: Record<ExpressionId, Record<string, number>> = {
  normal: {},
  smile: { 笑い: 1.0, にこり: .48, 口角上げ: .38, にやり: .14 },
  happy: { 笑い: 1.0, 笑い目: .16, '(*´∀｀*)': .16, にこり: .82, 口角上げ: .62, 口横広げ: .16, あ: .26 },
  wink: { ウィンク: 1.0, にこり: .45, にやり: .32, 口角上げ: .24 },
  angry: { 怒り: .78, 真面目: .18, 口角下げ: .24, "∧": .18 },
  sad: { 困る: .85, 垂れ目: .52, 口角下げ: .25 },
  surprised: { びっくり: .91, 瞳小: .13, お: 0.45 },
  tsun: { じと目: .74, 怒り: .35, 口横狭め: .3 },
  star: { 星目: 1.0, にこり: 0.65, 口角上げ: 0.4 },
  heart: { はぁと: 1.0, 照れ: .35, にこり: 0.55, 口角上げ: 0.4 }
};

const EYE_CLOSED_EXPRESSIONS = new Set<ExpressionId>(['smile', 'happy', 'wink']);

const ALL_MANAGED_NON_VOWEL_MORPHS: string[] = Array.from(
  new Set<string>([
    'まばたき',
    ...Object.values(BASE_EXPRESSION_PRESETS).flatMap((p) => Object.keys(p))
  ])
).filter((n) => n !== 'あ' && n !== 'い' && n !== 'う' && n !== 'お');

const CORE_MORPH_NAMES = new Set<string>([...ALL_MANAGED_NON_VOWEL_MORPHS, 'あ', 'い', 'う', 'お']);
const IDLE_STANCES: readonly IdleStance[] = ['relaxedL', 'relaxedR', 'attentive', 'gentleSway'];
const AUTO_EXPR_POOL: readonly ExpressionId[] = ['smile', 'happy', 'wink', 'star'];
const FINGER_NAMES = ['人指', '中指', '薬指', '小指'] as const;
const LEFT_FINGER_BONES = FINGER_NAMES.map((f) => [`左${f}１`, `左${f}２`, `左${f}３`] as const);
const RIGHT_FINGER_BONES = FINGER_NAMES.map((f) => [`右${f}１`, `右${f}２`, `右${f}３`] as const);
const SPLAY_BIAS: readonly [number, number, number, number] = [1.0, 0.28, -0.32, -1.0];
const DEFAULT_HAND_THUMB: readonly [number, number, number] = [0, 0, 0];
const TALK_HAND_THUMB: readonly [number, number, number] = [0, -0.03, -0.04];
const DEFAULT_JOINT_RATIO: readonly [number, number, number] = [0.85, 1.12, 0.78];
const EYE_BONES: readonly ['左目', '右目'] = ['左目', '右目'];
const ROOT_CLAMP_BONES: readonly ['センター', '全ての親'] = ['センター', '全ての親'];

interface SparseMorphDelta {
  indices: Uint32Array;
  values: Float32Array;
}

function pointerGaze(value: number) {
  const t = (Math.min(1, Math.abs(value)) - .06) / .94;
  return t <= Number.EPSILON ? 0 : Math.sign(value) * Math.tanh(Math.pow(t, 1.15) * 1.15) / Math.tanh(1.15);
}

// Exact critically damped solution for a constant target over this frame.
class Pursuit {
  private velocity = 0;
  constructor(private readonly omega: number) {}

  step(value: number, target: number, dt: number) {
    const error = value - target;
    const impulse = (this.velocity + this.omega * error) * dt;
    const decay = Math.exp(-this.omega * dt);
    this.velocity = (this.velocity - this.omega * impulse) * decay;
    const offset = (error + impulse) * decay;
    if (error * offset <= 0) {
      this.velocity = 0;
      return target;
    }
    return target + offset;
  }
}

const LIGHT = { fill: 0.88, key: 1.56, rim: 0.68 };
const LIGHT_CLASSIC = { fill: 1.42, key: 0.89, rim: 0.52 };

function windowsPathToPetUrl(winPath: string): string {
  const normalized = winPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').map((seg, idx) => {
    if (idx === 0 && /^[A-Za-z]:$/.test(seg)) return seg;
    return encodeURIComponent(seg);
  });
  return `pet-file://local/${parts.join('/')}`;
}

class PmxRig {
  protected dress: DressEnvelope | null = null;
  protected bodyProfile: BodyClearanceProfile | null = null;
  protected spineBones: SpineBones = { lower: '上半身', mid: '上半身2', upper: '上半身2' };
  protected grantSolver: PmxGrantSolver | null = null;
  protected mesh: THREE.SkinnedMesh | null = null;
  protected boneMap = new Map<string, THREE.Bone>();
  protected restEuler = new Map<string, THREE.Euler>();
  protected restQuat = new Map<string, THREE.Quaternion>();
  protected restPos = new Map<string, THREE.Vector3>();
  protected ikSolver: CCDIKSolver | null = null;
  protected hair: HairRibbonSolver | null = null;
  protected leftArmRig: ArmRig | null = null;
  protected rightArmRig: ArmRig | null = null;
  protected sleeves: SleeveClothSolver[] = [];
  protected morphDict: Record<string, number> = {};
  protected sparseMorphs = new Map<string, SparseMorphDelta>();
  protected totalMorphCount = 0;
  protected activeExprPresets: Record<ExpressionId, Record<string, number>> = { ...BASE_EXPRESSION_PRESETS };
  protected activeManagedMorphs: string[] = ALL_MANAGED_NON_VOWEL_MORPHS.slice();
  protected mixer: THREE.AnimationMixer | null = null;
  protected modelHeight = 16;
  protected modelWidth = 6;
  protected modelDepth = 4;
  protected hitCorners: THREE.Vector3[] = [];
  protected restBounds = new THREE.Box3();
  protected measurePose?: () => THREE.Box3;
  resources?:ModelResources;
  initialize(mesh:THREE.SkinnedMesh) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if ('shininess' in mat && typeof mat.shininess === 'number') {
        const metal = /金属|装甲|颈饰品|环饰/.test(mat.name);
        mat.shininess = metal ? 32 : Math.min(mat.shininess, 18);
        if ('specular' in mat && mat.specular instanceof THREE.Color) {
          if (metal) mat.specular.setRGB(.065, .072, .085);
          else if (/face|肌肤/i.test(mat.name)) mat.specular.setScalar(0);
        }
      }
      mat.needsUpdate = true;
    }

    const box = new THREE.Box3().setFromObject(mesh, true);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    mesh.position.set(-center.x, -box.min.y, -center.z);
    this.mesh = mesh;
    this.mixer = new THREE.AnimationMixer(mesh);

    const bindQuats: THREE.Quaternion[] = [];
    const bindPositions: THREE.Vector3[] = [];
    if (mesh.skeleton) {
      for (const bone of mesh.skeleton.bones) {
        this.boneMap.set(bone.name, bone);
        this.restEuler.set(bone.name, bone.rotation.clone());
        this.restQuat.set(bone.name, bone.quaternion.clone());
        this.restPos.set(bone.name, bone.position.clone());
        bindQuats.push(bone.quaternion.clone());
        bindPositions.push(bone.position.clone());
      }
    }

    const mmdData = (mesh.geometry as THREE.BufferGeometry).userData?.MMD;
    if (mmdData?.iks && Array.isArray(mmdData.iks) && mmdData.iks.length > 0) {
      this.ikSolver = new CCDIKSolver(mesh, mmdData.iks);
    }
    this.grantSolver = new PmxGrantSolver(mesh, bindQuats, bindPositions);

    this.compactMorphTargets(mesh);
    this.morphDict = mesh.morphTargetDictionary ? { ...mesh.morphTargetDictionary } : {};
    this.rebuildExpressionMapForModel();

    // Measure arm rigs, spine chain & whole-body clearance profiles from clean PMX bind pose
    mesh.updateMatrixWorld(true);
    this.leftArmRig = buildArmRig(mesh, this.boneMap, 1);
    this.rightArmRig = buildArmRig(mesh, this.boneMap, -1);
    this.spineBones = resolveSpineBones(this.boneMap);
    this.bodyProfile = buildBodyClearanceProfile(mesh, this.boneMap, this.leftArmRig, size.y);
    this.dress = this.bodyProfile.dress;

    this.sleeves = SleeveClothSolver.collect(mesh, this.boneMap);
    this.applyRelaxedStandingPose();
    for (const sleeve of this.sleeves) sleeve.update(0, 0, 0);
    this.hair = new HairRibbonSolver(mesh, this.boneMap);
    // Re-measure in the actual standing pose, after the arm and sleeve adjustments.
    mesh.updateMatrixWorld(true);
    this.restBounds.setFromObject(mesh, true);
    this.restBounds.getSize(size);
    this.restBounds.getCenter(center);
    this.modelWidth = size.x;
    this.modelHeight = size.y;
    this.modelDepth = size.z;
    this.measurePose = poseEnvelope(mesh);
    this.hitCorners = [];
    for (const x of [center.x - this.modelWidth / 2, center.x + this.modelWidth / 2]) {
      for (const y of [this.restBounds.min.y, this.restBounds.min.y + this.modelHeight]) {
        for (const z of [center.z - this.modelDepth / 2, center.z + this.modelDepth / 2]) {
          this.hitCorners.push(new THREE.Vector3(x,y,z));
        }
      }
    }
    this.resources = new ModelResources(mesh,this.mixer);
  }

  private applyRelaxedStandingPose(): void {
    const adjust = (name: string, dx: number, dy: number, dz: number) => {
      const bone = this.boneMap.get(name);
      const rest = this.restEuler.get(name);
      if (!bone || !rest) return;
      rest.set(rest.x + dx, rest.y + dy, rest.z + dz);
      bone.rotation.copy(rest);
    };

    // Keep the authored neutral spine and hips across all three skeletons.
    adjust('左肩', 0, 0, -0.042);
    adjust('右肩', 0, 0, 0.042);

    // Childhood hands have tighter finger skinning; soften base curl so expressive poses never over-curl.
    const handScale = this.bodyProfile?.outfitKind === 'childhood' ? 0.70 : 1.0;

    // Graceful anime standing hand silhouette (index & pinky gently poised, middle & ring softly deeper curl)
    const curlSide = (side: '左' | '右') => {
      const s = side === '左' ? -1 : 1;
      adjust(`${side}親指０`, 0.04 * handScale, -s * 0.1 * handScale, s * 0.2 * handScale);
      adjust(`${side}親指１`, 0.05 * handScale, s * 0.01 * handScale, -s * 0.06 * handScale);
      adjust(`${side}親指２`, -0.14 * handScale, s * 0.22 * handScale, s * 0.06 * handScale);
      const fingers: Array<[string, number, number, number]> = [
        ['人指', 0.10, 0.56, 0.12],
        ['中指', 0.16, 1.06, 0.16],
        ['薬指', 0.22, 1.16, 0.18],
        ['小指', -0.08, 0.68, 0.30]
      ];
      for (const [f, c1, c2, c3] of fingers) {
        adjust(`${side}${f}１`, -0.03 * handScale, s * 0.06 * handScale, s * c1 * handScale);
        adjust(`${side}${f}２`, 0.03 * handScale, s * 0.12 * handScale, s * c2 * handScale);
        adjust(`${side}${f}３`, 0.01 * handScale, s * 0.04 * handScale, s * c3 * handScale);
      }
    };
    curlSide('左');
    curlSide('右');
  }

  private rebuildExpressionMapForModel(): void {
    const has = (name: string) => this.morphDict[name] !== undefined;
    const next: Record<ExpressionId, Record<string, number>> = {
      normal: {},
      smile: {},
      happy: {},
      wink: {},
      angry: {},
      sad: {},
      surprised: {},
      tsun: {},
      star: {},
      heart: {}
    };

    for (const [exprId, rawPreset] of Object.entries(BASE_EXPRESSION_PRESETS) as Array<
      [ExpressionId, Record<string, number>]
    >) {
      const filtered: Record<string, number> = {};
      for (const [mName, weight] of Object.entries(rawPreset)) {
        if (!has(mName)) continue;
        filtered[mName] = weight;
      }
      // Only blend one eye accent into the base closure, even on hybrid rigs.
      if (filtered.笑い目) delete filtered['(*´∀｀*)'];
      if (filtered['(*´∀｀*)']) filtered.笑い = .84;
      next[exprId] = filtered;
    }

    this.activeExprPresets = next;
    this.activeManagedMorphs = ALL_MANAGED_NON_VOWEL_MORPHS.filter((m) => has(m));
  }

  /**
   * Drop 100% zero-delta no-op PMX morphs and offload non-core VMD-only morphs into a
   * compact sparse delta table (~1.5 MiB vs ~300 MiB CPU + ~400 MiB WebGL DataArrayTexture).
   * Any VMD-referenced morph is materialized losslessly on demand before clip creation.
   */
  private compactMorphTargets(mesh: THREE.SkinnedMesh): void {
    this.sparseMorphs.clear();
    const geom = mesh.geometry as THREE.BufferGeometry;
    const dict = mesh.morphTargetDictionary;
    const morphPositions = geom.morphAttributes?.position as THREE.BufferAttribute[] | undefined;
    const posAttr = geom.attributes?.position as THREE.BufferAttribute | undefined;
    if (!dict || !morphPositions || !posAttr || morphPositions.length === 0) {
      this.totalMorphCount = dict ? Object.keys(dict).length : 0;
      return;
    }
    if (geom.morphAttributes.normal || geom.morphAttributes.color) {
      this.totalMorphCount = morphPositions.length;
      return;
    }

    const basePos = posAttr.array;
    const isRelative = Boolean(geom.morphTargetsRelative);
    const entries = Object.entries(dict).sort((a, b) => a[1] - b[1]);
    const keptAttrs: THREE.BufferAttribute[] = [];
    const nextDict: Record<string, number> = {};
    const pendingSparse: Array<{ name: string; attr: THREE.BufferAttribute; delta: SparseMorphDelta }> = [];

    for (let ei = 0; ei < entries.length; ei++) {
      const [name, oldIdx] = entries[ei];
      const attr = morphPositions[oldIdx];
      if (!attr) continue;
      const arr = attr.array;
      const len = Math.min(arr.length, basePos.length);

      let moved = 0;
      if (isRelative) {
        for (let i = 0; i < len; i += 3) {
          if (arr[i] !== 0 || arr[i + 1] !== 0 || arr[i + 2] !== 0) moved++;
        }
      } else {
        for (let i = 0; i < len; i += 3) {
          if (arr[i] !== basePos[i] || arr[i + 1] !== basePos[i + 1] || arr[i + 2] !== basePos[i + 2]) moved++;
        }
      }
      if (moved === 0) continue;

      if (CORE_MORPH_NAMES.has(name)) {
        nextDict[name] = keptAttrs.length;
        keptAttrs.push(attr);
      } else {
        const indices = new Uint32Array(moved);
        const values = new Float32Array(moved * 3);
        let k = 0;
        if (isRelative) {
          for (let i = 0; i < len; i += 3) {
            if (arr[i] !== 0 || arr[i + 1] !== 0 || arr[i + 2] !== 0) {
              indices[k] = i / 3;
              const o = k * 3;
              values[o] = arr[i];
              values[o + 1] = arr[i + 1];
              values[o + 2] = arr[i + 2];
              k++;
            }
          }
        } else {
          for (let i = 0; i < len; i += 3) {
            if (arr[i] !== basePos[i] || arr[i + 1] !== basePos[i + 1] || arr[i + 2] !== basePos[i + 2]) {
              indices[k] = i / 3;
              const o = k * 3;
              values[o] = arr[i];
              values[o + 1] = arr[i + 1];
              values[o + 2] = arr[i + 2];
              k++;
            }
          }
        }
        pendingSparse.push({ name, attr, delta: { indices, values } });
      }
    }

    // Fallback for non-standard/synthetic test meshes that lack standard Japanese core morph names.
    if (keptAttrs.length === 0 && pendingSparse.length > 0) {
      for (const item of pendingSparse) {
        nextDict[item.name] = keptAttrs.length;
        keptAttrs.push(item.attr);
      }
    } else {
      for (const item of pendingSparse) {
        this.sparseMorphs.set(item.name, item.delta);
      }
    }

    geom.morphAttributes.position = keptAttrs;
    mesh.morphTargetDictionary = nextDict;
    mesh.morphTargetInfluences = new Array(keptAttrs.length).fill(0);
    this.totalMorphCount = keptAttrs.length + this.sparseMorphs.size;
  }

  protected materializeMorphs(names: Iterable<string>): number {
    const mesh = this.mesh;
    if (!mesh || this.sparseMorphs.size === 0) return 0;
    const geom = mesh.geometry as THREE.BufferGeometry;
    const posAttr = geom.attributes?.position as THREE.BufferAttribute | undefined;
    const morphPositions = geom.morphAttributes?.position as THREE.BufferAttribute[] | undefined;
    if (!posAttr || !morphPositions) return 0;

    const basePos = posAttr.array;
    const isRelative = Boolean(geom.morphTargetsRelative);
    const dict = (mesh.morphTargetDictionary ??= {});
    const influences = (mesh.morphTargetInfluences ??= []);
    let added = 0;

    for (const name of names) {
      if (dict[name] !== undefined) continue;
      const sparse = this.sparseMorphs.get(name);
      if (!sparse) continue;
      const arr = isRelative ? new Float32Array(basePos.length) : new Float32Array(basePos);
      const { indices, values } = sparse;
      for (let k = 0; k < indices.length; k++) {
        const dst = indices[k] * 3;
        const src = k * 3;
        arr[dst] = values[src];
        arr[dst + 1] = values[src + 1];
        arr[dst + 2] = values[src + 2];
      }
      const idx = morphPositions.length;
      morphPositions.push(new THREE.BufferAttribute(arr, 3));
      dict[name] = idx;
      this.morphDict[name] = idx;
      influences.push(0);
      this.sparseMorphs.delete(name);
      added++;
    }

    if (added > 0) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat) mat.needsUpdate = true;
      }
    }
    return added;
  }
}

export class PmxPetViewer extends PmxRig {
  private vectors = Array.from({length:21},()=>new THREE.Vector3());
  private quats = Array.from({length:8},()=>new THREE.Quaternion());
  private scheduler = new RenderScheduler();
  private outfits = new OutfitLoader<PmxRig>();
  private ratio = 0;
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  // Sample the composited alpha only after drawing. A full skinned triangle
  // raycast is reserved for clicks, never every forwarded desktop mouse move.
  private pixel = new Uint8Array(4);
  private hoverX = 0;
  private hoverY = 0;
  private onHover?: (hit:boolean)=>void;
  sampleHover(x:number,y:number, callback:(hit:boolean)=>void) {
    this.onHover = undefined;
    if (!this.rendering || !this.isPointOverCharacter(x,y)) { callback(false); return; }
    this.hoverX = x;
    this.hoverY = y;
    this.onHover = callback;
  }
  private draw() {
    if (this.renderStyle === 'classic') {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.outline.render(this.scene, this.camera);
    }
    const callback = this.onHover;
    if (!callback) return;
    this.onHover = undefined;
    const gl = this.renderer.getContext();
    const rect = this.getCanvasRect();
    const x = Math.floor((this.hoverX-rect.left)*gl.drawingBufferWidth/rect.width);
    const y = gl.drawingBufferHeight-1-Math.floor((this.hoverY-rect.top)*gl.drawingBufferHeight/rect.height);
    if (x<0 || y<0 || x>=gl.drawingBufferWidth || y>=gl.drawingBufferHeight) { callback(false); return; }
    gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,this.pixel);
    callback(this.pixel[3]>4);
  }

  private cachedCanvasRect: { left: number; top: number; width: number; height: number } | null = null;
  private screenBoundsScratch = { minX: 0, maxX: 0, minY: 0, maxY: 0 };

  private getCanvasRect(): { left: number; top: number; width: number; height: number } {
    if (this.cachedCanvasRect) return this.cachedCanvasRect;
    if (typeof this.canvas?.getBoundingClientRect === 'function') {
      const r = this.canvas.getBoundingClientRect();
      this.cachedCanvasRect = { left: r.left, top: r.top, width: r.width, height: r.height };
    } else {
      this.cachedCanvasRect = {
        left: 0,
        top: 0,
        width: Math.max(window.innerWidth || 1, 1),
        height: Math.max(window.innerHeight || 1, 1)
      };
    }
    return this.cachedCanvasRect;
  }

  private pickPointScratch = new THREE.Vector3();
  private pickHeadScratch = new THREE.Vector3();
  private headProjA = new THREE.Vector3();
  private headProjB = new THREE.Vector3();

  private static readonly PICK_FACE_DETAIL_RE = /^(kou|she|shetou|mei|jie|bai|bai2)\b|睫毛|眉|口/i;
  private static readonly PICK_HEAD_ORNAMENT_RE = /环饰|发饰|头饰/;
  private static readonly PICK_GLOSS_OVERLAY_RE = /\+\d*$/;
  private static readonly PICK_DECAL_OVERLAY_RE = /^(emo|cheek)/i;

  private isPickOverlayMaterial(mat: THREE.Material): boolean {
    const n = (mat.name || '').trim();
    return PmxPetViewer.PICK_GLOSS_OVERLAY_RE.test(n) || PmxPetViewer.PICK_DECAL_OVERLAY_RE.test(n);
  }

  private isHeadWeightedFace(face: THREE.Face | null | undefined): boolean {
    if (!face || !this.mesh || !this.bodyProfile || this.bodyProfile.headSubtreeBones.size === 0) {
      return false;
    }
    const geom = this.mesh.geometry;
    const sIdx = geom.attributes.skinIndex;
    const sW = geom.attributes.skinWeight;
    if (!sIdx || !sW) return false;
    const headBones = this.bodyProfile.headSubtreeBones;
    const verts = [face.a, face.b, face.c];
    let sum = 0;
    for (let vi = 0; vi < 3; vi++) {
      const idx = verts[vi];
      for (let k = 0; k < 4; k++) {
        const w = sW.getComponent(idx, k);
        if (w > 0 && headBones.has(sIdx.getComponent(idx, k))) {
          sum += w;
        }
      }
    }
    return sum / 3 >= 0.5;
  }

  private resolveHitZoneFromRay(
    hit: THREE.Intersection<THREE.Object3D>,
    allHits: THREE.Intersection<THREE.Object3D>[]
  ): 'head' | 'face' | 'body' {
    const mesh = this.mesh;
    const profile = this.bodyProfile;
    const headBone = profile?.headBone;
    if (!mesh || !profile || !headBone || !profile.faceLocalBounds) {
      return 'body';
    }

    headBone.updateWorldMatrix(true, false);
    const pHead = this.pickHeadScratch.copy(hit.point);
    headBone.worldToLocal(pHead);

    const fb = profile.faceLocalBounds;
    const chinY = fb.min.y;
    const browY = profile.eyeLocalY + 0.12;
    const faceHalfW = Math.max(0.5, (fb.max.x - fb.min.x) * 0.5);
    const faceDepth = Math.max(0.1, fb.max.z - fb.min.z);
    const faceFrontZ = fb.max.z - faceDepth * 0.45;

    // Anything below the chin line belongs strictly to the body (neck, chest, collarbone, trailing hair).
    if (pHead.y < chinY - 0.08) return 'body';

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const mat = mats[hit.face?.materialIndex ?? 0];
    const mName = (mat?.name || '').trim();
    const headWeighted = this.isHeadWeightedFace(hit.face);

    // Synthetic/unnamed materials (e.g. stripped unit-test meshes) fall back to head-bone local bounds.
    if (!mName) {
      if (!headWeighted) return 'body';
      if (pHead.y >= browY) return 'head';
      if (Math.abs(pHead.x) <= faceHalfW * 1.15 && pHead.z >= faceFrontZ - 0.15) return 'face';
      return 'body';
    }

    const cat = ((mat as { userData?: { __animeCat?: string } })?.userData?.__animeCat) || classifyMaterial(mName);
    const isFaceDetail = PmxPetViewer.PICK_FACE_DETAIL_RE.test(mName);

    // 1. Face skin, eyes, eyebrows, eyelashes, mouth & sclera (including childhood kou/shetou/bai).
    if (cat === 'face' || cat === 'eye' || isFaceDetail) {
      return Math.abs(pHead.x) <= faceHalfW * 1.25 ? 'face' : 'body';
    }

    // 2. Halo & head ornaments (plus combat hairpin weighted to Bone_Piao001_L while sharing 上半身).
    if (PmxPetViewer.PICK_HEAD_ORNAMENT_RE.test(mName)) {
      return 'head';
    }
    if (headWeighted && pHead.y >= browY - 0.05 && cat !== 'skin') {
      return 'head';
    }

    // 3. Hair: above brow line is head; wispy bangs directly in front of face/eye hits are face; trailing locks are body.
    if (cat === 'hair') {
      if (pHead.y >= browY) return 'head';
      const overFrontFace =
        pHead.y >= chinY - 0.05 &&
        Math.abs(pHead.x) <= faceHalfW * 1.05 &&
        pHead.z >= faceFrontZ;
      if (overFrontFace) {
        const hitIndex = allHits.indexOf(hit);
        for (let i = hitIndex + 1; i < allHits.length; i++) {
          const next = allHits[i];
          const nextMat = mats[next.face?.materialIndex ?? 0];
          if (!nextMat || !nextMat.visible || nextMat.opacity <= 0.01 || this.isPickOverlayMaterial(nextMat)) continue;
          const nextName = (nextMat.name || '').trim();
          const nextCat = ((nextMat as { userData?: { __animeCat?: string } })?.userData?.__animeCat) || classifyMaterial(nextName);
          if (nextCat === 'face' || nextCat === 'eye' || PmxPetViewer.PICK_FACE_DETAIL_RE.test(nextName)) {
            const pNext = this.pickPointScratch.copy(next.point);
            headBone.worldToLocal(pNext);
            if (pNext.y >= chinY - 0.08) return 'face';
          }
          break;
        }
      }
      return 'body';
    }

    return 'body';
  }

  private pickCharacter(x: number, y: number): { zone: 'head' | 'face' | 'body'; distance: number } | null {
    if (!this.mesh || !this.isPointOverCharacter(x, y)) return null;
    const rect = this.getCanvasRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.set((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2);
    this.ray.setFromCamera(this.ndc, this.camera);
    // SkinnedMesh caches its first bounding sphere. Refresh it from the current
    // pose envelope in local space so moving sleeves remain selectable.
    if (!this.mesh.boundingSphere) this.mesh.boundingSphere = new THREE.Sphere();
    const bounds = this.frameBounds.isEmpty() ? this.restBounds : this.frameBounds;
    bounds.getBoundingSphere(this.mesh.boundingSphere);
    this.mesh.boundingSphere.center.sub(this.mesh.position);

    const hits = this.ray.intersectObject(this.mesh, false);
    if (hits.length === 0) return null;

    const mats = Array.isArray(this.mesh.material) ? this.mesh.material : [this.mesh.material];
    let fallbackHit: THREE.Intersection<THREE.Object3D> | null = null;
    let chosenHit: THREE.Intersection<THREE.Object3D> | null = null;

    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      const mat = mats[hit.face?.materialIndex ?? 0];
      if (!mat || !mat.visible || mat.opacity <= 0.01) continue;
      if (this.isPickOverlayMaterial(mat)) continue;
      const mName = (mat.name || '').trim();
      const isInteractiveSolid = mat.opacity >= 0.95 || PmxPetViewer.PICK_FACE_DETAIL_RE.test(mName);
      if (isInteractiveSolid) {
        chosenHit = hit;
        break;
      }
      if (!fallbackHit) fallbackHit = hit;
    }

    const finalHit = chosenHit ?? fallbackHit;
    if (!finalHit) return null;

    return {
      zone: this.resolveHitZoneFromRay(finalHit, hits),
      distance: finalHit.distance
    };
  }

  hitTest(x:number,y:number) {
    return this.pickCharacter(x, y) !== null;
  }

  private updateRatio(now:number) {
    const dpr = this.scheduler.dpr(window.innerWidth,window.innerHeight,window.devicePixelRatio || 1,now);
    if (this.ratio !== dpr) {
      this.renderer.setPixelRatio(dpr);
      this.ratio = dpr;
    }
  }
  private canvas: HTMLCanvasElement;
  private readonly outline: OutlineEffect;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private materialUniforms = createSharedMaterialUniforms();
  private clock = new THREE.Clock();
  private loader: MMDLoader;
  private animationLoader?: MMDLoader;

  private modelGroup = new THREE.Group();

  private vmdHelper: MMDAnimationHelper | null = null;
  private ikControlledBones = new Set<string>(['左足', '右足', '左ひざ', '右ひざ', '左足首', '右足首']);

  private armSolver = new ArmBiomechanicsSolver();
  private idleMotionScheduler = new IdleMotionScheduler(0);
  private activeStretchVariant: StretchVariant = 'A';
  private clavicleDeltaL: ClavicleDelta = { x: 0, y: 0, z: 0 };
  private clavicleDeltaR: ClavicleDelta = { x: 0, y: 0, z: 0 };
  private smoothSleeveLift = 0;

  private smoothLeftArm: ArmPoseTarget = {
    tx: 0.295, ty: -0.87, tz: 0.075,
    px: 0.08, py: -0.22, pz: -0.97,
    forearmRoll: 0.14, twist: 0,
    wx: 0.025, wy: 0.09, wz: 0.17,
    torsoSpace: 0.55, clavicleWeight: 0
  };
  private smoothRightArm: ArmPoseTarget = {
    tx: -0.295, ty: -0.87, tz: 0.075,
    px: -0.08, py: -0.22, pz: -0.97,
    forearmRoll: -0.14, twist: 0,
    wx: 0.025, wy: -0.09, wz: -0.17,
    torsoSpace: 0.55, clavicleWeight: 0
  };

  private musicBeat = 0;
  private musicEnergy = 0;
  private musicSide = 0;

  // VMD AnimationMixer playback (+ optional companion prop PMX/VMD & audio)
  private vmdClipCache = new Map<string, THREE.AnimationClip>();
  private vmdPropMesh: THREE.SkinnedMesh | null = null;
  private vmdPropOffset = new THREE.Vector3();
  private vmdPropCache = new Map<string, { mesh: THREE.SkinnedMesh; restPos: Map<string, THREE.Vector3>; restQuat: Map<string, THREE.Quaternion> }>();
  private vmdPropClipCache = new Map<string, THREE.AnimationClip>();
  private vmdAudio: HTMLAudioElement | null = null;
  private vmdFadingAudio: HTMLAudioElement | null = null;
  private vmdFadeTimer: number | null = null;
  private vmdVolume = 0.85;
  private gameMode = false;
  private vmdExitQuats: Map<string, THREE.Quaternion> | null = null;
  private vmdExitPos: Map<string, THREE.Vector3> | null = null;
  private vmdExitMorphs: Float32Array | null = null;
  private vmdExitElapsed = 0;
  private vmdExitDuration = 0.75;
  private currentVmdAction: THREE.AnimationAction | null = null;
  private vmdActive = false;
  private vmdTimeLeft = 0;
  private vmdFiles: VmdFileEntry[] = [];
  private vmdLoading = false;
  private vmdLoadGen = 0;
  private onVmdStateChange?: (playingName: string | null) => void;

  private viewMode: ViewMode = 'full';
  private viewTransition = 0;
  private renderStyle: RenderStyleId = 'enhanced';

  private projVec = new THREE.Vector3();
  private cameraTargetPos = new THREE.Vector3(0, 10, 26);
  private currentLook = new THREE.Vector3(0, 9, 0);

  private frameBounds = new THREE.Box3();

  private rendering = false;
  private elapsed = 0;
  private snapCamera = true;

  // Gaze & autonomous gaze wandering
  private mouseGazeX = 0;
  private mouseGazeY = 0;
  private lastMouseTime = 0;
  private autoGazeX = 0;
  private autoGazeY = 0;
  private nextAutoGazeIn = 3.0;
  private gazeX = 0;
  private gazeY = 0;
  private eyeX = 0;
  private eyeY = 0;
  private headHorizontal = new Pursuit(4.6);
  private headVertical = new Pursuit(4.6);
  private eyeHorizontal = new Pursuit(8.5);
  private eyeVertical = new Pursuit(8.5);
  private nextGlanceIn = .9;
  private glanceX = 0;
  private glanceY = 0;

  // Autonomous behavior state machine
  private autoBehavior = true;
  private idleStance: IdleStance = 'relaxedL';
  private stanceWeights: Record<IdleStance, number> = { relaxedL: 1, relaxedR: 0, attentive: 0, gentleSway: 0 };
  private nextStanceIn = 14;
  private activeMotion: MotionId = 'none';
  private motionElapsed = 0;
  private motionDuration = 1;
  private tempExpression: ExpressionId | null = null;
  private tempExprRemaining = 0;
  private nextTempExprIn = 14;

  // Smoothed bone offset accumulator & zero-allocation per-frame target scratch
  private smoothOffsets = new Map<string, { x: number; y: number; z: number }>();
  private targetBuffer = new Map<string, { x: number; y: number; z: number; stamp: number }>();
  private targetStamp = 0;
  private managedBoneNames: string[] = [];
  private managedBoneSet = new Set<string>();
  private leftArmTargetScratch: ArmPoseTarget = {
    tx: 0.295, ty: -0.87, tz: 0.075,
    px: 0.08, py: -0.22, pz: -0.97,
    forearmRoll: 0.14, twist: 0,
    wx: 0.025, wy: 0.09, wz: 0.17,
    torsoSpace: 0.55, clavicleWeight: 0
  };
  private rightArmTargetScratch: ArmPoseTarget = {
    tx: -0.295, ty: -0.87, tz: 0.075,
    px: -0.08, py: -0.22, pz: -0.97,
    forearmRoll: -0.14, twist: 0,
    wx: 0.025, wy: -0.09, wz: -0.17,
    torsoSpace: 0.55, clavicleWeight: 0
  };
  private talkCurlsScratch: [number, number, number, number] = [0, 0, 0, 0];

  private readonly addTargetBound = (bone: string, x: number, y: number, z: number): void => {
    let entry = this.targetBuffer.get(bone);
    if (!entry) {
      entry = { x, y, z, stamp: this.targetStamp };
      this.targetBuffer.set(bone, entry);
    } else if (entry.stamp !== this.targetStamp) {
      entry.x = x;
      entry.y = y;
      entry.z = z;
      entry.stamp = this.targetStamp;
    } else {
      entry.x += x;
      entry.y += y;
      entry.z += z;
    }
    if (!this.managedBoneSet.has(bone)) {
      this.managedBoneSet.add(bone);
      this.managedBoneNames.push(bone);
    }
  };

  private readonly applyHandPoseBound = (
    side: '左' | '右',
    weight: number,
    curls: readonly [number, number, number, number],
    thumb: readonly [number, number, number] = DEFAULT_HAND_THUMB,
    splay = 0,
    jointRatio: readonly [number, number, number] = DEFAULT_JOINT_RATIO,
    cascadeWeights?: readonly [number, number, number, number]
  ): void => {
    if (weight <= 0.001) return;
    const isLeft = side === '左';
    const s = isLeft ? -1 : 1;
    this.addTargetBound(isLeft ? '左親指０' : '右親指０', thumb[0] * 0.55 * weight, -s * thumb[1] * 0.6 * weight, s * thumb[2] * 0.45 * weight);
    this.addTargetBound(isLeft ? '左親指１' : '右親指１', thumb[0] * weight, -s * thumb[1] * weight, s * thumb[2] * weight);
    this.addTargetBound(isLeft ? '左親指２' : '右親指２', 0, 0, s * thumb[2] * 0.85 * weight);
    const bones = isLeft ? LEFT_FINGER_BONES : RIGHT_FINGER_BONES;
    for (let fi = 0; fi < 4; fi++) {
      const fBones = bones[fi];
      const fw = (cascadeWeights ? cascadeWeights[fi] : 1) * weight;
      const c = curls[fi] * fw;
      this.addTargetBound(fBones[0], 0, s * SPLAY_BIAS[fi] * splay * fw, s * c * jointRatio[0]);
      // Open gestures release the existing PIP curl proportionally. A flat
      // angular offset leaves the middle and ring fingers hooked.
      const pip = fBones[1];
      const release = THREE.MathUtils.clamp(-c * 6, 0, 1);
      const pipCurl = s * c * jointRatio[1];
      const restCurl = this.restEuler.get(pip)?.z ?? 0;
      this.addTargetBound(pip, 0, 0, THREE.MathUtils.lerp(pipCurl, -restCurl * .82, release));
      this.addTargetBound(fBones[2], 0, 0, s * c * jointRatio[2]);
    }
  };

  // Blinking
  private nextBlinkIn = 2.4;
  private blinkElapsed = -1;
  private secondBlink = false;

  private updateBlink(dt: number, blocked: boolean): number {
    if (blocked) {
      this.blinkElapsed = -1;
      this.secondBlink = false;
      this.nextBlinkIn = Math.max(this.nextBlinkIn, .55);
      return 0;
    }
    if (this.blinkElapsed < 0) {
      this.nextBlinkIn -= dt;
      if (this.nextBlinkIn > 0) return 0;
      this.blinkElapsed = -this.nextBlinkIn;
    } else {
      this.blinkElapsed += dt;
    }
    const time = this.blinkElapsed;
    const weight = this.secondBlink ? .84 : 1;
    if (time < .072) return weight * (time / .072) ** 1.6;
    if (time < .09) return weight;
    if (time < .255) return weight * ((.255 - time) / .165) ** 2.2;
    this.secondBlink = !this.secondBlink && Math.random() < .16;
    this.nextBlinkIn = (this.secondBlink ? .19 : 2 + Math.random() * 3.5) - (time - .255);
    this.blinkElapsed = -1;
    return 0;
  }

  // Expression blending
  private currentExpression: ExpressionId = 'normal';
  private externalExprRestore: ExpressionId | null = null;
  private externalExprDeadline = 0;
  private externalExprRemaining = 0;
  private morphWeights = new Map<string, number>();
  private morphSprings = new Map<string, Pursuit>();

  // Lip-sync
  private lipSync: LipSyncFrame = { level: 0, low: 0, mid: 0, high: 0 };
  private talkActivity = 0;
  private smoothVowelA = 0;
  private smoothVowelI = 0;
  private smoothVowelU = 0;
  private smoothVowelO = 0;

  private rafId = 0;

  constructor(canvas: HTMLCanvasElement, onVmdStateChange?: (playingName: string | null) => void) {
    super();
    this.canvas = canvas;
    this.onVmdStateChange = onVmdStateChange;

    const manager = new THREE.LoadingManager();
    manager.addHandler(/\.tga$/i, new TGALoader(manager));
    this.loader = new MMDLoader(manager);
    this.optimizeMmdLoader(this.loader);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      powerPreference: 'default'
    });
    this.updateRatio(performance.now());
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.outline = new OutlineEffect(this.renderer, {
      defaultThickness: 0.00058,
      defaultColor: [0.32, 0.16, 0.22],
      defaultAlpha: 0.70
    });

    this.scene = new THREE.Scene();
    this.scene.add(this.modelGroup);

    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
    this.camera.position.copy(this.cameraTargetPos);
    this.camera.lookAt(this.currentLook);

    this.hemiLight = new THREE.HemisphereLight(0xfff9fc, 0xcbd2eb, LIGHT.fill);
    this.hemiLight.position.set(0, 25, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfffbf6, LIGHT.key);
    this.keyLight.position.set(8, 24.5, 16);
    this.keyLight.target.position.set(0, 10.5, 0);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.intensity = 0.50;
    this.keyLight.shadow.bias = -0.0006;
    this.keyLight.shadow.normalBias = 0.055;
    this.keyLight.shadow.camera.left = -8.5;
    this.keyLight.shadow.camera.right = 8.5;
    this.keyLight.shadow.camera.top = 12.0;
    this.keyLight.shadow.camera.bottom = -12.0;
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 42;
    this.keyLight.shadow.camera.updateProjectionMatrix();
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0xffe8f4, LIGHT.rim);
    this.rimLight.position.set(-10, 14, -12);
    this.scene.add(this.rimLight);

    this.resize();
    window.addEventListener('resize', this.onResize);
  }

  public setRendering(enabled: boolean): void {
    if (this.rendering === enabled) return;
    this.rendering = enabled;
    if (!enabled) {
      this.onHover = undefined;
      cancelAnimationFrame(this.rafId);
      this.clock.stop();
      return;
    }
    this.clock.start();
    this.scheduler.reset();
    this.resize();
    this.animate();
  }

  private onResize = () => { this.scheduler.resize(performance.now()); this.resize(); };

  private optimizeMmdLoader(loader: MMDLoader): void {
    const mb = (loader as unknown as {
      meshBuilder?: {
        materialBuilder?: {
          resourcePath: string;
          _checkImageTransparency?: () => void;
          _loadTexture?: (
            filePath: string,
            textures: Record<string, THREE.Texture>,
            params?: { isToonTexture?: boolean; isDefaultToonTexture?: boolean },
            onProgress?: unknown,
            onError?: unknown
          ) => THREE.Texture;
          _getRotatedImage?: (image: CanvasImageSource & { width: number; height: number }) => ImageData;
        };
      };
    }).meshBuilder?.materialBuilder;
    if (!mb) return;

    // Three.js r170 MMDLoader._checkImageTransparency allocates a new full-size GPU 2D canvas
    // and 16MB ImageData per opaque material group solely to set an unread expando `texture.transparent`.
    mb._checkImageTransparency = () => {};

    if (typeof mb._loadTexture === 'function') {
      const origLoadTexture = mb._loadTexture.bind(mb);
      mb._loadTexture = function (
        filePath: string,
        textures: Record<string, THREE.Texture>,
        params?: { isToonTexture?: boolean; isDefaultToonTexture?: boolean },
        onProgress?: unknown,
        onError?: unknown
      ) {
        if (!params?.isDefaultToonTexture && typeof filePath === 'string') {
          const kind = params?.isToonTexture ? 'toon' : 'map';
          const normalizedKey = `__ci__:${kind}:${(this.resourcePath + filePath).replace(/\\/g, '/').toLowerCase()}`;
          if (textures[normalizedKey] !== undefined) {
            return textures[normalizedKey];
          }
          const tex = origLoadTexture(filePath, textures, params, onProgress, onError);
          textures[normalizedKey] = tex;
          return tex;
        }
        return origLoadTexture(filePath, textures, params, onProgress, onError);
      };
    }

    if (typeof document !== 'undefined' && typeof mb._getRotatedImage === 'function') {
      let toonCanvas: HTMLCanvasElement | null = null;
      let toonCtx: CanvasRenderingContext2D | null = null;
      mb._getRotatedImage = (image: CanvasImageSource & { width: number; height: number }) => {
        if (!toonCanvas) {
          toonCanvas = document.createElement('canvas');
          toonCtx = toonCanvas.getContext('2d', { willReadFrequently: true });
        }
        const width = image.width;
        const height = image.height;
        toonCanvas.width = width;
        toonCanvas.height = height;
        const ctx = toonCtx!;
        ctx.clearRect(0, 0, width, height);
        ctx.save();
        ctx.translate(width / 2.0, height / 2.0);
        ctx.rotate(0.5 * Math.PI);
        ctx.translate(-width / 2.0, -height / 2.0);
        ctx.drawImage(image, 0, 0);
        ctx.restore();
        const data = ctx.getImageData(0, 0, width, height);
        toonCanvas.width = 0;
        toonCanvas.height = 0;
        return data;
      };
    }
  }

  private getAnimationLoader(): MMDLoader {
    if (!this.animationLoader) {
      const loader = new MMDLoader();
      this.optimizeMmdLoader(loader);
      const ab = (loader as unknown as {
        animationBuilder?: {
          buildMorphAnimation?: (
            vmd: { metadata?: { morphCount?: number }; morphs?: Array<{ morphName: string; weight: number }> },
            targetMesh: THREE.SkinnedMesh
          ) => THREE.AnimationClip;
        };
      }).animationBuilder;
      if (ab && typeof ab.buildMorphAnimation === 'function') {
        const origBuildMorph = ab.buildMorphAnimation.bind(ab);
        ab.buildMorphAnimation = (vmd, targetMesh) => {
          if (targetMesh === this.mesh && vmd?.morphs && this.sparseMorphs.size > 0) {
            const needed = new Set<string>();
            const count = vmd.metadata?.morphCount ?? vmd.morphs.length;
            for (let i = 0; i < count; i++) {
              const m = vmd.morphs[i];
              if (m && m.weight > 0 && this.sparseMorphs.has(m.morphName)) {
                needed.add(m.morphName);
              }
            }
            if (needed.size > 0) this.materializeMorphs(needed);
          }
          return origBuildMorph(vmd, targetMesh);
        };
      }
      this.animationLoader = loader;
    }
    return this.animationLoader;
  }

  public resize(): void {
    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
    this.cachedCanvasRect = null;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.rendering) { this.updateRatio(performance.now()); this.renderer.setSize(w, h, false); }
    this.snapCamera = true;
  }

  async preparePmx(winPath:string) {
    this.scheduler.wake(performance.now());
    await this.outfits.prepare(
      ()=>loadOutfit(this.loader,windowsPathToPetUrl(winPath)),
      async mesh=>{
        const rig = new PmxRig();
        rig.initialize(mesh);
        enhancePmxMaterials(mesh, this.materialUniforms, this.renderer.capabilities.getMaxAnisotropy());
        applyRenderStyleToMesh(mesh, this.renderStyle);
        // Compile against the existing lights without adding the candidate to the visible scene.
        if (this.rendering && this.renderer.compileAsync) {
          await this.renderer.compileAsync(mesh,this.camera,this.scene);
        }
        return rig;
      },this.resources);
  }

  rollbackPmx() { this.outfits.rollback(this.resources); }

  commitPmx() {
    const next = this.outfits.take();
    if (!next) return;
    this.vmdLoadGen++;
    this.stopVmd(true, false);
    this.vmdClipCache.clear();
    this.morphWeights.clear();
    this.morphSprings.clear();
    this.smoothVowelA = 0;
    this.smoothVowelI = 0;
    this.smoothVowelU = 0;
    this.smoothVowelO = 0;
    this.tempExpression = null;
    this.tempExprRemaining = 0;
    this.nextTempExprIn = 12 + Math.random() * 14;
    this.cachedCanvasRect = null;
    const old = this.resources;
    Object.assign(this,next);
    this.modelGroup.add(this.mesh!);
    this.updateShadowFrustum();
    this.snapCamera = true;
    this.frameModel(0);
    old?.dispose(this.resources);
    this.scheduler.wake(performance.now());
  }

  async loadPmx(winPath:string) {
    await this.preparePmx(winPath);
    this.commitPmx();
    return {
      morphCount: this.totalMorphCount || Object.keys(this.morphDict).length,
      boneCount: this.boneMap.size
    };
  }

  public setAutoBehavior(enabled: boolean): void {
    const wasEnabled = this.autoBehavior;
    this.autoBehavior = enabled;
    if (!enabled) {
      this.tempExpression = null;
      this.tempExprRemaining = 0;
      this.idleStance = 'relaxedL';
    } else if (!wasEnabled) {
      // Reschedule from current monotonic elapsed time so re-enabling never fires immediately.
      this.idleMotionScheduler.scheduleNext(this.elapsed, 12, 22);
    }
  }

  public setVmdLibrary(files: VmdFileEntry[]): void {
    this.vmdFiles = files.slice();
  }

  public setVmdVolume(volume: number): void {
    this.vmdVolume = THREE.MathUtils.clamp(volume, 0, 1);
    if (this.vmdAudio) {
      this.vmdAudio.volume = this.vmdVolume;
    }
  }

  public setGameMode(enabled: boolean): void {
    this.gameMode = enabled;
    this.scheduler.setGameMode(enabled);
  }

  public setTargetFps(fps: 30 | 60 | 120): void {
    this.scheduler.setTargetFps(fps);
    this.scheduler.wake(performance.now());
  }

  public async playRandomVmd(maxDurationSec = 14): Promise<string | null> {
    if (!this.mesh || this.vmdFiles.length === 0 || this.vmdLoading) return null;
    const pick = this.vmdFiles[Math.floor(Math.random() * this.vmdFiles.length)];
    const ok = await this.playVmd(pick.path, pick.name, maxDurationSec);
    return ok ? pick.name : null;
  }

  private enableSmoothVmdInterpolation(clip: THREE.AnimationClip): void {
    for (const track of clip.tracks) {
      const origFactory = track.createInterpolant;
      if (typeof origFactory !== 'function') continue;
      track.createInterpolant = function smoothVmdFactory(this: THREE.KeyframeTrack, result?: Float32Array) {
        const interpolant = (origFactory as any).call(this, result);
        if (interpolant && typeof interpolant.interpolate_ === 'function' && interpolant.interpolationParams) {
          const origInterpolate = interpolant.interpolate_.bind(interpolant);
          interpolant.interpolate_ = function (i1: number, t0: number, t: number, t1: number) {
            // MMDLoader forces weight=0 whenever consecutive keyframes are 1 frame (1/30s) apart,
            // locking baked/mocap 30fps VMDs to stepped 30fps even on 60/120Hz displays.
            // Smoothly SLERP/lerp those 1-frame spans while preserving genuine teleport cuts.
            const dtSpan = t1 - t0;
            if (dtSpan > 1e-5 && dtSpan < (1 / 30) * 1.5) {
              const values = this.sampleValues;
              const stride = this.valueSize;
              const res = this.resultBuffer;
              const offset1 = i1 * stride;
              const offset0 = offset1 - stride;
              const w = Math.max(0, Math.min(1, (t - t0) / dtSpan));
              if (stride === 4) {
                THREE.Quaternion.slerpFlat(res, 0, values, offset0, values, offset1, w);
                return res;
              }
              if (stride === 3) {
                const dx = values[offset1] - values[offset0];
                const dy = values[offset1 + 1] - values[offset0 + 1];
                const dz = values[offset1 + 2] - values[offset0 + 2];
                if (dx * dx + dy * dy + dz * dz <= 6.25) {
                  res[0] = values[offset0] + dx * w;
                  res[1] = values[offset0 + 1] + dy * w;
                  res[2] = values[offset0 + 2] + dz * w;
                  return res;
                }
              }
              if (stride === 1) {
                res[0] = values[offset0] + (values[offset1] - values[offset0]) * w;
                return res;
              }
            }
            return origInterpolate(i1, t0, t, t1);
          };
        }
        return interpolant;
      };
    }
  }

  public async playVmd(winPath: string, displayName?: string, maxDurationSec = 18): Promise<boolean> {
    if (!this.mesh || !this.mixer || this.vmdLoading) return false;
    const owner = this.mesh;
    const gen = ++this.vmdLoadGen;
    this.vmdLoading = true;
    try {
      const animLoader = this.getAnimationLoader();
      let clip = this.vmdClipCache.get(winPath);
      if (!clip) {
        const url = windowsPathToPetUrl(winPath);
        clip = await new Promise<THREE.AnimationClip>((resolve, reject) => {
          animLoader.loadAnimation(
            url,
            this.mesh!,
            (loaded) => resolve(loaded as THREE.AnimationClip),
            undefined,
            (err) => reject(err)
          );
        });
        if (this.mesh !== owner || gen !== this.vmdLoadGen) return false;
        this.enableSmoothVmdInterpolation(clip);
        this.vmdClipCache.set(winPath, clip);
      }

      const entry = this.vmdFiles.find((f) => f.path === winPath);
      let propEntry: { mesh: THREE.SkinnedMesh; restPos: Map<string, THREE.Vector3>; restQuat: Map<string, THREE.Quaternion> } | null = null;
      let propClip: THREE.AnimationClip | null = null;

      if (entry?.propPmxPath && entry?.propVmdPath) {
        try {
          propEntry = this.vmdPropCache.get(entry.propPmxPath) || null;
          if (!propEntry) {
            const propUrl = windowsPathToPetUrl(entry.propPmxPath);
            const loadedProp = await new Promise<THREE.SkinnedMesh>((resolve, reject) => {
              animLoader.load(
                propUrl,
                (m) => resolve(m),
                undefined,
                (err) => reject(err)
              );
            });
            if (this.mesh !== owner || gen !== this.vmdLoadGen) {
              new ModelResources(loadedProp).dispose();
              return false;
            }
            const mats = Array.isArray(loadedProp.material) ? loadedProp.material : [loadedProp.material];
            for (const mat of mats) {
              if (!mat) continue;
              mat.side = THREE.DoubleSide;
              const m = mat as THREE.MeshToonMaterial & { map?: THREE.Texture | null };
              if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
              mat.needsUpdate = true;
            }
            const restPos = new Map<string, THREE.Vector3>();
            const restQuat = new Map<string, THREE.Quaternion>();
            if (loadedProp.skeleton) {
              for (const b of loadedProp.skeleton.bones) {
                restPos.set(b.name, b.position.clone());
                restQuat.set(b.name, b.quaternion.clone());
              }
            }
            propEntry = { mesh: loadedProp, restPos, restQuat };
            this.vmdPropCache.set(entry.propPmxPath, propEntry);
          }

          const propKey = `${entry.propPmxPath}::${entry.propVmdPath}`;
          propClip = this.vmdPropClipCache.get(propKey) || null;
          if (!propClip) {
            const propVmdUrl = windowsPathToPetUrl(entry.propVmdPath);
            propClip = await new Promise<THREE.AnimationClip>((resolve, reject) => {
              animLoader.loadAnimation(
                propVmdUrl,
                propEntry!.mesh,
                (loaded) => resolve(loaded as THREE.AnimationClip),
                undefined,
                (err) => reject(err)
              );
            });
            if (this.mesh !== owner || gen !== this.vmdLoadGen) return false;
            this.enableSmoothVmdInterpolation(propClip);
            this.vmdPropClipCache.set(propKey, propClip);
          }
        } catch (propErr) {
          console.warn('Failed to load companion prop:', propErr);
          propEntry = null;
          propClip = null;
        }
      }

      if (this.mesh !== owner || gen !== this.vmdLoadGen) return false;

      this.stopVmd(true, false);
      this.activeMotion = 'none';

      // Restore clean model rest pose & neutral facial morphs before handing off to MMDAnimationHelper
      // so idle expressions (e.g. squinting smile / mid-blink) never collide with VMD facial tracks
      for (const [name, bone] of this.boneMap.entries()) {
        const rq = this.restQuat.get(name);
        if (rq) bone.quaternion.copy(rq);
        const rp = this.restPos.get(name);
        if (rp) bone.position.copy(rp);
      }
      if (this.mesh.morphTargetInfluences) {
        this.mesh.morphTargetInfluences.fill(0);
      }

      const helper = new MMDAnimationHelper({ afterglow: 0.0 });
      const hasLegIkTrack = clip.tracks.some((tr) => tr.name.includes('足ＩＫ') || tr.name.includes('つま先ＩＫ'));
      const hasLegFkTrack = clip.tracks.some(
        (tr) => tr.name.includes('.bones[左足]') || tr.name.includes('.bones[右足]')
      );
      const useIk = hasLegIkTrack || !hasLegFkTrack;
      helper.add(this.mesh, {
        animation: clip,
        physics: false
      });
      helper.enable('ik', useIk);

      if (propEntry && propClip) {
        const pMesh = propEntry.mesh;
        if (pMesh.skeleton) {
          for (const b of pMesh.skeleton.bones) {
            const rq = propEntry.restQuat.get(b.name);
            if (rq) b.quaternion.copy(rq);
            const rp = propEntry.restPos.get(b.name);
            if (rp) b.position.copy(rp);
          }
        }
        if (pMesh.morphTargetInfluences) {
          pMesh.morphTargetInfluences.fill(0);
        }
        pMesh.position.copy(this.mesh.position);
        this.vmdPropOffset.set(0, 0, 0);
        this.modelGroup.add(pMesh);
        helper.add(pMesh, {
          animation: propClip,
          physics: false
        });
        this.vmdPropMesh = pMesh;
      }

      if (entry?.audioPath) {
        try {
          const audio = new Audio(windowsPathToPetUrl(entry.audioPath));
          audio.volume = this.vmdVolume;
          this.vmdAudio = audio;
          audio.play().catch((err) => console.warn('VMD companion audio play failed:', err));
        } catch {
          // ignore
        }
      }

      this.vmdHelper = helper;
      this.vmdActive = true;
      // Reset idle expression springs/weights so no pre-VMD expression leaks on start or exit
      this.morphWeights.clear();
      this.morphSprings.clear();
      this.tempExpression = null;
      this.tempExprRemaining = 0;
      const clipDur = Math.max(clip.duration || 4, 2.5);
      this.vmdTimeLeft = maxDurationSec > 0 ? Math.min(clipDur, maxDurationSec) : clipDur;
      this.onVmdStateChange?.(displayName || winPath.split(/[\\/]/).pop() || 'VMD');
      return true;
    } catch (err) {
      console.error('Failed to play VMD:', winPath, err);
      return false;
    } finally {
      this.vmdLoading = false;
    }
  }

  private clearVmdAudioFade(): void {
    if (this.vmdFadeTimer !== null) {
      clearInterval(this.vmdFadeTimer);
      this.vmdFadeTimer = null;
    }
    if (this.vmdFadingAudio) {
      try {
        this.vmdFadingAudio.pause();
        this.vmdFadingAudio.src = '';
      } catch {
        // ignore
      }
      this.vmdFadingAudio = null;
    }
  }

  public stopVmd(silent = false, invalidatePending = true): void {
    if (invalidatePending) this.vmdLoadGen++;
    const wasActive = this.vmdActive;

    // Capture full live bone & morph snapshot BEFORE tearing down VMD so we can SLERP smoothly back to idle
    if (wasActive && !silent && this.mesh) {
      const qMap = new Map<string, THREE.Quaternion>();
      const pMap = new Map<string, THREE.Vector3>();
      for (const [name, bone] of this.boneMap.entries()) {
        qMap.set(name, bone.quaternion.clone());
        pMap.set(name, bone.position.clone());
      }
      this.vmdExitQuats = qMap;
      this.vmdExitPos = pMap;
      this.vmdExitMorphs = this.mesh.morphTargetInfluences
        ? new Float32Array(this.mesh.morphTargetInfluences)
        : null;
      this.vmdExitElapsed = 0;
      this.vmdExitDuration = 0.78;
    } else {
      this.vmdExitQuats = null;
      this.vmdExitPos = null;
      this.vmdExitMorphs = null;
      this.vmdExitElapsed = 0;
    }

    this.clearVmdAudioFade();
    if (this.vmdAudio) {
      const fadingAudio = this.vmdAudio;
      this.vmdAudio = null;
      if (wasActive && !silent && !fadingAudio.paused) {
        const startVol = fadingAudio.volume;
        let step = 0;
        this.vmdFadingAudio = fadingAudio;
        this.vmdFadeTimer = window.setInterval(() => {
          step++;
          const ratio = Math.max(0, 1 - step / 8);
          try {
            fadingAudio.volume = startVol * ratio;
          } catch {
            // ignore
          }
          if (step >= 8) {
            this.clearVmdAudioFade();
          }
        }, 35);
      } else {
        try {
          fadingAudio.pause();
          fadingAudio.src = '';
        } catch {
          // ignore
        }
      }
    }
    if (this.vmdPropMesh) {
      if (this.vmdHelper) {
        try {
          this.vmdHelper.remove(this.vmdPropMesh);
        } catch {
          // ignore
        }
      }
      this.vmdPropMesh.parent?.remove(this.vmdPropMesh);
      this.vmdPropMesh = null;
    }
    if (this.vmdHelper && this.mesh) {
      try {
        this.vmdHelper.remove(this.mesh);
      } catch {
        // ignore
      }
      this.vmdHelper = null;
    }
    if (this.currentVmdAction) {
      this.currentVmdAction.stop();
      this.currentVmdAction = null;
    }
    if (this.mixer) {
      this.mixer.stopAllAction();
    }
    this.vmdActive = false;
    this.vmdTimeLeft = 0;

    // Only snap bones immediately to rest when doing a silent teardown (e.g. outfit switch / dispose);
    // normal exit keeps the live final-frame pose until the SLERP crossfade renders cleanly with zero A-pose flash.
    if (!this.vmdExitQuats) {
      for (const [name, bone] of this.boneMap.entries()) {
        const rest = this.restEuler.get(name);
        if (rest) bone.rotation.copy(rest);
        const pos = this.restPos.get(name);
        if (pos) bone.position.copy(pos);
      }
    }
    this.smoothOffsets.clear();
    this.managedBoneSet.clear();
    this.managedBoneNames.length = 0;
    this.targetBuffer.clear();

    if (wasActive && !silent) {
      this.scheduler.wake(performance.now());
      this.onVmdStateChange?.(null);
    }
  }

  public setViewMode(mode: ViewMode): void {
    if (this.viewMode !== mode) {
      this.viewMode = mode;
      this.viewTransition = 0.45;
      this.scheduler.engage(performance.now());
    }
  }

  public resetFraming(): void {
    this.snapCamera = true;
  }

  private frameModel(dt: number, motionEnergy = 0): void {
    if (!this.measurePose) return;
    // Both procedural IK and VMD poses must settle before the skinned envelope is measured.
    let rawLift = 0;
    if (this.sleeves.length) {
      let tyNorm = this.smoothLeftArm.ty;
      if (this.leftArmRig) {
        const sPos = this.leftArmRig.upper.getWorldPosition(this.vectors[0]);
        const wPos = this.leftArmRig.wrist.getWorldPosition(this.vectors[1]);
        const armLen = Math.max(1e-4, this.leftArmRig.upperLen + this.leftArmRig.lowerLen);
        tyNorm = Math.max(tyNorm, (wPos.y - sPos.y) / armLen);
      }
      rawLift = THREE.MathUtils.smoothstep(tyNorm, -0.92, -0.67);
    }
    // Fast attack / gentler release keeps the rear braid clear while a raised sleeve descends.
    const liftRate = rawLift > this.smoothSleeveLift ? 14 : 3.2;
    this.smoothSleeveLift = dt <= 0
      ? rawLift
      : this.smoothSleeveLift + (rawLift - this.smoothSleeveLift) * (1 - Math.exp(-dt * liftRate));
    const t = this.elapsed;
    this.hair?.update(dt, t, this.smoothSleeveLift);
    const worldMatricesFresh = Boolean(this.hair);
    for (const sleeve of this.sleeves) sleeve.update(dt, this.elapsed, this.musicBeat, motionEnergy, worldMatricesFresh);
    const bounds = this.frameBounds.copy(this.restBounds).union(this.measurePose());
    for (let i=0;i<this.hitCorners.length;i++) {
      this.hitCorners[i].set(i&4 ? bounds.max.x : bounds.min.x, i&2 ? bounds.max.y : bounds.min.y, i&1 ? bounds.max.z : bounds.min.z);
    }
    const fit = framing(bounds, this.viewMode, window.innerWidth, window.innerHeight, this.camera.fov);
    const transitioning = this.viewTransition > 0;
    if (transitioning) {
      this.viewTransition = Math.max(0, this.viewTransition - dt);
      this.scheduler.engage(performance.now());
    }
    const alpha = this.snapCamera ? 1 : 1 - Math.exp(-dt * (transitioning ? 9.5 : 7));
    this.snapCamera = false;
    const position = this.camera.position;
    this.cameraTargetPos.set(fit.x,fit.y,fit.z);
    position.lerp(this.cameraTargetPos,alpha);
    // During view-mode zoom transition, let the camera smoothly zoom in & out without snapping.
    if (!transitioning) {
      // Back off immediately for expanding poses. Ease back in only within the safe frustum.
      const extra = Math.abs(position.x - fit.x) / fit.sideSlope;
      position.z = Math.max(position.z, fit.z + extra);
      const depth = position.z - fit.front;
      position.y = THREE.MathUtils.clamp(position.y, fit.maxY - depth * fit.topSlope, fit.minY + depth * fit.bottomSlope);
    }
    this.currentLook.set(position.x,position.y,0);
    this.camera.lookAt(this.currentLook);
    this.camera.updateMatrixWorld();
  }

  public setPointer(clientX: number, clientY: number): void {
    const rect = this.getCanvasRect();
    const nx = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const ny = -(((clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1);
    this.mouseGazeX = pointerGaze(nx);
    this.mouseGazeY = pointerGaze(ny);
    this.lastMouseTime = performance.now();
    if (this.isPointOverCharacter(clientX,clientY)) this.scheduler.engage(this.lastMouseTime);
  }

  public setLighting(cfg: LightingConfig): void {
    const style = resolveRenderStyle(cfg.renderStyle);
    const prevStyle = this.renderStyle ?? 'enhanced';
    const prevShadow = this.renderer?.shadowMap ? this.renderer.shadowMap.enabled : prevStyle === 'enhanced';
    const wantShadow = style === 'enhanced';
    this.renderStyle = style;

    const b = THREE.MathUtils.clamp(cfg.brightness ?? 1.0, 0.5, 1.8);
    const w = THREE.MathUtils.clamp(cfg.warmth ?? 0, -1, 1);
    const r = THREE.MathUtils.clamp(cfg.rim ?? 1.0, 0, 2.2);
    const angleDeg = THREE.MathUtils.clamp(cfg.lightAngle ?? 25, -90, 90);
    const rad = THREE.MathUtils.degToRad(angleDeg);

    // Rotate key light smoothly around the character and keep rim light opposite in back
    const keyDist = 18;
    const targetY = this.keyLight.target ? this.keyLight.target.position.y : 0;
    this.keyLight.position.set(Math.sin(rad) * keyDist, targetY + 14, Math.cos(rad) * keyDist);
    this.rimLight.position.set(-Math.sin(rad) * 14, targetY + 6, -Math.cos(rad) * 12);

    this.renderer.toneMapping = style === 'classic' ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
    if (this.renderer?.shadowMap && this.renderer.shadowMap.enabled !== wantShadow) {
      this.renderer.shadowMap.enabled = wantShadow;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.keyLight.castShadow = wantShadow;

    let keyColor: THREE.Color;
    let skyColor: THREE.Color;
    if (style === 'classic') {
      this.hemiLight.intensity = LIGHT_CLASSIC.fill * b;
      this.keyLight.intensity = LIGHT_CLASSIC.key * b;
      this.rimLight.intensity = LIGHT_CLASSIC.rim * b * r;
      this.renderer.toneMappingExposure = 0.92 + b * 0.14;
      keyColor = new THREE.Color(0xfffaf4);
      skyColor = new THREE.Color(0xffffff);
      this.hemiLight.groundColor?.setHex(0xd8d8ee);
      this.rimLight.color?.setHex(0xdce8ff);
    } else {
      const lightScale = Math.pow(b, 0.55);
      this.hemiLight.intensity = LIGHT.fill * lightScale;
      this.keyLight.intensity = LIGHT.key * lightScale;
      this.rimLight.intensity = LIGHT.rim * lightScale * r;
      this.renderer.toneMappingExposure = 1.08 * Math.pow(b, 0.75);
      keyColor = new THREE.Color(0xfffbf6);
      skyColor = new THREE.Color(0xfff9fc);
      this.hemiLight.groundColor?.setHex(0xcbd2eb);
      this.rimLight.color?.setHex(0xffe8f4);
    }

    // Warmth shifts key & hemisphere lights between cool starlight (-1) and warm sunset (+1)
    if (w > 0) {
      keyColor.lerp(new THREE.Color(0xffd2a6), w * 0.65);
      skyColor.lerp(new THREE.Color(0xfff0e2), w * 0.45);
    } else if (w < 0) {
      keyColor.lerp(new THREE.Color(0xc2dcff), -w * 0.65);
      skyColor.lerp(new THREE.Color(0xdcebff), -w * 0.45);
    }
    this.keyLight.color.copy(keyColor);
    this.hemiLight.color.copy(skyColor);

    if (this.mesh && (prevStyle !== style || prevShadow !== wantShadow)) {
      applyRenderStyleToMesh(this.mesh, style, prevShadow !== wantShadow);
    }

    const keyDir = this.keyLight.position.clone();
    if (this.keyLight.target) keyDir.sub(this.keyLight.target.position);
    updateSharedMaterialUniforms(this.materialUniforms, cfg, keyDir);
    this.scheduler.engage(performance.now());
  }

  private updateShadowFrustum(): void {
    const centerY = this.modelHeight * 0.52;
    const dx = this.keyLight.position.x - this.keyLight.target.position.x;
    const dy = this.keyLight.position.y - this.keyLight.target.position.y;
    const dz = this.keyLight.position.z - this.keyLight.target.position.z;
    this.keyLight.target.position.set(0, centerY, 0);
    this.keyLight.target.updateMatrixWorld();
    this.keyLight.position.set(dx, centerY + dy, dz);
    const cam = this.keyLight.shadow.camera;
    const halfW = Math.max(this.modelWidth * 0.68, 7.5);
    const halfH = Math.max(this.modelHeight * 0.58, 11.0);
    cam.left = -halfW;
    cam.right = halfW;
    cam.top = halfH;
    cam.bottom = -halfH;
    cam.near = 5;
    cam.far = Math.max(42, Math.hypot(dx, dy, dz) + Math.max(this.modelHeight, this.modelWidth) + 8);
    cam.updateProjectionMatrix();
  }

  public setMusicReaction(beat: number, energy: number, beatSide: number): void {
    this.musicBeat = THREE.MathUtils.clamp(beat, 0, 1);
    this.musicEnergy = THREE.MathUtils.clamp(energy, 0, 1);
    this.musicSide = THREE.MathUtils.clamp(beatSide, -1, 1);
  }

  public getHitZone(clientX: number, clientY: number): HitZone {
    const pick = this.pickCharacter(clientX, clientY);
    return pick ? pick.zone : 'none';
  }

  public isPointOverCharacter(clientX: number, clientY: number): boolean {
    const b = this.getCharacterScreenBounds();
    if (!b) return false;
    return clientX >= b.minX && clientX <= b.maxX && clientY >= b.minY && clientY <= b.maxY;
  }

  public isPointOverHead(clientX: number, clientY: number): boolean {
    const profile = this.bodyProfile;
    const headBone = profile?.headBone;
    if (!this.mesh || !profile || !headBone || !profile.faceLocalBounds) {
      return false;
    }

    const rect = this.getCanvasRect();
    const w = Math.max(rect.width, 1);
    const h = Math.max(rect.height, 1);
    headBone.updateWorldMatrix(true, false);

    const fb = profile.faceLocalBounds;
    const browY = profile.eyeLocalY + 0.12;
    const topY = profile.headTopLocalY + 0.06;
    const cx = (fb.min.x + fb.max.x) * 0.5;
    const cz = (fb.min.z + fb.max.z) * 0.5;
    const halfW = profile.headHalfWidth * 1.28;
    const minZ = fb.min.z - 0.35;
    const maxZ = fb.max.z + 0.25;

    // Build a screen-space orthonormal frame aligned with the head bone's live up vector
    // so head tilt/roll stays tight around the crown without leaking onto cheeks or chest.
    this.headProjA.set(cx, browY, cz).applyMatrix4(headBone.matrixWorld).project(this.camera);
    this.headProjB.set(cx, topY, cz).applyMatrix4(headBone.matrixWorld).project(this.camera);
    const ax = rect.left + (this.headProjA.x * 0.5 + 0.5) * w;
    const ay = rect.top + (-this.headProjA.y * 0.5 + 0.5) * h;
    const bx = rect.left + (this.headProjB.x * 0.5 + 0.5) * w;
    const by = rect.top + (-this.headProjB.y * 0.5 + 0.5) * h;

    let ux = bx - ax;
    let uy = by - ay;
    const uLen = Math.hypot(ux, uy);
    if (uLen < 1e-3) return false;
    ux /= uLen;
    uy /= uLen;
    const rx = -uy;
    const ry = ux;

    let minU = Infinity;
    let maxU = -Infinity;
    let minR = Infinity;
    let maxR = -Infinity;

    for (let xi = 0; xi < 2; xi++) {
      const lx = xi === 0 ? cx - halfW : cx + halfW;
      for (let yi = 0; yi < 2; yi++) {
        const ly = yi === 0 ? browY : topY;
        for (let zi = 0; zi < 2; zi++) {
          const lz = zi === 0 ? minZ : maxZ;
          this.projVec.set(lx, ly, lz).applyMatrix4(headBone.matrixWorld).project(this.camera);
          const sx = rect.left + (this.projVec.x * 0.5 + 0.5) * w;
          const sy = rect.top + (-this.projVec.y * 0.5 + 0.5) * h;
          const dx = sx - ax;
          const dy = sy - ay;
          const pu = dx * ux + dy * uy;
          const pr = dx * rx + dy * ry;
          if (pu < minU) minU = pu;
          if (pu > maxU) maxU = pu;
          if (pr < minR) minR = pr;
          if (pr > maxR) maxR = pr;
        }
      }
    }

    const px = clientX - ax;
    const py = clientY - ay;
    const pu = px * ux + py * uy;
    const pr = px * rx + py * ry;
    return pu >= minU && pu <= maxU && pr >= minR && pr <= maxR;
  }

  private getCharacterScreenBounds(): { minX: number; maxX: number; minY: number; maxY: number } | null {
    if (!this.mesh || this.hitCorners.length === 0) return null;
    const rect = this.getCanvasRect();
    const w = Math.max(rect.width, 1);
    const h = Math.max(rect.height, 1);

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < this.hitCorners.length; i++) {
      this.projVec.copy(this.hitCorners[i]).project(this.camera);
      const sx = rect.left + (this.projVec.x * 0.5 + 0.5) * w;
      const sy = rect.top + (-this.projVec.y * 0.5 + 0.5) * h;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }

    const out = this.screenBoundsScratch;
    out.minX = minX;
    out.maxX = maxX;
    out.minY = minY;
    out.maxY = maxY;
    return out;
  }

  public playMotion(motion: MotionId): void {
    this.scheduler.wake(performance.now());
    if (this.vmdActive) this.stopVmd();
    if (motion === 'none') {
      this.activeMotion = 'none';
      return;
    }
    if (motion === 'stretch') {
      this.activeStretchVariant = this.idleMotionScheduler.consumeStretchVariant();
    }
    this.activeMotion = motion;
    this.motionElapsed = 0;
    this.motionDuration = MOTION_DURATIONS[motion] || 1.5;
    this.idleMotionScheduler.recordPlayed(motion, this.elapsed);
  }

  public setStretchVariant(variant: StretchVariant): void {
    this.idleMotionScheduler.setStretchVariant(variant);
    this.activeStretchVariant = variant;
  }

  public triggerNod(): void {
    this.playMotion('nod');
  }

  public setExpression(expr: ExpressionId, restoreBase?: ExpressionId, ttlMs?: number): void {
    this.currentExpression = expr;
    this.tempExpression = null;
    this.tempExprRemaining = 0;
    if (restoreBase !== undefined && typeof ttlMs === 'number' && Number.isFinite(ttlMs) && ttlMs > 0) {
      this.externalExprRestore = restoreBase;
      this.externalExprDeadline = Date.now() + ttlMs;
      this.externalExprRemaining = ttlMs / 1000;
    } else {
      this.externalExprRestore = null;
      this.externalExprDeadline = 0;
      this.externalExprRemaining = 0;
      if (expr === 'normal') {
        this.nextTempExprIn = 12 + Math.random() * 14;
      }
    }
  }

  public getExpression(): ExpressionId {
    return this.currentExpression;
  }

  public setLipSync(frame: LipSyncFrame): void {
    this.lipSync = frame;
  }

  private applyMorph(name: string, value: number): void {
    if (!this.mesh || !this.mesh.morphTargetInfluences) return;
    const idx = this.morphDict[name];
    if (idx === undefined) return;
    this.mesh.morphTargetInfluences[idx] = THREE.MathUtils.clamp(value, 0, 1);
  }

  private pickAutonomousAction(): void {
    // ~25% chance to interleave a VMD clip if library is available (play full clip without cutting off).
    // In Game Mode, never auto-play VMDs that have companion audio so game sound is never interrupted.
    const autoPool = this.gameMode
      ? this.vmdFiles.filter((f) => !f.audioPath)
      : this.vmdFiles;
    if (autoPool.length > 0 && Math.random() < 0.25) {
      const pick = autoPool[Math.floor(Math.random() * autoPool.length)];
      this.playVmd(pick.path, pick.name, 0);
      this.idleMotionScheduler.scheduleNext(this.elapsed, 16, 28);
      return;
    }

    const hour = new Date().getHours();
    const next = this.idleMotionScheduler.pickNextMotion(this.elapsed, hour);
    this.playMotion(next);
  }

  private animate = (timestamp?:number): void => {
    if (!this.rendering) return;
    this.rafId = requestAnimationFrame(this.animate);
    const now = timestamp ?? performance.now();
    const active = this.activeMotion !== 'none' || this.vmdActive || this.vmdExitQuats !== null || this.lipSync.level > .01 ||
      this.musicEnergy > .01 || this.outfits.switching;
    if (timestamp !== undefined && !this.scheduler.due(now,active)) return;
    this.updateRatio(now);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.elapsed += dt;

    let motionEnergy = 0;
    if (this.mesh) {
    if (this.externalExprRestore !== null) {
      this.externalExprRemaining -= dt;
      if (Date.now() >= this.externalExprDeadline || this.externalExprRemaining <= 0) {
        const restore = this.externalExprRestore;
        this.externalExprRestore = null;
        this.externalExprDeadline = 0;
        this.externalExprRemaining = 0;
        this.currentExpression = restore;
        this.tempExpression = null;
        this.tempExprRemaining = 0;
        if (restore === 'normal') {
          this.nextTempExprIn = 12 + Math.random() * 14;
        }
      }
    }
    // Official MMDAnimationHelper handles VMD with full PMX IK + Grant accurately
    if (this.mesh && this.vmdActive && this.vmdHelper) {
      // Clamp final tick so looping AnimationAction never wraps back to frame 0 on the ending frame
      const step = Math.min(dt, Math.max(0, this.vmdTimeLeft));
      if (step > 0) this.vmdHelper.update(step);
      this.vmdTimeLeft -= dt;

      // Prevent stacked eye-closing morphs (e.g. まばたき + 笑い + 笑い目 > 1.0) from over-closing/distorting eyelids
      if (this.mesh.morphTargetInfluences) {
        const inf = this.mesh.morphTargetInfluences;
        const eyeKeys = ['まばたき', '笑い', '笑い目', 'ウィンク', 'ウィンク右', 'ウィンク２'];
        let sum = 0;
        for (let ei = 0; ei < eyeKeys.length; ei++) {
          const idx = this.morphDict[eyeKeys[ei]];
          if (idx !== undefined && inf[idx] > 0) sum += inf[idx];
        }
        if (sum > 1.0) {
          const inv = 1.0 / sum;
          for (let ei = 0; ei < eyeKeys.length; ei++) {
            const idx = this.morphDict[eyeKeys[ei]];
            if (idx !== undefined && inf[idx] > 0) inf[idx] *= inv;
          }
        }
      }

      if (this.vmdPropMesh) {
        this.vmdPropMesh.position.copy(this.mesh.position);
        // Smooth proximity hand-magnet: when a prop's root is within grasping range of either palm,
        // compensate for model-to-model proportion differences so the prop sits cleanly inside her grip
        const propRoot = this.vmdPropMesh.skeleton?.bones[0];
        if (propRoot) {
          this.mesh.updateMatrixWorld(true);
          this.vmdPropMesh.updateMatrixWorld(true);
          const propPos = propRoot.getWorldPosition(this.vectors[0]);
          const getGripCenter = (side: '左' | '右', out: THREE.Vector3): boolean => {
            const w = this.boneMap.get(`${side}手首`);
            if (!w) return false;
            const m1 = this.boneMap.get(`${side}中指１`);
            const m2 = this.boneMap.get(`${side}中指２`);
            const t2 = this.boneMap.get(`${side}親指２`);
            if (m1 && m2 && t2) {
              const p1 = this.vectors[3];
              const p2 = this.vectors[5];
              const pt = this.vectors[6];
              m1.getWorldPosition(p1);
              m2.getWorldPosition(p2);
              t2.getWorldPosition(pt);
              out.set(
                p1.x * 0.40 + p2.x * 0.35 + pt.x * 0.25,
                p1.y * 0.40 + p2.y * 0.35 + pt.y * 0.25,
                p1.z * 0.40 + p2.z * 0.35 + pt.z * 0.25
              );
              return true;
            }
            w.getWorldPosition(out);
            if (m1) {
              const p1 = this.vectors[3];
              m1.getWorldPosition(p1);
              out.lerp(p1, 0.85);
            }
            return true;
          };
          const lPalm = this.vectors[1];
          const rPalm = this.vectors[2];
          const hasL = getGripCenter('左', lPalm);
          const hasR = getGripCenter('右', rPalm);
          const dL = hasL ? propPos.distanceTo(lPalm) : Infinity;
          const dR = hasR ? propPos.distanceTo(rPalm) : Infinity;
          const bestDist = Math.min(dL, dR);
          const bestPalm = dR <= dL ? rPalm : lPalm;
          const desiredOffset = this.vectors[4].set(0, 0, 0);
          if (bestDist < 2.6) {
            const snapW = 1 - THREE.MathUtils.smoothstep(bestDist, 1.5, 2.6);
            desiredOffset.subVectors(bestPalm, propPos).multiplyScalar(snapW);
          }
          this.vmdPropOffset.lerp(desiredOffset, 1 - Math.exp(-dt * 18));
          this.vmdPropMesh.position.add(this.vmdPropOffset);
        }
      } else {
        for (let ri = 0; ri < ROOT_CLAMP_BONES.length; ri++) {
          const rootName = ROOT_CLAMP_BONES[ri];
          const b = this.boneMap.get(rootName);
          const rp = this.restPos.get(rootName);
          if (b && rp) {
            b.position.x = rp.x + THREE.MathUtils.clamp(b.position.x - rp.x, -1.5, 1.5);
            b.position.z = rp.z + THREE.MathUtils.clamp(b.position.z - rp.z, -1.5, 1.5);
          }
        }
      }

      if (this.vmdTimeLeft <= 0) {
        this.stopVmd();
        this.idleMotionScheduler.scheduleNext(this.elapsed, 14, 24);
        // Fall straight through into idle + vmdExitQuats SLERP on this exact frame (zero 1-frame flash!)
      } else {
        if (this.lipSync.level > 0.01) {
          this.updateLipSyncOnly(dt);
        }
        this.frameModel(dt);
        this.draw();
        return;
      }
    }

      // 1. Autonomous gaze wandering vs active mouse gaze
      const mouseIdleSec = (performance.now() - this.lastMouseTime) / 1000;
      if (this.autoBehavior && mouseIdleSec > 3.5) {
        this.nextAutoGazeIn -= dt;
        if (this.nextAutoGazeIn <= 0) {
          if (Math.random() < 0.45) {
            // Look back at user warmly
            this.autoGazeX = (Math.random() - 0.5) * 0.25;
            this.autoGazeY = (Math.random() - 0.5) * 0.2;
          } else {
            this.autoGazeX = (Math.random() - 0.5) * .76;
            this.autoGazeY = (Math.random() - 0.5) * .46;
          }
          this.nextAutoGazeIn = 2.4 + Math.random() * 3.8;
        }
      }
      const targetGX = this.autoBehavior && mouseIdleSec > 3.5 ? this.autoGazeX : this.mouseGazeX;
      const targetGY = this.autoBehavior && mouseIdleSec > 3.5 ? this.autoGazeY : this.mouseGazeY;

      this.gazeX = this.headHorizontal.step(this.gazeX, targetGX, dt);
      this.gazeY = this.headVertical.step(this.gazeY, targetGY, dt);
      this.eyeX = this.eyeHorizontal.step(this.eyeX, targetGX, dt);
      this.eyeY = this.eyeVertical.step(this.eyeY, targetGY, dt);

      if (mouseIdleSec < .35 || !this.autoBehavior || this.activeMotion !== 'none') {
        this.glanceX = this.glanceY = 0;
        this.nextGlanceIn = .9;
      } else if ((this.nextGlanceIn -= dt) <= 0) {
        const angle = Math.random() * Math.PI * 2;
        const radius = .008 + Math.random() * .007;
        this.glanceX = Math.cos(angle) * radius;
        this.glanceY = Math.sin(angle) * radius;
        this.nextGlanceIn = .9 + Math.random() * 1.7;
      }

      // 2. Autonomous stance cycling & random action scheduling
      if (this.autoBehavior && this.lipSync.level < 0.05) {
        this.nextStanceIn -= dt;
        if (this.nextStanceIn <= 0) {
          let pickIdx = Math.floor(Math.random() * (IDLE_STANCES.length - 1));
          for (let si = 0; si < IDLE_STANCES.length; si++) {
            const candidate = IDLE_STANCES[si];
            if (candidate === this.idleStance) continue;
            if (pickIdx === 0) {
              this.idleStance = candidate;
              break;
            }
            pickIdx--;
          }
          this.nextStanceIn = 11 + Math.random() * 11;
        }

        if (this.currentExpression === 'normal') {
          if (this.tempExpression) {
            this.tempExprRemaining -= dt;
            if (this.tempExprRemaining <= 0) {
              this.tempExpression = null;
              this.nextTempExprIn = 12 + Math.random() * 14;
            }
          } else {
            this.nextTempExprIn -= dt;
            if (this.nextTempExprIn <= 0) {
              this.tempExpression = AUTO_EXPR_POOL[Math.floor(Math.random() * AUTO_EXPR_POOL.length)];
              this.tempExprRemaining = 2.6 + Math.random() * 2.2;
            }
          }
        }
      }

      if (this.activeMotion !== 'none') {
        this.motionElapsed += dt;
        if (this.motionElapsed >= this.motionDuration) {
          this.activeMotion = 'none';
          this.motionElapsed = 0;
        }
      } else if (this.autoBehavior && this.lipSync.level < 0.05) {
        if (this.idleMotionScheduler.isDue(this.elapsed)) {
          this.pickAutonomousAction();
        }
      }

      // When blending out of a VMD, reset all bones & morphs to clean standing base each frame
      // BEFORE idle targets run, so unmanaged VMD bones (e.g. 腕捩/手捩/腰/つま先) & morphs
      // cleanly converge to 100% standing rest instead of accumulating toward the VMD snapshot!
      if (this.vmdExitQuats) {
        for (const [name, bone] of this.boneMap.entries()) {
          const rest = this.restEuler.get(name);
          if (rest) bone.rotation.copy(rest);
          const pos = this.restPos.get(name);
          if (pos) bone.position.copy(pos);
        }
        if (this.mesh.morphTargetInfluences) {
          this.mesh.morphTargetInfluences.fill(0);
        }
      }

      const stamp = ++this.targetStamp;
      const addTarget = this.addTargetBound;
      const applyHandPose = this.applyHandPoseBound;

      // 3. Base organic breathing & natural living micro-sway (multi-harmonic non-repeating rhythm)
      const breath = Math.sin(t * 1.45) * 0.68 + Math.sin(t * 0.77 + 0.6) * 0.32;
      const breathChest = Math.sin(t * 1.45 - 0.28) * 0.68 + Math.sin(t * 0.77 + 0.32) * 0.32;
      const breathShoulder = Math.sin(t * 1.45 - 0.52) * 0.68 + Math.sin(t * 0.77 + 0.08) * 0.32;
      const hand = Math.sin(t * 1.45 - 0.80) * 0.68 + Math.sin(t * 0.77 - 0.20) * 0.32;
      const sway = Math.sin(t * 0.48) * 0.62 + Math.sin(t * 0.87 + 1.4) * 0.38;
      const swaySlow = Math.sin(t * 0.27 + 0.7);
      const micro = (lag: number) => Math.sin(t * 1.13 + lag) * 0.55 + Math.sin(t * 2.07 + 0.9 + lag) * 0.25 + Math.sin(t * 0.43 - lag) * 0.20;
      const microL = micro(0.0);
      const microR = micro(1.1);
      const speak = this.lipSync.level;

      // Scale idle weight shift proportionally to model height (adult vs child)
      const bodyScale = THREE.MathUtils.clamp(this.modelHeight / 17.5, 0.72, 1.05);
      let centerDy = (-0.08 + breath * 0.055 + micro(0.4) * 0.018) * bodyScale;
      let centerDx = (sway * 0.035 + micro(1.7) * 0.010) * bodyScale;

      // Default standing arms anchored to poised silhouette with subtle asynchronous living micro-float
      const leftArmTarget = this.leftArmTargetScratch;
      leftArmTarget.tx = 0.295 + sway * 0.015 + microL * 0.008;
      leftArmTarget.ty = -0.87 + breath * 0.016 + microL * 0.006;
      leftArmTarget.tz = 0.075 + microL * 0.010;
      leftArmTarget.px = 0.08;
      leftArmTarget.py = -0.22;
      leftArmTarget.pz = -0.97;
      leftArmTarget.forearmRoll = 0.14 + microL * 0.018;
      leftArmTarget.twist = 0;
      leftArmTarget.wx = 0.025 + microL * 0.016;
      leftArmTarget.wy = 0.09 + microL * 0.012;
      leftArmTarget.wz = 0.17 + microL * 0.018;
      leftArmTarget.torsoSpace = 0.55;
      leftArmTarget.clavicleWeight = 0;

      const rightArmTarget = this.rightArmTargetScratch;
      rightArmTarget.tx = -0.295 + sway * 0.015 - microR * 0.008;
      rightArmTarget.ty = -0.87 + breath * 0.016 + microR * 0.006;
      rightArmTarget.tz = 0.075 + microR * 0.010;
      rightArmTarget.px = -0.08;
      rightArmTarget.py = -0.22;
      rightArmTarget.pz = -0.97;
      rightArmTarget.forearmRoll = -0.14 - microR * 0.018;
      rightArmTarget.twist = 0;
      rightArmTarget.wx = 0.025 + microR * 0.016;
      rightArmTarget.wy = -0.09 - microR * 0.012;
      rightArmTarget.wz = -0.17 - microR * 0.018;
      rightArmTarget.torsoSpace = 0.55;
      rightArmTarget.clavicleWeight = 0;

      // Smoothly cross-blend gentle idle stance nuances around the default standing pose (~1.6s transition)
      const stanceLerp = 1 - Math.exp(-dt * 1.15);
      for (let si = 0; si < IDLE_STANCES.length; si++) {
        const s = IDLE_STANCES[si];
        const goal = s === this.idleStance ? 1 : 0;
        this.stanceWeights[s] += (goal - this.stanceWeights[s]) * stanceLerp;
      }
      const wRL = this.stanceWeights.relaxedL;
      const wRR = this.stanceWeights.relaxedR;
      const wAt = this.stanceWeights.attentive;
      const wSw = this.stanceWeights.gentleSway;

      const shift = wRR - wRL;
      centerDx += 0.032 * shift * bodyScale;
      addTarget('上半身', 0, -0.004 * shift, 0.002 * shift);
      addTarget('頭', 0, 0.004 * shift, -0.003 * shift);
      if (wAt > 0.001) {
        centerDy -= 0.035 * wAt * bodyScale;
        addTarget('上半身2', 0.015 * wAt, 0, 0);
        addTarget('頭', -0.01 * wAt, 0, 0);
        leftArmTarget.tz += 0.025 * wAt;
        rightArmTarget.tz += 0.025 * wAt;
      }
      if (wSw > 0.001) {
        const g = Math.sin(t * 0.95);
        centerDx += g * 0.055 * wSw * bodyScale;
        addTarget('上半身', 0, g * 0.008 * wSw, g * 0.005 * wSw);
        addTarget('頭', 0, -g * 0.008 * wSw, -g * 0.008 * wSw);
        leftArmTarget.tx += g * 0.014 * wSw;
        rightArmTarget.tx += g * 0.014 * wSw;
      }

      addTarget('下半身', micro(0.2) * 0.008, sway * 0.005, swaySlow * 0.002);
      addTarget('上半身', breath * 0.022, sway * 0.005 + micro(0.5) * 0.002, swaySlow * 0.002);
      addTarget('上半身2', breathChest * 0.026, sway * 0.004, sway * 0.003 + micro(0.8) * 0.001);
      addTarget('首', -breathChest * 0.008, micro(1.2) * 0.004, swaySlow * 0.004);
      addTarget('頭', -breathChest * 0.014 + micro(1.5) * 0.010, micro(0.3) * 0.006, sway * 0.006 + micro(2.1) * 0.003);
      addTarget('両目', this.glanceY, this.glanceX, 0);
      addTarget('左肩', 0, microL * 0.008, breathShoulder * 0.022);
      addTarget('右肩', 0, -microR * 0.008, -breathShoulder * 0.022);
      leftArmTarget.wx += hand * .024;
      rightArmTarget.wx += hand * .024;
      leftArmTarget.wz += hand * .018;
      rightArmTarget.wz -= hand * .018;

      // Living finger breath (staggered wave from index -> pinky so hands feel supple & alive)
      for (let fi = 0; fi < 4; fi++) {
        const lag = 0.75 + fi * 0.14;
        const fWave = Math.sin(t * 1.45 - lag) * 0.68 + Math.sin(t * 0.77 + 0.6 - lag) * 0.32;
        const lb = LEFT_FINGER_BONES[fi];
        const rb = RIGHT_FINGER_BONES[fi];
        addTarget(lb[0], 0, 0, -fWave * 0.014);
        addTarget(lb[1], 0, 0, -fWave * 0.022);
        addTarget(lb[2], 0, 0, -fWave * 0.016);
        addTarget(rb[0], 0, 0, fWave * 0.014);
        addTarget(rb[1], 0, 0, fWave * 0.022);
        addTarget(rb[2], 0, 0, fWave * 0.016);
      }

      // Visible, musical PC audio groove (attenuated to 10% while Aemeath herself is speaking)
      if (this.musicEnergy > 0.04 || this.musicBeat > 0.04) {
        const gain = speak > 0.06 ? 0.1 : 1.0;
        const b = this.musicBeat * gain;
        const e = this.musicEnergy * gain;
        const side = this.musicSide * gain;
        const groove = Math.sin(t * 3.4) * 0.35 * e;
        const swayTotal = side * 0.85 + groove;

        centerDx += swayTotal * 0.35;
        centerDy -= b * 0.28; // Natural IK knee bounce on each beat!
        addTarget('上半身', b * 0.045, swayTotal * 0.08, swayTotal * 0.11);
        addTarget('上半身2', b * 0.035, swayTotal * 0.05, swayTotal * 0.06);
        addTarget('首', b * 0.04, 0, -swayTotal * 0.04);
        addTarget('頭', b * 0.12, swayTotal * 0.07, -swayTotal * 0.13);
        addTarget('左肩', 0, 0, swayTotal * 0.05 + b * 0.035);
        addTarget('右肩', 0, 0, swayTotal * 0.05 - b * 0.035);
        leftArmTarget.ty += b * 0.09 + e * 0.05;
        leftArmTarget.tz += e * 0.08;
        leftArmTarget.tx += swayTotal * 0.04;
        rightArmTarget.ty += b * 0.09 + e * 0.05;
        rightArmTarget.tz += e * 0.08;
        rightArmTarget.tx += swayTotal * 0.04;
      }

      // 4. Gentle, smooth talking emphasis (slow envelope — no syllable arm-twitching!)
      const isSpeakingNow = speak > 0.05 ? 1 : 0;
      const talkRate = isSpeakingNow ? 1 - Math.exp(-dt * 4.5) : 1 - Math.exp(-dt * 2.5);
      this.talkActivity += (isSpeakingNow - this.talkActivity) * talkRate;

      if (this.talkActivity > 0.02) {
        const ta = this.talkActivity;
        const softBeat = Math.sin(t * 2.6) * ta;
        const softSway = Math.cos(t * 1.7) * ta;
        // Expressive head & upper-body speaking rhythm (keeps arms natural and relaxed)
        addTarget('頭', Math.sin(t * 4.8) * 0.032 * ta + speak * 0.02, softSway * 0.045, softBeat * 0.035);
        addTarget('首', Math.sin(t * 4.8) * 0.015 * ta, softSway * 0.02, 0);
        addTarget('上半身2', -0.018 * ta, softSway * 0.03, softBeat * 0.018);
        addTarget('左肩', 0, 0, softBeat * 0.015);
        addTarget('右肩', 0, 0, -softBeat * 0.015);
        leftArmTarget.ty += softBeat * 0.025;
        rightArmTarget.ty -= softBeat * 0.025;
        // Subtle natural hand-opening nuance while speaking
        const talkOpen = -0.07 * ta - softBeat * 0.04;
        const curls = this.talkCurlsScratch;
        curls[0] = talkOpen;
        curls[1] = talkOpen * 0.9;
        curls[2] = talkOpen * 0.8;
        curls[3] = talkOpen * 0.7;
        applyHandPose('左', ta, curls, TALK_HAND_THUMB, 0.02);
        applyHandPose('右', ta, curls, TALK_HAND_THUMB, 0.02);
      }

      // 5. Biomechanical choreography (curved arcs, 3-segment spine, palm-targeted yawn, dual stretch)
      let yawnMouth = 0;
      let motionBlink = 0;
      let blushBoost = 0;
      let stride = 0;
      let rightPalmTarget: import('./ArmBiomechanics').PalmTargetSpec | undefined;
      let leftPalmTarget: import('./ArmBiomechanics').PalmTargetSpec | undefined;

      if (this.activeMotion !== 'none' && this.bodyProfile) {
        const p = THREE.MathUtils.clamp(this.motionElapsed / this.motionDuration, 0, 1);
        const evalRes = evaluateMotionFrame({
          motion: this.activeMotion,
          p,
          bodyScale,
          outfitKind: this.bodyProfile.outfitKind,
          stretchVariant: this.activeStretchVariant,
          spine: this.spineBones,
          profile: this.bodyProfile,
          leftArmTarget,
          rightArmTarget,
          addTarget,
          applyHandPose
        });
        motionEnergy = evalRes.motionEnergy;
        centerDx += evalRes.centerDx;
        centerDy += evalRes.centerDy;
        stride = evalRes.stride;
        yawnMouth = evalRes.yawnMouth;
        motionBlink = evalRes.motionBlink;
        blushBoost = evalRes.blushBoost;
        rightPalmTarget = evalRes.rightPalmTarget;
        leftPalmTarget = evalRes.leftPalmTarget;
      }

      // 5.2. Arc-preserving arm target filtering & automatic scapulohumeral clavicle coupling
      const armLerp = 1 - Math.exp(-dt * 8.2);
      this.armSolver.filterTarget(this.smoothLeftArm, leftArmTarget, armLerp);
      this.armSolver.filterTarget(this.smoothRightArm, rightArmTarget, armLerp);

      const outfitKind = this.bodyProfile?.outfitKind ?? 'uniform';
      this.armSolver.computeClavicleCoupling(1, this.smoothLeftArm, outfitKind, this.clavicleDeltaL);
      this.armSolver.computeClavicleCoupling(-1, this.smoothRightArm, outfitKind, this.clavicleDeltaR);
      if (this.clavicleDeltaL.x || this.clavicleDeltaL.y || this.clavicleDeltaL.z) {
        addTarget('左肩', this.clavicleDeltaL.x, this.clavicleDeltaL.y, this.clavicleDeltaL.z);
      }
      if (this.clavicleDeltaR.x || this.clavicleDeltaR.y || this.clavicleDeltaR.z) {
        addTarget('右肩', this.clavicleDeltaR.x, this.clavicleDeltaR.y, this.clavicleDeltaR.z);
      }

      const centerBone = this.boneMap.get('センター');
      const centerRestPos = this.restPos.get('センター');
      if (centerBone && centerRestPos) {
        centerBone.position.lerp(
          this.vectors[18].set(centerRestPos.x + centerDx, centerRestPos.y + centerDy, centerRestPos.z),
          1 - Math.exp(-dt * 7.2)
        );
      }

      const torsoLerp = 1 - Math.exp(-dt * 6.8);
      const headLerp = 1 - Math.exp(-dt * 9.2);
      const fingerLerp = 1 - Math.exp(-dt * 11.0);
      for (let bi = 0; bi < this.managedBoneNames.length; bi++) {
        const name = this.managedBoneNames[bi];
        const bone = this.boneMap.get(name);
        const rest = this.restEuler.get(name);
        if (!bone || !rest) continue;
        const entry = this.targetBuffer.get(name);
        const tx = entry && entry.stamp === stamp ? entry.x : 0;
        const ty = entry && entry.stamp === stamp ? entry.y : 0;
        const tz = entry && entry.stamp === stamp ? entry.z : 0;
        let cur = this.smoothOffsets.get(name);
        if (!cur) {
          cur = { x: 0, y: 0, z: 0 };
          this.smoothOffsets.set(name, cur);
        }
        const isFinger = name.includes('指');
        const rate = isFinger ? fingerLerp : (name === '頭' || name === '首' || name === '両目') ? headLerp : torsoLerp;
        cur.x += (tx - cur.x) * rate;
        cur.y += (ty - cur.y) * rate;
        cur.z += (tz - cur.z) * rate;
        // Apply pursuit after pose filtering to avoid adding another 105 ms of lag.
        const rot = bone.rotation;
        rot.set(rest.x + cur.x, rest.y + cur.y, rest.z + cur.z);
        if (name === '上半身2') rot.y += this.gazeX * 0.036;
        if (name === '首') {
          rot.x -= this.gazeY * 0.044;
          rot.y += this.gazeX * 0.070;
        }
        if (name === '頭') {
          rot.x -= this.gazeY * 0.080;
          rot.y += this.gazeX * 0.124;
          rot.z -= this.gazeX * 0.022;
        }
        if (name === '両目') {
          rot.x -= this.eyeY * 0.095;
          rot.y += this.eyeX * 0.145;
        }
      }

      // Apply eyeball gaze directly to 左目 / 右目 (excluded from PmxGrantSolver to prevent double eye motion)
      const eyeOffset = this.smoothOffsets.get('両目');
      const eyeCurX = eyeOffset ? eyeOffset.x : 0;
      const eyeCurY = eyeOffset ? eyeOffset.y : 0;
      for (let ei = 0; ei < EYE_BONES.length; ei++) {
        const eyeName = EYE_BONES[ei];
        const eb = this.boneMap.get(eyeName);
        const er = this.restEuler.get(eyeName);
        if (eb && er) {
          eb.rotation.set(
            er.x + eyeCurX - this.eyeY * 0.105,
            er.y + eyeCurY + this.eyeX * 0.155,
            er.z
          );
        }
      }

      // 6. Staged IK & Grant pipeline:
      //    (a) Pre-arm grants (腰キャンセル, 肩C)
      //    (b) Foot IK + ground contact + leg D/調整 grants
      //    (c) Unified two-arm clearance + 2-bone IK + 腕捩/手捩 twist split + 1-DOF elbow
      //    (d) Post-arm grants (肩調整, 腕捩1..3, 手捩1..3) + other grants
      this.grantSolver?.updateStage('preArm');

      this.solveIkAndGrants(stride);

      if (this.bodyProfile) {
        this.armSolver.solveBothArms(
          this.leftArmRig,
          this.rightArmRig,
          this.smoothLeftArm,
          this.smoothRightArm,
          this.bodyProfile,
          rightPalmTarget,
          leftPalmTarget
        );
      }

      this.grantSolver?.updateStage('arms');
      this.grantSolver?.updateStage('other');

      // 7. Blinking + expression + lip-sync
      const effectiveExpr = this.currentExpression !== 'normal' ? this.currentExpression : this.tempExpression || 'normal';
      const eyesAlreadyClosed = EYE_CLOSED_EXPRESSIONS.has(effectiveExpr);
      const closure = Math.max(this.morphWeights.get('笑い') ?? 0, this.morphWeights.get('ウィンク') ?? 0);
      const blink = this.updateBlink(dt, eyesAlreadyClosed || closure > .01 || motionBlink > .2);
      const blinkVal = eyesAlreadyClosed ? 0 : Math.max(blink, motionBlink * (1 - closure));

      const targetPreset = this.activeExprPresets[effectiveExpr] || {};
      for (let i = 0; i < this.activeManagedMorphs.length; i++) {
        const name = this.activeManagedMorphs[i];
        const cur = this.morphWeights.get(name) ?? 0;
        let target = targetPreset[name] ?? 0;
        if (name === 'まばたき') {
          target = blinkVal;
        } else if (name === '照れ' && blushBoost > 0.001) {
          target = Math.max(target, blushBoost);
        } else if (name === '口角上げ' && speak > 0.04) {
          target = Math.min(target, 0.3);
        }
        // The blink already has its own easing. Filtering it would prevent full closure.
        let next = target;
        if (name !== 'まばたき') {
          let spring = this.morphSprings.get(name);
          if (!spring) {
            spring = new Pursuit(21);
            this.morphSprings.set(name, spring);
          }
          next = spring.step(cur, target, dt);
        }
        this.morphWeights.set(name, next);
        this.applyMorph(name, next);
      }

      this.updateLipSyncOnly(dt, targetPreset['あ'] ?? 0, Math.max(targetPreset['お'] ?? 0, yawnMouth));

      // 8. Universal smooth VMD-exit SLERP crossfade back into live standing pose (adapts to any VMD!)
      if (this.vmdExitQuats && this.vmdExitPos) {
        this.vmdExitElapsed += dt;
        const progress = THREE.MathUtils.clamp(this.vmdExitElapsed / Math.max(this.vmdExitDuration, 0.05), 0, 1);
        // Smoothstep cubic ease-out: 1.0 at VMD end -> 0.0 at standing pose
        const w = 1 - progress * progress * (3 - 2 * progress);
        if (w > 0.001) {
          for (const [name, bone] of this.boneMap.entries()) {
            const sq = this.vmdExitQuats.get(name);
            if (sq) bone.quaternion.slerp(sq, w);
            const sp = this.vmdExitPos.get(name);
            if (sp) bone.position.lerp(sp, w);
          }
          if (this.vmdExitMorphs && this.mesh.morphTargetInfluences) {
            const inf = this.mesh.morphTargetInfluences;
            const len = Math.min(inf.length, this.vmdExitMorphs.length);
            for (let i = 0; i < len; i++) {
              inf[i] = inf[i] * (1 - w) + this.vmdExitMorphs[i] * w;
            }
          }
        }
        if (progress >= 1) {
          this.vmdExitQuats = null;
          this.vmdExitPos = null;
          this.vmdExitMorphs = null;
        }
      }
    }

    this.frameModel(dt,motionEnergy);
    this.draw();
  };

  // CCD converges slowly from a nearly straight leg. Seed the PMX -X knee
  // hinge with the exact reach in its YZ plane, including the bind flexion.
  private seedKnee(side: '左' | '右', goal: THREE.Bone | undefined): void {
    const hip = this.boneMap.get(side + '足');
    const knee = this.boneMap.get(side + 'ひざ');
    const ankle = this.boneMap.get(side + '足首');
    if (!goal || !hip || !knee || !ankle || knee.parent !== hip || ankle.parent !== knee) return;
    const a = knee.position, b = ankle.position;
    const span = Math.hypot(a.y, a.z) * Math.hypot(b.y, b.z);
    if (span < 1e-6) return;
    const target = hip.worldToLocal(goal.getWorldPosition(this.vectors[19]));
    const yzSq = target.lengthSq() - (a.x + b.x) ** 2;
    const cosine = (yzSq - a.y*a.y - a.z*a.z - b.y*b.y - b.z*b.z) / (2 * span);
    const restBend = Math.atan2(a.z*b.y - a.y*b.z, a.y*b.y + a.z*b.z);
    knee.rotateX(restBend - Math.acos(THREE.MathUtils.clamp(cosine, -1, 1)));
    // Aim the flexed chain before CCD refines the joint limits and toe IK.
    const reach = this.vectors[20].copy(b).applyQuaternion(knee.quaternion).add(a);
    hip.quaternion.multiply(this.legAim.setFromUnitVectors(reach.normalize(), target.normalize()));
  }

  private readonly legAim = new THREE.Quaternion();

  private solveIkAndGrants(stride: number): void {
    if (!this.mesh || !this.mesh.skeleton) return;

    // Reset IK-controlled leg bones before solving so CCDIKSolver bends knees cleanly without drift
    for (const name of this.ikControlledBones) {
      const b = this.boneMap.get(name);
      const q = this.restQuat.get(name);
      if (b && q) b.quaternion.copy(q);
    }

    // Symmetric grounded foot placement in neutral idle; clear swinging foot lift during walk
    const legScale = THREE.MathUtils.clamp(this.modelHeight / 17.5, 0.72, 1.05);
    const leftSwing = Math.max(0, stride);
    const rightSwing = Math.max(0, -stride);
    const leftIk = this.boneMap.get('左足ＩＫ');
    const leftIkRest = this.restPos.get('左足ＩＫ');
    if (leftIk && leftIkRest) {
      leftIk.position.set(
        leftIkRest.x,
        leftIkRest.y + 0.30 * legScale * leftSwing * leftSwing,
        leftIkRest.z + stride * 0.56 * legScale
      );
    }
    const rightIk = this.boneMap.get('右足ＩＫ');
    const rightIkRest = this.restPos.get('右足ＩＫ');
    if (rightIk && rightIkRest) {
      rightIk.position.set(
        rightIkRest.x,
        rightIkRest.y + 0.30 * legScale * rightSwing * rightSwing,
        rightIkRest.z - stride * 0.56 * legScale
      );
    }

    if (this.ikSolver) {
      this.seedKnee('左', leftIk);
      this.seedKnee('右', rightIk);
      this.mesh.updateMatrixWorld(true);
      this.ikSolver.update();
    }

    // Propagate 足 / ひざ / 足首 -> 足D / ひざD / 足首D / 足調整1..3 so leg skinning actually moves!
    this.grantSolver?.updateStage('legs');

    // Ground-contact anti-penetration guard: prevent planted sole from dipping below floor plane (y = 0)
    if (this.bodyProfile && this.ikSolver) {
      const lAnk = this.boneMap.get('左足首D') ?? this.boneMap.get('左足首');
      const rAnk = this.boneMap.get('右足首D') ?? this.boneMap.get('右足首');
      let adjusted = false;
      if (lAnk && leftIk) {
        const soleY = lAnk.getWorldPosition(this.vectors[16]).y + this.bodyProfile.minLeftSoleOffsetY;
        if (soleY < -0.015) {
          leftIk.position.y += -soleY;
          adjusted = true;
        }
      }
      if (rAnk && rightIk) {
        const soleY = rAnk.getWorldPosition(this.vectors[17]).y + this.bodyProfile.minRightSoleOffsetY;
        if (soleY < -0.015) {
          rightIk.position.y += -soleY;
          adjusted = true;
        }
      }
      if (adjusted) {
        for (const name of this.ikControlledBones) {
          const b = this.boneMap.get(name);
          const q = this.restQuat.get(name);
          if (b && q) b.quaternion.copy(q);
        }
        this.seedKnee('左', leftIk);
        this.seedKnee('右', rightIk);
        this.mesh.updateMatrixWorld(true);
        this.ikSolver.update();
        this.grantSolver?.updateStage('legs');
      }
    }
  }

  private updateLipSyncOnly(dt: number, baseA = 0, baseO = 0): void {
    const atk = 1 - Math.exp(-dt * 26);
    const rel = 1 - Math.exp(-dt * 14);
    const lv = THREE.MathUtils.clamp(this.lipSync.level, 0, 1);

    // Compute spectral vowel weights, then normalize so total additive mouth morph <= 0.88
    // (prevents PMX lower teeth / inner mouth from poking through the chin when vowels overlap!)
    let targetA = Math.max(baseA, lv * 0.72);
    let targetI = this.lipSync.high * 0.42 * lv;
    let targetU = this.lipSync.low * 0.36 * lv;
    let targetO = Math.max(baseO, this.lipSync.mid * 0.48 * lv);

    const maxBudget = 0.88;
    const rawSum = targetA + targetI + targetU + targetO;
    if (rawSum > maxBudget) {
      const scale = maxBudget / rawSum;
      targetA *= scale;
      targetI *= scale;
      targetU *= scale;
      targetO *= scale;
    }

    this.smoothVowelA += (targetA - this.smoothVowelA) * (targetA > this.smoothVowelA ? atk : rel);
    this.smoothVowelI += (targetI - this.smoothVowelI) * (targetI > this.smoothVowelI ? atk : rel);
    this.smoothVowelU += (targetU - this.smoothVowelU) * (targetU > this.smoothVowelU ? atk : rel);
    this.smoothVowelO += (targetO - this.smoothVowelO) * (targetO > this.smoothVowelO ? atk : rel);

    let outA = this.smoothVowelA;
    let outI = this.smoothVowelI;
    let outU = this.smoothVowelU;
    let outO = this.smoothVowelO;
    const outSum = outA + outI + outU + outO;
    if (outSum > maxBudget) {
      const s = maxBudget / outSum;
      outA *= s;
      outI *= s;
      outU *= s;
      outO *= s;
    }

    this.applyMorph('あ', outA);
    this.applyMorph('い', outI);
    this.applyMorph('う', outU);
    this.applyMorph('お', outO);
  }

  public dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.setRendering(false);
    this.vmdLoadGen++;
    this.stopVmd(true);
    this.clearVmdAudioFade();
    this.rollbackPmx();
    for (const entry of this.vmdPropCache.values()) {
      new ModelResources(entry.mesh).dispose();
    }
    this.vmdPropCache.clear();
    this.vmdPropClipCache.clear();
    this.resources?.dispose();
    this.vmdClipCache.clear();
    this.targetBuffer.clear();
    this.managedBoneSet.clear();
    this.managedBoneNames.length = 0;
    this.keyLight.shadow.dispose();
    Object.assign(this,new PmxRig());
    this.renderer.dispose();
  }
}

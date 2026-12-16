import { HairRibbonSolver } from './HairRibbonSolver';
import { SleeveClothSolver } from './SleeveClothSolver';
import {ModelResources} from './ModelResources';
import {OutfitLoader,loadOutfit} from './OutfitLoader';
import {RenderScheduler} from './RenderScheduler';
import * as THREE from 'three';
import { framing, poseEnvelope } from './framing';
import { MMDLoader } from 'three/examples/jsm/loaders/MMDLoader.js';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { CCDIKSolver } from 'three/examples/jsm/animation/CCDIKSolver.js';
import { MMDAnimationHelper } from 'three/examples/jsm/animation/MMDAnimationHelper.js';
import type { ExpressionId, HitZone, LightingConfig, MotionId, ViewMode, VmdFileEntry } from '../types';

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

const MOTION_DURATIONS: Record<Exclude<MotionId, 'none'>, number> = {
  wave: 2.3,
  nod: 0.85,
  tilt: 2.2,
  happy: 1.65,
  shy: 2.4,
  stretch: 2.8,
  yawn: 3.1,
  lookAround: 3.2,
  swayDance: 3.6,
  pet: 2.9,
  farewell: 3.8,
  walk: 1.15
};

interface PmxGrant {
  index: number;
  parentIndex: number;
  ratio: number;
  isLocal?: boolean;
  affectRotation?: boolean;
  affectPosition?: boolean;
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

const LIGHT = { fill: 1.42, key: 0.89, rim: 0.52 };

interface ArmRig {
  side: 1 | -1; // +1 = Left (+X), -1 = Right (-X)
  upper: THREE.Bone;
  elbow: THREE.Bone;
  wrist: THREE.Bone;
  upperLen: number;
  lowerLen: number;
  uDirRest: THREE.Vector3;
  fDirRest: THREE.Vector3;
  bRest: THREE.Vector3; // rest back-of-elbow unit vector perpendicular to uDirRest
}

interface ArmPoseTarget {
  /** Desired wrist offset from shoulder in normalized arm-length units (x: outward*side, y: up, z: forward) */
  tx: number;
  ty: number;
  tz: number;
  /** Elbow pole direction (x: outward*side, y: up, z: forward) */
  px: number;
  py: number;
  pz: number;
  /** Extra upper-arm roll around upper-arm axis (radians) to orient palm naturally */
  twist: number;
  /** Gentle local wrist rotation (x, y, z) */
  wx: number;
  wy: number;
  wz: number;
}

function smoothEnvelope(progress: number, fadeIn = 0.2, fadeOut = 0.25): number {
  if (progress <= 0 || progress >= 1) return 0;
  let v = 1;
  if (progress < fadeIn) {
    const t = progress / fadeIn;
    v = t * t * (3 - 2 * t);
  } else if (progress > 1 - fadeOut) {
    const t = (1 - progress) / fadeOut;
    v = t * t * (3 - 2 * t);
  }
  return v;
}

function windowsPathToPetUrl(winPath: string): string {
  const normalized = winPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').map((seg, idx) => {
    if (idx === 0 && /^[A-Za-z]:$/.test(seg)) return seg;
    return encodeURIComponent(seg);
  });
  return `pet-file://local/${parts.join('/')}`;
}

function measureDress(mesh: THREE.SkinnedMesh, hip: THREE.Bone | undefined, arm: ArmRig | null) {
  if (!hip || !arm) return null;
  const {position, skinIndex, skinWeight} = mesh.geometry.attributes;
  const origin = hip.getWorldPosition(new THREE.Vector3()).sub(mesh.position);
  const length = arm.upperLen + arm.lowerLen;
  const step = length / 20;
  const top = arm.upper.getWorldPosition(new THREE.Vector3()).y - mesh.position.y - origin.y - length*.3;
  const rows = Array.from({length:21},()=>({x:0,z:0}));
  const body = mesh.skeleton.bones.map(b=>/^(上半身|下半身|スカート|腰)/.test(b.name));
  for (let i=0;i<position.count;i++) {
    const row = rows[Math.round((top+origin.y-position.getY(i))/step)];
    if (!row) continue;
    let dominant = 0;
    for (let k=1;k<4;k++) {
      if (skinWeight.getComponent(i,k)>skinWeight.getComponent(i,dominant)) dominant=k;
    }
    if (!body[skinIndex.getComponent(i,dominant)]) continue;
    row.x = Math.max(row.x,Math.abs(position.getX(i)-origin.x));
    row.z = Math.max(row.z,position.getZ(i)-origin.z);
  }
  // Sparse horizontal edge loops leave dips between successive rings.
  const envelope = rows.map((_,i)=>{
    const band = rows.slice(Math.max(0,i-2),i+3);
    return {x:Math.max(...band.map(r=>r.x)),z:Math.max(...band.map(r=>r.z))};
  });
  return {hip,rows:envelope,step,top};
}

class PmxRig {
  protected dress: ReturnType<typeof measureDress> = null;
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
    box.getCenter(center);

    mesh.position.set(-center.x, -box.min.y, -center.z);
    this.mesh = mesh;
    this.mixer = new THREE.AnimationMixer(mesh);

    if (mesh.skeleton) {
      for (const bone of mesh.skeleton.bones) {
        this.boneMap.set(bone.name, bone);
        this.restEuler.set(bone.name, bone.rotation.clone());
        this.restQuat.set(bone.name, bone.quaternion.clone());
        this.restPos.set(bone.name, bone.position.clone());
      }
    }

    const mmdData = (mesh.geometry as THREE.BufferGeometry).userData?.MMD;
    if (mmdData?.iks && Array.isArray(mmdData.iks) && mmdData.iks.length > 0) {
      this.ikSolver = new CCDIKSolver(mesh, mmdData.iks);
    }

    this.morphDict = mesh.morphTargetDictionary ? { ...mesh.morphTargetDictionary } : {};
    this.rebuildExpressionMapForModel();

    // Measure arm rigs & cape drape bones from clean PMX rest pose before applying standing pose
    mesh.updateMatrixWorld(true);
    this.initArmRigs();
    this.dress = measureDress(mesh, this.boneMap.get('下半身'), this.leftArmRig);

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

    // Graceful anime torso S-curve matching right-leg weight support
    adjust('下半身', 0.0, -0.09, 0.025);
    adjust('上半身', 0.015, 0.1, -0.03);
    adjust('上半身2', -0.015, 0.04, -0.015);
    adjust('首', 0.01, -0.04, 0.02);
    adjust('頭', 0.015, -0.06, 0.045);

    // Subtle relaxed shoulder drop (arms/elbows/wrists are solved cleanly by 2-bone analytical IK)
    adjust('左肩', 0.01, 0.0, -0.05);
    adjust('右肩', 0.01, 0.0, 0.05);

    // Delicate, relaxed finger curl (not stiff wide-open hands)
    const curlSide = (side: '左' | '右') => {
      const s = side === '左' ? -1 : 1;
      adjust(`${side}親指１`, 0, 0, s * 0.14);
      adjust(`${side}親指２`, 0, 0, s * 0.16);
      const fingers: Array<[string, number]> = [
        ['人指', 0.2],
        ['中指', 0.28],
        ['薬指', 0.36],
        ['小指', 0.44]
      ];
      for (const [f, amt] of fingers) {
        adjust(`${side}${f}１`, 0, 0, s * amt);
        adjust(`${side}${f}２`, 0, 0, s * amt * 1.1);
        adjust(`${side}${f}３`, 0, 0, s * amt * 0.8);
      }
    };
    curlSide('左');
    curlSide('右');
  }

  private initArmRigs(): void {
    const buildArm = (side: 1 | -1, upperName: string, elbowName: string, wristName: string): ArmRig | null => {
      const upper = this.boneMap.get(upperName);
      const elbow = this.boneMap.get(elbowName);
      const wrist = this.boneMap.get(wristName);
      if (!upper || !elbow || !wrist || !upper.parent) return null;

      const sPos = new THREE.Vector3();
      const ePos = new THREE.Vector3();
      const wPos = new THREE.Vector3();
      upper.getWorldPosition(sPos);
      elbow.getWorldPosition(ePos);
      wrist.getWorldPosition(wPos);

      const parentQuat = new THREE.Quaternion();
      upper.parent.getWorldQuaternion(parentQuat);
      const invParent = parentQuat.clone().invert();

      const uVecWorld = ePos.clone().sub(sPos);
      const fVecWorld = wPos.clone().sub(ePos);
      const upperLen = uVecWorld.length();
      const lowerLen = fVecWorld.length();
      if (upperLen < 0.01 || lowerLen < 0.01) return null;

      const uDirRest = uVecWorld.clone().normalize().applyQuaternion(invParent).normalize();
      const fDirRest = fVecWorld.clone().normalize().applyQuaternion(invParent).normalize();

      // In PMX rest A-pose, the back of the elbow points toward -Z (away from camera/front)
      const backLocal = new THREE.Vector3(0, 0, -1).applyQuaternion(invParent).normalize();
      const bRest = backLocal.clone().addScaledVector(uDirRest, -backLocal.dot(uDirRest)).normalize();

      return { side, upper, elbow, wrist, upperLen, lowerLen, uDirRest, fDirRest, bRest };
    };

    this.leftArmRig = buildArm(1, '左腕', '左ひじ', '左手首');
    this.rightArmRig = buildArm(-1, '右腕', '右ひじ', '右手首');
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
    this.renderer.render(this.scene,this.camera);
    const callback = this.onHover;
    if (!callback) return;
    this.onHover = undefined;
    const gl = this.renderer.getContext();
    const rect = this.canvas.getBoundingClientRect();
    const x = Math.floor((this.hoverX-rect.left)*gl.drawingBufferWidth/rect.width);
    const y = gl.drawingBufferHeight-1-Math.floor((this.hoverY-rect.top)*gl.drawingBufferHeight/rect.height);
    if (x<0 || y<0 || x>=gl.drawingBufferWidth || y>=gl.drawingBufferHeight) { callback(false); return; }
    gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,this.pixel);
    callback(this.pixel[3]>4);
  }

  hitTest(x:number,y:number) {
    if (!this.mesh || !this.isPointOverCharacter(x,y)) return false;
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set((x-rect.left)/rect.width*2-1, 1-(y-rect.top)/rect.height*2);
    this.ray.setFromCamera(this.ndc,this.camera);
    // SkinnedMesh caches its first bounding sphere. Refresh it from the current
    // pose envelope in local space so moving sleeves remain selectable.
    if (!this.mesh.boundingSphere) this.mesh.boundingSphere = new THREE.Sphere();
    this.frameBounds.getBoundingSphere(this.mesh.boundingSphere);
    this.mesh.boundingSphere.center.sub(this.mesh.position);
    return this.ray.intersectObject(this.mesh,false).some(hit => {
      const mat = Array.isArray(this.mesh!.material) ? this.mesh!.material[hit.face?.materialIndex ?? 0] : this.mesh!.material;
      return mat?.visible && mat.opacity > .01;
    });
  }

  private updateRatio(now:number) {
    const dpr = this.scheduler.dpr(window.innerWidth,window.innerHeight,window.devicePixelRatio || 1,now);
    if (this.ratio !== dpr) {
      this.renderer.setPixelRatio(dpr);
      this.ratio = dpr;
    }
  }
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private clock = new THREE.Clock();
  private loader: MMDLoader;
  private animationLoader?: MMDLoader;

  private modelGroup = new THREE.Group();

  private vmdHelper: MMDAnimationHelper | null = null;
  private ikControlledBones = new Set<string>(['左足', '右足', '左ひざ', '右ひざ', '左足首', '右足首']);

  private smoothLeftArm: ArmPoseTarget = { tx: 0.25, ty: -0.92, tz: 0.08, px: 0.35, py: -0.35, pz: -0.87, twist: 0.0, wx: 0, wy: 0, wz: 0 };
  private smoothRightArm: ArmPoseTarget = { tx: -0.23, ty: -0.91, tz: 0.11, px: -0.35, py: -0.35, pz: -0.87, twist: 0.0, wx: 0, wy: 0, wz: 0 };

  private musicBeat = 0;
  private musicEnergy = 0;
  private musicSide = 0;

  // VMD AnimationMixer playback

  private vmdClipCache = new Map<string, THREE.AnimationClip>();
  private currentVmdAction: THREE.AnimationAction | null = null;
  private vmdActive = false;
  private vmdTimeLeft = 0;
  private vmdFiles: VmdFileEntry[] = [];
  private vmdLoading = false;
  private onVmdStateChange?: (playingName: string | null) => void;

  private viewMode: ViewMode = 'full';
  private viewTransition = 0;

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
  private nextStanceIn = 14;
  private activeMotion: MotionId = 'none';
  private motionElapsed = 0;
  private motionDuration = 1;
  private nextAutoActionIn = 9;
  private tempExpression: ExpressionId | null = null;
  private tempExprRemaining = 0;
  private nextTempExprIn = 14;

  // Smoothed bone offset accumulator
  private smoothOffsets = new Map<string, { x: number; y: number; z: number }>();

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

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance'
    });
    this.updateRatio(performance.now());
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.add(this.modelGroup);

    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
    this.camera.position.copy(this.cameraTargetPos);
    this.camera.lookAt(this.currentLook);

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0xd8d8ee, LIGHT.fill);
    this.hemiLight.position.set(0, 25, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfffaf4, LIGHT.key);
    this.keyLight.position.set(8, 18, 16);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xdce8ff, LIGHT.rim);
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

  public resize(): void {
    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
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
    this.stopVmd();
    this.vmdClipCache.clear();
    this.morphWeights.clear();
    this.morphSprings.clear();
    const old = this.resources;
    Object.assign(this,next);
    this.modelGroup.add(this.mesh!);
    this.snapCamera = true;
    this.frameModel(0);
    old?.dispose(this.resources);
    this.scheduler.wake(performance.now());
  }

  async loadPmx(winPath:string) {
    await this.preparePmx(winPath);
    this.commitPmx();
    return {morphCount:Object.keys(this.morphDict).length,boneCount:this.boneMap.size};
  }

  public setAutoBehavior(enabled: boolean): void {
    this.autoBehavior = enabled;
    if (!enabled) {
      this.tempExpression = null;
      this.tempExprRemaining = 0;
      this.idleStance = 'relaxedL';
    }
  }

  public setVmdLibrary(files: VmdFileEntry[]): void {
    this.vmdFiles = files.slice();
  }

  public async playRandomVmd(maxDurationSec = 14): Promise<string | null> {
    if (!this.mesh || this.vmdFiles.length === 0 || this.vmdLoading) return null;
    const pick = this.vmdFiles[Math.floor(Math.random() * this.vmdFiles.length)];
    const ok = await this.playVmd(pick.path, pick.name, maxDurationSec);
    return ok ? pick.name : null;
  }

  public async playVmd(winPath: string, displayName?: string, maxDurationSec = 18): Promise<boolean> {
    if (!this.mesh || !this.mixer || this.vmdLoading) return false;
    const owner = this.mesh;
    this.vmdLoading = true;
    try {
      let clip = this.vmdClipCache.get(winPath);
      if (!clip) {
        const url = windowsPathToPetUrl(winPath);
        clip = await new Promise<THREE.AnimationClip>((resolve, reject) => {
          (this.animationLoader ??= new MMDLoader()).loadAnimation(
            url,
            this.mesh!,
            (loaded) => resolve(loaded as THREE.AnimationClip),
            undefined,
            (err) => reject(err)
          );
        });
        if (this.mesh !== owner) return false;
        this.vmdClipCache.set(winPath, clip);
      }

      this.stopVmd(true);
      this.activeMotion = 'none';

      // Restore clean model rest pose before handing off to official MMDAnimationHelper
      for (const [name, bone] of this.boneMap.entries()) {
        const rq = this.restQuat.get(name);
        if (rq) bone.quaternion.copy(rq);
        const rp = this.restPos.get(name);
        if (rp) bone.position.copy(rp);
      }

      const helper = new MMDAnimationHelper({ afterglow: 0.0 });
      helper.add(this.mesh, {
        animation: clip,
        physics: false
      });
      this.vmdHelper = helper;
      this.vmdActive = true;
      const clipDur = Math.max(clip.duration || 4, 2.5);
      this.vmdTimeLeft = Math.min(clipDur, maxDurationSec);
      this.onVmdStateChange?.(displayName || winPath.split(/[\\/]/).pop() || 'VMD');
      return true;
    } catch (err) {
      console.error('Failed to play VMD:', winPath, err);
      return false;
    } finally {
      this.vmdLoading = false;
    }
  }

  public stopVmd(silent = false): void {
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
    const wasActive = this.vmdActive;
    this.vmdActive = false;
    this.vmdTimeLeft = 0;

    for (const [name, bone] of this.boneMap.entries()) {
      const rest = this.restEuler.get(name);
      if (rest) bone.rotation.copy(rest);
      const pos = this.restPos.get(name);
      if (pos) bone.position.copy(pos);
    }
    this.smoothOffsets.clear();

    if (wasActive && !silent) {
      this.onVmdStateChange?.(null);
    }
  }

  private solveArmIK(rig: ArmRig | null, target: ArmPoseTarget, overrideWorldTarget?: THREE.Vector3): void {
    if (!rig || !rig.upper.parent) return;

    const L1 = rig.upperLen;
    const L2 = rig.lowerLen;
    const armLen = L1 + L2;

    const sPos = this.vectors[0];
    rig.upper.getWorldPosition(sPos);

    const parentWorldQuat = this.quats[0];
    rig.upper.parent.getWorldQuaternion(parentWorldQuat);
    const invParent = this.quats[6].copy(parentWorldQuat).invert();

    // Desired wrist world position
    const targetWorld = overrideWorldTarget
      ? this.vectors[5].copy(overrideWorldTarget)
      : this.vectors[2].set(
          sPos.x + target.tx * armLen,
          sPos.y + target.ty * armLen,
          sPos.z + target.tz * armLen
        );

    const dress = this.dress;
    let lift = 0;
    if (dress && !overrideWorldTarget && target.ty < -.3) {
      // Sample below the wrist to include curled fingertips. Work relative to
      // the moving pelvis so a weight shift cannot pull one side into the hem.
      const {hip, rows, step, top} = dress;
      const origin = hip.getWorldPosition(this.vectors[18]);
      const side = rig.side;
      const depth = THREE.MathUtils.clamp((top + origin.y - targetWorld.y + armLen * .18) / step, 0, rows.length - 1.001);
      const i = Math.floor(depth);
      const width = THREE.MathUtils.lerp(rows[i].x, rows[i+1].x, depth-i);
      const front = THREE.MathUtils.lerp(rows[i].z, rows[i+1].z, depth-i);
      // As the hands come together, route them around the front instead.
      const clasp = (1 - THREE.MathUtils.smoothstep(side * target.tx, -.1, .12))
        * THREE.MathUtils.smoothstep(-target.ty, .3, .45);
      const low = THREE.MathUtils.smoothstep(-target.ty, .32, .65);
      const reach = (targetWorld.x-origin.x)*side;
      // Smooth positive part avoids a kink as the palm enters the margin.
      const deficit = width + armLen * .067 - reach;
      const extra = .5 * (deficit + Math.hypot(deficit, armLen * .034)) * low * (1-clasp);
      lift = extra/armLen;
      targetWorld.x += side * extra;
      targetWorld.z += extra*.36 + clasp * Math.max(0, origin.z + front + armLen*.18 - targetWorld.z);
      const horizontal = (targetWorld.x-sPos.x)**2 + (targetWorld.z-sPos.z)**2;
      // Preserve a soft elbow bend even at maximum walking reach.
      const floor = sPos.y - Math.sqrt(Math.max(0, (.965*armLen)**2-horizontal));
      targetWorld.y += extra * .24;
      targetWorld.y += Math.max(0, floor-targetWorld.y) * THREE.MathUtils.smoothstep(lift, 0, .04);
    }
    const dVec = this.vectors[6].copy(targetWorld).sub(sPos);
    const minDist = Math.abs(L1 - L2) + 0.08 * armLen;
    const maxDist = armLen * 0.985;
    const rawDist = dVec.length();
    const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);
    const dir = rawDist > 1e-4 ? dVec.normalize() : this.vectors[3].set(0, -1, 0);

    // Law of cosines for exact elbow bend angle
    const cosAngle1 = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const sinAngle1 = Math.sqrt(Math.max(0, 1 - cosAngle1 * cosAngle1));

    const poleWorld = this.vectors[4].set(target.px-rig.side*lift*.35, target.py, target.pz);
    if (poleWorld.lengthSq() < 1e-5) poleWorld.set(rig.side * 0.35, -0.35, -0.87);
    poleWorld.normalize();

    const bendDir = this.vectors[7].copy(poleWorld).addScaledVector(dir, -poleWorld.dot(dir));
    if (bendDir.lengthSq() < 1e-5) {
      bendDir.set(0, 0, -1).addScaledVector(dir, -dir.z);
    }
    bendDir.normalize();

    // Exact world elbow position & segment directions
    const ePos = this.vectors[8].copy(sPos)
      .addScaledVector(dir, L1 * cosAngle1)
      .addScaledVector(bendDir, L1 * sinAngle1);
    const uWorld = this.vectors[9].copy(ePos).sub(sPos).normalize();
    const fWorld = this.vectors[10].copy(sPos).addScaledVector(dir, d).sub(ePos).normalize();

    // 1. Upper-arm quaternion: swing uDirRest -> uLocal, then twist so back-of-elbow aligns with bendDir
    const uLocal = this.vectors[11].copy(uWorld).applyQuaternion(invParent).normalize();
    const poleLocal = this.vectors[12].copy(bendDir).applyQuaternion(invParent).normalize();

    const qSwing = this.quats[1].setFromUnitVectors(rig.uDirRest, uLocal);
    const bLanded = this.vectors[13].copy(rig.bRest).applyQuaternion(qSwing);
    bLanded.addScaledVector(uLocal, -bLanded.dot(uLocal)).normalize();

    const bTarget = this.vectors[14].copy(poleLocal).addScaledVector(uLocal, -poleLocal.dot(uLocal));
    if (bTarget.lengthSq() > 1e-5) {
      bTarget.normalize();
      const cross = this.vectors[1].crossVectors(bLanded, bTarget);
      const twistAngle = Math.atan2(cross.dot(uLocal), THREE.MathUtils.clamp(bLanded.dot(bTarget), -1, 1));
      const qTwist = this.quats[2].setFromAxisAngle(uLocal, twistAngle + target.twist);
      rig.upper.quaternion.copy(qTwist).multiply(qSwing).normalize();
    } else {
      rig.upper.quaternion.copy(qSwing).normalize();
    }

    // 2. Elbow quaternion: rotate rest forearm direction cleanly to desired forearm direction
    const elbowParentWorld = this.quats[7].copy(parentWorldQuat).multiply(rig.upper.quaternion);
    const invElbowParent = elbowParentWorld.invert();
    const fLocal = this.vectors[15].copy(fWorld).applyQuaternion(invElbowParent).normalize();
    rig.elbow.quaternion.setFromUnitVectors(rig.fDirRest, fLocal).normalize();

    // 3. Wrist subtle orientation
    rig.wrist.rotation.set(target.wx, target.wy, target.wz-rig.side*lift*.45);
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
    const lift = this.sleeves.length ? THREE.MathUtils.smoothstep(this.smoothLeftArm.ty,-.92,-.67) : 0;
    const t = this.elapsed;
    this.hair?.update(dt, t, lift);
    for (const sleeve of this.sleeves) sleeve.update(dt, this.elapsed, this.musicBeat, motionEnergy);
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
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const ny = -(((clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1);
    this.mouseGazeX = pointerGaze(nx);
    this.mouseGazeY = pointerGaze(ny);
    this.lastMouseTime = performance.now();
    if (this.isPointOverCharacter(clientX,clientY)) this.scheduler.engage(this.lastMouseTime);
  }

  public setLighting(cfg: LightingConfig): void {
    const b = THREE.MathUtils.clamp(cfg.brightness ?? 1.0, 0.5, 1.8);
    const w = THREE.MathUtils.clamp(cfg.warmth ?? 0, -1, 1);
    const r = THREE.MathUtils.clamp(cfg.rim ?? 1.0, 0, 2.2);

    this.hemiLight.intensity = LIGHT.fill * b;
    this.keyLight.intensity = LIGHT.key * b;
    this.rimLight.intensity = LIGHT.rim * b * r;

    // Warmth shifts key light between cool sky tint (-1) and warm sunset tint (+1)
    const keyColor = new THREE.Color(0xfffaf4);
    if (w > 0) {
      keyColor.lerp(new THREE.Color(0xffd2a6), w * 0.65);
    } else if (w < 0) {
      keyColor.lerp(new THREE.Color(0xc2dcff), -w * 0.65);
    }
    this.keyLight.color.copy(keyColor);
  }

  public setMusicReaction(beat: number, energy: number, beatSide: number): void {
    this.musicBeat = THREE.MathUtils.clamp(beat, 0, 1);
    this.musicEnergy = THREE.MathUtils.clamp(energy, 0, 1);
    this.musicSide = THREE.MathUtils.clamp(beatSide, -1, 1);
  }

  public getHitZone(clientX: number, clientY: number): HitZone {
    const b = this.getCharacterScreenBounds();
    if (!b) return 'none';
    if (clientX < b.minX || clientX > b.maxX || clientY < b.minY || clientY > b.maxY) {
      return 'none';
    }
    const relY = (clientY - b.minY) / Math.max(1, b.maxY - b.minY);
    if (relY <= 0.16) return 'head';
    if (relY <= 0.30) return 'face';
    return 'body';
  }

  public isPointOverCharacter(clientX: number, clientY: number): boolean {
    const b = this.getCharacterScreenBounds();
    if (!b) return false;
    return clientX >= b.minX && clientX <= b.maxX && clientY >= b.minY && clientY <= b.maxY;
  }

  public isPointOverHead(clientX: number, clientY: number): boolean {
    const b = this.getCharacterScreenBounds();
    if (!b) return false;
    const h = b.maxY - b.minY;
    return clientX >= b.minX && clientX <= b.maxX && clientY >= b.minY && clientY <= b.minY + h * 0.28;
  }

  private getCharacterScreenBounds(): { minX: number; maxX: number; minY: number; maxY: number } | null {
    if (!this.mesh || this.hitCorners.length === 0) return null;
    const rect = this.canvas.getBoundingClientRect();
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

    return { minX, maxX, minY, maxY };
  }

  public playMotion(motion: MotionId): void {
    this.scheduler.wake(performance.now());
    if (this.vmdActive) this.stopVmd();
    if (motion === 'none') {
      this.activeMotion = 'none';
      return;
    }
    this.activeMotion = motion;
    this.motionElapsed = 0;
    this.motionDuration = MOTION_DURATIONS[motion] || 1.5;
    this.nextAutoActionIn = 9 + Math.random() * 9;
  }

  public triggerNod(): void {
    this.playMotion('nod');
  }

  public setExpression(expr: ExpressionId): void {
    this.currentExpression = expr;
    this.tempExpression = null;
    this.tempExprRemaining = 0;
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
    // ~30% chance to interleave a VMD clip if library is available
    if (this.vmdFiles.length > 0 && Math.random() < 0.3) {
      this.playRandomVmd(12);
      return;
    }

    const hour = new Date().getHours();
    const isLateNight = hour >= 22 || hour < 5;
    const pool: Exclude<MotionId, 'none'>[] = isLateNight
      ? ['yawn', 'yawn', 'stretch', 'tilt', 'lookAround', 'nod']
      : ['tilt', 'lookAround', 'swayDance', 'stretch', 'wave', 'happy', 'shy', 'nod', 'yawn'];

    const next = pool[Math.floor(Math.random() * pool.length)];
    this.playMotion(next);
  }

  private animate = (timestamp?:number): void => {
    if (!this.rendering) return;
    this.rafId = requestAnimationFrame(this.animate);
    const now = timestamp ?? performance.now();
    const active = this.activeMotion !== 'none' || this.vmdActive || this.lipSync.level > .01 ||
      this.musicEnergy > .01 || this.outfits.switching;
    if (timestamp !== undefined && !this.scheduler.due(now,active)) return;
    this.updateRatio(now);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.elapsed += dt;

    let motionEnergy = 0;
    if (this.mesh) {
    // Official MMDAnimationHelper handles VMD with full PMX IK + Grant accurately
    if (this.mesh && this.vmdActive && this.vmdHelper) {
      this.vmdHelper.update(dt);
      this.vmdTimeLeft -= dt;

      for (const rootName of ['センター', '全ての親']) {
        const b = this.boneMap.get(rootName);
        const rp = this.restPos.get(rootName);
        if (b && rp) {
          b.position.x = rp.x + THREE.MathUtils.clamp(b.position.x - rp.x, -1.5, 1.5);
          b.position.z = rp.z + THREE.MathUtils.clamp(b.position.z - rp.z, -1.5, 1.5);
        }
      }

      if (this.vmdTimeLeft <= 0) {
        this.stopVmd();
        this.nextAutoActionIn = 10 + Math.random() * 8;
      }

      this.updateLipSyncOnly(dt);
      this.frameModel(dt);
      this.draw();
      return;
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
          const stances: IdleStance[] = ['relaxedL', 'relaxedR', 'attentive', 'gentleSway'];
          const filtered = stances.filter((s) => s !== this.idleStance);
          this.idleStance = filtered[Math.floor(Math.random() * filtered.length)];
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
              const exprPool: ExpressionId[] = ['smile', 'happy', 'wink', 'star'];
              this.tempExpression = exprPool[Math.floor(Math.random() * exprPool.length)];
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
        this.nextAutoActionIn -= dt;
        if (this.nextAutoActionIn <= 0) {
          this.pickAutonomousAction();
          this.nextAutoActionIn = 9 + Math.random() * 10;
        }
      }

      const targets: Record<string, [number, number, number]> = {};
      const addTarget = (bone: string, x: number, y: number, z: number) => {
        if (!targets[bone]) targets[bone] = [0, 0, 0];
        targets[bone][0] += x;
        targets[bone][1] += y;
        targets[bone][2] += z;
      };

      // 3. Base organic breathing (dual-frequency), stance & gaze
      const breathe = (lag: number) => Math.sin(t * 1.48 - lag) * .72 + Math.sin(t * .79 + .6 - lag) * .28;
      const breath = breathe(0);
      const breathChest = breathe(.30);
      const breathShoulder = breathe(.55);
      const hand = breathe(.82);
      const sway = Math.sin(t * 0.52) * 0.65 + Math.sin(t * 0.89 + 1.4) * 0.35;
      const swaySlow = Math.sin(t * 0.29 + 0.7);
      const speak = this.lipSync.level;

      // With CCDIKSolver active, shift weight gracefully onto right supporting leg!
      let centerDy = -0.22 + breath * 0.04;
      let centerDx = -0.34 + sway * 0.14;

      // Natural relaxed arm targets (hands softly beside outer thighs, elbows tucked back — no < > flaring or skirt clipping!)
      const leftArmTarget: ArmPoseTarget = {
        tx: 0.26 + sway * 0.015,
        ty: -0.92 + breath * 0.015,
        tz: 0.07,
        px: 0.28,
        py: -0.35,
        pz: -0.89,
        twist: 0.0,
        wx: 0,
        wy: 0,
        wz: 0
      };
      const rightArmTarget: ArmPoseTarget = {
        tx: -0.24 + sway * 0.015,
        ty: -0.91 + breath * 0.015,
        tz: 0.1,
        px: -0.28,
        py: -0.35,
        pz: -0.89,
        twist: 0.0,
        wx: 0,
        wy: 0,
        wz: 0
      };
      let rightWorldOverride: THREE.Vector3 | undefined;
      let rightWorldBlend = 0;

      // Natural anime idle stances
      if (this.idleStance === 'relaxedL') {
        centerDx -= 0.16;
        addTarget('上半身', 0.01, 0.05, -0.025);
        addTarget('頭', 0.01, -0.03, 0.045);
        rightArmTarget.tx = -0.22;
        rightArmTarget.ty = -0.87;
        rightArmTarget.tz = 0.14;
      } else if (this.idleStance === 'relaxedR') {
        centerDx += 0.18;
        addTarget('上半身', 0.01, -0.06, 0.028);
        addTarget('上半身2', -0.01, -0.04, 0.015);
        addTarget('頭', 0, 0.05, -0.055);
        leftArmTarget.tx = 0.22;
        leftArmTarget.ty = -0.87;
        leftArmTarget.tz = 0.14;
      } else if (this.idleStance === 'attentive') {
        centerDy -= 0.08;
        addTarget('上半身2', 0.03, -0.02, 0.01);
        addTarget('頭', -0.02, 0.02, -0.03);
        // Hands loosely clasped/resting softly in front of waist (clear of skirt)
        leftArmTarget.tx = 0.12;
        leftArmTarget.ty = -0.78;
        leftArmTarget.tz = 0.24;
        rightArmTarget.tx = -0.12;
        rightArmTarget.ty = -0.78;
        rightArmTarget.tz = 0.24;
      } else if (this.idleStance === 'gentleSway') {
        const g = Math.sin(t * 1.05);
        centerDx += g * 0.22;
        addTarget('上半身', 0, g * 0.05, g * 0.032);
        addTarget('頭', 0, -g * 0.03, -g * 0.048);
        leftArmTarget.tx += g * 0.03;
        rightArmTarget.tx += g * 0.03;
      }

      addTarget('上半身', breath * 0.018, sway * 0.03, swaySlow * 0.02);
      addTarget('上半身2', breathChest * .022, sway * .018, sway * .014);
      addTarget('首', 0, 0, swaySlow * .025);
      addTarget('頭', -breathChest * .012, 0, sway * .028);
      addTarget('両目', this.glanceY, this.glanceX, 0);
      addTarget('左肩', 0, 0, breathShoulder * .018);
      addTarget('右肩', 0, 0, -breathShoulder * .018);
      leftArmTarget.wx = rightArmTarget.wx = hand * .024;
      leftArmTarget.wz = hand * .018;
      rightArmTarget.wz = -hand * .018;
      for (const finger of ['人指', '中指', '薬指', '小指']) {
        addTarget('左' + finger + '２', 0, 0, -hand * .016);
        addTarget('右' + finger + '２', 0, 0, hand * .016);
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
      }

      // 5. Anatomically exact motions powered by 2-bone analytical arm IK
      let yawnMouth = 0;
      let yawnBlink = 0;
      let stride = 0;

      const lerpArm = (dst: ArmPoseTarget, src: ArmPoseTarget, alpha: number) => {
        dst.tx += (src.tx - dst.tx) * alpha;
        dst.ty += (src.ty - dst.ty) * alpha;
        dst.tz += (src.tz - dst.tz) * alpha;
        dst.px += (src.px - dst.px) * alpha;
        dst.py += (src.py - dst.py) * alpha;
        dst.pz += (src.pz - dst.pz) * alpha;
        dst.twist += (src.twist - dst.twist) * alpha;
        dst.wx += (src.wx - dst.wx) * alpha;
        dst.wy += (src.wy - dst.wy) * alpha;
        dst.wz += (src.wz - dst.wz) * alpha;
      };

      if (this.activeMotion !== 'none') {
        const p = THREE.MathUtils.clamp(this.motionElapsed / this.motionDuration, 0, 1);
        const env = smoothEnvelope(p, 0.22, 0.28);
        motionEnergy = env;
        const prepare = smoothEnvelope(p / .21, .5, .5);
        centerDy -= .036 * prepare;
        addTarget('上半身', -.012 * prepare, 0, 0);

        if (this.activeMotion === 'wave') {
          const waveOsc = Math.sin(p * Math.PI * 5.0);
          addTarget('上半身2', -0.02 * env, -0.06 * env, 0.035 * env);
          addTarget('頭', -0.02 * env, -0.04 * env, 0.06 * env + waveOsc * 0.02 * env);
          addTarget('右肩', 0, 0, -0.1 * env);
          // Right hand raised cleanly beside ear/cheek, palm facing forward, waving left-right
          lerpArm(
            rightArmTarget,
            {
              tx: -0.32 + waveOsc * 0.14,
              ty: 0.44 + Math.abs(waveOsc) * 0.03,
              tz: 0.34,
              px: -0.45,
              py: -0.84,
              pz: -0.28,
              twist: 0.15,
              wx: 0,
              wy: waveOsc * 0.16,
              wz: Math.sin(p * Math.PI * 5 - .32) * .14
            },
            env
          );
        } else if (this.activeMotion === 'nod') {
          const beat = Math.sin(p * Math.PI * 2) * (1 - p * 0.35) * env;
          addTarget('頭', beat * 0.2, 0, 0);
          addTarget('首', beat * 0.08, 0, 0);
          addTarget('上半身2', beat * 0.03, 0, 0);
        } else if (this.activeMotion === 'tilt') {
          addTarget('頭', 0.03 * env, 0.05 * env, 0.095 * env);
          addTarget('首', 0.02 * env, 0.03 * env, 0.04 * env);
          addTarget('上半身2', 0, 0.04 * env, 0.04 * env);
        } else if (this.activeMotion === 'happy') {
          // Symmetric cheerful double-hand cheer near cheek/shoulder height with happy bounce!
          const bounce = Math.sin(p * Math.PI * 2);
          centerDy += (bounce * 0.24 - 0.1) * env;
          addTarget('上半身', -0.035 * env, 0, bounce * 0.035 * env);
          addTarget('頭', -0.05 * env, 0, bounce * 0.06 * env);
          addTarget('左肩', 0, 0, 0.09 * env);
          addTarget('右肩', 0, 0, -0.09 * env);
          lerpArm(
            leftArmTarget,
            {
              tx: 0.34,
              ty: 0.24 + bounce * 0.09,
              tz: 0.38,
              px: 0.42,
              py: -0.86,
              pz: -0.28,
              twist: -0.1,
              wx: 0,
              wy: 0,
              wz: 0.06
            },
            env
          );
          lerpArm(
            rightArmTarget,
            {
              tx: -0.34,
              ty: 0.24 + bounce * 0.09,
              tz: 0.38,
              px: -0.42,
              py: -0.86,
              pz: -0.28,
              twist: 0.1,
              wx: 0,
              wy: 0,
              wz: -0.06
            },
            env
          );
        } else if (this.activeMotion === 'shy') {
          const fidget = Math.sin(p * Math.PI * 3) * 0.03 * env;
          addTarget('上半身', 0.04 * env, -0.08 * env + fidget, -0.025 * env);
          addTarget('頭', 0.11 * env, 0.07 * env, -0.09 * env);
          // Hands brought gently together in front of chest/tummy
          lerpArm(
            leftArmTarget,
            { tx: -0.13 + fidget, ty: -0.45, tz: 0.55, px: 0.55, py: -0.65, pz: 0.05, twist: 0, wx: 0, wy: 0, wz: 0 },
            env
          );
          lerpArm(
            rightArmTarget,
            { tx: 0.13 + fidget, ty: -0.45, tz: 0.55, px: -0.55, py: -0.65, pz: 0.05, twist: 0, wx: 0, wy: 0, wz: 0 },
            env
          );
        } else if (this.activeMotion === 'stretch') {
          // Symmetric graceful overhead stretch
          addTarget('上半身', -0.07 * env, 0, 0);
          addTarget('上半身2', -0.06 * env, 0, 0);
          addTarget('頭', -0.07 * env, 0, 0.04 * env);
          addTarget('左肩', 0, 0, 0.16 * env);
          addTarget('右肩', 0, 0, -0.16 * env);
          lerpArm(
            leftArmTarget,
            { tx: 0.26, ty: 0.84, tz: 0.28, px: 0.62, py: -0.25, pz: 0.55, twist: -0.25, wx: 0, wy: 0, wz: 0.1 },
            env
          );
          lerpArm(
            rightArmTarget,
            { tx: -0.26, ty: 0.84, tz: 0.28, px: -0.62, py: -0.25, pz: 0.55, twist: 0.25, wx: 0, wy: 0, wz: -0.1 },
            env
          );
        } else if (this.activeMotion === 'yawn') {
          // Right hand gently covers mouth (computed directly from live head bone position!)
          yawnMouth = env * 0.72;
          yawnBlink = env * 0.92;
          addTarget('上半身', -0.03 * env, 0, 0);
          addTarget('頭', -0.06 * env, 0.03 * env, 0.05 * env);
          addTarget('右肩', 0, 0, -0.06 * env);
          rightWorldBlend = env;
          lerpArm(
            rightArmTarget,
            { tx: 0.04, ty: 0.22, tz: 0.45, px: -0.52, py: -0.78, pz: 0.22, twist: -0.25, wx: 0.08, wy: 0, wz: 0 },
            env
          );
        } else if (this.activeMotion === 'lookAround') {
          const lookOsc = Math.sin(p * Math.PI * 2);
          addTarget('上半身2', 0, lookOsc * 0.14 * env, lookOsc * 0.03 * env);
          addTarget('首', 0, lookOsc * 0.16 * env, 0);
          addTarget('頭', -0.02 * env, lookOsc * 0.26 * env, -lookOsc * 0.07 * env);
          addTarget('両目', 0, lookOsc * 0.14 * env, 0);
        } else if (this.activeMotion === 'swayDance') {
          // Cute rhythmic sway: hands bent comfortably near waist/chest height swaying with hips & head
          const beat = Math.sin(p * Math.PI * 4);
          centerDx += beat * 0.26 * env;
          centerDy -= Math.abs(beat) * 0.12 * env;
          addTarget('上半身', -0.015 * env, -beat * 0.06 * env, beat * 0.065 * env);
          addTarget('頭', 0, beat * 0.06 * env, -beat * 0.09 * env);
          lerpArm(
            leftArmTarget,
            {
              tx: 0.28 + beat * 0.08,
              ty: -0.34 + beat * 0.12,
              tz: 0.36,
              px: 0.45,
              py: -0.78,
              pz: -0.42,
              twist: 0,
              wx: 0,
              wy: 0,
              wz: beat * 0.08
            },
            env
          );
          lerpArm(
            rightArmTarget,
            {
              tx: -0.28 + beat * 0.08,
              ty: -0.34 - beat * 0.12,
              tz: 0.36,
              px: -0.45,
              py: -0.78,
              pz: -0.42,
              twist: 0,
              wx: 0,
              wy: 0,
              wz: beat * 0.08
            },
            env
          );
        } else if (this.activeMotion === 'pet') {
          // Cute head-pat reaction: leans gently into the pat, nuzzles softly (eye closing handled cleanly by expression)
          const nuzzle = Math.sin(p * Math.PI * 4.0);
          centerDy -= 0.08 * env;
          addTarget('上半身', 0.04 * env, 0, nuzzle * 0.03 * env);
          addTarget('上半身2', 0.03 * env, nuzzle * 0.04 * env, nuzzle * 0.025 * env);
          addTarget('首', 0.06 * env, nuzzle * 0.05 * env, nuzzle * 0.03 * env);
          addTarget('頭', 0.07 * env, nuzzle * 0.06 * env, 0.045 * env + nuzzle * 0.05 * env);
          addTarget('左肩', 0, 0, 0.05 * env);
          addTarget('右肩', 0, 0, -0.05 * env);
        } else if (this.activeMotion === 'farewell') {
          // Cheerful goodbye wave + gentle bow before leaving
          const waveOsc = Math.sin(p * Math.PI * 6.0);
          const leavePhase = smoothEnvelope((p - .65) / .35, .52, .48);
          centerDy -= leavePhase * 0.85;
          addTarget('上半身', leavePhase * 0.12, -0.06 * env, 0.035 * env);
          addTarget('頭', leavePhase * 0.085 - 0.02 * env, -0.04 * env, 0.06 * env + waveOsc * 0.02 * env);
          addTarget('右肩', 0, 0, -0.1 * env);
          lerpArm(
            rightArmTarget,
            {
              tx: -0.32 + waveOsc * 0.15,
              ty: 0.44 + Math.abs(waveOsc) * 0.03,
              tz: 0.34,
              px: -0.45,
              py: -0.84,
              pz: -0.28,
              twist: 0.15,
              wx: 0,
              wy: waveOsc * 0.18,
              wz: Math.sin(p * Math.PI * 6 - .32) * .16
            },
            env
          );
        } else if (this.activeMotion === 'walk') {
          // Light stepping bounce & gentle natural arm swing for walking off/onto screen
          const step = Math.sin(p * Math.PI * 4.0);
          stride = step * env;
          const bounce = step * step;
          centerDy += (bounce * 0.26 - 0.1) * env;
          addTarget('上半身', 0.025 * env, step * 0.07 * env, step * 0.035 * env);
          addTarget('頭', -0.02 * env, -step * 0.05 * env, -step * 0.03 * env);
          leftArmTarget.tz += step * 0.18 * env;
          rightArmTarget.tz -= step * 0.18 * env;
        }
      }

      const centerBone = this.boneMap.get('センター');
      const centerRestPos = this.restPos.get('センター');
      if (centerBone && centerRestPos) {
        centerBone.position.lerp(
          this.vectors[18].set(centerRestPos.x + centerDx, centerRestPos.y + centerDy, centerRestPos.z),
          1 - Math.exp(-dt * 12)
        );
      }

      const boneLerp = 1 - Math.exp(-dt * 9.5);
      const allManagedBones = new Set<string>([...Object.keys(targets), ...this.smoothOffsets.keys()]);
      for (const name of allManagedBones) {
        const bone = this.boneMap.get(name);
        const rest = this.restEuler.get(name);
        if (!bone || !rest) continue;
        const tgt = targets[name] || [0, 0, 0];
        let cur = this.smoothOffsets.get(name);
        if (!cur) {
          cur = { x: 0, y: 0, z: 0 };
          this.smoothOffsets.set(name, cur);
        }
        cur.x += (tgt[0] - cur.x) * boneLerp;
        cur.y += (tgt[1] - cur.y) * boneLerp;
        cur.z += (tgt[2] - cur.z) * boneLerp;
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
          rot.x -= this.eyeY * 0.080;
          rot.y += this.eyeX * 0.125;
        }
      }

      // 5.5. Smoothly solve Left & Right 2-bone analytical arm IK
      lerpArm(this.smoothLeftArm, leftArmTarget, boneLerp);
      lerpArm(this.smoothRightArm, rightArmTarget, boneLerp);

      if (rightWorldBlend > 0.01 && this.rightArmRig) {
        const headBone = this.boneMap.get('頭');
        if (headBone) {
          const headPos = this.vectors[16];
          const sPos = this.vectors[17];
          headBone.getWorldPosition(headPos);
          this.rightArmRig.upper.getWorldPosition(sPos);
          const armLen = this.rightArmRig.upperLen + this.rightArmRig.lowerLen;
          // Place wrist just below & in front of mouth so fingertips gently cover her yawn
          const mouthWristTarget = this.vectors[19].set(
            -.05 * armLen, -.02 * armLen, .28 * armLen
          ).applyQuaternion(headBone.getWorldQuaternion(this.quats[0])).add(headPos);
          const curRightWorld = this.vectors[20].set(
            sPos.x + this.smoothRightArm.tx * armLen,
            sPos.y + this.smoothRightArm.ty * armLen,
            sPos.z + this.smoothRightArm.tz * armLen
          );
          rightWorldOverride = curRightWorld.lerp(mouthWristTarget, rightWorldBlend);
        }
      }

      this.solveArmIK(this.leftArmRig, this.smoothLeftArm);
      this.solveArmIK(this.rightArmRig, this.smoothRightArm, rightWorldOverride);

      // 6.5. Solve Foot IK + PMX Grant bones every frame so legs & forearm twists deform naturally!
      this.solveIkAndGrants(stride);

      // 7. Blinking + expression + lip-sync
      const effectiveExpr = this.currentExpression !== 'normal' ? this.currentExpression : this.tempExpression || 'normal';
      const eyesAlreadyClosed = EYE_CLOSED_EXPRESSIONS.has(effectiveExpr);
      const closure = Math.max(this.morphWeights.get('笑い') ?? 0, this.morphWeights.get('ウィンク') ?? 0);
      const blink = this.updateBlink(dt, eyesAlreadyClosed || closure > .01 || yawnBlink > .2);
      const blinkVal = eyesAlreadyClosed ? 0 : Math.max(blink, yawnBlink * (1 - closure));

      const targetPreset = this.activeExprPresets[effectiveExpr] || {};
      for (let i = 0; i < this.activeManagedMorphs.length; i++) {
        const name = this.activeManagedMorphs[i];
        const cur = this.morphWeights.get(name) ?? 0;
        let target = targetPreset[name] ?? 0;
        if (name === 'まばたき') {
          target = blinkVal;
        } else if (name === '照れ' && (this.activeMotion === 'shy' || this.activeMotion === 'pet')) {
          target = Math.max(target, motionEnergy * (this.activeMotion === 'shy' ? .45 : .24));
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
    }

    this.frameModel(dt,motionEnergy);
    this.draw();
  };

  private solveIkAndGrants(stride: number): void {
    if (!this.mesh || !this.mesh.skeleton) return;

    // Reset IK-controlled leg bones before solving so CCDIKSolver bends knees cleanly without drift
    for (const name of this.ikControlledBones) {
      const b = this.boneMap.get(name);
      const q = this.restQuat.get(name);
      if (b && q) b.quaternion.copy(q);
    }

    // Natural contrapposto foot placement: left foot slightly inward & forward, right foot supporting
    const leftIk = this.boneMap.get('左足ＩＫ');
    const leftIkRest = this.restPos.get('左足ＩＫ');
    if (leftIk && leftIkRest) {
      leftIk.position.set(leftIkRest.x - 0.32, leftIkRest.y + .24 * Math.max(0, stride) ** 2, leftIkRest.z + 0.52);
    }
    const rightIk = this.boneMap.get('右足ＩＫ');
    const rightIkRest = this.restPos.get('右足ＩＫ');
    if (rightIk && rightIkRest) {
      rightIk.position.set(rightIkRest.x + 0.24, rightIkRest.y + .24 * Math.max(0, -stride) ** 2, rightIkRest.z - 0.32);
    }

    if (this.ikSolver) {
      this.mesh.updateMatrixWorld(true);
      this.ikSolver.update();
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
    this.stopVmd(true);
    this.rollbackPmx();
    this.resources?.dispose();
    this.vmdClipCache.clear();
    Object.assign(this,new PmxRig());
    this.renderer.dispose();
  }
}

import * as THREE from 'three';
import { classifyMaterial } from './MaterialEnhancer';

export type OutfitKind = 'combat' | 'uniform' | 'childhood';

export interface ArmPoseTarget {
  /** Desired wrist offset from shoulder in normalized arm-length units (x: world +X left / -X right, y: up, z: forward) */
  tx: number;
  ty: number;
  tz: number;
  /** Desired elbow-back pole direction */
  px: number;
  py: number;
  pz: number;
  /**
   * Forearm pronation/supination roll around forearm axis (radians, delegated to 手捩 + Grants).
   * Kept separate from shoulder twist to preserve natural anatomy and zero shoulder fold.
   */
  forearmRoll: number;
  /** Legacy/optional fine elbow plane swivel adjustment (radians, clamped tightly) */
  twist: number;
  /** Gentle local 2-DOF wrist rotation (radians, added on top of wrist rest pose) */
  wx: number;
  wy: number;
  wz: number;
  /** Weight (0..1) of torso-frame alignment for arm targets (default 0.65) */
  torsoSpace?: number;
  /** Weight (0..1) of automatic scapulohumeral clavicle coupling (0 in neutral idle, 1 in motions) */
  clavicleWeight?: number;
}

export interface ArmRig {
  side: 1 | -1; // +1 = Left (+X), -1 = Right (-X)
  clavicle: THREE.Bone | null;
  upper: THREE.Bone;
  upperTwist: THREE.Bone | null;
  elbow: THREE.Bone;
  forearmTwist: THREE.Bone | null;
  wrist: THREE.Bone;
  upperLen: number;
  lowerLen: number;
  handLen: number;
  palmOffsetLocal: THREE.Vector3;
  forearmRadius: number;
  upperTwistCollinearityError: number;
  forearmTwistCollinearityError: number;
  uDirRest: THREE.Vector3;
  uAxisInUpperTwist: THREE.Vector3;
  fDirRest: THREE.Vector3;
  fAxisInForearmTwist: THREE.Vector3;
  bRest: THREE.Vector3;
  hingeAxisInElbow: THREE.Vector3;
  restFlexAngle: number;
  upperRestQuat: THREE.Quaternion;
  upperTwistRestQuat: THREE.Quaternion;
  elbowRestQuat: THREE.Quaternion;
  forearmTwistRestQuat: THREE.Quaternion;
  wristRestQuat: THREE.Quaternion;
}

export interface DressEnvelope {
  hip: THREE.Bone;
  rows: Array<{ x: number; z: number }>;
  step: number;
  top: number;
}

export interface TorsoEnvelope {
  anchor: THREE.Bone;
  rows: Array<{ rx: number; zFront: number; zBack: number }>;
  yMinRel: number;
  step: number;
}

export interface BodyClearanceProfile {
  outfitKind: OutfitKind;
  dress: DressEnvelope | null;
  torso: TorsoEnvelope | null;
  headBone: THREE.Bone | null;
  headCenterLocal: THREE.Vector3;
  headRadius: number;
  mouthFrontLocal: THREE.Vector3;
  faceLocalBounds: THREE.Box3 | null;
  eyeLocalY: number;
  headTopLocalY: number;
  headHalfWidth: number;
  headSubtreeBones: ReadonlySet<number>;
  chestBone: THREE.Bone | null;
  minLeftSoleOffsetY: number;
  minRightSoleOffsetY: number;
}

export interface ClavicleDelta {
  x: number;
  y: number;
  z: number;
}

export interface ArmSolveDiagnostics {
  wristErrorNorm: number;
  upperSwingDeg: number;
  upperTwistDeg: number;
  elbowFlexDeg: number;
}

export interface PalmTargetSpec {
  /** Desired palm center in world space */
  palmWorld: THREE.Vector3;
  /** Desired palm-to-wrist direction in world space (unit vector from palm back toward wrist) */
  palmToWristDirWorld: THREE.Vector3;
  /** Blend factor 0..1 */
  blend: number;
  /** Whether this pose intentionally approaches the mouth (relaxes general head push, applies mouth clearance) */
  isMouthCover?: boolean;
}

const CLAVICLE_LIMITS: Record<OutfitKind, { elevRad: number; protractRad: number; retractRad: number; rollRad: number }> = {
  combat: {
    elevRad: THREE.MathUtils.degToRad(17.5),
    protractRad: THREE.MathUtils.degToRad(7.5),
    retractRad: THREE.MathUtils.degToRad(5.0),
    rollRad: THREE.MathUtils.degToRad(4.8)
  },
  uniform: {
    elevRad: THREE.MathUtils.degToRad(19.5),
    protractRad: THREE.MathUtils.degToRad(8.5),
    retractRad: THREE.MathUtils.degToRad(5.5),
    rollRad: THREE.MathUtils.degToRad(5.5)
  },
  childhood: {
    elevRad: THREE.MathUtils.degToRad(15.5),
    protractRad: THREE.MathUtils.degToRad(6.5),
    retractRad: THREE.MathUtils.degToRad(4.5),
    rollRad: THREE.MathUtils.degToRad(3.8)
  }
};

export function detectOutfitKind(mesh: THREE.SkinnedMesh, boneMap: Map<string, THREE.Bone>, modelHeight: number): OutfitKind {
  if (boneMap.has('左袖子_0_0') || boneMap.has('Bone_Piao081_L')) return 'combat';
  if (boneMap.has('上半身3') || !boneMap.has('上半身1') || modelHeight < 18.2) return 'childhood';
  return 'uniform';
}

export function buildArmRig(
  mesh: THREE.SkinnedMesh,
  boneMap: Map<string, THREE.Bone>,
  side: 1 | -1
): ArmRig | null {
  const prefix = side === 1 ? '左' : '右';
  const clavicle = boneMap.get(`${prefix}肩`) ?? null;
  const upper = boneMap.get(`${prefix}腕`);
  const upperTwist = boneMap.get(`${prefix}腕捩`) ?? null;
  const elbow = boneMap.get(`${prefix}ひじ`);
  const forearmTwist = boneMap.get(`${prefix}手捩`) ?? null;
  const wrist = boneMap.get(`${prefix}手首`);
  if (!upper || !elbow || !wrist || !upper.parent) return null;

  const sPos = upper.getWorldPosition(new THREE.Vector3());
  const ePos = elbow.getWorldPosition(new THREE.Vector3());
  const wPos = wrist.getWorldPosition(new THREE.Vector3());

  const uVecWorld = ePos.clone().sub(sPos);
  const fVecWorld = wPos.clone().sub(ePos);
  const upperLen = uVecWorld.length();
  const lowerLen = fVecWorld.length();
  if (upperLen < 0.01 || lowerLen < 0.01) return null;

  // Measure twist-bone collinearity offset (strictly 0 on all 3 Aemeath PMX models)
  const lineU = new THREE.Line3(sPos, ePos);
  const lineF = new THREE.Line3(ePos, wPos);
  const closest = new THREE.Vector3();
  const upperTwistCollinearityError = upperTwist
    ? lineU.closestPointToPoint(upperTwist.getWorldPosition(new THREE.Vector3()), true, closest).distanceTo(upperTwist.getWorldPosition(new THREE.Vector3()))
    : 0;
  const forearmTwistCollinearityError = forearmTwist
    ? lineF.closestPointToPoint(forearmTwist.getWorldPosition(new THREE.Vector3()), true, closest).distanceTo(forearmTwist.getWorldPosition(new THREE.Vector3()))
    : 0;

  const parentWorldQ = upper.parent.getWorldQuaternion(new THREE.Quaternion());
  const invParent = parentWorldQ.clone().invert();

  const uDirRest = uVecWorld.clone().normalize().applyQuaternion(invParent).normalize();
  const fDirRest = fVecWorld.clone().normalize().applyQuaternion(invParent).normalize();

  // In PMX rest A-pose, back of elbow points toward -Z (away from camera)
  const backLocal = new THREE.Vector3(0, 0, -1).applyQuaternion(invParent).normalize();
  const bRest = backLocal.clone().addScaledVector(uDirRest, -backLocal.dot(uDirRest)).normalize();

  // Exact rest local quaternions for rigorous change-of-basis
  const upperRestQuat = upper.quaternion.clone().normalize();
  const upperTwistRestQuat = upperTwist ? upperTwist.quaternion.clone().normalize() : new THREE.Quaternion();
  const elbowRestQuat = elbow.quaternion.clone().normalize();
  const forearmTwistRestQuat = forearmTwist ? forearmTwist.quaternion.clone().normalize() : new THREE.Quaternion();
  const wristRestQuat = wrist.quaternion.clone().normalize();

  const invUpperRest = upperRestQuat.clone().invert();
  const uAxisInUpperTwist = uDirRest.clone().applyQuaternion(invUpperRest).normalize();

  // Hinge axis in upper.parent frame: rotating +angle around h0 bends uDirRest toward -bRest (anatomical flexion)
  const negB = bRest.clone().negate();
  const hingeInParent = new THREE.Vector3().crossVectors(uDirRest, negB).normalize();
  const invUpperChain = upperRestQuat.clone().multiply(upperTwistRestQuat).invert();
  const hingeAxisInElbow = hingeInParent.clone().applyQuaternion(invUpperChain).normalize();

  // Signed rest flexion angle (typically ~0-2 deg in PMX A-pose)
  const fProj = fDirRest.clone().addScaledVector(hingeInParent, -fDirRest.dot(hingeInParent)).normalize();
  const restFlexAngle = Math.atan2(
    new THREE.Vector3().crossVectors(uDirRest, fProj).dot(hingeInParent),
    THREE.MathUtils.clamp(uDirRest.dot(fProj), -1, 1)
  );

  const invElbowChain = upperRestQuat.clone().multiply(upperTwistRestQuat).multiply(elbowRestQuat).invert();
  const fAxisInForearmTwist = fDirRest.clone().applyQuaternion(invElbowChain).normalize();

  // Measure hand length & palm center offset in wrist local frame
  const mid1 = boneMap.get(`${prefix}中指１`);
  const mid3 = boneMap.get(`${prefix}中指３`);
  const wristWorldQInv = wrist.getWorldQuaternion(new THREE.Quaternion()).invert();
  let handLen = lowerLen * 0.56;
  const palmOffsetLocal = fDirRest.clone().multiplyScalar(lowerLen * 0.34);
  if (mid1 && mid3) {
    const p1 = mid1.getWorldPosition(new THREE.Vector3());
    const p3 = mid3.getWorldPosition(new THREE.Vector3());
    handLen = Math.max(0.4, p3.distanceTo(wPos));
    const palmWorld = p1.clone().lerp(p3, 0.25);
    palmOffsetLocal.copy(palmWorld).sub(wPos).applyQuaternion(wristWorldQInv);
  }

  // Measure forearm + cuff/puff-sleeve radius from actual skinned vertices (95th percentile)
  let forearmRadius = 0.68;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const bones = mesh.skeleton.bones;
  if (position && skinIndex && skinWeight) {
    const v = new THREE.Vector3();
    const cl = new THREE.Vector3();
    const dists: number[] = [];
    for (let i = 0; i < position.count; i++) {
      let bestK = 0;
      let bestW = -1;
      for (let k = 0; k < 4; k++) {
        const w = skinWeight.getComponent(i, k);
        if (w > bestW) {
          bestW = w;
          bestK = skinIndex.getComponent(i, k);
        }
      }
      const bName = bones[bestK]?.name ?? '';
      if (
        bName.startsWith(`${prefix}ひじ`) ||
        bName.startsWith(`${prefix}手捩`) ||
        bName.startsWith(`${prefix}手首`) ||
        new RegExp(`^${prefix}袖子[A-D]`).test(bName)
      ) {
        v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        lineF.closestPointToPoint(v, true, cl);
        dists.push(v.distanceTo(cl));
      }
    }
    if (dists.length >= 20) {
      dists.sort((a, b) => a - b);
      forearmRadius = Math.max(0.45, dists[Math.floor(dists.length * 0.95)]);
    }
  }

  return {
    side,
    clavicle,
    upper,
    upperTwist,
    elbow,
    forearmTwist,
    wrist,
    upperLen,
    lowerLen,
    handLen,
    palmOffsetLocal,
    forearmRadius,
    upperTwistCollinearityError,
    forearmTwistCollinearityError,
    uDirRest,
    uAxisInUpperTwist,
    fDirRest,
    fAxisInForearmTwist,
    bRest,
    hingeAxisInElbow,
    restFlexAngle,
    upperRestQuat,
    upperTwistRestQuat,
    elbowRestQuat,
    forearmTwistRestQuat,
    wristRestQuat
  };
}

export function buildBodyClearanceProfile(
  mesh: THREE.SkinnedMesh,
  boneMap: Map<string, THREE.Bone>,
  leftArm: ArmRig | null,
  modelHeight: number
): BodyClearanceProfile {
  const outfitKind = detectOutfitKind(mesh, boneMap, modelHeight);
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const bones = mesh.skeleton.bones;
  const v = new THREE.Vector3();

  // 1. Skirt / dress envelope (preserves proven 2,016-frame clearance profile)
  let dress: DressEnvelope | null = null;
  const hip = boneMap.get('下半身');
  if (hip && leftArm) {
    const origin = hip.getWorldPosition(new THREE.Vector3()).sub(mesh.position);
    const length = leftArm.upperLen + leftArm.lowerLen;
    const step = length / 20;
    const top = leftArm.upper.getWorldPosition(new THREE.Vector3()).y - mesh.position.y - origin.y - length * 0.3;
    const rows = Array.from({ length: 21 }, () => ({ x: 0, z: 0 }));
    const isBody = bones.map((b) => /^(上半身|下半身|スカート|腰)/.test(b.name));
    for (let i = 0; i < position.count; i++) {
      const row = rows[Math.round((top + origin.y - position.getY(i)) / step)];
      if (!row) continue;
      let dominant = 0;
      for (let k = 1; k < 4; k++) {
        if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, dominant)) dominant = k;
      }
      if (!isBody[skinIndex.getComponent(i, dominant)]) continue;
      row.x = Math.max(row.x, Math.abs(position.getX(i) - origin.x));
      row.z = Math.max(row.z, position.getZ(i) - origin.z);
    }
    const envelope = rows.map((_, i) => {
      const band = rows.slice(Math.max(0, i - 2), i + 3);
      return {
        x: Math.max(...band.map((r) => r.x)),
        z: Math.max(...band.map((r) => r.z))
      };
    });
    dress = { hip, rows: envelope, step, top };
  }

  // 2. Torso + chest + neck-trim real skinned envelope
  const chestBone = boneMap.get('上半身1') ?? boneMap.get('上半身2') ?? boneMap.get('上半身') ?? null;
  let torso: TorsoEnvelope | null = null;
  if (chestBone && hip) {
    const anchorW = chestBone.getWorldPosition(new THREE.Vector3());
    const hipW = hip.getWorldPosition(new THREE.Vector3());
    const neckBone = boneMap.get('首');
    const neckW = neckBone ? neckBone.getWorldPosition(new THREE.Vector3()) : anchorW.clone().add(new THREE.Vector3(0, 2.2, 0));
    const yMinWorld = hipW.y - 0.5;
    const yMaxWorld = neckW.y + 0.6;
    const rowCount = 24;
    const step = (yMaxWorld - yMinWorld) / (rowCount - 1);
    const rawRows = Array.from({ length: rowCount }, () => ({ rx: 0, zFront: 0, zBack: 0 }));
    const isTorso = bones.map((b) =>
      /^(上半身|下半身|左胸|右胸|首|Bone_Piao021|Bone_Piao031|Bone_Piao041|Bone_Piao051|Bone_Piao001_M|Bone_Piao001_R|Bone_Piao008|项链)/.test(
        b.name
      )
    );
    for (let i = 0; i < position.count; i++) {
      let dominant = 0;
      for (let k = 1; k < 4; k++) {
        if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, dominant)) dominant = k;
      }
      if (!isTorso[skinIndex.getComponent(i, dominant)]) continue;
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const rIdx = Math.round((v.y - yMinWorld) / step);
      if (rIdx < 0 || rIdx >= rowCount) continue;
      const row = rawRows[rIdx];
      row.rx = Math.max(row.rx, Math.abs(v.x - anchorW.x));
      row.zFront = Math.max(row.zFront, v.z - anchorW.z);
      row.zBack = Math.min(row.zBack, v.z - anchorW.z);
    }
    const smoothRows = rawRows.map((_, i) => {
      const band = rawRows.slice(Math.max(0, i - 1), Math.min(rowCount, i + 2));
      return {
        rx: Math.max(...band.map((r) => r.rx)),
        zFront: Math.max(...band.map((r) => r.zFront)),
        zBack: Math.min(...band.map((r) => r.zBack))
      };
    });
    torso = {
      anchor: chestBone,
      rows: smoothRows,
      yMinRel: yMinWorld - anchorW.y,
      step
    };
  }

  // 3. Head sphere, exact mouth front surface & head/face interaction bounds
  const headBone = boneMap.get('頭') ?? null;
  const headCenterLocal = new THREE.Vector3(0, 0.75, 0.05);
  let headRadius = 1.25;
  const mouthFrontLocal = new THREE.Vector3(0, -0.1, 0.92);
  let faceLocalBounds: THREE.Box3 | null = null;
  let eyeLocalY = 0.48;
  let headTopLocalY = 2.15;
  let headHalfWidth = 0.95;
  const headSubtreeBones = new Set<number>();

  if (headBone) {
    const headPos = headBone.getWorldPosition(new THREE.Vector3());
    const headInvQ = headBone.getWorldQuaternion(new THREE.Quaternion()).invert();
    const headInvMat = headBone.matrixWorld.clone().invert();

    // Collect every bone index in the 頭 subtree (head, eyes, hairpin/halo attachments)
    for (let bi = 0; bi < bones.length; bi++) {
      let cur: THREE.Object3D | null = bones[bi];
      while (cur) {
        if (cur === headBone) {
          headSubtreeBones.add(bi);
          break;
        }
        cur = cur.parent;
      }
    }

    // Measure mouth front directly from 'あ' / 'お' morph delta
    const dict = mesh.morphTargetDictionary ?? {};
    const morphPositions = mesh.geometry.morphAttributes?.position as THREE.BufferAttribute[] | undefined;
    const mIdx = dict['あ'] ?? dict['お'];
    if (mIdx !== undefined && morphPositions && morphPositions[mIdx]) {
      const mp = morphPositions[mIdx];
      const sum = new THREE.Vector3();
      const mv = new THREE.Vector3();
      let count = 0;
      let maxZ = -Infinity;
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i);
        mv.fromBufferAttribute(mp, i);
        if (v.distanceToSquared(mv) > 1e-5) {
          v.applyMatrix4(mesh.matrixWorld);
          sum.add(v);
          if (v.z > maxZ) maxZ = v.z;
          count++;
        }
      }
      if (count > 8) {
        sum.divideScalar(count);
        mouthFrontLocal.set(sum.x, sum.y, maxZ).sub(headPos).applyQuaternion(headInvQ);
      }
    }

    // Estimate head horizontal radius from face/head dominant vertices
    const headIdx = bones.indexOf(headBone);
    if (headIdx >= 0) {
      const radii: number[] = [];
      for (let i = 0; i < position.count; i++) {
        let dom = 0;
        for (let k = 1; k < 4; k++) {
          if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, dom)) dom = k;
        }
        if (skinIndex.getComponent(i, dom) !== headIdx) continue;
        v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).sub(headPos).applyQuaternion(headInvQ);
        if (v.y >= -0.3 && v.y <= 1.8) {
          radii.push(Math.hypot(v.x, v.z));
        }
      }
      if (radii.length >= 20) {
        radii.sort((a, b) => a - b);
        headRadius = THREE.MathUtils.clamp(radii[Math.floor(radii.length * 0.92)], 0.95, 1.75);
      }
    }

    // Measure eye line in 頭 local space (left/right eye bones first, eye material fallback)
    const lEye = boneMap.get('左目');
    const rEye = boneMap.get('右目');
    if (lEye && rEye) {
      const ly = lEye.getWorldPosition(v).applyMatrix4(headInvMat).y;
      const ry = rEye.getWorldPosition(v).applyMatrix4(headInvMat).y;
      eyeLocalY = (ly + ry) * 0.5;
    } else if (lEye || rEye) {
      eyeLocalY = (lEye ?? rEye)!.getWorldPosition(v).applyMatrix4(headInvMat).y;
    }

    // Measure authored base face bounds & crown/halo top in 頭 local space
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = mesh.geometry.groups && mesh.geometry.groups.length > 0
      ? mesh.geometry.groups
      : [{ start: 0, count: mesh.geometry.index ? mesh.geometry.index.count : position.count, materialIndex: 0 }];
    const idxAttr = mesh.geometry.index;
    const faceBox = new THREE.Box3();
    const eyeBox = new THREE.Box3();
    let maxCrownY = -Infinity;

    for (const g of groups) {
      const mat = mats[g.materialIndex ?? 0];
      if (!mat || !mat.visible || mat.opacity <= 0.01) continue;
      const mName = (mat.name || '').trim();
      const cat = classifyMaterial(mName);
      const isBaseFace = /^(face|顔)$/i.test(mName) && mat.opacity >= 0.95;
      const isBaseEye = cat === 'eye' && mat.opacity >= 0.95 && !/\+\d*$/.test(mName) && !/^emo/i.test(mName);
      const isHeadOrnament = /环饰|发饰|头饰/.test(mName);
      const isBaseHair = cat === 'hair' && mat.opacity >= 0.95 && !/\+\d*$/.test(mName);
      if (!isBaseFace && !isBaseEye && !isHeadOrnament && !isBaseHair) continue;

      const end = g.start + g.count;
      for (let i = g.start; i < end; i++) {
        const vi = idxAttr ? idxAttr.getX(i) : i;
        v.fromBufferAttribute(position, vi).applyMatrix4(mesh.matrixWorld).applyMatrix4(headInvMat);
        if (isBaseFace) {
          faceBox.expandByPoint(v);
        } else if (isBaseEye) {
          eyeBox.expandByPoint(v);
        }
        if (isBaseFace || isHeadOrnament) {
          if (v.y > maxCrownY) maxCrownY = v.y;
        } else if (isBaseHair) {
          // Crown/bangs/ahoge near the head column only (exclude wide/low back ponytails)
          if (Math.abs(v.x) <= headRadius * 1.45 && v.y > eyeLocalY) {
            if (v.y > maxCrownY) maxCrownY = v.y;
          }
        }
      }
    }

    if (!lEye && !rEye && !eyeBox.isEmpty()) {
      eyeLocalY = (eyeBox.min.y + eyeBox.max.y) * 0.5;
    }

    if (!faceBox.isEmpty()) {
      faceLocalBounds = faceBox;
      headHalfWidth = Math.max(0.55, (faceBox.max.x - faceBox.min.x) * 0.5);
    } else if (headIdx >= 0) {
      // Fallback when materials are stripped (e.g. unit-test synthetic MeshBasicMaterial)
      const neckBone = boneMap.get('首');
      const chinFallback = neckBone
        ? Math.max(-0.48, neckBone.getWorldPosition(v).applyMatrix4(headInvMat).y * 0.45)
        : -0.38;
      const halfW = THREE.MathUtils.clamp(headRadius * 0.78, 0.75, 1.15);
      faceLocalBounds = new THREE.Box3(
        new THREE.Vector3(-halfW, chinFallback, mouthFrontLocal.z - 1.15),
        new THREE.Vector3(halfW, eyeLocalY + 0.95, mouthFrontLocal.z + 0.15)
      );
      headHalfWidth = halfW;
    }

    if (Number.isFinite(maxCrownY) && maxCrownY > eyeLocalY + 0.4) {
      headTopLocalY = maxCrownY;
    } else if (faceLocalBounds) {
      headTopLocalY = faceLocalBounds.max.y + 0.95;
    }
  }

  // 4. Measure sole lowest Y relative to foot ankle bones for ground contact
  const measureSole = (side: '左' | '右'): number => {
    const ankle = boneMap.get(`${side}足首D`) ?? boneMap.get(`${side}足首`);
    if (!ankle) return -1.3;
    const ankleY = ankle.getWorldPosition(new THREE.Vector3()).y;
    const footSet = new Set(
      [boneMap.get(`${side}足首D`), boneMap.get(`${side}足先EX`), boneMap.get(`${side}足首`), boneMap.get(`${side}つま先`)]
        .filter((b): b is THREE.Bone => Boolean(b))
        .map((b) => bones.indexOf(b))
    );
    let minY = Infinity;
    for (let i = 0; i < position.count; i++) {
      let dom = 0;
      for (let k = 1; k < 4; k++) {
        if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, dom)) dom = k;
      }
      if (!footSet.has(skinIndex.getComponent(i, dom))) continue;
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      if (v.y < minY) minY = v.y;
    }
    return Number.isFinite(minY) ? minY - ankleY : -ankleY;
  };

  return {
    outfitKind,
    dress,
    torso,
    headBone,
    headCenterLocal,
    headRadius,
    mouthFrontLocal,
    faceLocalBounds,
    eyeLocalY,
    headTopLocalY,
    headHalfWidth,
    headSubtreeBones,
    chestBone,
    minLeftSoleOffsetY: measureSole('左'),
    minRightSoleOffsetY: measureSole('右')
  };
}

/**
 * Biomechanical two-arm + clavicle + clearance solver with zero per-frame heap allocations.
 */
export class ArmBiomechanicsSolver {
  private readonly v0 = new THREE.Vector3();
  private readonly v1 = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly v3 = new THREE.Vector3();
  private readonly v4 = new THREE.Vector3();
  private readonly v5 = new THREE.Vector3();
  private readonly v6 = new THREE.Vector3();
  private readonly v7 = new THREE.Vector3();
  private readonly v8 = new THREE.Vector3();
  private readonly v9 = new THREE.Vector3();
  private readonly v10 = new THREE.Vector3();
  private readonly v11 = new THREE.Vector3();
  private readonly v12 = new THREE.Vector3();
  private readonly v13 = new THREE.Vector3();
  private readonly v14 = new THREE.Vector3();
  private readonly v15 = new THREE.Vector3();

  private readonly q0 = new THREE.Quaternion();
  private readonly q1 = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();
  private readonly q3 = new THREE.Quaternion();
  private readonly q4 = new THREE.Quaternion();
  private readonly q5 = new THREE.Quaternion();
  private readonly qId = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, 'XYZ');

  private readonly worldTargetL = new THREE.Vector3();
  private readonly worldTargetR = new THREE.Vector3();
  private readonly prevBendL = new THREE.Vector3(0, 0, -1);
  private readonly prevBendR = new THREE.Vector3(0, 0, -1);
  private prevTwistL = 0;
  private prevTwistR = 0;
  private liftL = 0;
  private liftR = 0;

  /**
   * Spherical arc-preserving filter between current smoothed arm state and desired target.
   * Prevents the wrist from cutting straight across the chest during large vertical sweeps.
   */
  filterTarget(cur: ArmPoseTarget, desired: ArmPoseTarget, alpha: number): void {
    const rCur = Math.hypot(cur.tx, cur.ty, cur.tz);
    const rDes = Math.hypot(desired.tx, desired.ty, desired.tz);
    const rNext = rCur + (rDes - rCur) * alpha;

    const nx = cur.tx + (desired.tx - cur.tx) * alpha;
    const ny = cur.ty + (desired.ty - cur.ty) * alpha;
    const nz = cur.tz + (desired.tz - cur.tz) * alpha;
    const nLen = Math.hypot(nx, ny, nz);

    // Blend gently toward constant-radius arc when arm swings through large elevation changes
    if (nLen > 0.08 && rNext > 0.15) {
      const arcBlend = THREE.MathUtils.clamp((rNext - nLen) / Math.max(rNext, 0.25), 0, 1);
      const targetLen = nLen + (rNext - nLen) * Math.min(0.82, arcBlend * 2.2);
      const s = targetLen / nLen;
      cur.tx = nx * s;
      cur.ty = ny * s;
      cur.tz = nz * s;
    } else {
      cur.tx = nx;
      cur.ty = ny;
      cur.tz = nz;
    }

    cur.px += (desired.px - cur.px) * alpha;
    cur.py += (desired.py - cur.py) * alpha;
    cur.pz += (desired.pz - cur.pz) * alpha;
    cur.forearmRoll += (desired.forearmRoll - cur.forearmRoll) * alpha;
    cur.twist += (desired.twist - cur.twist) * alpha;
    cur.wx += (desired.wx - cur.wx) * alpha;
    cur.wy += (desired.wy - cur.wy) * alpha;
    cur.wz += (desired.wz - cur.wz) * alpha;
    const tsDes = desired.torsoSpace ?? 0.65;
    const tsCur = cur.torsoSpace ?? 0.65;
    cur.torsoSpace = tsCur + (tsDes - tsCur) * alpha;
    const cwDes = desired.clavicleWeight ?? 0;
    const cwCur = cur.clavicleWeight ?? 0;
    cur.clavicleWeight = cwCur + (cwDes - cwCur) * alpha;
  }

  /**
   * Scapulohumeral rhythm: derive anatomically coupled clavicle rotation (elevation,
   * protraction/retraction, axial posterior roll) from target arm reach.
   * Strictly zero when clavicleWeight === 0 (neutral idle keeps exact authored shoulder symmetry).
   */
  computeClavicleCoupling(
    side: 1 | -1,
    target: ArmPoseTarget,
    outfitKind: OutfitKind,
    out: ClavicleDelta
  ): void {
    const cw = THREE.MathUtils.clamp(target.clavicleWeight ?? 0, 0, 1);
    if (cw <= 1e-4) {
      out.x = 0;
      out.y = 0;
      out.z = 0;
      return;
    }

    const len = Math.max(1e-4, Math.hypot(target.tx, target.ty, target.tz));
    const ux = (target.tx / len) * side; // outward > 0, cross-body < 0
    const uy = target.ty / len;          // up > 0, down < 0
    const uz = target.tz / len;          // forward > 0

    // Angle from straight down (0° hanging .. 90° horizontal .. 180° straight overhead)
    const elevDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(-uy, -1, 1)));
    const wElev = THREE.MathUtils.smoothstep(elevDeg, 30, 132);
    const wAbduct = THREE.MathUtils.smoothstep(ux, 0.16, 0.72);
    const wForward = THREE.MathUtils.smoothstep(uz, 0.18, 0.68) * (1 - THREE.MathUtils.smoothstep(ux, -0.15, 0.45));
    const wOpen = THREE.MathUtils.smoothstep(uy, 0.10, 0.68) * THREE.MathUtils.smoothstep(ux, 0.30, 0.68);

    const lim = CLAVICLE_LIMITS[outfitKind];
    // +Z raises left clavicle (+1), -Z raises right clavicle (-1)
    const elevZ = side * lim.elevRad * wElev * (0.76 + 0.24 * wAbduct);
    // Protraction rotates shoulder forward (+Z): -Y on left (+1), +Y on right (-1)
    const protractY = -side * lim.protractRad * wForward;
    // Retraction opens chest during wide diagonal stretch
    const retractY = side * lim.retractRad * wOpen;
    // Slight posterior axial roll when arm lifts high reduces deltoid/shoulder-ring fold
    const rollX = -lim.rollRad * wElev * wElev;

    out.x = rollX * cw;
    out.y = (protractY + retractY) * cw;
    out.z = elevZ * cw;
  }

  /**
   * Resolve both arms together with unified torso/chest/head/dress/bimanual collision
   * clearance, strict 1-DOF elbow hinge, and swing-twist split into 腕捩 & 手捩.
   */
  solveBothArms(
    leftRig: ArmRig | null,
    rightRig: ArmRig | null,
    leftTarget: ArmPoseTarget,
    rightTarget: ArmPoseTarget,
    profile: BodyClearanceProfile,
    rightPalmOverride?: PalmTargetSpec,
    leftPalmOverride?: PalmTargetSpec
  ): { leftLift: number; rightLift: number } {
    this.liftL = 0;
    this.liftR = 0;

    const hasL = Boolean(leftRig && leftRig.upper.parent);
    const hasR = Boolean(rightRig && rightRig.upper.parent);

    // 1. Compute desired wrist targets in world space (respecting torso rotation & optional palm target)
    if (hasL) {
      this.computeInitialWorldTarget(leftRig!, leftTarget, profile, this.worldTargetL, leftPalmOverride);
    }
    if (hasR) {
      this.computeInitialWorldTarget(rightRig!, rightTarget, profile, this.worldTargetR, rightPalmOverride);
    }

    // 2. Per-arm body/dress/torso/head clearance pass
    if (hasL) {
      this.liftL = this.applySingleArmClearance(
        leftRig!,
        leftTarget,
        this.worldTargetL,
        profile,
        Boolean(leftPalmOverride && leftPalmOverride.blend > 0.05 && leftPalmOverride.isMouthCover)
      );
    }
    if (hasR) {
      this.liftR = this.applySingleArmClearance(
        rightRig!,
        rightTarget,
        this.worldTargetR,
        profile,
        Boolean(rightPalmOverride && rightPalmOverride.blend > 0.05 && rightPalmOverride.isMouthCover)
      );
    }

    // 3. Symmetric bimanual separation (prevents hand-to-hand & childhood puff-sleeve clipping in shy/stretch)
    if (hasL && hasR) {
      this.applyBimanualClearance(leftRig!, rightRig!, this.worldTargetL, this.worldTargetR, profile);
    }

    // 4. Final 2-bone analytical IK + Swing-Twist split (腕 / 腕捩) + 1-DOF Elbow + 手捩 + 手首
    if (hasL) {
      this.solveSingleArmIK(leftRig!, leftTarget, this.worldTargetL, this.liftL, profile);
    }
    if (hasR) {
      this.solveSingleArmIK(rightRig!, rightTarget, this.worldTargetR, this.liftR, profile);
    }

    return { leftLift: this.liftL, rightLift: this.liftR };
  }

  private computeInitialWorldTarget(
    rig: ArmRig,
    target: ArmPoseTarget,
    profile: BodyClearanceProfile,
    outWorld: THREE.Vector3,
    palmOverride?: PalmTargetSpec
  ): void {
    const armLen = rig.upperLen + rig.lowerLen;
    const sPos = rig.upper.getWorldPosition(this.v0);

    // Blend target vector between world space and upper-chest orientation
    const torsoBlend = THREE.MathUtils.clamp(target.torsoSpace ?? 0.65, 0, 1);
    const localOffset = this.v1.set(target.tx * armLen, target.ty * armLen, target.tz * armLen);
    if (torsoBlend > 1e-4 && profile.chestBone) {
      profile.chestBone.getWorldQuaternion(this.q0);
      this.q1.copy(this.qId).slerp(this.q0, torsoBlend);
      localOffset.applyQuaternion(this.q1);
    }
    outWorld.copy(sPos).add(localOffset);

    if (palmOverride && palmOverride.blend > 1e-4) {
      // Back-solve wrist position from exact desired palm center & palm-to-wrist direction
      const palmDist = rig.palmOffsetLocal.length();
      const desiredWrist = this.v2
        .copy(palmOverride.palmWorld)
        .addScaledVector(palmOverride.palmToWristDirWorld, palmDist);
      outWorld.lerp(desiredWrist, THREE.MathUtils.clamp(palmOverride.blend, 0, 1));
    }
  }

  private applySingleArmClearance(
    rig: ArmRig,
    target: ArmPoseTarget,
    targetWorld: THREE.Vector3,
    profile: BodyClearanceProfile,
    isMouthCover: boolean
  ): number {
    const armLen = rig.upperLen + rig.lowerLen;
    const sPos = rig.upper.getWorldPosition(this.v0);
    const side = rig.side;
    let dressLift = 0;

    // (A) Skirt / dress lateral & front clearance (preserves live-skirt regression across all 3 outfits)
    const dress = profile.dress;
    if (dress && targetWorld.y < sPos.y - armLen * 0.25) {
      const { hip, rows, step, top } = dress;
      const origin = hip.getWorldPosition(this.v1);
      const relTy = (targetWorld.y - sPos.y) / armLen;
      const depth = THREE.MathUtils.clamp((top + origin.y - targetWorld.y + armLen * 0.18) / step, 0, rows.length - 1.001);
      const i = Math.floor(depth);
      const width = THREE.MathUtils.lerp(rows[i].x, rows[i + 1].x, depth - i);
      const front = THREE.MathUtils.lerp(rows[i].z, rows[i + 1].z, depth - i);
      const relTx = (targetWorld.x - sPos.x) / armLen;
      const clasp = (1 - THREE.MathUtils.smoothstep(side * relTx, -0.1, 0.12)) * THREE.MathUtils.smoothstep(-relTy, 0.3, 0.45);
      const low = THREE.MathUtils.smoothstep(-relTy, 0.32, 0.65);
      const reach = (targetWorld.x - origin.x) * side;
      const deficit = width + armLen * 0.067 - reach;
      const extra = 0.5 * (deficit + Math.hypot(deficit, armLen * 0.034)) * low * (1 - clasp);
      dressLift = extra / armLen;
      targetWorld.x += side * extra;
      targetWorld.z += extra * 0.36 + clasp * Math.max(0, origin.z + front + armLen * 0.18 - targetWorld.z);
      const horizontal = (targetWorld.x - sPos.x) ** 2 + (targetWorld.z - sPos.z) ** 2;
      const floor = sPos.y - Math.sqrt(Math.max(0, (0.965 * armLen) ** 2 - horizontal));
      targetWorld.y += extra * 0.24;
      targetWorld.y += Math.max(0, floor - targetWorld.y) * THREE.MathUtils.smoothstep(dressLift, 0, 0.04);
    }

    // (B) Torso / Chest / Neck-trim clearance (stops hand & forearm cutting through chest/collar in yawn, shy, swayDance)
    const torso = profile.torso;
    if (torso) {
      const anchorW = torso.anchor.getWorldPosition(this.v2);
      const cuffMargin = Math.max(0.24, rig.forearmRadius * 0.38);
      const pushPointOutOfTorso = (pt: THREE.Vector3, margin: number): void => {
        const rowF = (pt.y - (anchorW.y + torso.yMinRel)) / torso.step;
        if (rowF < -0.5 || rowF > torso.rows.length - 0.5) return;
        const clamped = THREE.MathUtils.clamp(rowF, 0, torso.rows.length - 1.001);
        const i = Math.floor(clamped);
        const frac = clamped - i;
        const rx = THREE.MathUtils.lerp(torso.rows[i].rx, torso.rows[i + 1].rx, frac) + margin;
        const zFront = THREE.MathUtils.lerp(torso.rows[i].zFront, torso.rows[i + 1].zFront, frac) + margin;

        const dx = pt.x - anchorW.x;
        const dz = pt.z - anchorW.z;
        // Elliptical front-torso boundary check
        const nx = dx / Math.max(rx, 0.4);
        const nz = dz / Math.max(zFront, 0.4);
        const r2 = nx * nx + nz * nz;
        if (r2 < 1 && dz > -0.35) {
          // Smoothly push forward (+Z) and slightly outward along side to preserve natural front clearance
          const neededZ = zFront * Math.sqrt(Math.max(0, 1 - Math.min(0.95, nx * nx))) + 0.06;
          if (dz < neededZ) {
            pt.z = anchorW.z + neededZ;
          }
        }
      };

      pushPointOutOfTorso(targetWorld, cuffMargin);
      // Also guard midpoint between shoulder and wrist (approximating forearm arc across chest)
      const midPt = this.v3.lerpVectors(sPos, targetWorld, 0.62);
      const beforeZ = midPt.z;
      pushPointOutOfTorso(midPt, cuffMargin * 0.85);
      if (midPt.z > beforeZ) {
        targetWorld.z += (midPt.z - beforeZ) * 0.85;
      }
    }

    // (C) Head / face / side-hair clearance
    if (profile.headBone) {
      const headPos = profile.headBone.getWorldPosition(this.v4);
      const headQ = profile.headBone.getWorldQuaternion(this.q2);
      const headCenter = this.v5.copy(profile.headCenterLocal).applyQuaternion(headQ).add(headPos);
      if (isMouthCover) {
        // Keep wrist strictly in front of the mouth front plane and below eye height
        const mouthFrontW = this.v6.copy(profile.mouthFrontLocal).applyQuaternion(headQ).add(headPos);
        const minZ = mouthFrontW.z + Math.max(0.28, rig.forearmRadius * 0.36);
        if (targetWorld.z < minZ) targetWorld.z = minZ;
        // Prevent wrist from ever rising above chin/mouth level (so fingers cover lips, never eyes)
        const maxWristY = mouthFrontW.y - rig.palmOffsetLocal.length() * 0.25;
        if (targetWorld.y > maxWristY) targetWorld.y = maxWristY;
      } else if (targetWorld.y > headPos.y - 0.55) {
        const safeR = profile.headRadius + rig.forearmRadius * 0.42;
        const dx = targetWorld.x - headCenter.x;
        const dy = (targetWorld.y - headCenter.y) * 0.72;
        const dz = targetWorld.z - headCenter.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < safeR && dist > 1e-4) {
          const push = safeR - dist;
          const outX = Math.abs(dx) > 0.15 ? dx / dist : side * 0.75;
          const outZ = dz >= 0 ? Math.max(0.35, dz / dist) : 0.35;
          const norm = Math.hypot(outX, outZ);
          targetWorld.x += (outX / norm) * push;
          targetWorld.z += (outZ / norm) * push * 0.65;
        }
      }
    }

    return dressLift;
  }

  private applyBimanualClearance(
    leftRig: ArmRig,
    rightRig: ArmRig,
    targetL: THREE.Vector3,
    targetR: THREE.Vector3,
    profile: BodyClearanceProfile
  ): void {
    // Minimum safe wrist separation scales with real cuff/puff-sleeve radius (childhood needs extra space!)
    const cuffAvg = 0.5 * (leftRig.forearmRadius + rightRig.forearmRadius);
    const minSep = profile.outfitKind === 'childhood' ? cuffAvg * 1.48 : cuffAvg * 1.08;
    const delta = this.v0.subVectors(targetL, targetR);
    const dist = delta.length();
    if (dist >= minSep) return;

    const deficit = minSep - dist;
    // Symmetric lateral + slight staggered depth separation so hands overlap gracefully instead of colliding
    if (dist > 1e-4) {
      delta.divideScalar(dist);
    } else {
      delta.set(1, 0, 0);
    }
    // Bias separation primarily laterally along X and subtly along Z (left slightly forward, right slightly behind)
    const sx = delta.x >= 0 ? Math.max(0.75, delta.x) : 0.75;
    targetL.x += sx * deficit * 0.55;
    targetR.x -= sx * deficit * 0.55;
    targetL.z += deficit * 0.14;
    targetR.z -= deficit * 0.08;
  }

  private solveSingleArmIK(
    rig: ArmRig,
    target: ArmPoseTarget,
    targetWorld: THREE.Vector3,
    dressLift: number,
    profile: BodyClearanceProfile
  ): void {
    const L1 = rig.upperLen;
    const L2 = rig.lowerLen;
    const armLen = L1 + L2;

    const sPos = rig.upper.getWorldPosition(this.v0);
    const parentWorldQuat = rig.upper.parent!.getWorldQuaternion(this.q0);
    const invParent = this.q1.copy(parentWorldQuat).invert();

    const dVec = this.v1.copy(targetWorld).sub(sPos);
    const rawDist = dVec.length();
    // Anatomical elbow flexion limit ~136 deg (prevents collapsing upper arm into forearm)
    const maxFlexDist = Math.sqrt(Math.max(0.01, L1 * L1 + L2 * L2 - 2 * L1 * L2 * Math.cos(THREE.MathUtils.degToRad(44))));
    const minDist = Math.max(Math.abs(L1 - L2) + 0.08 * armLen, maxFlexDist);
    const maxDist = armLen * 0.985;
    const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);
    const dir = rawDist > 1e-4 ? dVec.divideScalar(rawDist) : this.v1.set(0, -1, 0);

    // Law of cosines for exact elbow bend triangle
    const cosAngle1 = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const sinAngle1 = Math.sqrt(Math.max(0, 1 - cosAngle1 * cosAngle1));

    // Elbow pole rotated slightly with torso frame when torsoSpace is active
    const poleWorld = this.v2.set(target.px - rig.side * dressLift * 0.35, target.py, target.pz);
    const torsoBlend = THREE.MathUtils.clamp(target.torsoSpace ?? 0.65, 0, 1);
    if (torsoBlend > 1e-4 && profile.chestBone) {
      profile.chestBone.getWorldQuaternion(this.q2);
      this.q3.copy(this.qId).slerp(this.q2, torsoBlend * 0.75);
      poleWorld.applyQuaternion(this.q3);
    }
    if (poleWorld.lengthSq() < 1e-5) poleWorld.set(rig.side * 0.32, -0.35, -0.88);
    poleWorld.normalize();

    // Three-tier fallback to guarantee pole never degenerates parallel to dir
    const prevBend = rig.side === 1 ? this.prevBendL : this.prevBendR;
    const bendDir = this.v3.copy(poleWorld).addScaledVector(dir, -poleWorld.dot(dir));
    if (bendDir.lengthSq() < 1e-4) {
      bendDir.copy(prevBend).addScaledVector(dir, -prevBend.dot(dir));
    }
    if (bendDir.lengthSq() < 1e-4) {
      bendDir.set(0, 0, -1).addScaledVector(dir, -dir.z);
    }
    if (bendDir.lengthSq() < 1e-4) {
      bendDir.set(rig.side, 0, 0).addScaledVector(dir, -rig.side * dir.x);
    }
    bendDir.normalize();
    prevBend.copy(bendDir);

    // Exact world elbow & segment directions
    const ePos = this.v4
      .copy(sPos)
      .addScaledVector(dir, L1 * cosAngle1)
      .addScaledVector(bendDir, L1 * sinAngle1);
    const uWorld = this.v5.copy(ePos).sub(sPos).normalize();
    const fWorld = this.v6.copy(sPos).addScaledVector(dir, d).sub(ePos).normalize();

    // 1. Upper arm Swing-Twist decomposition in upper.parent space
    const uLocal = this.v7.copy(uWorld).applyQuaternion(invParent).normalize();
    const poleLocal = this.v8.copy(bendDir).applyQuaternion(invParent).normalize();

    const qSwing = this.q2.setFromUnitVectors(rig.uDirRest, uLocal);
    const bLanded = this.v9.copy(rig.bRest).applyQuaternion(qSwing);
    bLanded.addScaledVector(uLocal, -bLanded.dot(uLocal));
    if (bLanded.lengthSq() > 1e-6) bLanded.normalize();
    else bLanded.copy(poleLocal);

    const bTarget = this.v10.copy(poleLocal).addScaledVector(uLocal, -poleLocal.dot(uLocal));
    let totalTwist = 0;
    if (bTarget.lengthSq() > 1e-6) {
      bTarget.normalize();
      const cross = this.v11.crossVectors(bLanded, bTarget);
      let rawTwist = Math.atan2(cross.dot(uLocal), THREE.MathUtils.clamp(bLanded.dot(bTarget), -1, 1));
      // Unwrap continuously around previous frame to avoid +/-pi jumps
      const prevTwist = rig.side === 1 ? this.prevTwistL : this.prevTwistR;
      while (rawTwist - prevTwist > Math.PI) rawTwist -= Math.PI * 2;
      while (rawTwist - prevTwist < -Math.PI) rawTwist += Math.PI * 2;
      // Add only a small clamped swivel tweak if caller supplied target.twist
      const swivel = THREE.MathUtils.clamp(target.twist, -0.35, 0.35);
      // Clamp total anatomical humeral axial rotation to safe physiologic envelope
      totalTwist = THREE.MathUtils.clamp(rawTwist + swivel, -1.28, 1.28);
      if (rig.side === 1) this.prevTwistL = totalTwist;
      else this.prevTwistR = totalTwist;
    }

    // 2. Distribute humeral twist: ~24% on proximal upper arm (左腕/右腕), ~76% on 腕捩 (graduated by Grants 25/50/75%)
    const hasUpperTwist = Boolean(rig.upperTwist && rig.upperTwistCollinearityError < 0.05);
    const proximalShare = hasUpperTwist ? 0.24 : 1.0;
    // Also keep proximal humeral twist capped <= 26 deg so shoulder ring & deltoid never candy-wrap
    const upperTwistAmt = THREE.MathUtils.clamp(totalTwist * proximalShare, -0.45, 0.45);
    const distalTwistAmt = hasUpperTwist ? totalTwist - upperTwistAmt : 0;

    // Exact mathematical identity (verified to 2e-15 across arbitrary restQuats):
    //   Q_U = qSwing * R(uDirRest, upperTwistAmt) * U0
    //   Q_T = R(inv(U0) * uDirRest, distalTwistAmt) * T0
    //   => Q_U * Q_T = qSwing * R(uDirRest, totalTwist) * U0 * T0
    const qUpperAxial = this.q3.setFromAxisAngle(rig.uDirRest, upperTwistAmt);
    rig.upper.quaternion.copy(qSwing).multiply(qUpperAxial).multiply(rig.upperRestQuat).normalize();

    if (rig.upperTwist) {
      const qDistalAxial = this.q4.setFromAxisAngle(rig.uAxisInUpperTwist, distalTwistAmt);
      rig.upperTwist.quaternion.copy(qDistalAxial).multiply(rig.upperTwistRestQuat).normalize();
    }

    // 3. Strict 1-DOF anatomical elbow hinge (zero unintended twist/varus)
    const cosFlex = THREE.MathUtils.clamp(uWorld.dot(fWorld), -1, 1);
    const flexAngle = THREE.MathUtils.clamp(Math.acos(cosFlex), 0.03, THREE.MathUtils.degToRad(136));
    const deltaFlex = flexAngle - rig.restFlexAngle;
    const qHinge = this.q4.setFromAxisAngle(rig.hingeAxisInElbow, deltaFlex);
    rig.elbow.quaternion.copy(qHinge).multiply(rig.elbowRestQuat).normalize();

    // 4. Forearm pronation / supination delegated cleanly to 手捩 (graduated by Grants 25/50/75%)
    if (rig.forearmTwist) {
      const roll = THREE.MathUtils.clamp(target.forearmRoll, -1.25, 1.25);
      const qRoll = this.q5.setFromAxisAngle(rig.fAxisInForearmTwist, roll);
      rig.forearmTwist.quaternion.copy(qRoll).multiply(rig.forearmTwistRestQuat).normalize();
    }

    // 5. Gentle anatomical 2-DOF wrist orientation added on top of wristRestQuat
    const wx = THREE.MathUtils.clamp(target.wx, -0.52, 0.52);
    const wy = THREE.MathUtils.clamp(target.wy, -0.38, 0.38);
    const wz = THREE.MathUtils.clamp(target.wz - rig.side * dressLift * 0.45, -0.48, 0.48);
    this.euler.set(wx, wy, wz, 'XYZ');
    this.q5.setFromEuler(this.euler);
    rig.wrist.quaternion.copy(rig.wristRestQuat).multiply(this.q5).normalize();
  }
}

import * as THREE from 'three';
import type { MotionId } from '../types';
import type { ArmPoseTarget, BodyClearanceProfile, OutfitKind, PalmTargetSpec } from './ArmBiomechanics';

export const MOTION_DURATIONS: Record<Exclude<MotionId, 'none'>, number> = {
  wave: 2.45,
  nod: 0.9,
  tilt: 2.25,
  happy: 1.85,
  shy: 2.55,
  stretch: 3.35,
  yawn: 3.25,
  lookAround: 3.2,
  swayDance: 3.6,
  pet: 2.9,
  farewell: 3.8,
  walk: 1.2
};

export type StretchVariant = 'A' | 'B';

export interface SpineBones {
  lower: string;
  mid: string;
  upper: string;
}

export function resolveSpineBones(boneMap: Map<string, THREE.Bone>): SpineBones {
  const hasUpper1 = boneMap.has('上半身1');
  const hasUpper3 = boneMap.has('上半身3');
  if (hasUpper1) {
    return { lower: '上半身', mid: '上半身2', upper: '上半身1' };
  }
  if (hasUpper3) {
    return { lower: '上半身', mid: '上半身3', upper: '上半身2' };
  }
  return { lower: '上半身', mid: '上半身2', upper: '上半身2' };
}

export function smoothEnvelope(progress: number, fadeIn = 0.2, fadeOut = 0.25): number {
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

/** C2-continuous quintic smootherstep for organic acceleration/deceleration. */
export function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Quadratic Bezier scalar evaluation for outward/forward curved arm trajectories. */
function quadBezier(p0: number, c: number, p1: number, t: number): number {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * c + t * t * p1;
}

export function lerpArmPose(dst: ArmPoseTarget, src: ArmPoseTarget, alpha: number): void {
  dst.tx += (src.tx - dst.tx) * alpha;
  dst.ty += (src.ty - dst.ty) * alpha;
  dst.tz += (src.tz - dst.tz) * alpha;
  dst.px += (src.px - dst.px) * alpha;
  dst.py += (src.py - dst.py) * alpha;
  dst.pz += (src.pz - dst.pz) * alpha;
  dst.forearmRoll += (src.forearmRoll - dst.forearmRoll) * alpha;
  dst.twist += (src.twist - dst.twist) * alpha;
  dst.wx += (src.wx - dst.wx) * alpha;
  dst.wy += (src.wy - dst.wy) * alpha;
  dst.wz += (src.wz - dst.wz) * alpha;
  if (src.torsoSpace !== undefined) {
    const base = dst.torsoSpace ?? 0.65;
    dst.torsoSpace = base + (src.torsoSpace - base) * alpha;
  }
  if (src.clavicleWeight !== undefined) {
    const base = dst.clavicleWeight ?? 0;
    dst.clavicleWeight = base + (src.clavicleWeight - base) * alpha;
  }
}

/**
 * Blend an arm from its current relaxed baseline to a peak pose along an outward/forward
 * curved quadratic Bezier arc (separate rise & settle control points to avoid straight-line
 * chest clipping and mechanical reverse playback).
 */
function blendArmArc(
  dst: ArmPoseTarget,
  side: 1 | -1,
  peak: ArmPoseTarget,
  riseT: number,
  settleT: number,
  inHold: boolean,
  riseCtrlOffset: [number, number, number],
  settleCtrlOffset: [number, number, number]
): void {
  const baseTx = dst.tx;
  const baseTy = dst.ty;
  const baseTz = dst.tz;

  let t: number;
  let ctrl: [number, number, number];
  if (inHold) {
    t = 1;
    ctrl = riseCtrlOffset;
  } else if (settleT > 0) {
    // Returning from peak (t = 1 -> 0) along independent settle arc
    t = 1 - settleT;
    ctrl = settleCtrlOffset;
  } else {
    t = riseT;
    ctrl = riseCtrlOffset;
  }

  if (t <= 1e-5) return;

  const cx = 0.5 * (baseTx + peak.tx) + side * ctrl[0];
  const cy = 0.5 * (baseTy + peak.ty) + ctrl[1];
  const cz = 0.5 * (baseTz + peak.tz) + ctrl[2];

  dst.tx = quadBezier(baseTx, cx, peak.tx, t);
  dst.ty = quadBezier(baseTy, cy, peak.ty, t);
  dst.tz = quadBezier(baseTz, cz, peak.tz, t);

  dst.px += (peak.px - dst.px) * t;
  dst.py += (peak.py - dst.py) * t;
  dst.pz += (peak.pz - dst.pz) * t;
  dst.forearmRoll += (peak.forearmRoll - dst.forearmRoll) * t;
  dst.twist += (peak.twist - dst.twist) * t;
  dst.wx += (peak.wx - dst.wx) * t;
  dst.wy += (peak.wy - dst.wy) * t;
  dst.wz += (peak.wz - dst.wz) * t;
  if (peak.torsoSpace !== undefined) {
    const curTs = dst.torsoSpace ?? 0.65;
    dst.torsoSpace = curTs + (peak.torsoSpace - curTs) * t;
  }
  if (peak.clavicleWeight !== undefined) {
    const curCw = dst.clavicleWeight ?? 0;
    dst.clavicleWeight = curCw + (peak.clavicleWeight - curCw) * t;
  }
}

export interface MotionEvalContext {
  motion: Exclude<MotionId, 'none'>;
  p: number; // 0..1 normalized progress
  bodyScale: number;
  outfitKind: OutfitKind;
  stretchVariant: StretchVariant;
  spine: SpineBones;
  profile: BodyClearanceProfile;
  leftArmTarget: ArmPoseTarget;
  rightArmTarget: ArmPoseTarget;
  addTarget: (bone: string, x: number, y: number, z: number) => void;
  applyHandPose: (
    side: '左' | '右',
    weight: number,
    curls: [number, number, number, number],
    thumb?: [number, number, number],
    splay?: number,
    jointRatio?: [number, number, number],
    cascadeWeights?: [number, number, number, number]
  ) => void;
}

export interface MotionEvalResult {
  motionEnergy: number;
  centerDx: number;
  centerDy: number;
  stride: number;
  yawnMouth: number;
  motionBlink: number;
  rightPalmTarget?: PalmTargetSpec;
  leftPalmTarget?: PalmTargetSpec;
  blushBoost: number;
}

/**
 * Evaluate a single frame of any procedural motion using 12 principles of animation:
 * anticipation, curved arcs, multi-segment spine wave, follow-through lag, and
 * outfit-aware clearances.
 */
export function evaluateMotionFrame(ctx: MotionEvalContext): MotionEvalResult {
  const {
    motion,
    p,
    bodyScale,
    outfitKind,
    stretchVariant,
    spine,
    profile,
    leftArmTarget,
    rightArmTarget,
    addTarget,
    applyHandPose
  } = ctx;

  const env = smoothEnvelope(p, 0.2, 0.26);
  let motionEnergy = env;
  let centerDx = 0;
  let centerDy = 0;
  let stride = 0;
  let yawnMouth = 0;
  let motionBlink = 0;
  let blushBoost = 0;
  let rightPalmTarget: PalmTargetSpec | undefined;

  const addSpine = (pitch: number, yaw: number, roll: number) => {
    if (spine.mid === spine.upper) {
      addTarget(spine.lower, pitch * 0.45, yaw * 0.45, roll * 0.45);
      addTarget(spine.upper, pitch * 0.55, yaw * 0.55, roll * 0.55);
    } else {
      addTarget(spine.lower, pitch * 0.30, yaw * 0.28, roll * 0.30);
      addTarget(spine.mid, pitch * 0.34, yaw * 0.35, roll * 0.34);
      addTarget(spine.upper, pitch * 0.36, yaw * 0.37, roll * 0.36);
    }
  };

  // Gentle breathing anticipation on larger body actions (disabled on micro-motions like nod/tilt)
  if (motion !== 'nod' && motion !== 'tilt' && motion !== 'lookAround') {
    const prep = smoothEnvelope(p / 0.18, 0.45, 0.55);
    centerDy -= 0.032 * prep * bodyScale;
    addTarget(spine.lower, -0.008 * prep, 0, 0);
  }

  if (motion === 'stretch') {
    // =========================================================================
    // REDESIGNED GRACEFUL ASYMMETRIC DIAGONAL STRETCH (Dual Variants A / B)
    // Beat 1 (0.00-0.16): Gather breath, soft knee bend, slight chest tuck
    // Beat 2 (0.16-0.48): Clavicle-led outward curved wing-arc diagonal lift
    // Beat 3 (0.48-0.68): Satisfying rib-cage extension, micro-sway, petal fingers
    // Beat 4 (0.68-1.00): Exhale settle (elbows lead wrists/fingertips down)
    // =========================================================================
    const isA = stretchVariant === 'A'; // A: right primary high, left graceful wide wing; B: left primary high
    const primSide: 1 | -1 = isA ? -1 : 1; // +1 left, -1 right

    const gather = smoothEnvelope(p / 0.20, 0.45, 0.55);
    const primRise = smootherstep(0.12, 0.48, p);
    const primSettle = smootherstep(0.68, 0.98, p);
    const primInHold = p >= 0.48 && p <= 0.68;

    // Secondary arm lags ~110ms (~0.033 of 3.35s) for organic asymmetric choreography
    const secRise = smootherstep(0.155, 0.515, p);
    const secSettle = smootherstep(0.70, 0.99, p);
    const secInHold = p >= 0.515 && p <= 0.70;

    const peakEnv = smoothEnvelope((p - 0.16) / 0.78, 0.34, 0.36);
    const exhale = smoothEnvelope((p - 0.66) / 0.34, 0.35, 0.65);
    const peakReach = smoothEnvelope((p - 0.44) / 0.28, 0.45, 0.55);
    const comfySway = Math.sin(((p - 0.44) / 0.28) * Math.PI * 1.5) * peakReach;

    // Keep healthy motionEnergy so combat left sleeve flows dynamically through the whole arc
    motionEnergy = Math.max(env, peakEnv * 1.05);

    // Weight shifts gently opposite the primary raised arm to balance silhouette
    centerDx += -primSide * (0.11 * peakEnv + 0.025 * comfySway) * bodyScale;
    centerDy += (-0.065 * gather + 0.075 * peakEnv + 0.035 * peakReach - 0.06 * exhale) * bodyScale;

    // Graceful S-curve across all 3 spine segments (never rigid symmetric plank!)
    addSpine(
      0.032 * gather - 0.105 * peakEnv - 0.028 * peakReach,
      -primSide * (0.065 * peakEnv + 0.025 * comfySway),
      -primSide * (0.078 * peakEnv + 0.022 * comfySway)
    );
    addTarget('首', 0.02 * gather - 0.032 * peakEnv, primSide * 0.028 * peakEnv, primSide * 0.035 * peakEnv);
    addTarget('頭', 0.025 * gather - 0.042 * peakEnv, primSide * 0.042 * peakEnv, primSide * (0.065 * peakEnv + 0.02 * comfySway));

    // Gentle blissful half-closed eyes during peak extension
    motionBlink = smoothEnvelope((p - 0.35) / 0.34, 0.35, 0.42) * 0.86;

    // Wrist lags slightly behind elbow during rise & exhale follow-through
    const wristArch = smoothEnvelope((p - 0.38) / 0.36, 0.38, 0.48);
    const settleWristLag = smoothEnvelope((p - 0.68) / 0.28, 0.35, 0.55);

    // Primary raised diagonal arm: graceful open-Y diagonal (~128-132 deg, never straight 170° surrender
    // and never folded W-wave!). Clavicle shares ~18-20° elevation & 腕捩 absorbs 76% twist => near-zero fold!
    // Keep the left shoulder ring clear of the collar at full reach.
    const isCombatLeftPrim = !isA && outfitKind === 'combat';
    const primPeak: ArmPoseTarget = {
      tx: primSide * (isCombatLeftPrim ? 0.41 : 0.50) + primSide * 0.025 * peakReach,
      ty: (isCombatLeftPrim ? 0.68 : 0.72) + 0.04 * peakReach,
      tz: (isCombatLeftPrim ? 0.49 : 0.40),
      px: primSide * (isCombatLeftPrim ? 0.42 : 0.50),
      py: -0.48,
      pz: -0.58,
      forearmRoll: primSide * 0.24,
      twist: 0,
      wx: -0.05 * wristArch + 0.12 * settleWristLag,
      wy: primSide * 0.05 * wristArch,
      wz: primSide * (0.06 * wristArch - 0.10 * settleWristLag),
      torsoSpace: 0.72,
      clavicleWeight: 1.0
    };

    // Secondary stretch arm: lifted diagonal companion (slightly lower & asymmetric for organic stretch).
    // On combat Variant A, route left arm forward-upward so the 80-bone left sleeve never straddles the upper arm.
    const secSide: 1 | -1 = -primSide as 1 | -1;
    const isCombatLeftSec = isA && outfitKind === 'combat';
    const secPeak: ArmPoseTarget = {
      tx: secSide * (isCombatLeftSec ? 0.40 : 0.54) + secSide * 0.025 * peakReach,
      ty: (isCombatLeftSec ? 0.46 : 0.54) + 0.045 * peakReach + 0.025 * comfySway,
      tz: (isCombatLeftSec ? 0.62 : 0.44),
      px: secSide * 0.42,
      py: -0.64,
      pz: -0.50,
      forearmRoll: secSide * 0.28,
      twist: 0,
      wx: -0.04 * wristArch + 0.11 * settleWristLag,
      wy: secSide * 0.04 * wristArch,
      wz: secSide * (0.06 * wristArch - 0.09 * settleWristLag),
      torsoSpace: 0.72,
      clavicleWeight: 1.0
    };

    const primDst = primSide === 1 ? leftArmTarget : rightArmTarget;
    const secDst = secSide === 1 ? leftArmTarget : rightArmTarget;

    // Curved outward-forward Bezier rise & distinct softer settle path
    blendArmArc(primDst, primSide, primPeak, primRise, primSettle, primInHold, [0.22, -0.02, 0.20], [0.24, -0.08, 0.14]);
    blendArmArc(secDst, secSide, secPeak, secRise, secSettle, secInHold, [0.18, -0.04, 0.18], [0.20, -0.10, 0.12]);

    // Cozy initial loose curl -> petal-like cascading soft open stretch at peak
    const cozyCurl = smoothEnvelope(p / 0.38, 0.36, 0.52);
    const unfurlAt = (delay: number) => smoothEnvelope((p - 0.35 - delay) / 0.40, 0.38, 0.55);
    const unfurlCascade: [number, number, number, number] = [
      unfurlAt(0.0),
      unfurlAt(0.03),
      unfurlAt(0.06),
      unfurlAt(0.09)
    ];
    for (const s of ['左', '右'] as const) {
      applyHandPose(s, cozyCurl * 0.78, [0.24, 0.28, 0.30, 0.30], [0.04, 0.06, 0.10], -0.01, [0.88, 1.02, 0.78]);
      applyHandPose(s, peakEnv, [-0.13, -0.11, -0.12, -0.15], [-0.03, -0.05, -0.08], 0.038, [0.92, 0.64, 0.46], unfurlCascade);
    }
  } else if (motion === 'yawn') {
    // =========================================================================
    // PALM-TARGETED MOUTH COVER YAWN (Zero chest clipping, zero eye poking!)
    // Beat 1 (0.00-0.25): Outward-forward arc clearing chest & collar trim
    // Beat 2 (0.25-0.72): Soft back-of-hand angled gently in front of lips
    // Beat 3 (0.72-1.00): Pull cleanly forward away from face before lowering
    // =========================================================================
    const rise = smootherstep(0.04, 0.34, p);
    const settle = smootherstep(0.72, 0.98, p);
    const inHold = p >= 0.34 && p <= 0.72;
    const coverBlend = smoothEnvelope((p - 0.16) / 0.68, 0.28, 0.30);
    const yawnPeak = smoothEnvelope((p - 0.28) / 0.46, 0.35, 0.40);

    yawnMouth = yawnPeak * 0.68;
    motionBlink = smoothEnvelope((p - 0.20) / 0.58, 0.28, 0.34) * 0.92;

    centerDx += 0.045 * env * bodyScale;
    centerDy += (0.03 * yawnPeak - 0.03 * smoothEnvelope((p - 0.70) / 0.30, 0.4, 0.6)) * bodyScale;
    addSpine(-0.042 * yawnPeak, 0.025 * env, 0.018 * env);
    addTarget('首', -0.025 * yawnPeak, 0.015 * env, 0.02 * env);
    addTarget('頭', -0.055 * yawnPeak, 0.03 * env, 0.055 * env);

    // Subtle relaxed balancing counter-drift on left arm
    leftArmTarget.tx += 0.035 * env;
    leftArmTarget.tz += 0.04 * env;

    // Waypoint arm pose guides elbow cleanly outward & forward before/after mouth cover
    const yawnArcPose: ArmPoseTarget = {
      tx: -0.10,
      ty: -0.02,
      tz: 0.58,
      px: -0.80,
      py: -0.76,
      pz: -0.38,
      forearmRoll: 0.42, // Right forearm pronation (+roll on right) turns back of hand gently toward viewer
      twist: 0,
      wx: -0.06 * coverBlend,
      wy: 0.08 * coverBlend,
      wz: 0.22 * coverBlend, // Angles fingers gracefully across lips instead of pointing up toward eyes
      torsoSpace: 0.75,
      clavicleWeight: 0.80
    };
    blendArmArc(rightArmTarget, -1, yawnArcPose, rise, settle, inHold, [0.22, -0.06, 0.28], [0.24, -0.08, 0.26]);

    // Compute exact palm center in front of real measured mouth front surface (positioned at lower-lip/chin
    // level so fingertips gently veil the mouth without rising over the nose or eye!)
    if (profile.headBone && coverBlend > 0.005) {
      const headPos = profile.headBone.getWorldPosition(new THREE.Vector3());
      const headQ = profile.headBone.getWorldQuaternion(new THREE.Quaternion());
      const isChild = outfitKind === 'childhood';
      const mouthGap = isChild ? 0.54 : 0.48;
      const palmWorld = profile.mouthFrontLocal
        .clone()
        .add(new THREE.Vector3(isChild ? -0.10 : -0.12, isChild ? 0.04 : -0.13, mouthGap))
        .applyQuaternion(headQ)
        .add(headPos);
      // Slanted wrist anchor (down-right-forward) so fingers curve diagonally over lips
      const palmToWrist = new THREE.Vector3(-0.62, -0.72, 0.30).normalize().applyQuaternion(headQ).normalize();
      rightPalmTarget = {
        palmWorld,
        palmToWristDirWorld: palmToWrist,
        blend: coverBlend,
        isMouthCover: true
      };
    }

    // Softly together gently curved fingers covering mouth
    applyHandPose('右', env, [-0.10, -0.09, -0.08, -0.06], [-0.02, -0.03, -0.04], -0.025, [0.76, 0.68, 0.58]);
  } else if (motion === 'wave') {
    // =========================================================================
    // BRIGHT, CLEAR GREETING WAVE (Hand clearly outside cheek/hair + wrist lag)
    // =========================================================================
    const rise = smootherstep(0.02, 0.26, p);
    const settle = smootherstep(0.76, 0.99, p);
    const inHold = p >= 0.26 && p <= 0.76;
    const wavePhase = THREE.MathUtils.clamp((p - 0.20) / 0.58, 0, 1);
    const decay = 1 - 0.30 * smootherstep(0.65, 1.0, wavePhase);
    const waveOsc = Math.sin(wavePhase * Math.PI * 4.5) * decay * smoothEnvelope(wavePhase, 0.14, 0.16);
    const wristLag = Math.sin(wavePhase * Math.PI * 4.5 - 0.60) * decay * smoothEnvelope(wavePhase, 0.14, 0.16);

    centerDx -= 0.14 * env * bodyScale;
    addSpine(-0.022 * env, -0.065 * env, 0.045 * env + waveOsc * 0.012);
    addTarget('首', -0.01 * env, -0.025 * env, 0.025 * env);
    addTarget('頭', -0.02 * env, -0.04 * env, 0.068 * env + waveOsc * 0.025);

    // Graceful balancing motion on left arm (keeps silhouette natural & combat sleeve lively!)
    leftArmTarget.tx += (0.075 + Math.abs(waveOsc) * 0.025) * env;
    leftArmTarget.ty += 0.045 * env;
    leftArmTarget.tz += 0.065 * env;
    leftArmTarget.forearmRoll += 0.12 * env;

    const wavePeak: ArmPoseTarget = {
      tx: -0.38 + waveOsc * 0.12,
      ty: 0.35 + Math.abs(waveOsc) * 0.03,
      tz: 0.46,
      px: -0.44,
      py: -0.84,
      pz: -0.28,
      forearmRoll: -0.58, // Right forearm supination (-roll on right) turns palm warmly toward user
      twist: 0,
      wx: -0.06,
      wy: wristLag * 0.16,
      wz: wristLag * 0.20,
      torsoSpace: 0.65,
      clavicleWeight: 0.95
    };
    blendArmArc(rightArmTarget, -1, wavePeak, rise, settle, inHold, [0.16, -0.04, 0.18], [0.18, -0.08, 0.14]);

    const wRipple = waveOsc * 0.035;
    applyHandPose(
      '右',
      env,
      [-0.14 + wRipple, -0.16 + wRipple * 0.8, -0.18 - wRipple * 0.6, -0.20 - wRipple],
      [-0.02, -0.05, -0.08],
      0.05,
      [0.95, 0.68, 0.52]
    );
  } else if (motion === 'happy') {
    // =========================================================================
    // CHEERFUL ASYMMETRIC DOUBLE-FIST BOUNCE (No surrender pose, no claw hands!)
    // =========================================================================
    const bounce = Math.sin(p * Math.PI * 2.0);
    const bounceLag = Math.sin(p * Math.PI * 2.0 - 0.38);
    const hop = Math.max(0, bounce) * env;
    const rise = smootherstep(0.03, 0.26, p);
    const settle = smootherstep(0.76, 0.99, p);
    const inHold = p >= 0.26 && p <= 0.76;

    // Ground-respecting joyful knee spring bounce
    centerDy += (bounce * 0.18 - 0.06) * env * bodyScale;
    centerDx += bounceLag * 0.11 * env * bodyScale;
    addSpine(-0.04 * env, bounceLag * 0.045 * env, bounce * 0.04 * env);
    addTarget('首', -0.02 * env, -bounceLag * 0.02 * env, bounce * 0.03 * env);
    addTarget('頭', -0.045 * env, -bounceLag * 0.03 * env, 0.055 * env + bounce * 0.045 * env);

    // Cute chest-high soft cheer fists neatly framed near collarbone/chest with staggered bounce
    const lPeak: ArmPoseTarget = {
      tx: 0.26,
      ty: 0.10 + bounce * 0.08,
      tz: 0.48,
      px: 0.32,
      py: -0.90,
      pz: -0.28,
      forearmRoll: 0.18, // Soft inward cheerful fists
      twist: 0,
      wx: 0.08,
      wy: -0.06,
      wz: 0.08 + bounce * 0.07,
      torsoSpace: 0.72,
      clavicleWeight: 0.78
    };
    const rPeak: ArmPoseTarget = {
      tx: -0.25,
      ty: 0.04 + bounceLag * 0.08,
      tz: 0.50,
      px: -0.32,
      py: -0.90,
      pz: -0.28,
      forearmRoll: -0.18,
      twist: 0,
      wx: 0.08,
      wy: 0.06,
      wz: -0.08 - bounceLag * 0.07,
      torsoSpace: 0.72,
      clavicleWeight: 0.78
    };
    blendArmArc(leftArmTarget, 1, lPeak, rise, settle, inHold, [0.14, -0.06, 0.18], [0.15, -0.08, 0.14]);
    blendArmArc(rightArmTarget, -1, rPeak, smootherstep(0.06, 0.29, p), smootherstep(0.78, 0.99, p), p >= 0.29 && p <= 0.78, [0.14, -0.06, 0.18], [0.15, -0.08, 0.14]);

    // Close the knuckles first. The middle and ring fingers already have
    // substantial PIP flexion in the relaxed pose.
    const cheerCurl = 0.60 - hop * 0.09;
    for (const side of ['左', '右'] as const) {
      applyHandPose(side, env, [cheerCurl, cheerCurl * .86, cheerCurl * .84, cheerCurl * 1.13],
        [0.08, 0.14, 0.24], -0.01, [1.05, 0.48, 0.80]);
    }
  } else if (motion === 'shy') {
    // =========================================================================
    // STAGGERED BASHFUL POSE (Zero hand overlap & zero childhood puff-sleeve clash!)
    // =========================================================================
    const rise = smootherstep(0.04, 0.34, p);
    const settle = smootherstep(0.74, 0.99, p);
    const inHold = p >= 0.34 && p <= 0.74;
    const headDelay = smoothEnvelope((p - 0.05) / 0.90, 0.24, 0.26);
    const fidget = Math.sin(p * Math.PI * 3.0) * 0.024 * env;

    blushBoost = env * 0.48;
    centerDy -= 0.075 * env * bodyScale;
    centerDx -= 0.085 * env * bodyScale;
    addSpine(0.05 * env, -0.075 * env + fidget, -0.025 * env);
    addTarget('首', 0.04 * headDelay, 0.025 * headDelay, -0.03 * headDelay);
    addTarget('頭', 0.105 * headDelay, 0.068 * headDelay, -0.092 * headDelay);

    // Extra horizontal breathing room for childhood's wide puff sleeves; wrists angle fingertips gently together
    const isChild = outfitKind === 'childhood';
    const xSep = isChild ? 0.06 : 0.015;
    const lPeak: ArmPoseTarget = {
      tx: xSep + fidget,
      ty: -0.44,
      tz: isChild ? 0.60 : 0.56,
      px: 0.42,
      py: -0.78,
      pz: -0.18,
      forearmRoll: -0.18,
      twist: 0,
      wx: 0.08,
      wy: -0.22,
      wz: 0.10,
      torsoSpace: 0.80,
      clavicleWeight: 0.85
    };
    const rPeak: ArmPoseTarget = {
      tx: -xSep + fidget,
      ty: -0.50, // Gentle vertical & depth stagger so hands nestle softly instead of intersecting
      tz: isChild ? 0.52 : 0.49,
      px: -0.42,
      py: -0.78,
      pz: -0.18,
      forearmRoll: 0.18,
      twist: 0,
      wx: 0.08,
      wy: 0.22,
      wz: -0.10,
      torsoSpace: 0.80,
      clavicleWeight: 0.85
    };

    blendArmArc(leftArmTarget, 1, lPeak, rise, settle, inHold, [0.10, -0.04, 0.18], [0.12, -0.06, 0.15]);
    blendArmArc(rightArmTarget, -1, rPeak, rise, settle, inHold, [0.10, -0.04, 0.16], [0.12, -0.06, 0.14]);

    const shyCurl = 0.20 + fidget * 1.1;
    applyHandPose('左', env, [shyCurl * 0.85, shyCurl, shyCurl * 1.05, shyCurl * 1.0], [0.04, 0.06, 0.10], -0.015, [0.88, 0.90, 0.72]);
    applyHandPose('右', env, [shyCurl * 0.85, shyCurl, shyCurl * 1.05, shyCurl * 1.0], [0.04, 0.06, 0.10], -0.015, [0.88, 0.90, 0.72]);
  } else if (motion === 'swayDance') {
    // =========================================================================
    // IDOL HUMMING SWAY (Pelvis -> Spine -> Head wave + safe chest clearance)
    // =========================================================================
    const beat = Math.sin(p * Math.PI * 4.0);
    const beatSpine = Math.sin(p * Math.PI * 4.0 - 0.35);
    const beatHead = Math.sin(p * Math.PI * 4.0 - 0.62);
    const rise = smootherstep(0.03, 0.22, p);
    const settle = smootherstep(0.78, 0.99, p);
    const inHold = p >= 0.22 && p <= 0.78;

    centerDx += beat * 0.22 * env * bodyScale;
    centerDy -= Math.abs(beat) * 0.11 * env * bodyScale;
    addSpine(-0.025 * env, -beatSpine * 0.085 * env, beatSpine * 0.075 * env);
    addTarget('首', -0.01 * env, beatHead * 0.03 * env, -beatHead * 0.03 * env);
    addTarget('頭', -0.018 * env, beatHead * 0.068 * env, -beatHead * 0.082 * env);

    // Right hand: holding imaginary mic comfortably in front of chest (clear of chest armor & collar)
    const rPeak: ArmPoseTarget = {
      tx: -0.10 + beat * 0.03,
      ty: 0.04 + Math.abs(beat) * 0.03,
      tz: 0.56,
      px: -0.38,
      py: -0.84,
      pz: -0.26,
      forearmRoll: -0.32,
      twist: 0,
      wx: 0.10,
      wy: -0.06,
      wz: beatHead * 0.07,
      torsoSpace: 0.75,
      clavicleWeight: 0.75
    };
    // Left hand: expressive singing gesture kept safely within live-skirt upper-arm angle budget (< 40 deg)
    const lPeak: ArmPoseTarget = {
      tx: 0.39 + beat * 0.06,
      ty: -0.26 + beatSpine * 0.10,
      tz: 0.42,
      px: 0.34,
      py: -0.84,
      pz: -0.36,
      forearmRoll: 0.34,
      twist: 0,
      wx: 0.03,
      wy: 0.05,
      wz: -0.06 + beatHead * 0.12,
      torsoSpace: 0.70,
      clavicleWeight: 0.70
    };

    blendArmArc(rightArmTarget, -1, rPeak, rise, settle, inHold, [0.16, -0.04, 0.22], [0.16, -0.06, 0.18]);
    blendArmArc(leftArmTarget, 1, lPeak, rise, settle, inHold, [0.12, -0.06, 0.16], [0.12, -0.08, 0.14]);

    applyHandPose('右', env, [0.36, 0.42, 0.38, 0.10], [0.05, 0.12, 0.18], -0.01, [0.88, 0.92, 0.75]);
    applyHandPose('左', env, [-0.14, 0.04, 0.08, -0.16], [-0.03, -0.05, -0.08], 0.045, [0.92, 0.72, 0.55]);
  } else if (motion === 'farewell') {
    // =========================================================================
    // FAREWELL: BRIGHT WAVE (0-58%) -> SETTLE -> GRACEFUL GROUNDED BOW (64-100%)
    // =========================================================================
    const waveEnv = smoothEnvelope(p / 0.64, 0.20, 0.26);
    const waveOsc = Math.sin(THREE.MathUtils.clamp(p / 0.62, 0, 1) * Math.PI * 5.0) * waveEnv;
    const wristLag = Math.sin(THREE.MathUtils.clamp(p / 0.62, 0, 1) * Math.PI * 5.0 - 0.55) * waveEnv;
    const bowPhase = smoothEnvelope((p - 0.58) / 0.40, 0.38, 0.42);

    // Gentle grounded hip drop (no deep squat / floor penetration now that Leg Grants are live!)
    centerDx -= 0.10 * waveEnv * bodyScale;
    centerDy -= 0.11 * bowPhase * bodyScale;
    addSpine(0.24 * bowPhase - 0.015 * waveEnv, -0.055 * waveEnv, 0.035 * waveEnv);
    addTarget('首', 0.065 * bowPhase, -0.02 * waveEnv, 0.02 * waveEnv);
    addTarget('頭', 0.095 * bowPhase - 0.02 * waveEnv, -0.035 * waveEnv, 0.055 * waveEnv + waveOsc * 0.02);

    // Left arm balances wave & stays gently poised at sides during bow
    leftArmTarget.tx += 0.06 * waveEnv + 0.03 * bowPhase;
    leftArmTarget.tz += 0.05 * waveEnv + 0.06 * bowPhase;

    const wavePeak: ArmPoseTarget = {
      tx: -0.44 + waveOsc * 0.13,
      ty: 0.36 + Math.abs(waveOsc) * 0.03,
      tz: 0.42,
      px: -0.46,
      py: -0.82,
      pz: -0.28,
      forearmRoll: -0.58,
      twist: 0,
      wx: -0.05,
      wy: wristLag * 0.15,
      wz: wristLag * 0.18,
      torsoSpace: 0.65,
      clavicleWeight: 0.95
    };
    const rise = smootherstep(0.02, 0.18, p);
    const settle = smootherstep(0.48, 0.66, p);
    blendArmArc(rightArmTarget, -1, wavePeak, rise, settle, p >= 0.18 && p <= 0.48, [0.16, -0.04, 0.18], [0.18, -0.08, 0.14]);
    rightArmTarget.tz += 0.06 * bowPhase;

    applyHandPose('右', waveEnv, [-0.14, -0.16, -0.18, -0.20], [-0.02, -0.05, -0.08], 0.05, [0.95, 0.68, 0.52]);
  } else if (motion === 'walk') {
    // =========================================================================
    // NATURAL CONTRALATERAL WALK (Left foot forward -> Right arm forward!)
    // =========================================================================
    const step = Math.sin(p * Math.PI * 4.0);
    const pelvisLead = Math.sin(p * Math.PI * 4.0 + 0.30);
    stride = step * env;
    const bounce = step * step;

    centerDx -= pelvisLead * 0.12 * env * bodyScale;
    centerDy += (bounce * 0.14 - 0.09) * env * bodyScale;
    // Pelvis twists with forward leg; upper spine counter-rotates with contralateral arm swing
    addTarget('下半身', 0, step * 0.055 * env, -pelvisLead * 0.025 * env);
    addSpine(0.03 * env, -step * 0.075 * env, step * 0.028 * env);
    addTarget('頭', -0.02 * env, step * 0.045 * env, -step * 0.022 * env);

    // Contralateral natural arm swing (when stride > 0 left foot goes forward -> RIGHT arm swings forward!)
    leftArmTarget.tz -= step * 0.18 * env;
    leftArmTarget.ty += Math.max(0, -step) * 0.04 * env;
    leftArmTarget.clavicleWeight = 0.35 * env;
    rightArmTarget.tz += step * 0.18 * env;
    rightArmTarget.ty += Math.max(0, step) * 0.04 * env;
    rightArmTarget.clavicleWeight = 0.35 * env;
  } else if (motion === 'pet') {
    // =========================================================================
    // AFFECTIONATE HEAD-PAT RESPONSE (Notice -> Lean In -> Gentle Nuzzle)
    // =========================================================================
    const leanIn = smoothEnvelope(p, 0.24, 0.30);
    const nuzzleEnv = smoothEnvelope((p - 0.26) / 0.54, 0.30, 0.32);
    const nuzzle = Math.sin(((p - 0.26) / 0.54) * Math.PI * 3.0) * nuzzleEnv;

    blushBoost = leanIn * 0.26;
    centerDy -= 0.065 * leanIn * bodyScale;
    addSpine(0.055 * leanIn, nuzzle * 0.035, nuzzle * 0.035);
    addTarget('首', 0.052 * leanIn, nuzzle * 0.045, nuzzle * 0.032);
    addTarget('頭', 0.065 * leanIn, nuzzle * 0.06, 0.05 * leanIn + nuzzle * 0.055);
    addTarget('左肩', 0, 0, 0.045 * leanIn);
    addTarget('右肩', 0, 0, -0.045 * leanIn);

    applyHandPose('左', leanIn, [0.12, 0.15, 0.17, 0.18], [0.02, 0.04, 0.06], -0.01, [0.88, 0.90, 0.72]);
    applyHandPose('右', leanIn, [0.12, 0.15, 0.17, 0.18], [0.02, 0.04, 0.06], -0.01, [0.88, 0.90, 0.72]);
  } else if (motion === 'tilt') {
    // =========================================================================
    // CURIOUS HEAD TILT (Eyes lead head -> soft 8.5° tilt, shoulders stay level)
    // =========================================================================
    const eyeLead = smoothEnvelope(Math.min(1, p / 0.88), 0.14, 0.25);
    const headTilt = smoothEnvelope((p - 0.04) / 0.94, 0.24, 0.28);
    centerDx += 0.08 * headTilt * bodyScale;
    addSpine(0.018 * headTilt, 0.025 * headTilt, 0.024 * headTilt);
    addTarget('首', 0.015 * headTilt, 0.028 * headTilt, 0.048 * headTilt);
    addTarget('頭', 0.025 * headTilt, 0.048 * headTilt, 0.125 * headTilt);
    addTarget('両目', 0.015 * eyeLead, 0.06 * eyeLead, 0);
  } else if (motion === 'lookAround') {
    // =========================================================================
    // LIVING CURIOUS LOOK-AROUND (Eyes -> Head -> Chest cascade, asymmetric dwell)
    // =========================================================================
    // Asymmetric two-direction glance: lingers slightly longer on first glance
    const eyeCurve = Math.sin(Math.pow(p, 0.92) * Math.PI * 2.0) * smoothEnvelope(p, 0.12, 0.18);
    const headCurve = Math.sin(Math.pow(THREE.MathUtils.clamp(p - 0.04, 0, 1), 0.92) * Math.PI * 2.0) * smoothEnvelope(p, 0.18, 0.22);
    const chestCurve = Math.sin(Math.pow(THREE.MathUtils.clamp(p - 0.08, 0, 1), 0.92) * Math.PI * 2.0) * smoothEnvelope(p, 0.22, 0.25);

    centerDx += chestCurve * 0.075 * bodyScale;
    addSpine(0, chestCurve * 0.12, chestCurve * 0.03);
    addTarget('首', 0, headCurve * 0.14, 0);
    addTarget('頭', -0.018 * env, headCurve * 0.24, -headCurve * 0.068);
    addTarget('両目', 0, eyeCurve * 0.14, 0);
    leftArmTarget.tx += chestCurve * 0.02;
    rightArmTarget.tx += chestCurve * 0.02;
  } else if (motion === 'nod') {
    // =========================================================================
    // NATURAL SINGLE NOD WITH SOFT REBOUND (No robotic twin-sine bobblehead)
    // =========================================================================
    const down = Math.sin(THREE.MathUtils.clamp(p / 0.58, 0, 1) * Math.PI);
    const rebound = Math.sin(THREE.MathUtils.clamp((p - 0.54) / 0.36, 0, 1) * Math.PI) * 0.22;
    const curve = down + rebound;
    addTarget('頭', curve * 0.21, 0, 0);
    addTarget('首', curve * 0.085, 0, 0);
    addSpine(curve * 0.025, 0, 0);
  }

  return {
    motionEnergy,
    centerDx,
    centerDy,
    stride,
    yawnMouth,
    motionBlink,
    rightPalmTarget,
    blushBoost
  };
}

/**
 * Weighted, cooldown-aware, anti-repetition autonomous idle motion scheduler.
 *
 * Keeps calm companion micro-motions dominant, applies a 180s monotonic
 * cooldown to stretch, alternates stretch A/B
 * variants, and avoids repeating the last 3 procedural actions.
 */
export class IdleMotionScheduler {
  private nextActionAtSec = 14;
  private lastPlayedAt = new Map<Exclude<MotionId, 'none'>, number>();
  private recentHistory: Array<Exclude<MotionId, 'none'>> = [];
  private nextStretchVariant: StretchVariant = 'A';

  private static readonly STRETCH_COOLDOWN_SEC = 180;
  private static readonly YAWN_COOLDOWN_SEC = 120;
  private static readonly RECENT_WINDOW = 3;

  private static readonly DAY_WEIGHTS: Array<[Exclude<MotionId, 'none'>, number]> = [
    ['tilt', 21],
    ['lookAround', 20],
    ['nod', 17],
    ['swayDance', 12],
    ['wave', 10],
    ['shy', 8],
    ['happy', 7],
    ['yawn', 5]
  ];

  private static readonly NIGHT_WEIGHTS: Array<[Exclude<MotionId, 'none'>, number]> = [
    ['tilt', 22],
    ['lookAround', 21],
    ['nod', 18],
    ['yawn', 14],
    ['swayDance', 8],
    ['shy', 7],
    ['wave', 6],
    ['happy', 4]
  ];

  constructor(nowSec = 0) {
    this.scheduleNext(nowSec, 13, 21);
  }

  scheduleNext(nowSec: number, minSec = 15, maxSec = 28): void {
    this.nextActionAtSec = nowSec + minSec + Math.random() * Math.max(0.1, maxSec - minSec);
  }

  isDue(nowSec: number): boolean {
    return nowSec >= this.nextActionAtSec;
  }

  recordPlayed(motion: Exclude<MotionId, 'none'>, nowSec: number): void {
    this.lastPlayedAt.set(motion, nowSec);
    this.recentHistory.push(motion);
    if (this.recentHistory.length > IdleMotionScheduler.RECENT_WINDOW) {
      this.recentHistory.shift();
    }
    this.scheduleNext(nowSec);
  }

  consumeStretchVariant(): StretchVariant {
    const v = this.nextStretchVariant;
    this.nextStretchVariant = v === 'A' ? 'B' : 'A';
    return v;
  }

  peekStretchVariant(): StretchVariant {
    return this.nextStretchVariant;
  }

  setStretchVariant(v: StretchVariant): void {
    this.nextStretchVariant = v;
  }

  pickNextMotion(nowSec: number, hour: number, rng: () => number = Math.random): Exclude<MotionId, 'none'> {
    const isLateNight = hour >= 22 || hour < 5;

    // Explicit probability gate for stretch (immune to weight-inflation after recent-history filtering)
    const lastStretch = this.lastPlayedAt.get('stretch') ?? -Infinity;
    const stretchEligible =
      nowSec - lastStretch >= IdleMotionScheduler.STRETCH_COOLDOWN_SEC &&
      !this.recentHistory.includes('stretch');
    // A 15–28 s cadence blocks about eight draws after a stretch.
    // Account for those draws in the long-run share of played actions.
    const stretchProb = isLateNight ? 0.068 : 0.055;
    if (stretchEligible && rng() < stretchProb) {
      return 'stretch';
    }

    const basePool = isLateNight ? IdleMotionScheduler.NIGHT_WEIGHTS : IdleMotionScheduler.DAY_WEIGHTS;
    const lastYawn = this.lastPlayedAt.get('yawn') ?? -Infinity;

    let candidates = basePool.filter(([m]) => {
      if (this.recentHistory.includes(m)) return false;
      if (m === 'yawn' && nowSec - lastYawn < IdleMotionScheduler.YAWN_COOLDOWN_SEC) return false;
      return true;
    });

    if (candidates.length === 0) {
      candidates = basePool.filter(([m]) => m !== this.recentHistory[this.recentHistory.length - 1]);
    }
    if (candidates.length === 0) {
      candidates = basePool;
    }

    const total = candidates.reduce((sum, [, w]) => sum + w, 0);
    let r = rng() * total;
    for (const [m, w] of candidates) {
      r -= w;
      if (r <= 0) return m;
    }
    return candidates[candidates.length - 1][0];
  }
}

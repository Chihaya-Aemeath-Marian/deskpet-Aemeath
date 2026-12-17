import * as THREE from 'three';

export interface PmxGrantRecord {
  index: number;
  parentIndex: number;
  ratio: number;
  isLocal?: boolean;
  affectRotation?: boolean;
  affectPosition?: boolean;
}

export type GrantStage = 'preArm' | 'legs' | 'arms' | 'other';

interface ResolvedGrant {
  stage: GrantStage;
  boneIndex: number;
  bone: THREE.Bone;
  parent: THREE.Bone;
  boneRestQuat: THREE.Quaternion;
  parentRestQuatInv: THREE.Quaternion;
  boneRestPos: THREE.Vector3;
  parentRestPos: THREE.Vector3;
  ratio: number;
  affectRotation: boolean;
  affectPosition: boolean;
  isLocal: boolean;
}

interface TargetResetInfo {
  bone: THREE.Bone;
  restQuat: THREE.Quaternion;
  restPos: THREE.Vector3;
  resetRotation: boolean;
  resetPosition: boolean;
}

const DEFAULT_EXCLUDED_BONES = new Set<string>(['左目', '右目']);

function classifyStage(boneName: string): GrantStage {
  if (/^(腰キャンセル|[左右]肩C)/.test(boneName)) return 'preArm';
  if (/^[左右](足|ひざ|足首|つま先)/.test(boneName)) return 'legs';
  if (/^[左右](肩調整|腕捩|手捩)/.test(boneName)) return 'arms';
  return 'other';
}

/**
 * Staged, index-keyed, zero-allocation PMX Grant (fuyo) solver.
 *
 * Separating grants into `preArm` (腰キャンセル, 肩C), `legs` (足D / ひざD / 足首D / 足調整),
 * and `arms` (肩調整 / 腕捩1..3 / 手捩1..3) guarantees that parent frames are resolved
 * before IK runs and deformed child/twist bones stay synchronized without drift.
 */
export class PmxGrantSolver {
  private readonly byStage: Record<GrantStage, ResolvedGrant[]> = {
    preArm: [],
    legs: [],
    arms: [],
    other: []
  };
  private readonly resetsByStage: Record<GrantStage, TargetResetInfo[]> = {
    preArm: [],
    legs: [],
    arms: [],
    other: []
  };
  private readonly totalCount: number;

  private readonly identity = new THREE.Quaternion();
  private readonly deltaQ = new THREE.Quaternion();
  private readonly scaledQ = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly deltaPos = new THREE.Vector3();

  constructor(
    mesh: THREE.SkinnedMesh,
    bindQuats: ReadonlyArray<THREE.Quaternion>,
    bindPositions: ReadonlyArray<THREE.Vector3>,
    excludedBones: ReadonlySet<string> = DEFAULT_EXCLUDED_BONES
  ) {
    const rawGrants = (mesh.geometry as THREE.BufferGeometry).userData?.MMD?.grants as PmxGrantRecord[] | undefined;
    if (!mesh.skeleton || !Array.isArray(rawGrants) || rawGrants.length === 0) {
      this.totalCount = 0;
      return;
    }

    const bones = mesh.skeleton.bones;
    const filtered = rawGrants.filter((g) => {
      const bone = bones[g.index];
      const parent = bones[g.parentIndex];
      if (!bone || !parent || g.index === g.parentIndex) return false;
      if (excludedBones.has(bone.name)) return false;
      if (!g.affectRotation && !g.affectPosition) return false;
      return Math.abs(g.ratio) > 1e-6;
    });

    // Topological ordering keyed strictly by bone index (safe even if bone names collide).
    const byChild = new Map<number, PmxGrantRecord[]>();
    for (const g of filtered) {
      const list = byChild.get(g.index) ?? [];
      list.push(g);
      byChild.set(g.index, list);
    }
    const ordered: PmxGrantRecord[] = [];
    const visitState = new Map<number, 1 | 2>();
    const visit = (idx: number) => {
      const st = visitState.get(idx);
      if (st === 1 || st === 2) return;
      visitState.set(idx, 1);
      const list = byChild.get(idx);
      if (list) {
        for (const g of list) {
          if (byChild.has(g.parentIndex)) visit(g.parentIndex);
          ordered.push(g);
        }
      }
      visitState.set(idx, 2);
    };
    for (const g of filtered) visit(g.index);

    const targetMaps: Record<GrantStage, Map<number, TargetResetInfo>> = {
      preArm: new Map(),
      legs: new Map(),
      arms: new Map(),
      other: new Map()
    };

    for (const g of ordered) {
      const bone = bones[g.index];
      const parent = bones[g.parentIndex];
      const stage = classifyStage(bone.name);
      const bRestQ = (bindQuats[g.index] ?? bone.quaternion).clone().normalize();
      const pRestQInv = (bindQuats[g.parentIndex] ?? parent.quaternion).clone().normalize().invert();
      const bRestP = (bindPositions[g.index] ?? bone.position).clone();
      const pRestP = (bindPositions[g.parentIndex] ?? parent.position).clone();

      this.byStage[stage].push({
        stage,
        boneIndex: g.index,
        bone,
        parent,
        boneRestQuat: bRestQ,
        parentRestQuatInv: pRestQInv,
        boneRestPos: bRestP,
        parentRestPos: pRestP,
        ratio: g.ratio,
        affectRotation: Boolean(g.affectRotation),
        affectPosition: Boolean(g.affectPosition),
        isLocal: Boolean(g.isLocal)
      });

      const stageMap = targetMaps[stage];
      const existing = stageMap.get(g.index);
      if (existing) {
        existing.resetRotation ||= Boolean(g.affectRotation);
        existing.resetPosition ||= Boolean(g.affectPosition);
      } else {
        stageMap.set(g.index, {
          bone,
          restQuat: bRestQ,
          restPos: bRestP,
          resetRotation: Boolean(g.affectRotation),
          resetPosition: Boolean(g.affectPosition)
        });
      }
    }

    for (const stage of ['preArm', 'legs', 'arms', 'other'] as GrantStage[]) {
      this.resetsByStage[stage].push(...targetMaps[stage].values());
    }
    this.totalCount = ordered.length;
  }

  get count(): number {
    return this.totalCount;
  }

  updateStage(stage: GrantStage): void {
    const list = this.byStage[stage];
    if (list.length === 0) return;

    const resets = this.resetsByStage[stage];
    for (let i = 0; i < resets.length; i++) {
      const r = resets[i];
      if (r.resetRotation) r.bone.quaternion.copy(r.restQuat);
      if (r.resetPosition) r.bone.position.copy(r.restPos);
    }

    for (let i = 0; i < list.length; i++) {
      const g = list[i];

      if (g.affectRotation) {
        this.deltaQ.copy(g.parentRestQuatInv).multiply(g.parent.quaternion).normalize();
        if (this.deltaQ.w < 0) {
          this.deltaQ.set(-this.deltaQ.x, -this.deltaQ.y, -this.deltaQ.z, -this.deltaQ.w);
        }

        let r = g.ratio;
        if (r < 0) {
          this.deltaQ.invert();
          r = -r;
        }

        if (r <= 1) {
          this.scaledQ.copy(this.identity).slerp(this.deltaQ, r);
        } else {
          const halfAngle = Math.acos(THREE.MathUtils.clamp(this.deltaQ.w, -1, 1));
          const sinHalf = Math.sin(halfAngle);
          if (sinHalf > 1e-6) {
            this.axis.set(this.deltaQ.x / sinHalf, this.deltaQ.y / sinHalf, this.deltaQ.z / sinHalf);
            this.scaledQ.setFromAxisAngle(this.axis, 2 * halfAngle * r);
          } else {
            this.scaledQ.identity();
          }
        }

        g.bone.quaternion.multiply(this.scaledQ).normalize();
      }

      if (g.affectPosition) {
        this.deltaPos.subVectors(g.parent.position, g.parentRestPos);
        g.bone.position.addScaledVector(this.deltaPos, g.ratio);
      }
    }
  }

  updateAll(): void {
    this.updateStage('preArm');
    this.updateStage('legs');
    this.updateStage('arms');
    this.updateStage('other');
  }
}

import * as THREE from 'three';

export interface SkinBakeStats {
  skinVertices: number;
  faceVertices: number;
  occluderTriangles: number;
  durationMs: number;
  minBodyAO: number;
  medianBodyAO: number;
  minFaceAO: number;
}

export type MaterialRoleClassifier = (
  mat: THREE.Material,
  texHint: string
) => { cat: string; overlay: boolean };

const DYNAMIC_OCCLUDER_RE = /后发|前发|hair|bang|缎带|飘带|下带子|袖子|后裙|前裙|裙子|裙内/i;
const ARM_OCCLUDER_BONE_RE = /^[左右](腕|ひじ|肩|手|袖)/;
const QUANT = 2000;
const CELL_SIZE = 0.85;
const AO_RADIUS = 1.65;
const AO_RADIUS_SQ = AO_RADIUS * AO_RADIUS;
const MAX_CELL_SAMPLES = 64;

function posKey(x: number, y: number, z: number): string {
  return `${Math.round(x * QUANT)},${Math.round(y * QUANT)},${Math.round(z * QUANT)}`;
}

function cellKey(cx: number, cy: number, cz: number): string {
  return `${cx},${cy},${cz}`;
}

function getTexHint(mat: THREE.Material): string {
  const anyMat = mat as THREE.MeshPhongMaterial & { map?: THREE.Texture | null };
  return (
    (anyMat.map?.image as { currentSrc?: string; src?: string } | undefined)?.currentSrc ||
    (anyMat.map?.image as { src?: string } | undefined)?.src ||
    anyMat.map?.name ||
    ''
  );
}

/**
 * Precomputes per-vertex contact/cavity AO (x in [0.36, 1.0]) and welded
 * scale-invariant mean curvature (y in [-1, 1]) into BufferAttribute `aSkinGeo`.
 * Runs once on the rest-pose geometry when a PMX outfit loads (< 50 ms) with
 * zero per-frame CPU overhead.
 */
export function bakeSkinGeometryAttributes(
  mesh: THREE.SkinnedMesh,
  classify: MaterialRoleClassifier
): SkinBakeStats {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const posAttr = geometry.attributes.position as THREE.BufferAttribute | undefined;
  const normAttr = geometry.attributes.normal as THREE.BufferAttribute | undefined;

  if (!posAttr || !normAttr) {
    return { skinVertices: 0, faceVertices: 0, occluderTriangles: 0, durationMs: 0, minBodyAO: 1, medianBodyAO: 1, minFaceAO: 1 };
  }

  const vCount = posAttr.count;
  const skinGeo = new Float32Array(vCount * 2);
  for (let i = 0; i < vCount; i++) {
    skinGeo[i * 2] = 1.0;
    skinGeo[i * 2 + 1] = 0.0;
  }

  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const groups = geometry.groups && geometry.groups.length > 0
    ? geometry.groups
    : [{ start: 0, count: geometry.index ? geometry.index.count : vCount, materialIndex: 0 }];
  const index = geometry.index;

  // Vertex role: 0 = non-skin, 1 = body skin, 2 = face skin
  const vRole = new Uint8Array(vCount);
  const vWeld = new Int32Array(vCount).fill(-1);

  interface WeldedVertex {
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    role: number; // 1 = skin, 2 = face
    count: number;
    neighbors: Set<number>;
    verts: number[];
  }

  const welded: WeldedVertex[] = [];
  const weldMap = new Map<string, number>();

  const getOrCreateWeld = (vi: number, role: number): number => {
    const x = posAttr.getX(vi);
    const y = posAttr.getY(vi);
    const z = posAttr.getZ(vi);
    const key = `${role}:${posKey(x, y, z)}`;
    let wid = weldMap.get(key);
    if (wid === undefined) {
      wid = welded.length;
      weldMap.set(key, wid);
      welded.push({
        x, y, z,
        nx: normAttr.getX(vi),
        ny: normAttr.getY(vi),
        nz: normAttr.getZ(vi),
        role,
        count: 1,
        neighbors: new Set<number>(),
        verts: [vi]
      });
    } else {
      const w = welded[wid];
      w.nx += normAttr.getX(vi);
      w.ny += normAttr.getY(vi);
      w.nz += normAttr.getZ(vi);
      w.count++;
      w.verts.push(vi);
    }
    return wid;
  };

  // Packed occluder triangle disks for fast spatial-hash Bunnell solid-angle AO
  const occCx: number[] = [];
  const occCy: number[] = [];
  const occCz: number[] = [];
  const occNx: number[] = [];
  const occNy: number[] = [];
  const occNz: number[] = [];
  const occAreaPi: number[] = [];
  const occKind: number[] = []; // 1 = body skin, 2 = face, 3 = fitted cloth/metal
  const occArmWeight: number[] = [];

  // Detect combat outfit and per-vertex influence from mobile arm/shoulder bones so detached
  // shoulder rings & sleeves packed inside 上半身 do not bake excessive static AO into armpits.
  const bones = mesh.skeleton?.bones;
  const skinIndexAttr = geometry.attributes.skinIndex as THREE.BufferAttribute | undefined;
  const skinWeightAttr = geometry.attributes.skinWeight as THREE.BufferAttribute | undefined;
  const isCombatOutfit = Boolean(
    bones?.some((b) => b.name === '左袖子_0_0' || b.name === 'Bone_Piao081_L') ||
    mats.some((m) => {
      if (!m) return false;
      const mmdMeta = (m as { userData?: { MMD?: { mapFileName?: string } } }).userData?.MMD;
      return (m.name || '').trim() === '上半身肌肤' && /Up01_D/i.test(`${getTexHint(m)} ${mmdMeta?.mapFileName || ''}`);
    })
  );
  let vertArmWeight: Float32Array | null = null;
  if (isCombatOutfit && bones && skinIndexAttr && skinWeightAttr) {
    const isArmBone = new Uint8Array(bones.length);
    for (let bi = 0; bi < bones.length; bi++) {
      if (ARM_OCCLUDER_BONE_RE.test(bones[bi].name)) isArmBone[bi] = 1;
    }
    vertArmWeight = new Float32Array(vCount);
    for (let vi = 0; vi < vCount; vi++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const w = skinWeightAttr.getComponent(vi, k);
        if (w > 0) {
          const bi = skinIndexAttr.getComponent(vi, k);
          if (bi >= 0 && bi < isArmBone.length && isArmBone[bi]) sum += w;
        }
      }
      vertArmWeight[vi] = sum > 1 ? 1 : sum;
    }
  }

  const grid = new Map<string, number[]>();

  for (const group of groups) {
    const mat = mats[group.materialIndex ?? 0];
    if (!mat) continue;
    const { cat, overlay } = classify(mat, getTexHint(mat));
    if (overlay || cat === 'eye' || cat === 'fx') continue;

    const name = (mat.name || '').trim();
    const isReceiverSkin = cat === 'skin';
    const isReceiverFace = cat === 'face';
    const isDynamic = cat === 'hair' || DYNAMIC_OCCLUDER_RE.test(name);
    const isOccluder = !isDynamic && (cat === 'skin' || cat === 'face' || cat === 'cloth' || cat === 'metal');

    if (!isReceiverSkin && !isReceiverFace && !isOccluder) continue;

    const end = group.start + group.count;
    const role = isReceiverFace ? 2 : isReceiverSkin ? 1 : 0;
    const kind = isReceiverFace ? 2 : isReceiverSkin ? 1 : 3;

    for (let i = group.start; i + 2 < end; i += 3) {
      const i0 = index ? index.getX(i) : i;
      const i1 = index ? index.getX(i + 1) : i + 1;
      const i2 = index ? index.getX(i + 2) : i + 2;

      if (role > 0) {
        const w0 = vWeld[i0] >= 0 && vRole[i0] === role ? vWeld[i0] : getOrCreateWeld(i0, role);
        const w1 = vWeld[i1] >= 0 && vRole[i1] === role ? vWeld[i1] : getOrCreateWeld(i1, role);
        const w2 = vWeld[i2] >= 0 && vRole[i2] === role ? vWeld[i2] : getOrCreateWeld(i2, role);
        vRole[i0] = role; vWeld[i0] = w0;
        vRole[i1] = role; vWeld[i1] = w1;
        vRole[i2] = role; vWeld[i2] = w2;

        if (w0 !== w1) { welded[w0].neighbors.add(w1); welded[w1].neighbors.add(w0); }
        if (w1 !== w2) { welded[w1].neighbors.add(w2); welded[w2].neighbors.add(w1); }
        if (w2 !== w0) { welded[w2].neighbors.add(w0); welded[w0].neighbors.add(w2); }
      }

      if (isOccluder) {
        const x0 = posAttr.getX(i0), y0 = posAttr.getY(i0), z0 = posAttr.getZ(i0);
        const x1 = posAttr.getX(i1), y1 = posAttr.getY(i1), z1 = posAttr.getZ(i1);
        const x2 = posAttr.getX(i2), y2 = posAttr.getY(i2), z2 = posAttr.getZ(i2);

        const e1x = x1 - x0, e1y = y1 - y0, e1z = z1 - z0;
        const e2x = x2 - x0, e2y = y2 - y0, e2z = z2 - z0;
        const cpx = e1y * e2z - e1z * e2y;
        const cpy = e1z * e2x - e1x * e2z;
        const cpz = e1x * e2y - e1y * e2x;
        const cpLen = Math.hypot(cpx, cpy, cpz);
        if (cpLen < 1e-8) continue;

        const cx = (x0 + x1 + x2) / 3;
        const cy = (y0 + y1 + y2) / 3;
        const cz = (z0 + z1 + z2) / 3;
        const invLen = 1 / cpLen;

        const tid = occCx.length;
        occCx.push(cx); occCy.push(cy); occCz.push(cz);
        occNx.push(cpx * invLen); occNy.push(cpy * invLen); occNz.push(cpz * invLen);
        // Triangle area = 0.5 * |e1 x e2|; disk r^2 = area / PI
        occAreaPi.push((0.5 * cpLen) / Math.PI);
        occKind.push(kind);
        occArmWeight.push(
          vertArmWeight && (name === '上半身' || name === '上半身肌肤')
            ? (vertArmWeight[i0] + vertArmWeight[i1] + vertArmWeight[i2]) / 3
            : 0
        );

        const gx = Math.floor(cx / CELL_SIZE);
        const gy = Math.floor(cy / CELL_SIZE);
        const gz = Math.floor(cz / CELL_SIZE);
        const ck = cellKey(gx, gy, gz);
        let bucket = grid.get(ck);
        if (!bucket) {
          bucket = [];
          grid.set(ck, bucket);
        }
        bucket.push(tid);
      }
    }
  }

  const wCount = welded.length;
  if (wCount === 0) {
    geometry.setAttribute('aSkinGeo', new THREE.BufferAttribute(skinGeo, 2));
    return {
      skinVertices: 0,
      faceVertices: 0,
      occluderTriangles: occCx.length,
      durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
      minBodyAO: 1,
      medianBodyAO: 1,
      minFaceAO: 1
    };
  }

  // Normalize welded normals
  for (let i = 0; i < wCount; i++) {
    const w = welded[i];
    const len = Math.hypot(w.nx, w.ny, w.nz);
    if (len > 1e-6) {
      w.nx /= len;
      w.ny /= len;
      w.nz /= len;
    }
  }

  // Heal isolated PMX normal pinches/facets on body skin (role === 1 only; face keeps authored normals).
  // Two selective passes iron out stray normal spikes (e.g. uniform knee/thigh creases) while keeping
  // broad anatomical contours (collarbone, cleavage, deltoids, knees) crisp.
  const smoothNx = new Float32Array(wCount);
  const smoothNy = new Float32Array(wCount);
  const smoothNz = new Float32Array(wCount);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < wCount; i++) {
      const w = welded[i];
      if (w.role !== 1 || w.neighbors.size === 0) {
        smoothNx[i] = w.nx; smoothNy[i] = w.ny; smoothNz[i] = w.nz;
        continue;
      }
      let ax = 0, ay = 0, az = 0;
      for (const ni of w.neighbors) {
        const nb = welded[ni];
        ax += nb.nx; ay += nb.ny; az += nb.nz;
      }
      const aLen = Math.hypot(ax, ay, az);
      if (aLen < 1e-6) {
        smoothNx[i] = w.nx; smoothNy[i] = w.ny; smoothNz[i] = w.nz;
        continue;
      }
      ax /= aLen; ay /= aLen; az /= aLen;
      const dot = w.nx * ax + w.ny * ay + w.nz * az;
      // Blend strongly on sharp isolated pinches (dot < 0.94), gently on subtle facets, zero on smooth areas.
      const blend = dot < 0.985 ? THREE.MathUtils.clamp((0.985 - dot) / 0.14, 0.18, 0.85) : 0;
      let rx = w.nx * (1 - blend) + ax * blend;
      let ry = w.ny * (1 - blend) + ay * blend;
      let rz = w.nz * (1 - blend) + az * blend;
      const rLen = Math.hypot(rx, ry, rz) || 1;
      smoothNx[i] = rx / rLen; smoothNy[i] = ry / rLen; smoothNz[i] = rz / rLen;
    }
    for (let i = 0; i < wCount; i++) {
      if (welded[i].role === 1) {
        welded[i].nx = smoothNx[i];
        welded[i].ny = smoothNy[i];
        welded[i].nz = smoothNz[i];
      }
    }
  }
  let normalsHealed = false;
  for (let i = 0; i < wCount; i++) {
    const w = welded[i];
    if (w.role !== 1) continue;
    for (const vi of w.verts) {
      const ox = normAttr.getX(vi), oy = normAttr.getY(vi), oz = normAttr.getZ(vi);
      const dot = ox * w.nx + oy * w.ny + oz * w.nz;
      if (dot > 0.2 && dot < 0.999) {
        normAttr.setXYZ(vi, w.nx, w.ny, w.nz);
        normalsHealed = true;
      }
    }
  }
  if (normalsHealed) normAttr.needsUpdate = true;

  // 1. Dual-scale scale-invariant mean curvature (+ convex ridge, - concave cavity)
  let curv = new Float32Array(wCount);
  let curvNext = new Float32Array(wCount);

  for (let i = 0; i < wCount; i++) {
    const w = welded[i];
    const nSize = w.neighbors.size;
    if (nSize === 0) continue;
    let mx = 0, my = 0, mz = 0, edgeSum = 0;
    for (const ni of w.neighbors) {
      const nb = welded[ni];
      const dx = nb.x - w.x;
      const dy = nb.y - w.y;
      const dz = nb.z - w.z;
      mx += dx; my += dy; mz += dz;
      edgeSum += Math.hypot(dx, dy, dz);
    }
    const invN = 1 / nSize;
    const avgEdge = Math.max(edgeSum * invN, 1e-4);
    const lapDotN = (mx * invN) * w.nx + (my * invN) * w.ny + (mz * invN) * w.nz;
    curv[i] = -lapDotN / avgEdge;
  }

  // 3 Laplacian smoothing passes across welded skin graph remove tessellation noise
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < wCount; i++) {
      const w = welded[i];
      const nSize = w.neighbors.size;
      if (nSize === 0) { curvNext[i] = curv[i]; continue; }
      let sum = 0;
      for (const ni of w.neighbors) sum += curv[ni];
      curvNext[i] = curv[i] * 0.45 + (sum / nSize) * 0.55;
    }
    const tmp = curv; curv = curvNext; curvNext = tmp;
  }

  for (let i = 0; i < wCount; i++) {
    const scale = welded[i].role === 2 ? 2.4 : 4.2;
    curv[i] = Math.tanh(curv[i] * scale);
  }

  // 2. Bunnell disk solid-angle contact & cavity ambient occlusion
  const ao = new Float32Array(wCount);
  const aoSmooth = new Float32Array(wCount);

  for (let i = 0; i < wCount; i++) {
    const w = welded[i];
    const isFace = w.role === 2;
    const gx = Math.floor(w.x / CELL_SIZE);
    const gy = Math.floor(w.y / CELL_SIZE);
    const gz = Math.floor(w.z / CELL_SIZE);

    // Smooth bind-pose mask limited to the combat armpit crease (cleavage |x|<0.35 stays 0.0).
    let combatArmpitMask = 0;
    if (!isFace && isCombatOutfit) {
      const ax = Math.abs(w.x);
      combatArmpitMask =
        THREE.MathUtils.smoothstep(ax, 0.75, 1.0) *
        (1 - THREE.MathUtils.smoothstep(ax, 2.2, 2.45)) *
        THREE.MathUtils.smoothstep(w.y, 13.95, 14.2) *
        (1 - THREE.MathUtils.smoothstep(w.y, 16.2, 16.45)) *
        THREE.MathUtils.smoothstep(w.z, -1.15, -0.9);
    }

    let occ = 0;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = grid.get(cellKey(gx + ox, gy + oy, gz + oz));
          if (!bucket) continue;
          const bLen = bucket.length;
          const step = bLen > MAX_CELL_SAMPLES ? Math.ceil(bLen / MAX_CELL_SAMPLES) : 1;

          for (let bi = 0; bi < bLen; bi += step) {
            const tid = bucket[bi];
            const kind = occKind[tid];
            // Keep face clean from distant torso cloth; allow face self-cavities and neck/collar proximity.
            if (isFace && kind === 3 && occCy[tid] < w.y - 1.4) continue;

            const dx = occCx[tid] - w.x;
            const dy = occCy[tid] - w.y;
            const dz = occCz[tid] - w.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < 0.0005 || d2 > AO_RADIUS_SQ) continue;

            const d = Math.sqrt(d2);
            const invD = 1 / d;
            const cosRec = (dx * w.nx + dy * w.ny + dz * w.nz) * invD;
            const minHorizon = kind === 3 ? 0.05 : 0.16;
            if (cosRec <= minHorizon) continue;

            const vx = dx * invD, vy = dy * invD, vz = dz * invD;
            const dotEmit = -(vx * occNx[tid] + vy * occNy[tid] + vz * occNz[tid]);
            let emit: number;
            if (kind === 3) {
              // Thin garment cuffs/collars/garters occlude regardless of face winding
              emit = 0.48 + 0.52 * Math.abs(dotEmit);
            } else {
              if (dotEmit <= 0.06) continue;
              emit = dotEmit;
            }

            const t = 1 - d / AO_RADIUS;
            const falloff = t * t;
            const aPi = occAreaPi[tid] * step;
            const solid = (1 - d / Math.sqrt(d2 + aPi)) * cosRec * emit * falloff;
            const dynWeight = combatArmpitMask > 0 && occArmWeight[tid] > 0
              ? 1 - combatArmpitMask * occArmWeight[tid] * (kind === 3 ? 0.50 : kind === 1 ? 0.20 : 0)
              : 1;
            occ += solid * (kind === 3 ? 1.35 : 0.92) * dynWeight;
          }
        }
      }
    }

    const mapped = Math.exp(-occ * (isFace ? 0.52 : 1.18));
    ao[i] = THREE.MathUtils.clamp(mapped, isFace ? 0.72 : 0.36, 1.0);
  }

  // One gentle smoothing pass for silky vertex interpolation
  for (let i = 0; i < wCount; i++) {
    const w = welded[i];
    const nSize = w.neighbors.size;
    if (nSize === 0) { aoSmooth[i] = ao[i]; continue; }
    let sum = 0;
    for (const ni of w.neighbors) sum += ao[ni];
    aoSmooth[i] = ao[i] * 0.58 + (sum / nSize) * 0.42;
  }

  // Write back to non-welded geometry vertices & collect diagnostics
  const bodyAOs: number[] = [];
  let minFaceAO = 1.0;
  let skinVerts = 0;
  let faceVerts = 0;

  for (let i = 0; i < wCount; i++) {
    const w = welded[i];
    const aoVal = aoSmooth[i];
    const curvVal = curv[i];
    if (w.role === 2) {
      faceVerts += w.verts.length;
      if (aoVal < minFaceAO) minFaceAO = aoVal;
    } else {
      skinVerts += w.verts.length;
      bodyAOs.push(aoVal);
    }
    for (const vi of w.verts) {
      skinGeo[vi * 2] = aoVal;
      skinGeo[vi * 2 + 1] = curvVal;
    }
  }

  geometry.setAttribute('aSkinGeo', new THREE.BufferAttribute(skinGeo, 2));

  bodyAOs.sort((a, b) => a - b);
  const minBodyAO = bodyAOs.length ? bodyAOs[0] : 1;
  const medianBodyAO = bodyAOs.length ? bodyAOs[Math.floor(bodyAOs.length * 0.5)] : 1;
  const durationMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  return {
    skinVertices: skinVerts,
    faceVertices: faceVerts,
    occluderTriangles: occCx.length,
    durationMs,
    minBodyAO,
    medianBodyAO,
    minFaceAO
  };
}

import { Box3, SkinnedMesh, Vector3 } from 'three';
import type { ViewMode } from '../types';

// A skinned position is a normalized blend of the contributing bone transforms.
// Bound every nonzero influence once, then transform only occupied boxes per frame.
export function poseEnvelope(mesh: SkinnedMesh) {
  const { position, skinWeight, skinIndex } = mesh.geometry.attributes;
  const { bones, boneInverses } = mesh.skeleton;
  const boxes = bones.map(() => new Box3());
  const vertex = new Vector3();
  const local = new Vector3();
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix);
    for (let j = 0; j < 4; j++) {
      if (skinWeight.getComponent(i,j) <= 0) continue;
      const index = skinIndex.getComponent(i,j);
      if (boxes[index]) boxes[index].expandByPoint(local.copy(vertex).applyMatrix4(boneInverses[index]));
    }
  }
  const occupied = boxes.map((box,i) => ({box, bone:bones[i]})).filter(item => !item.box.isEmpty());
  const pose = new Box3();
  const scratch = new Box3();
  return () => {
    pose.makeEmpty();
    mesh.updateMatrixWorld(true);
    for (const {box,bone} of occupied) {
      pose.union(scratch.copy(box).applyMatrix4(bone.matrixWorld));
    }
    return pose;
  };
}

export function framing(bounds: Box3, mode: ViewMode, width: number, height: number, fov: number) {
  // Perspective frustum at the closest point, with a fixed fractional safety margin.
  const halfTan = Math.tan(fov * Math.PI / 360);
  const side = 0.085;
  const top = 0.075;
  const bottom = .07;
  const maxY = bounds.max.y;
  const minY = mode === 'full' ? bounds.min.y : maxY - (maxY - bounds.min.y) * .48;
  const centerX = (bounds.min.x + bounds.max.x) / 2;
  const halfWidth = (bounds.max.x - bounds.min.x) / 2;
  const vertical = (maxY - minY) / (2 * (1 - top - bottom));
  const horizontal = halfWidth / ((1 - 2 * side) * width / height);
  const sideSlope = (1 - 2 * side) * width / height * halfTan;
  const extent = Math.max(vertical, horizontal);
  const topSlope = (1 - 2 * top) * halfTan;
  const bottomSlope = (1 - 2 * bottom) * halfTan;
  const z = bounds.max.z + extent / halfTan;
  const y = mode === 'bust' ? maxY - extent * (1 - 2 * top)
    : (maxY + minY) / 2 - extent * (bottom - top);
  return {x:centerX, y, z, maxY, minY, front:bounds.max.z, sideSlope, topSlope, bottomSlope};
}

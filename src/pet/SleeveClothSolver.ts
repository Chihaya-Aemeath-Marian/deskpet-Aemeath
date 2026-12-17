import { Bone, Line3, Quaternion, SkinnedMesh, Vector3 } from 'three';

class Capsule {
  readonly axis = new Line3();
  minX = 0;
  maxX = 0;
  minY = 0;
  maxY = 0;
  minZ = 0;
  maxZ = 0;
  rPad = 0;
  rPadSq = 0;
  constructor(readonly a: Bone, readonly b: Bone, public radius: number, readonly extension: number) {
    this.refresh(false, 0);
  }
  refresh(fromWorld = false, pad = 0) {
    const { start, end } = this.axis;
    if (fromWorld) {
      start.setFromMatrixPosition(this.a.matrixWorld);
      end.setFromMatrixPosition(this.b.matrixWorld);
    } else {
      this.a.getWorldPosition(start);
      this.b.getWorldPosition(end);
    }
    if (this.extension !== 0) end.lerp(start, -this.extension);
    const r = this.radius + pad;
    this.rPad = r;
    this.rPadSq = r * r;
    this.minX = (start.x < end.x ? start.x : end.x) - r;
    this.maxX = (start.x > end.x ? start.x : end.x) + r;
    this.minY = (start.y < end.y ? start.y : end.y) - r;
    this.maxY = (start.y > end.y ? start.y : end.y) + r;
    this.minZ = (start.z < end.z ? start.z : end.z) - r;
    this.maxZ = (start.z > end.z ? start.z : end.z) + r;
  }
}

function segment(bone: Bone, child: Bone | undefined, previous: Bone) {
  const offset = (child || bone).position;
  const source = child ? bone : previous;
  return {
    bone, length: offset.length(), axis: offset.clone().normalize(),
    bind: source.getWorldQuaternion(new Quaternion()),
    offset: 0, velocity: 0, point: new Vector3(), direction: new Vector3(), world: new Quaternion()
  };
}

type Segment = ReturnType<typeof segment>;
type Column = { nodes: Segment[], anchor: Vector3, lane: number };
const CONTACT_PADDING = .018;
const MAX_BEND = .22;

// Contact is solved on the fixed-length links, never by translating the cuff.
export class SleeveClothSolver {
  readonly columns: Column[] = [];
  readonly capsules: Capsule[] = [];
  readonly hair: Capsule[] = [];
  private readonly last = new Vector3();
  private readonly anchorMotion = new Vector3();
  private readonly radial = new Vector3();
  private readonly start = new Vector3();
  private readonly side: number;
  private readonly target = new Vector3();
  private readonly temp = new Vector3();
  private readonly parentRotation = new Quaternion();
  private readonly reference = new Quaternion();
  private readonly rotation = new Quaternion();
  private readonly upper?: Capsule;
  private cuffRadius = 0;
  private initialized = false;
  private scale = 1;

  static collect(mesh: SkinnedMesh, map: Map<string, Bone>) {
    const result: SleeveClothSolver[] = [];
    for (const side of ['左', '右']) {
      const groups = new Map<number, Bone[]>();
      for (const bone of mesh.skeleton.bones) {
        const match = /^([左右])袖子_(\d+)_(\d+)$/.exec(bone.name);
        if (!match || match[1] !== side) continue;
        const j = Number(match[3]);
        if (!groups.has(j)) groups.set(j, []);
        groups.get(j)![Number(match[2])] = bone;
      }
      const chains = Array.from(groups.keys()).sort((a,b) => a-b).map(j => groups.get(j)!)
        .filter(chain => chain.length > 1 && chain[0]?.parent &&
          Array.from(chain).every((b,i) => b && (!i || b.parent === chain[i-1])));
      if (chains.length) result.push(new SleeveClothSolver(mesh, map, side, chains));
    }
    return result;
  }

  private constructor(mesh: SkinnedMesh, map: Map<string, Bone>, side: string, chains: Bone[][]) {
    this.side = side === '左' ? 1 : -1;
    const arm = map.get(side+'腕'), elbow = map.get(side+'ひじ');
    if (arm && elbow) this.scale = arm.getWorldPosition(this.temp).distanceTo(elbow.getWorldPosition(this.target)) / 2.75;
    chains.forEach((chain,j) => {
      const nodes = chain.map((bone,k) => segment(bone, chain[k+1], chain[k-1]));
      this.columns.push({ nodes, anchor: chain[0].position.clone(), lane: j - (chains.length-1)/2 });
    });

    const add = (from: string, to: string, fallback: number, extension = 0) => {
      const a = map.get(from), b = map.get(to);
      if (!a || !b) return;
      const cap = new Capsule(a,b,fallback*this.scale,extension);
      // Robust skin radius from dominant bind weights. Reject loose costume outliers.
      const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
      const index = mesh.skeleton.bones.indexOf(a);
      const samples: number[] = [];
      for (let i=0; i<position.count; i++) {
        for (let j=0; j<4; j++) {
          if (skinIndex.getComponent(i,j) !== index || skinWeight.getComponent(i,j) < .55) continue;
          this.temp.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
          cap.axis.closestPointToPoint(this.temp,true,this.target);
          samples.push(this.target.distanceTo(this.temp));
        }
      }
      samples.sort((a,b) => a-b);
      if (samples.length >= 20) cap.radius = Math.max(cap.radius, samples[Math.floor(samples.length*.95)]);
      cap.radius += .04*this.scale;
      this.capsules.push(cap);
    };
    add(side+'腕',side+'ひじ',.4);
    add(side+'ひじ',side+'手首',.38);
    add(side+'手首',side+'中指１',.36,.65);
    add('上半身2','首',1.15);
    add('上半身','上半身2',1.15);
    add('下半身','上半身',1.45);
    this.upper = this.capsules.find(c => c.a === arm);
    if (this.upper) {
      // The bind ring is inside the upper-arm clothing envelope. Restrict the
      // seam to its measured bore and recover the full envelope below the cuff.
      this.cuffRadius = this.upper.radius;
      for (const col of this.columns) {
        col.nodes[0].bone.getWorldPosition(this.temp);
        this.upper.axis.closestPointToPoint(this.temp,true,this.target);
        this.cuffRadius = Math.min(this.cuffRadius,this.temp.distanceTo(this.target)-.02*this.scale);
      }
    }
    for (const b of mesh.skeleton.bones) {
      const parent = b.parent as Bone;
      if (!parent?.isBone || !/辫子|後髪|后发|ponytail/i.test(b.name)) continue;
      for (let p = b.parent; p; p = p.parent) {
        if (p.name !== '頭') continue;
        this.hair.push(new Capsule(parent,b,.30*this.scale,0));
        break;
      }
    }
  }

  radiusAt(cap: Capsule, k: number) {
    return cap === this.upper
      ? this.cuffRadius + (cap.radius-this.cuffRadius)*Math.min(1,k*k/25)
      : cap.radius;
  }

  private constrain(point: Vector3, k: number, caps: Capsule[], fixedRadius: boolean) {
    const { temp, scale } = this;
    const px = point.x, py = point.y, pz = point.z;
    for (let i = 0; i < caps.length; i++) {
      const c = caps[i];
      if (py < c.minY || py > c.maxY || px < c.minX || px > c.maxX || pz < c.minZ || pz > c.maxZ) continue;
      const r = fixedRadius ? c.rPad : this.radiusAt(c, k) + CONTACT_PADDING * scale;
      const rSq = fixedRadius ? c.rPadSq : r * r;
      c.axis.closestPointToPoint(point, true, temp);
      temp.subVectors(point, temp);
      const dSq = temp.lengthSq();
      if (dSq >= rSq) continue;
      const distance = Math.sqrt(dSq);
      if (distance < 1e-7) temp.set(this.side, 0, 0);
      else temp.multiplyScalar(1 / distance);
      point.addScaledVector(temp, r - distance);
    }
  }

  private limitBend(prev: Vector3, direction: Vector3, budget = Math.PI) {
    const angle = prev.angleTo(direction);
    if (angle <= MAX_BEND) return;
    this.temp.crossVectors(prev,direction).normalize();
    direction.applyAxisAngle(this.temp,-Math.min(angle-MAX_BEND,budget));
  }

  update(delta: number, time: number, beat: number, energy = 0, worldMatricesFresh = false) {
    const dt = Math.min(.05, Math.max(0, delta));
    const { temp, target, rotation, scale, side, start, radial, anchorMotion } = this;
    const pad = CONTACT_PADDING * scale;
    for (let i = 0; i < this.capsules.length; i++) this.capsules[i].refresh(worldMatricesFresh, pad);
    for (let i = 0; i < this.hair.length; i++) this.hair[i].refresh(worldMatricesFresh, pad);
    const arm = this.upper?.axis;
    if (arm) {
      anchorMotion.copy(arm.start).lerp(arm.end,.82);
      temp.subVectors(anchorMotion,this.last);
      this.last.copy(anchorMotion);
      anchorMotion.copy(temp).multiplyScalar(this.initialized && dt>0 ? 1/(dt*scale) : 0).clampLength(0,10);
    }
    const impulse = -.048*side*anchorMotion.x + .027*anchorMotion.y;
    const action = energy*(.29+.19*Math.sin(time*4.6)) + beat*.29;
    for (let j=0;j<this.columns.length;j++) {
      const {nodes,lane,anchor} = this.columns[j];
      const neighbor = this.columns[j-1]?.nodes;
      const root = nodes[0].bone;
      root.position.copy(anchor);
      root.parent!.getWorldQuaternion(rotation);
      root.getWorldPosition(nodes[0].point);
      if (arm) {
        arm.closestPointToPoint(nodes[0].point,true,radial);
        radial.subVectors(nodes[0].point,radial).normalize();
      }
      start.copy(nodes[0].axis).applyQuaternion(rotation);
      const parent = this.parentRotation.copy(rotation);
      const raised = arm ? Math.min(1,Math.max(0,(arm.end.y-arm.start.y)/scale*.55+.20)) : 0;
      // A raised cuff wraps around the arm. Let the sheet leave it together
      // along the outward/downward tangent, before resolving individual contacts.
      // Following each anchor normal here sends the top lane over the elbow.
      start.addScaledVector(radial,.16).lerp(temp.set(side*.86,-.5,-.1),raised).normalize();
      for (let k=0; k<nodes.length; k++) {
        const node = nodes[k];
        const u = k/(nodes.length-1);
        const h = dt/3, omega = 14-8*u;
        const drive = (impulse+action)*Math.min(1,u*2);
        const goal = k ? .52*drive+.48*nodes[k-1].offset : 0;
        for (let i=0;i<3;i++) {
          node.velocity += h*(omega*omega*(goal-node.offset)-1.12*omega*node.velocity);
          node.offset += h*node.velocity;
        }
        const phase = time*1.65 - u*1.85 + lane*.08;
        const flare = 1.12*Math.exp(-((k-3.5)**2)/12);
        target.set(side*(.06+flare+.019*lane+node.offset+.031*u*Math.sin(phase)),
          -1, .025+.038*lane+.045*u*Math.cos(phase));
        target.addScaledVector(radial,.56*Math.exp(-k*.35)).normalize();
        if (neighbor?.[k] && k<5) target.lerp(neighbor[k].direction,.4).normalize();
        const blend = Math.min(1,(k+.3)/4);
        node.direction.copy(start).lerp(target,blend).normalize();
        if (neighbor?.[k+1]) {
          // Apply transverse tension before the bend limit and contact projection.
          temp.subVectors(neighbor[k+1].point,node.point).addScaledVector(node.direction,-node.length);
          const width = temp.length()/scale;
          const correction = Math.max(-.15,Math.min(.4,width-Math.max(.21,Math.min(.44,width))));
          node.direction.addScaledVector(temp.normalize(),correction*2.1).normalize();
        }
        if (k) this.limitBend(nodes[k-1].direction,node.direction);
        if (nodes[k+1]) {
          const next = nodes[k+1].point;
          let projected = false;
          for (let pass=0;pass<8;pass++) {
            next.copy(node.point).addScaledVector(node.direction,node.length);
            this.constrain(next,k+1,this.capsules,false);
            this.constrain(next,k+1,this.hair,true);
            target.subVectors(next,node.point).normalize();
            const diff = target.distanceToSquared(node.direction);
            node.direction.copy(target);
            if (diff < 1e-12) break;
            projected = true;
          }
          // Bound the tip displacement by half the contact padding (arc = rθ).
          // Larger corrections must yield to the collision constraint.
          if (projected && k) {
            this.limitBend(nodes[k-1].direction,node.direction,CONTACT_PADDING*scale*.5/node.length);
          }
          next.copy(node.point).addScaledVector(node.direction,node.length);
        }
        // Retain cuff twist, then progressively release the arm's rotation.
        this.reference.copy(parent).slerp(node.bind,Math.min(1,k/6));
        temp.copy(node.axis).applyQuaternion(this.reference);
        node.world.setFromUnitVectors(temp,node.direction).multiply(this.reference);
        node.bone.quaternion.copy(rotation.invert()).multiply(node.world);
        rotation.copy(node.world);
      }
    }
    this.initialized = true;
  }
}

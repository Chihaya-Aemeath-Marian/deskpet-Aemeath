import { Bone, Line3, Quaternion, SkinnedMesh, Vector3 } from 'three';

class Capsule {
  readonly axis = new Line3();
  constructor(readonly a: Bone, readonly b: Bone, public radius: number, readonly extension: number) {
    this.refresh();
  }
  refresh() {
    const { start, end } = this.axis;
    this.a.getWorldPosition(start);
    this.b.getWorldPosition(end);
    end.lerp(start, -this.extension);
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

  private constrain(point: Vector3, k: number, caps: Capsule[]) {
    const { temp, scale } = this;
    for (const c of caps) {
      const r = this.radiusAt(c,k)+.018*scale;
      const {start,end} = c.axis;
      if (point.y < Math.min(start.y,end.y)-r || point.y > Math.max(start.y,end.y)+r ||
          point.x < Math.min(start.x,end.x)-r || point.x > Math.max(start.x,end.x)+r) continue;
      c.axis.closestPointToPoint(point,true,temp);
      temp.subVectors(point,temp);
      if (temp.lengthSq() >= r*r) continue;
      const distance = temp.length();
      if (distance < 1e-7) temp.set(this.side,0,0);
      point.addScaledVector(temp.normalize(), r-distance);
    }
  }

  update(delta: number, time: number, beat: number, energy = 0) {
    const dt = Math.min(.05, Math.max(0, delta));
    const { temp, target, rotation, scale, side, start, radial, anchorMotion } = this;
    for (const cap of this.capsules) cap.refresh();
    for (const cap of this.hair) cap.refresh();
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
      start.lerp(temp.set(side*.71,.12,.69),raised*.78).addScaledVector(radial,.16).normalize();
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
        if (k) {
          const prev = nodes[k-1].direction;
          const angle = prev.angleTo(node.direction);
          if (angle > .225) node.direction.lerp(prev,1-.221/angle).normalize();
        }
        if (nodes[k+1]) {
          const next = nodes[k+1].point;
          for (let pass=0;pass<8;pass++) {
            next.copy(node.point).addScaledVector(node.direction,node.length);
            this.constrain(next,k+1,this.capsules);
            this.constrain(next,k+1,this.hair);
            target.subVectors(next,node.point).normalize();
            const diff = target.distanceToSquared(node.direction);
            node.direction.copy(target);
            if (diff < 1e-12) break;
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

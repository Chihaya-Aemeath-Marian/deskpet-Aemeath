import { SkirtCoattailSolver } from './SkirtCoattailSolver';
import { Bone, Line3, MathUtils, Quaternion, SkinnedMesh, Vector3 } from 'three';

type Zone = 'bang' | 'side' | 'ponytail' | 'ribbon';
const down = new Vector3(0,-1,0);
const soft = /髪|发|呆毛|アホ毛|辫子|马尾|hair|bang|缎带|リボン/i;

const accessory = /^[左右](?:小?飘带|蝴蝶结|穗)/;

class Link {
  wind = 0;
  front = false;
  readonly rest = new Quaternion();
  readonly inverseMount = new Quaternion();
  readonly origin = new Vector3();
  readonly previousOrigin = this.origin.clone();
  readonly world = new Quaternion();
  readonly axis = new Vector3();
  readonly bindAxis = new Vector3();
  readonly tip = new Vector3();
  readonly prevTip = new Vector3();
  readonly depth: number;
  readonly phase: number;
  readonly radii: number[] = [];
  readonly children: Link[] = [];
  length = 0;
  height = 1;
  softness = 0;
  limit = 0;

  constructor(readonly bone: Bone, readonly parent: Link | undefined, public zone: Zone) {
    this.rest.copy(bone.quaternion);
    bone.getWorldPosition(this.origin);
    this.previousOrigin.copy(this.origin);
    bone.getWorldQuaternion(this.world);
    bone.parent!.getWorldQuaternion(this.inverseMount).invert();
    this.depth = (parent?.depth ?? 0)+1;
    this.phase = parent ? parent.phase + parent.children.length * (parent.depth < 10 ? .51 : .29) :
      bone.name.includes('左') ? 0 : 1.27;
    parent?.children.push(this);
  }
}

export class HairRibbonSolver {
  readonly cloth: SkirtCoattailSolver;
  readonly links: Link[] = [];
  readonly capsules: {a: Bone, b: Bone, axis: Line3, radius: number, head: boolean}[] = [];
  private readonly parentQ = new Quaternion();
  private readonly rotation = new Quaternion();
  private readonly swing = new Quaternion();
  private readonly base = new Vector3();
  private readonly desired = new Vector3();
  private readonly anchor = new Vector3();
  private readonly delta = new Vector3();
  private readonly velocity = new Vector3();
  private readonly normal = new Vector3();
  private readonly predicted = new Vector3();
  private readonly point = new Vector3();
  private lastStep = 0;

  constructor(private readonly mesh: SkinnedMesh, map: Map<string,Bone>) {
    mesh.updateMatrixWorld(true);
    this.cloth = new SkirtCoattailSolver(map);
    const add = (from: string, to: string, radius: number, head = false) => {
      const a = map.get(from), b = map.get(to);
      if (a && b) this.capsules.push({a,b,radius,head,axis:new Line3()});
    };
    add('頭','頭',1.14,true);
    add('首','頭',.58,true);
    add('上半身2','首',1.12);
    add('上半身','上半身2',1.08);
    add('下半身','上半身',1.18);
    for (const side of ['左','右']) add(side+'腕',side+'ひじ',.46);
    this.refresh();

    const byBone = new Map<Bone, Link>();
    mesh.traverse(obj => {
      const bone = obj as Bone;
      if (!bone.isBone || /^Bone_Piao|^[左右]袖子_/i.test(bone.name) || !(soft.test(bone.name) || accessory.test(bone.name))) return;
      let head = false;
      for (let p = bone.parent; p; p = p.parent) if (p.name === '頭') head = true;
      const zone = accessory.test(bone.name) || (!head && /缎带|リボン/.test(bone.name)) ? 'ribbon' :
        /辫子|後髪|后发|马尾|ponytail/i.test(bone.name) ? 'ponytail' :
        /侧发|横髪/.test(bone.name) ? 'side' : 'bang';
      const link = new Link(bone,byBone.get(bone.parent as Bone),zone);
      byBone.set(bone,link);
      this.links.push(link);
    });
    for (let i=this.links.length-1; i>=0; --i) {
      const s = this.links[i];
      if (s.parent) s.parent.height = Math.max(s.parent.height,s.height+1);
    }
    for (const s of this.links) {
      if (s.zone === 'bang' && s.height+s.depth-1>6) s.zone = 'side';
      const {zone,depth} = s;
      s.softness = zone === 'bang' ? .2 : MathUtils.smoothstep(depth,1,
        zone === 'ponytail' ? 14 : zone === 'side' ? 10 : 12);
      s.limit = zone === 'bang' ? .035 : .022 + .235*s.softness;
      if (zone==='ribbon') {
        const name = s.bone.name;
        const bow = /蝴蝶结|穗/.test(name);
        s.front = /蝴蝶结[A-B]|缎带\d/.test(name);
        s.softness = bow ? .23+.77*MathUtils.smoothstep(depth,1,6) :
          MathUtils.smoothstep(depth,2,Math.min(12,depth+s.height-1));
        s.wind = bow ? .065 : s.front ? .22 : /飘带/.test(name) ? .33 : name.startsWith('右') ? .65 : .59;
        s.limit = .03+.32*s.softness;
      }
      // The primary child defines the swing. Siblings retain their full bind offsets.
      const child = s.children[0];
      if (child) s.bindAxis.subVectors(child.origin,s.origin);
      else s.bindAxis.subVectors(s.origin,s.bone.parent!.getWorldPosition(this.point));
      s.length = s.bindAxis.length();
      s.tip.copy(s.origin).add(s.bindAxis);
      s.prevTip.copy(s.tip);
      s.bindAxis.normalize();
      s.axis.copy(s.bindAxis).applyQuaternion(this.rotation.copy(s.world).invert());
      // Attached roots can lie inside the costume. Preserve their authored clearance.
      for (const c of this.capsules) {
        c.axis.closestPointToPoint(s.tip,true,this.point);
        s.radii.push(Math.min(c.radius,this.point.distanceTo(s.tip)*.95));
      }
    }
  }

  private refresh() {
    for (const c of this.capsules) {
      c.axis.start.setFromMatrixPosition(c.a.matrixWorld);
      c.axis.end.setFromMatrixPosition(c.b.matrixWorld);
      if (c.a === c.b) {
        this.normal.set(0,1,0).transformDirection(c.a.matrixWorld);
        c.axis.start.addScaledVector(this.normal,.4);
        c.axis.end.addScaledVector(this.normal,1.15);
      } else if (c.a.name==='上半身2') {
        // End the broad chest at the shoulder line. The neck narrows above it.
        c.axis.end.lerp(c.axis.start,.28);
      }
    }
  }

  update(dt: number, time: number, lift = 0) {
    const h = MathUtils.clamp(dt,0,.05)/3;
    this.mesh.updateMatrixWorld(true);
    this.cloth.update(dt,time);
    // Slow pressure changes modulate the shorter travelling waves.
    const pressure = .66-.21*Math.cos(.36*time-1.44);
    this.refresh();
    for (const s of this.links) {
      const {bone,parent,zone,depth,softness:u,length} = s;
      if (parent) {
        this.parentQ.copy(parent.world);
        s.origin.copy(bone.position).applyQuaternion(parent.world).add(parent.origin);
      } else {
        bone.parent!.getWorldQuaternion(this.parentQ);
        this.rotation.multiplyQuaternions(this.parentQ,s.inverseMount);
        s.origin.setFromMatrixPosition(bone.matrixWorld);
      }
      s.world.multiplyQuaternions(this.parentQ,s.rest);
      if (length<1e-6) continue;
      const ribbon = zone==='ribbon', bang = zone==='bang', braid = zone==='ponytail';
      const inertia = bang ? .015 : ribbon ? .035 : .035+.105*u;
      const omega = bang ? 32 : ribbon ? 18-10.5*u : 23-14*u;
      const damping = Math.exp(-1.55*omega*h);
      const phase = time*(ribbon ? 1.26 : 1.66)-depth*(ribbon ? .39 : .49)+s.phase;
      const gust = Math.sin(phase)+.27*Math.sin(time*2.13-depth*.43+s.phase);
      const amplitude = bang ? .013 : u*(ribbon ? s.wind*pressure : braid ? .135 : .18);
      // Use the unsimulated root frame for shape memory, so curvature does not
      // accumulate down a long chain. Actual origins follow the simulated hub.
      // Keep the rear fan behind the fixed cuff, including during arm descent.
      const sweep = braid ? .09*lift + .19 : 0;
      this.base.copy(s.axis).applyQuaternion(s.world);
      this.desired.copy(s.bindAxis).applyQuaternion(this.rotation);
      this.desired.x += amplitude*gust;
      this.desired.z += amplitude*.53*Math.cos(phase*.91+s.phase*.09);
      if (ribbon) {
        this.desired.z += (s.front ? 1 : -1)*amplitude*.34;
        this.desired.y += amplitude*.24*Math.sin(phase+.8);
      }
      // Guide the shoulder-length section forward, leaving roots and ends free.
      if (zone==='side') this.desired.z += .2*MathUtils.smoothstep(depth,1,5)*(1-MathUtils.smoothstep(depth,6,10));
      if (braid) this.desired.applyAxisAngle(xAxis,sweep);
      this.desired.addScaledVector(down,(ribbon ? .055 : .11)*u);
      this.desired.normalize();
      this.delta.subVectors(s.origin,s.previousOrigin).multiplyScalar(1/3);
      this.anchor.copy(s.previousOrigin);
      for (let j=0;j<3;j++) {
        this.anchor.add(this.delta);
        if (!h || !this.lastStep) {
          s.tip.copy(this.anchor).addScaledVector(this.desired,length);
          s.prevTip.copy(s.tip);
        } else {
          // Advect part of both Verlet samples with the mount. The remaining
          // world-space momentum produces a delayed response to root motion.
          const ratio = j ? 1 : Math.min(3,h/this.lastStep);
          this.velocity.subVectors(s.tip,s.prevTip).multiplyScalar(damping*ratio);
          s.prevTip.copy(s.tip).addScaledVector(this.delta,1-inertia);
          s.tip.copy(s.prevTip).add(this.velocity);
          this.point.copy(this.anchor).addScaledVector(this.desired,length);
          s.tip.lerp(this.point,omega*omega*h*h);
        }
        this.predicted.copy(s.tip);
        let limit = s.limit;
        for (let k=0;k<this.capsules.length;k++) {
          const c = this.capsules[k];
          if (ribbon && c.head) continue;
          c.axis.closestPointToPoint(s.tip,true,this.point);
          this.normal.subVectors(s.tip,this.point);
          const clearance = s.radii[k] + (zone==='side' && !c.head ? .13 : .005);
          if (this.normal.lengthSq()<clearance**2) {
            // Allow additional curvature as the lock glides over a shoulder.
            if (zone==='side' && !c.head) limit = s.limit + .38;
            s.tip.copy(this.point).add(this.normal.setLength(clearance));
          }
        }
        this.normal.subVectors(s.tip,this.anchor).normalize();
        if (this.normal.lengthSq()<.5) this.normal.copy(this.base);
        this.swing.setFromUnitVectors(this.base,this.normal);
        const angle = 2*Math.acos(Math.min(1,this.swing.w));
        if (angle>limit) {
          this.swing.slerp(identity,1-limit/angle);
          this.normal.copy(this.base).applyQuaternion(this.swing);
        }
        s.tip.copy(this.anchor).addScaledVector(this.normal,length);
        // Contact and bend projection are positional constraints, not impulses.
        this.velocity.subVectors(this.predicted,s.prevTip);
        this.velocity.addScaledVector(this.normal,-this.velocity.dot(this.normal));
        s.prevTip.copy(s.tip).sub(this.velocity);
      }
      s.previousOrigin.copy(s.origin);
      s.world.premultiply(this.swing);
      bone.quaternion.multiplyQuaternions(this.parentQ.invert(),s.world);
    }
    this.lastStep = h;
    this.mesh.updateMatrixWorld(true);
  }
}

const identity = new Quaternion();
const xAxis = new Vector3(1,0,0);

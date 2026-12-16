import { Bone, Line3, Quaternion, Vector3 } from 'three';

class Joint {
  readonly rest = new Quaternion();
  readonly bind = new Vector3();
  readonly point = this.bind.clone();
  readonly axis = new Vector3();
  readonly direction = new Vector3();
  readonly radii: number[] = [];
  length = 0;
  width = 0;
  constructor(readonly bone: Bone) {
    this.rest.copy(bone.quaternion);
    this.bind.setFromMatrixPosition(bone.matrixWorld);
    this.point.copy(this.bind);
  }
}

class Column {
  readonly joints: Joint[] = [];
  readonly mount = new Quaternion();
  readonly world = new Quaternion();
  constructor(readonly index: number) {}
}

class Capsule {
  readonly line = new Line3();
  constructor(readonly a: Bone, readonly b: Bone, readonly radius: number) {}
  refresh() {
    this.line.start.setFromMatrixPosition(this.a.matrixWorld);
    this.line.end.setFromMatrixPosition(this.b.matrixWorld);
  }
}

class Panel {
  readonly columns: Column[] = [];
  readonly contacts: Capsule[] = [];
  rows = 0;
  constructor(readonly tail = false, readonly cuff = false) {}
}

// World-space direction lag with inextensible links. Solve each row across
// the fabric before handing its projected endpoints to the next row.
export class SkirtCoattailSolver {
  private readonly panels = [new Panel(), new Panel(true), new Panel(true),
    new Panel(false,true), new Panel(false,true)];
  private readonly target = new Vector3();
  private readonly delta = new Vector3();
  private readonly near = new Vector3();
  private readonly swing = new Quaternion();
  private readonly inverse = new Quaternion();

  constructor(map: Map<string,Bone>) {
    for (const [name,bone] of map) {
      const grid = /^(スカート|[左右]侧裙)_(\d+)_(\d+)$/.exec(name);
      const cuff = /^([左右])袖子([A-D])(\d+)$/.exec(name);
      if (!grid && !cuff) continue;
      const side = name.startsWith('左') ? 0 : 1;
      const panel = this.panels[cuff ? 3+side : grid![1]==='スカート' ? 0 : 1+side];
      const index = cuff ? cuff[2].charCodeAt(0)-65 : +grid![3];
      const row = cuff ? +cuff[3]-1 : +grid![2];
      const col = panel.columns[index] ??= new Column(index);
      col.joints[row] = new Joint(bone);
      panel.rows = Math.max(panel.rows,row+1);
    }
    for (const panel of this.panels) {
      const add = (from:string,to:string,r:number) => {
        const a = map.get(from), b = map.get(to);
        if (a && b) panel.contacts.push(new Capsule(a,b,r));
      };
      if (panel.cuff) {
        const side = panel===this.panels[3] ? '左' : '右';
        add(side+'ひじ',side+'手首',.36);
      } else {
        add('下半身','上半身',1.15);
        for (const side of ['左','右']) {
          add(side+'足',side+'ひざ',.78);
          add(side+'ひざ',side+'足首',.55);
        }
      }
      for (const c of panel.contacts) c.refresh();
      for (const col of panel.columns) {
        if (!col) continue;
        const joints = col.joints;
        // Restore the named row before deriving the axis of row 9.
        const mount = joints[11]?.bone.parent;
        if (!joints[10] && mount instanceof Bone && /^[左右]裙[A-D]$/.test(mount.name)) {
          joints[10] = new Joint(mount);
        }
        for (let i=0;i<joints.length;i++) {
          if (!joints[i]) {
            joints.length = i;
            break;
          }
          const j = joints[i];
          const next = joints[i+1];
          if (next) j.axis.copy(next.bone.position);
          else if (i) j.axis.copy(j.bone.position);
          else j.axis.set(0,-.2,0);
          j.length = j.axis.length();
          j.axis.normalize();
          const left = panel.columns[col.index-1]?.joints[i];
          if (left) j.width = j.bind.distanceTo(left.bind);
          for (const c of panel.contacts) {
            c.line.closestPointToPoint(j.bind,true,this.near);
            j.radii.push(Math.min(c.radius,this.near.distanceTo(j.bind)*.95));
          }
        }
      }
    }
  }

  update(dt:number,time:number) {
    for (const panel of this.panels) {
      if (!panel.rows) continue;
      const {columns,tail,cuff,rows,contacts} = panel;
      for (const c of contacts) c.refresh();
      for (const col of columns) {
        if (!col?.joints.length) continue;
        const root = col.joints[0];
        root.point.setFromMatrixPosition(root.bone.matrixWorld);
        col.mount.setFromRotationMatrix(root.bone.parent!.matrixWorld);
        col.world.copy(col.mount);
      }
      // Right columns run in reverse and oppose the inherited waist sway.
      const rightTail = panel===this.panels[2];
      const stagger = tail ? (rightTail ? -.16 : .16) : 2*Math.PI/columns.length;
      const amplitude = tail ? (rightTail ? .24 : .143) : cuff ? .08 : .06;
      for (let i=0;i<rows;i++) {
        const u = (i+1)/rows;
        const blend = dt<=0 ? 1 : 1-Math.exp(-Math.min(dt,.05)*(24-16*u));
        for (const col of columns) {
          const j = col?.joints[i];
          if (!j) continue;
          const phase = time*1.34 - u*2.6 + col.index*stagger;
          const wind = Math.sin(phase)+.22*Math.sin(phase+time*.79);
          const strength = amplitude*u;
          this.target.copy(j.axis).applyQuaternion(col.mount);
          this.target.x += strength*wind;
          this.target.y -= strength*(cuff ? .8 : .25);
          this.target.z += strength*(.68*Math.cos(phase)-(tail ? .28 : 0));
          j.direction.lerp(this.target.normalize(),blend).normalize();
          const next = col.joints[i+1];
          if (next) next.point.copy(j.point).addScaledVector(j.direction,j.length);
        }
        // Alternate transverse and longitudinal constraints. Roots are never
        // projected, and the final rotation always preserves PMX link length.
        for (let pass=0;pass<(tail ? 6 : 2);pass++) {
          for (const col of columns) {
            const next = col?.joints[i+1];
            if (!next?.width) continue;
            const left = columns[col.index-1].joints[i+1];
            this.delta.subVectors(next.point,left.point);
            const d = this.delta.length();
            if (d<1e-7) continue;
            this.delta.multiplyScalar(.5*(1-next.width/d));
            next.point.sub(this.delta);
            left.point.add(this.delta);
          }
          for (const col of columns) {
            const next = col?.joints[i+1];
            if (!next) continue;
            const j = col.joints[i];
            for (let k=0;k<contacts.length;k++) {
              contacts[k].line.closestPointToPoint(next.point,true,this.near);
              this.delta.subVectors(next.point,this.near);
              const r = next.radii[k]+.008;
              if (this.delta.lengthSq()<r*r) next.point.copy(this.near).add(this.delta.setLength(r));
            }
            this.delta.subVectors(next.point,j.point).setLength(j.length);
            next.point.copy(j.point).add(this.delta);
          }
        }
        for (const col of columns) {
          const j = col?.joints[i];
          if (!j || !j.length) continue;
          const next = col.joints[i+1];
          if (next) this.delta.subVectors(next.point,j.point).normalize();
          else this.delta.copy(j.direction);
          this.inverse.copy(col.world).invert();
          col.world.multiply(j.rest);
          this.target.copy(j.axis).applyQuaternion(col.world);
          this.swing.setFromUnitVectors(this.target,this.delta);
          col.world.premultiply(this.swing).normalize();
          j.bone.quaternion.multiplyQuaternions(this.inverse,col.world).normalize();
        }
      }
      // Combat tail mounts are descendants of pleat row 9.
      for (const col of columns) col?.joints[0]?.bone.updateMatrixWorld(true);
    }
  }
}

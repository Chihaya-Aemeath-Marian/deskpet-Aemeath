const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const ts = require('typescript');
const THREE = require('three');
const {MMDLoader} = require('three/examples/jsm/loaders/MMDLoader.js');
require.extensions['.ts'] = (mod,file) => {
  const result = ts.transpileModule(fs.readFileSync(file,'utf8'), {
    compilerOptions: {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  });
  mod._compile(result.outputText,file);
};
const {HairRibbonSolver} = require('../src/pet/HairRibbonSolver.ts');

for (const [outfit,count] of Object.entries({combat:21,uniform:15,childhood:16})) {
  const dir = path.join(process.env.PMX_ROOT || path.resolve(__dirname,'../models'), outfit);
  const file = fs.existsSync(dir) && fs.readdirSync(dir).find(x=>/\.pmx$/i.test(x));
  test(outfit+' cloth on real PMX', {skip:!file}, () => {
    const loader = new MMDLoader();
    loader.meshBuilder.materialBuilder.build = () => new THREE.MeshBasicMaterial();
    const buf = fs.readFileSync(path.join(dir,file));
    const data = loader._getParser().parsePmx(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),true);
    const mesh = loader.meshBuilder.build(data,'');
    const bones = mesh.skeleton.bones;
    const map = new Map(bones.map(b=>[b.name,b]));
    const solver = new HairRibbonSolver(mesh,map);
    const panels = solver.cloth.panels;
    const combat = outfit==='combat';
    assert.equal(panels[0].columns.length,count);
    if (combat) for (const panel of panels.slice(1,3)) {
      assert.equal(panel.columns.length,4);
      for (const col of panel.columns) assert.equal(col.joints.length,12);
    }
    const trim = bones.filter(b=>/^Bone_Piao/i.test(b.name));
    const groups = combat ? ['缎带','小飘带','蝴蝶结A','蝴蝶结B'] :
      outfit==='uniform' ? ['缎带','袖子A','袖子B','袖子C','袖子D'] : ['飘带','蝴蝶结','穗'];
    const active = new Set();
    const roots = new Map();
    const spans = new Map();
    const point = new THREE.Vector3(), near = new THREE.Vector3();
    const ribbons = solver.links.filter(s=>/^[左右]缎带/.test(s.bone.name));
    const traces = [];
    const box = bone => {
      if (!spans.has(bone)) spans.set(bone,new THREE.Box3());
      return spans.get(bone);
    };
    let ribbonGap=Infinity;
    let widthError=0, gap=Infinity, tailGap=Infinity, rootError=0, coupling=0;
    for (const p of panels) for (const col of p.columns) {
      const b = col.joints[0].bone;
      roots.set(b,b.position.clone());
    }
    // A full slow gust plus a separate moving pelvis and elbow sweep.
    for (let i=0;i<1260;i++) {
      const t=i/60;
      if (i>=1080) {
        map.get('下半身').rotation.y=.08*Math.sin(4*t);
        map.get('左足').rotation.x=.06*Math.sin(3*t);
        map.get('左ひじ').rotation.z=.35*Math.sin(4*t);
      }
      solver.update(i ? 1/60 : 0,t);
      for (const b of bones) {
        assert.ok(Math.abs(b.quaternion.length()-1)<1e-6,b.name);
        if (Math.abs(b.quaternion.w)<.9999999999) active.add(b.name);
      }
      for (const b of trim) assert.equal(b.quaternion.w,1);
      for (const [b,rest] of roots) rootError=Math.max(rootError,b.position.distanceTo(rest));
      for (const link of solver.links) if (link.zone==='ribbon') solver.capsules.forEach((c,n)=>{
        if (!c.head) ribbonGap=Math.min(ribbonGap,
          c.axis.closestPointToPoint(link.tip,true,near).distanceTo(link.tip)-link.radii[n]);
      });
      if (combat && i<480) traces.push(ribbons.map(s=>s.tip.clone()));
      if (i>=60 && i<1080) for (const s of solver.links) {
        if (/缎带|小飘带/.test(s.bone.name) && !s.children.length) box(s.bone).expandByPoint(s.origin);
      }
      for (const p of panels) for (const col of p.columns) {
        const joints = col.joints;
        if (i>=60 && i<1080 && joints.length>1) {
          const b = joints.at(-1).bone;
          box(b).expandByPoint(point.setFromMatrixPosition(b.matrixWorld));
        }
        for (let k=1;k<joints.length;k++) {
          const j=joints[k];
          point.setFromMatrixPosition(j.bone.matrixWorld);
          if (p.tail && j.width) {
            near.setFromMatrixPosition(p.columns[col.index-1].joints[k].bone.matrixWorld);
            widthError=Math.max(widthError,Math.abs(point.distanceTo(near)/j.width-1));
          }
          p.contacts.forEach((c,n)=>{
            const d=c.line.closestPointToPoint(point,true,near).distanceTo(point)-j.radii[n];
            gap=Math.min(gap,d);
            if (p.tail) tailGap=Math.min(tailGap,d);
          });
        }
      }
    }
    if (combat) {
      map.get('下半身').rotation.y=map.get('左足').rotation.x=map.get('左ひじ').rotation.z=0;
      for (let i=0;i<traces.length;i++) {
        map.get('頭').rotation.y=.15*Math.sin(.34*i);
        solver.update(i ? 1/60 : 0,i/60);
        ribbons.forEach((s,n)=>coupling=Math.max(coupling,s.tip.distanceTo(traces[i][n])));
      }
    }
    const travel = [...spans].map(([b,span])=>[b.name,span.getSize(point).length()]);
    const skirt = travel.filter(([name])=>name.startsWith('スカート')).map(x=>x[1]);
    console.log(outfit,{ribbonGap,gap,tailGap,widthError,rootError,coupling,skirt:[Math.min(...skirt),Math.max(...skirt)]},
      travel.filter(([n])=>!n.startsWith('スカート')));
    assert.equal(rootError,0);
    assert.ok(coupling<1e-8);
    assert.ok(ribbonGap>0 && gap>0 && widthError<.02);
    assert.ok(skirt.length>=count-3 && Math.min(...skirt)>.12 && Math.max(...skirt)<.35);
    for (const side of ['左','右']) for (const group of groups) {
      const matches=bones.filter(b=>b.name.startsWith(side+group) && !b.name.endsWith('先'));
      assert.ok(matches.length>0,side+group);
      for (const b of matches) {
        const link=solver.links.find(s=>s.bone===b);
        if (link && !link.softness) assert.ok(link.depth<=2);
        else assert.ok(active.has(b.name),b.name);
      }
    }
    for (const p of panels) for (const col of p.columns) {
      for (const j of col.joints) assert.ok(active.has(j.bone.name),j.bone.name);
    }
    if (combat) for (const [name,d] of travel) {
      if (name.includes('侧裙')) assert.ok(d>=.90 && d<=1.9,name);
      if (name.includes('小飘带')) assert.ok(d>=.85,name);
      if (name.includes('左缎带')) assert.ok(d>=1.45 && d<=2.25);
      if (name.includes('右缎带')) assert.ok(d>=1 && d<=1.65);
    }
  });
}

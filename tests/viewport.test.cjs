// CPU-only regression using local PMX geometry. No texture, IPC or config access.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const THREE = require('three');

require.extensions['.ts'] = (mod,file) => {
  const result = ts.transpileModule(fs.readFileSync(file,'utf8'), {
    compilerOptions: {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  });
  mod._compile(result.outputText,file);
};

let frames = 0;
THREE.WebGLRenderer = class {
  setPixelRatio() {}
  setClearColor() {}
  setSize() {}
  render() { frames++; }
  dispose() {}
};
const { PmxPetViewer } = require('../src/pet/PmxPetViewer.ts');
const { framing } = require('../src/pet/framing.ts');
const callbacks = new Map();
let serial = 0;
global.window = {innerWidth:420, innerHeight:620, addEventListener() {}, removeEventListener() {}};
global.requestAnimationFrame = fn => { callbacks.set(++serial,fn); return serial; };
global.cancelAnimationFrame = id => callbacks.delete(id);

test('pause and resume own exactly one render callback', () => {
  const viewer = new PmxPetViewer({});
  viewer.setRendering(true);
  viewer.setRendering(true);
  assert.equal(callbacks.size,1);
  viewer.setRendering(false);
  assert.equal(callbacks.size,0);
  const old = frames;
  viewer.animate();
  assert.equal(frames,old);
  viewer.setRendering(true);
  assert.equal(frames,old+1);
  assert.equal(callbacks.size,1);
  viewer.dispose();
  assert.equal(callbacks.size,0);
});

test('frustum contains asymmetric and deep bounding boxes in both views', () => {
  for (const [w,h] of [[210,310],[420,620],[840,1240],[320,820]]) {
    for (const mode of ['full','bust']) {
      for (const half of [1,6,15]) {
        const box = new THREE.Box3(new THREE.Vector3(-half-2,-1,-4),new THREE.Vector3(half,18,5));
        const fit = framing(box,mode,w,h,28);
        const camera = new THREE.PerspectiveCamera(28,w/h,.1,200);
        camera.position.set(fit.x,fit.y,fit.z);
        camera.updateMatrixWorld();
        for (const x of [box.min.x,box.max.x]) for (const z of [-4,5]) {
          const head = new THREE.Vector3(x,18,z).project(camera);
          assert.ok(Math.abs(head.x) <= .831 && head.y <= .851);
          const foot = new THREE.Vector3(x,fit.minY,z).project(camera);
          assert.ok(foot.y >= -1+2*.07-1e-6);
        }
      }
    }
  }
});

const root = path.resolve(__dirname,'../models');
const paths = fs.existsSync(root) ? fs.readdirSync(root,{recursive:true}).filter(p => /\.pmx$/i.test(p)) : [];
test('local PMX outfit swap and animated framing', {skip: !paths.length}, async () => {
  const viewer = new PmxPetViewer({getBoundingClientRect(){
    return {left:0,top:0,width:window.innerWidth,height:window.innerHeight};
  }});
  viewer.loader.meshBuilder.materialBuilder.build = () => new THREE.MeshBasicMaterial();
  viewer.loader.load = (file,done) => {
    const buffer = fs.readFileSync(path.join(root,decodeURIComponent(file.split('/local/')[1])));
    const data = viewer.loader._getParser().parsePmx(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.length),true);
    done(viewer.loader.meshBuilder.build(data,''));
  };
  viewer.setRendering(true);
  viewer.setAutoBehavior(false);
  viewer.clock.getDelta = () => .05;
  for (const file of paths) {
    await viewer.loadPmx(file);
    assert.ok(viewer.hair.links.length);
    viewer.hair.update(100,1);
    for(const s of viewer.hair.links) {
      assert.doesNotMatch(s.bone.name,/^Bone_Piao|^[左右]袖子_/i);
      assert.ok(Number.isFinite(s.tip.length()) && Math.abs(s.bone.quaternion.length()-1)<1e-6);
    }
    const size = viewer.restBounds.getSize(new THREE.Vector3());
    console.log(path.basename(file),size.toArray().map(n=>n.toFixed(2)));
    for (const mode of ['full','bust']) {
      window.innerWidth = mode === 'bust' ? 840 : 420;
      viewer.resize();
      viewer.setViewMode(mode);
      viewer.playMotion('wave');
      for (let i=0;i<40;i++) {
        if (i === 10 || i === 20 || i === 30) {
          const scale = i === 10 ? .5 : i === 20 ? 2 : 1;
          window.innerWidth = (mode === 'bust' ? 840 : 420) * scale;
          window.innerHeight = 620 * scale;
          viewer.resize();
        }
        const [id,fn] = callbacks.entries().next().value;
        callbacks.delete(id);
        fn();
        if (i%10 !== 0 && i!==39) continue;
        const mesh = viewer.mesh;
        const p = new THREE.Vector3();
        for(let j=0;j<mesh.geometry.attributes.position.count;j++) {
          mesh.getVertexPosition(j,p).applyMatrix4(mesh.matrixWorld).project(viewer.camera);
          const bottom = .06;
          assert.ok(Math.abs(p.x)<.9 && p.y<.9 && (mode==='bust' || p.y > -1 + 2*bottom));
        }
      }
      if (mode==='full') {
        assert.equal(viewer.hitTest(0,0),false);
        assert.equal(viewer.hitTest(window.innerWidth/2,window.innerHeight*.45),true);
      }
      console.log(mode, 'camera Z', viewer.camera.position.z.toFixed(2));
    }
  }
  viewer.dispose();
});

test('viewport translations have matching keys', () => {
  const keys = Object.keys(require('../src/i18n/zh.ts').default).sort();
  console.log('zh/ja/en/ko keys per language', keys.length);
  for (const language of ['ja','en','ko']) {
    assert.deepEqual(Object.keys(require('../src/i18n/'+language+'.ts').default).sort(),keys);
  }
});

const {ModelResources}=require('../src/pet/ModelResources.ts');
const {RenderScheduler}=require('../src/pet/RenderScheduler.ts');
const {OutfitLoader,loadOutfit}=require('../src/pet/OutfitLoader.ts');

test('shared maps, skeleton and geometry dispose once, retaining live textures',()=>{
  const counts = new Map();
  function resource(name) {
    return {dispose(){counts.set(name,(counts.get(name)||0)+1);}};
  }
  const map = {...resource('map'),isTexture:true};
  const normalMap = {...resource('normal'),isTexture:true};
  const mat = {...resource('material'),gradientMap:map,matcap:map,normalMap};
  const mesh = {geometry:resource('geometry'),skeleton:resource('skeleton'),material:[mat,mat],removeFromParent(){}};
  const mixer = {stopAllAction(){},uncacheRoot(root){assert.equal(root,mesh);counts.set('mixer',1);}};
  const old = new ModelResources(mesh,mixer);
  const next = new ModelResources({...mesh,geometry:resource('new'),skeleton:null,material:{map,...resource('next')}});
  old.dispose(next);
  old.dispose();
  assert.deepEqual(Object.fromEntries(counts),{geometry:1,skeleton:1,material:1,normal:1,mixer:1});
  next.dispose();
  assert.equal(counts.get('map'),1);
});
test('outfit initialization failure and save rollback dispose only candidates',async()=>{
  const loader = new OutfitLoader();
  let released = 0;
  const mesh = {geometry:{dispose(){released++}},material:[],removeFromParent(){}};
  await assert.rejects(loader.prepare(async()=>mesh,async()=>{throw Error('init');}));
  assert.equal(released,1);
  assert.equal(loader.switching,false);
  await loader.prepare(async()=>mesh,async mesh=>({resources:new ModelResources(mesh)}));
  loader.rollback();
  assert.equal(loader.take(),undefined);
  assert.equal(released,2);
});
test('scheduler skips full idle updates, holds activity and caps pixel cost',()=>{
  const s = new RenderScheduler();
  const count = start=>Array.from({length:60},(_,i)=>s.due(start+i*1000/60,false)).filter(Boolean).length;
  assert.equal(count(0),30);
  s.wake(1000);
  assert.equal(count(1000),60);
  assert.equal(count(2000),60);
  assert.equal(count(4000),30);
  s.resize(5100);
  assert.equal(s.dpr(420,620,2,5150),1);
  assert.ok(s.dpr(420,620,2,5400)>1);
  const ratio=s.dpr(1680,1240,2,5600);
  assert.ok(1680*1240*ratio*ratio<=1900001);
});

test('failed texture rejects a parsed outfit and releases the candidate',async()=>{
  let released=false;
  const manager=new THREE.LoadingManager();
  const loader={manager,load(url,done){
    manager.itemStart(url);
    done({material:[],geometry:{dispose(){released=true;}},removeFromParent(){}});
    manager.itemError(url);
    manager.itemEnd(url);
  }};
  await assert.rejects(loadOutfit(loader,'missing.png'),/texture/);
  assert.equal(released,true);
});
test('combat PMX rigid trim, sleeve curvature, clearance and projection', { skip: !paths.length }, async () => {
  const viewer = new PmxPetViewer({getBoundingClientRect:()=>({left:0,top:0,width:420,height:620})});
  const file = path.join(root,'combat','鸣潮_爱弥斯1.05.pmx');
  const buffer = fs.readFileSync(file);
  viewer.loader.meshBuilder.materialBuilder.build = () => new THREE.MeshBasicMaterial();
  viewer.loader.load = (_,done) => {
    const pmx = viewer.loader._getParser().parsePmx(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.length),true);
    done(viewer.loader.meshBuilder.build(pmx,''));
  };
  window.innerWidth = 420;
  window.innerHeight = 620;
  viewer.resize();
  viewer.clock.getDelta = () => .05;
  viewer.setAutoBehavior(false);
  viewer.setRendering(true);
  await viewer.loadPmx(file);
  const trim = viewer.mesh.skeleton.bones.filter(b => /^Bone_Piao/i.test(b.name));
  for (const prefix of ['Bone_Piao051','Bone_Piao021']) assert.ok(trim.some(b => b.name.startsWith(prefix)));
  assert.ok(viewer.hair.links.length > 0);
  assert.ok(!viewer.hair.links.some(s => trim.includes(s.bone)));
  const {skinIndex,skinWeight} = viewer.mesh.geometry.attributes;
  const sleeveVertices = [];
  for (let i=0;i<skinIndex.count;i++) {
    for (let slot=0;slot<4;slot++) {
      if (skinWeight.getComponent(i,slot)>0 &&
          viewer.mesh.skeleton.bones[skinIndex.getComponent(i,slot)].name.startsWith('左袖子_')) {
        sleeveVertices.push(i);
        break;
      }
    }
  }
  assert.ok(sleeveVertices.length>0);
  const [solver] = viewer.sleeves;
  let minimumClearance = Infinity;
  function checkContacts() {
    for(const s of viewer.hair.links) viewer.hair.capsules.forEach((c,k)=>{
      if(s.zone==='ribbon' && c.head) return;
      const gap=c.axis.closestPointToPoint(s.tip,true,near).distanceTo(s.tip)-s.radii[k];
      minimumClearance=Math.min(minimumClearance,gap);
      if(!(gap>=0)) assert.fail(`${s.bone.name} vs ${c.a.name}: ${gap}`);
    });
  }
  assert.equal(solver.columns.length,5);
  assert.equal(solver.capsules.length,6);
  console.log('capsule radii',solver.capsules.map(c=>c.radius.toFixed(3)));
  const down = new THREE.Vector3(0,-1,0);
  const near = new THREE.Vector3();
  const positions = solver.columns.map(({nodes},j) => {
    assert.equal(nodes.length,16);
    return nodes.map(({bone},k) => {
      assert.equal(bone.name,'左袖子_'+k+'_'+j);
      return new THREE.Vector3();
    });
  });
  assert.equal(solver.hair.length,119);
  const hairCapsules = new Set(solver.hair);
  const colliders = [...solver.capsules,...solver.hair];
  const amplitude = {};
  assert.ok(solver.cuffRadius>.31 && solver.cuffRadius<.335);
  for (const motion of ['idle','wave','stretch','happy','music']) {
    if (motion !== 'idle' && motion !== 'music') viewer.playMotion(motion);
    const mid = [], tip = [];
    let hairGap = Infinity, rootError = 0, gap = Infinity, bend = 0, width = 0, minWidth = Infinity;
    for (let i=0;i<90;i++) {
      if (motion === 'music') viewer.setMusicReaction((1+Math.sin(i*.7))/2,.9,Math.cos(i*.5));
      callbacks.clear();
      viewer.animate();
      checkContacts();
      if (i%10===0) {
        for (const index of sleeveVertices) {
          viewer.mesh.getVertexPosition(index,near).applyMatrix4(viewer.mesh.matrixWorld);
          assert.ok(viewer.frameBounds.containsPoint(near));
          near.project(viewer.camera);
          assert.ok(Math.abs(near.x)<.9 && Math.abs(near.y)<.9 && Math.abs(near.z)<1);
        }
      }
      for (const c of colliders) {
        assert.ok(c.axis.start.distanceTo(c.a.getWorldPosition(near))<1e-6);
        assert.ok(c.axis.end.distanceTo(c.b.getWorldPosition(near).lerp(c.axis.start,-c.extension))<1e-6);
      }
      for (const b of trim) assert.ok(b.quaternion.equals(viewer.restQuat.get(b.name)),b.name);
      for (let j=0;j<5;j++) {
        const {nodes,anchor} = solver.columns[j];
        assert.ok(anchor.equals(viewer.restPos.get(nodes[0].bone.name)));
        rootError = Math.max(rootError,nodes[0].bone.position.distanceTo(anchor));
        const row = positions[j];
        let prev;
        for (let k=0;k<16;k++) {
          const node = solver.columns[j].nodes[k];
          const p = node.bone.getWorldPosition(row[k]);
          for (const c of solver.capsules) {
            c.axis.closestPointToPoint(p,true,near);
            const radius = solver.radiusAt(c,k);
            if (k>=5 || c.a.name!=='左腕') assert.equal(radius,c.radius);
            else assert.ok(radius>=.31);
            gap = Math.min(gap,p.distanceTo(near)-radius);
          }
          for (const c of solver.hair) {
            c.axis.closestPointToPoint(p,true,near);
            assert.ok(c.radius>=.3);
            hairGap = Math.min(hairGap,p.distanceTo(near)-c.radius);
          }
          if (j===2 && (motion!=='idle' || i>25)) {
            if (k===10) mid.push(p.x-row[0].x);
            if (k===15) tip.push(p.x-row[0].x);
          }
          const ndc = p.clone().project(viewer.camera);
          assert.ok(Math.abs(ndc.x)<.9 && Math.abs(ndc.y)<.9 && Math.abs(ndc.z)<1);
          if (j) {
            const d = p.clone().sub(positions[j-1][k]);
            // The bind ring turns with the arm. Its transverse spans are not world-X aligned.
            minWidth = Math.min(minWidth,d.length());
            width = Math.max(width,d.length());
          }
          if (k) {
            const dir = p.clone().sub(row[k-1]);
            assert.ok(Math.abs(dir.length()-solver.columns[j].nodes[k-1].length)<1e-5);
            if (prev) bend = Math.max(bend,dir.angleTo(prev));
            prev = dir;
          }
        }
      }
    }
    amplitude[motion] = [Math.max(...mid)-Math.min(...mid),Math.max(...tip)-Math.min(...tip)];
    console.log(motion,{gap,hairGap,rootError,bend,minWidth,width,range:amplitude[motion]});
    assert.ok(rootError === 0 && hairGap>0 && gap>0 && bend<.23 && minWidth>.1 && width<.9);
    if (motion === 'idle') {
      const angles = positions.map(row=>row[15].clone().sub(row[6]).angleTo(down)*180/Math.PI);
      console.log('degrees from gravity',angles);
      assert.ok(angles.every(a=>a<15));
    }
  }
  for (const motion of ['wave','stretch','happy','music']) {
    assert.ok(amplitude[motion].every((range,k)=>range>3*amplitude.idle[k]));
  }

  const ribbons = viewer.hair.links.filter(s=>/^[左右]缎带/.test(s.bone.name));
  assert.equal(ribbons.length,30);
  assert.ok(ribbons.every(s=>s.zone==='ribbon'));
  // Sweep the gaze during the arm's descent, when the fixed seam approaches the braid.
  viewer.setMusicReaction(0,0,0);
  viewer.clock.getDelta = () => 1/60;
  const sweepStart = viewer.elapsed;
  function checkSweep(x,y) {
    let fastGap = Infinity, peakSpeed = 0, hairGap = Infinity;
    for (let i=0;i<270;i++) {
      if (i===60) viewer.playMotion('stretch');
      if (x===undefined) viewer.setPointer(210+210*Math.sin((i-60)*.15),310);
      else viewer.setPointer(i<90 ? x : 420-x,y);
      callbacks.clear();
      const before = viewer.gazeX;
      viewer.animate();
      checkContacts();
      peakSpeed = Math.max(peakSpeed,60*Math.abs(viewer.gazeX-before));
      for (const {nodes,anchor} of solver.columns) {
        assert.ok(nodes[0].bone.position.equals(anchor));
        for (const [k,node] of nodes.entries()) {
          const point = node.bone.getWorldPosition(positions[0][k]);
          for (const c of colliders) {
            c.axis.closestPointToPoint(point,true,near);
            const gap = point.distanceTo(near)-solver.radiusAt(c,k);
            fastGap = Math.min(fastGap,gap);
            if (hairCapsules.has(c)) hairGap = Math.min(hairGap,gap);
          }
        }
      }
    }
    console.log({pointer:x===undefined?'sweep':[x,y],fastGap,hairGap,peakSpeed});
    assert.ok(fastGap>0 && hairGap>0 && peakSpeed>1);
  }
  checkSweep();
  // Hold at each corner, then reverse horizontally while the arm is raised.
  viewer.elapsed = sweepStart;
  for (const x of [0,420]) for (const y of [0,620]) checkSweep(x,y);
  viewer.clock.getDelta = () => .05;
  for (const x of [0,420]) for (const y of [0,620]) {
    viewer.setPointer(x,y);
    for (const motion of ['idle','wave','stretch','happy','music']) {
      if(motion!=='idle' && motion!=='music') viewer.playMotion(motion);
      for(let i=0;i<90;i++) {
        if(motion==='music') viewer.setMusicReaction((1+Math.sin(i*.7))/2,.9,Math.cos(i*.5));
        callbacks.clear();
        viewer.animate();
        checkContacts();
        for(const {nodes,anchor} of solver.columns) {
          assert.ok(nodes[0].bone.position.equals(anchor));
          for(const [k,node] of nodes.entries()) {
            const point=node.bone.getWorldPosition(positions[0][k]);
            for(const c of colliders) {
              c.axis.closestPointToPoint(point,true,near);
              const gap=point.distanceTo(near)-solver.radiusAt(c,k);
              if(!(gap>0)) assert.fail(`${k} ${motion} ${x},${y} frame ${i} vs ${c.b.name}: ${gap}`);
            }
          }
        }
      }
      viewer.setMusicReaction(0,0,0);
    }
  }
  assert.ok(minimumClearance>0);
  console.log({minimumClearance});
  viewer.setPointer(210,310);
  for(let i=0;i<90;i++) { callbacks.clear(); viewer.animate(); }
  const hair = viewer.hair;
  const link = name => hair.links.find(s=>s.bone.name===name);
  const tips = ['左缎带_15_1','右缎带_13_1','左辫子A12','右辫子A12','后辫子中A21','左侧发A13'].map(link);
  const spans = tips.map(()=>new THREE.Box3());
  assert.equal(hair.links.filter(s=>s.zone==='ponytail').length,119);
  assert.equal(hair.links.filter(s=>s.zone==='side' && /侧发/.test(s.bone.name)).length,38);
  const mids = ['左缎带_8_1','右缎带_7_1','左辫子A5','右辫子A5','后辫子中A12','左侧发A7'].map(link);
  const roots = ribbons.filter(s=>!s.parent);
  const direction = s=>s.tip.clone().sub(s.origin).normalize();
  const traces = [], control = [];
  const head = viewer.boneMap.get('頭'), neutral = head.quaternion.clone();
  hair.update(0,0);
  for(let i=0;i<480;i++){
    hair.update(1/60,i/60);
    control.push(ribbons.map(s=>s.tip.clone()));
    if(i<60) continue;
    for(const s of roots) assert.ok(s.bone.quaternion.angleTo(s.rest)<.025);
    traces.push([...mids,...tips].map(s=>direction(s).x));
    tips.forEach((s,j)=>spans[j].expandByPoint(s.origin));
    for(const s of hair.links) {
      assert.ok(Math.abs(s.origin.distanceTo(s.tip)-s.length)<1e-6);
      assert.ok(s.origin.distanceTo(s.bone.getWorldPosition(near))<1e-6);
    }
  }
  console.log('travel',spans.map(b=>b.getSize(near).length()));
  const range = xs=>Math.max(...xs)-Math.min(...xs);
  const channels = traces[0].map((_,j)=>traces.map(row=>row[j]));
  const center = xs=>{ const mean=xs.reduce((a,b)=>a+b)/xs.length; return xs.map(x=>x-mean); };
  const correlation = (xs,ys)=>{
    const dot = (a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
    const a=center(xs), b=center(ys);
    return dot(a,b)/Math.sqrt(dot(a,a)*dot(b,b));
  };
  tips.forEach((s,j)=>{
    const travel=spans[j].getSize(near).length();
    if(j<2) assert.ok(travel>=.5 && travel<=1.25 && near.z>.15);
    else assert.ok(travel>.2);
    assert.ok(range(channels[j])>.15 && range(channels[j+6])>.2,s.bone.name);
    assert.ok(correlation(channels[j],channels[j+6])<-.6,s.bone.name);
  });
  for(let i=8;i<=10;i++) for(let j=8;j<i;j++)
    assert.ok(correlation(channels[i],channels[j])<.99);
  // Replay identical wind with only the head turning. Torso and arms are frozen.
  hair.update(0,0);
  for(let i=0;i<control.length;i++){
    head.quaternion.copy(neutral);
    head.rotateY(.13*Math.sin(i*.18));
    hair.update(1/60,i/60);
    ribbons.forEach((s,j)=>assert.ok(s.tip.distanceTo(control[i][j])<1e-9));
  }
  // Hold wind phase fixed to isolate transient motion from the steady-state shape.
  for(const axis of ['Y','X','Z']) {
    head.quaternion.copy(neutral);
    hair.update(0,2);
    for(let i=0;i<90;i++) hair.update(1/60,2);
    const strands=tips.slice(2);
    const initial=strands.map(s=>s.tip.clone());
    const frames=[], angles=[];
    for(let i=0;i<180;i++){
      head.quaternion.copy(neutral);
      head['rotate'+axis](.14*Math.min(1,(i+1)/10));
      hair.update(1/60,2);
      frames.push(strands.map(s=>s.tip.clone()));
      angles.push([...mids.slice(2),...strands].map(direction));
    }
    strands.forEach((s,j)=>{
      const final=s.tip;
      const shift=final.clone().sub(initial[j]).normalize();
      const errors=frames.map(row=>final.clone().sub(row[j]).dot(shift));
      assert.ok(errors[9]>.1 && Math.min(...errors)<-.0003);
      assert.ok(frames[120][j].distanceTo(final)<.001);
      const atHalf=k=>{
        const goal=angles.at(-1)[k];
        assert.ok(angles[9][k].angleTo(goal)>.02);
        return angles.findIndex(row=>row[k].angleTo(goal)<.5*angles[0][k].angleTo(goal));
      };
      assert.ok(atHalf(j+4)-atHalf(j)>=5,axis+s.bone.name);
    });
  }
  head.quaternion.copy(neutral);
  // A full diagonal step from center, followed by symmetric settled poses.
  viewer.setPointer(215,305);
  assert.equal(viewer.mouseGazeX,0);
  assert.equal(viewer.mouseGazeY,0);
  for(const sign of [-1,1]) {
    viewer.setPointer(210+sign*29.4,310+sign*43.4);
    assert.equal(viewer.mouseGazeX,0);
    assert.equal(viewer.mouseGazeY,0);
  }
  viewer.setPointer(315,310);
  assert.ok(viewer.mouseGazeX>.25 && viewer.mouseGazeX<.4);
  const tick = () => { callbacks.clear(); viewer.animate(); };
  viewer.setPointer(210,310);
  viewer.clock.getDelta = () => .05;
  for (let i=0;i<60;i++) tick();
  viewer.setPointer(420,0);
  tick();
  const first = viewer.gazeX;
  tick();
  console.log({first,after100ms:viewer.gazeX,eyes:viewer.eyeX});
  assert.ok(first>.08 && first<.1 && viewer.gazeX>.17 && viewer.gazeX<.18);
  assert.ok(viewer.gazeY<.32 && viewer.eyeX>viewer.gazeX && viewer.eyeY>viewer.gazeY);
  const pose = (x,y) => {
    viewer.setPointer(x,y);
    // Sample both directions with identical breathing and idle stance.
    for (let i=0;i<60;i++) { viewer.elapsed=3; tick(); }
    const sum = axis => ['上半身2','首','頭'].reduce((v,n)=>v+viewer.boneMap.get(n).rotation[axis],0);
    return [sum('y'),sum('x')];
  };
  const right = pose(420,0), left = pose(0,620);
  const yaw = (right[0]-left[0])/2, pitch = (left[1]-right[1])/2;
  console.log({yaw,pitch});
  assert.ok(yaw>.124 && yaw<.13 && pitch>.067 && pitch<.071);
  for (const b of trim) assert.ok(b.quaternion.equals(viewer.restQuat.get(b.name)));
  viewer.dispose();
});

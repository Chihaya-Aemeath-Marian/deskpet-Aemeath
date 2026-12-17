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
  capabilities = { getMaxAnisotropy: () => 4 };
  shadowMap = { enabled: false };
  autoClear = true;
  domElement = {};
  getPixelRatio() { return 1; }
  getSize(t) { return t.set(420, 620); }
  clear() {}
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
  assert.equal(frames,old+2);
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

test('blink closes in 72 ms, holds for 18 ms and reopens over 165 ms', t => {
  const viewer = new PmxPetViewer({getBoundingClientRect:()=>({left:0,top:0,width:420,height:620})});
  t.after(()=>viewer.dispose());
  t.mock.method(Math, 'random', ()=>.1);
  viewer.nextBlinkIn = 0;
  const curve = Array.from({length:256}, (_,ms)=>viewer.updateBlink(ms ? .001 : 0,false));
  assert.ok(curve.every(weight=>weight>=0 && weight<=1));
  assert.equal(curve.findIndex(weight=>weight===1),72);
  assert.ok(curve.slice(72,90).every(weight=>weight===1));
  assert.ok(curve[254]>0 && curve[255]===0);
  assert.ok(curve[36]<.5 && curve[172]<.25);
  assert.ok(curve.slice(1).every((v,i)=>i<72 ? v>=curve[i] : v<=curve[i]));
  assert.ok(Math.abs(viewer.nextBlinkIn-.19)<1e-6);
  assert.ok(viewer.updateBlink(.19,false)<1e-6);
  assert.equal(viewer.updateBlink(.08,false),.84);
  viewer.updateBlink(.18,false);
  assert.ok(viewer.nextBlinkIn>2);
  assert.equal(viewer.updateBlink(.02,true),0);
});

const motions = ['wave','stretch','happy','nod','tilt','shy','yawn','lookAround','swayDance','pet','farewell','walk'];
const root = process.env.PMX_MODEL_ROOT || path.resolve(__dirname,'../models');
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
    const trim = viewer.mesh.skeleton.bones.filter(b=>/^Bone_Piao/i.test(b.name));
    const expressions = Object.keys(viewer.activeExprPresets);
    for (const [index,motion] of motions.entries()) {
      viewer.playMotion(motion);
      const expression = expressions[index % expressions.length];
      viewer.setExpression(expression);
      for (let i=0;i<Math.ceil(viewer.motionDuration/.05)+4;i++) {
        callbacks.clear();
        viewer.animate();
        assert.ok(viewer.mesh.skeleton.bones.every(b=>Number.isFinite(b.quaternion.lengthSq()+b.position.lengthSq())));
        assert.ok(viewer.mesh.morphTargetInfluences.every(v=>Number.isFinite(v) && v>=0 && v<=1));
        for (const b of trim) assert.ok(b.quaternion.equals(viewer.restQuat.get(b.name)));
        if (['smile','happy','wink'].includes(expression)) assert.equal(viewer.morphWeights.get('まばたき'),0);
      }
      assert.equal(viewer.activeMotion,'none');
    }
    viewer.setExpression('normal');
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
  // Target FPS selector (30 / 60 / 120) and Game Mode 30 FPS lock
  const count120 = start=>Array.from({length:120},(_,i)=>s.due(start+i*1000/120,true)).filter(Boolean).length;
  s.setTargetFps(120);
  assert.equal(count120(10000),120);
  s.setTargetFps(60);
  assert.equal(count120(12000),60);
  s.setTargetFps(30);
  assert.equal(count120(14000),30);
  s.setTargetFps(120);
  s.setGameMode(true);
  assert.equal(count120(16000),30);
  s.setGameMode(false);
  assert.equal(count120(18000),120);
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
    assert.ok(rootError === 0 && hairGap>0 && gap>0 && bend<.23 && minWidth>(motion==='stretch' ? .085 : .1) && width<.9);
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
  let cornerGap = Infinity;
  for (const x of [0,420]) for (const y of [0,620]) {
    viewer.setPointer(x,y);
    for (const motion of ['idle',...motions,'music']) {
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
              cornerGap = Math.min(cornerGap,gap);
              if(!(gap>0)) assert.fail(`${k} ${motion} ${x},${y} frame ${i} vs ${c.b.name}: ${gap}`);
            }
          }
        }
      }
      viewer.setMusicReaction(0,0,0);
    }
  }
  assert.ok(minimumClearance>0);
  console.log({minimumClearance,cornerGap});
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
    if(j<2) assert.ok(travel>=.5 && travel<=2.60 && near.z>.15);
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
    viewer.setPointer(210+sign*12.6,310+sign*18.6);
    assert.equal(viewer.mouseGazeX,0);
    assert.equal(viewer.mouseGazeY,0);
  }
  viewer.setPointer(315,310);
  assert.ok(Math.abs(viewer.mouseGazeX-Math.tanh(((.5-.06)/.94)**1.15*1.15)/Math.tanh(1.15))<1e-12);
  const tick = () => { callbacks.clear(); viewer.animate(); };
  viewer.setPointer(210,310);
  viewer.clock.getDelta = () => .05;
  for (let i=0;i<60;i++) tick();
  viewer.setPointer(420,0);
  tick();
  const first = viewer.gazeX;
  tick();
  console.log({first,after100ms:viewer.gazeX,eyes:viewer.eyeX});
  assert.ok(first>0 && 2*first<viewer.gazeX && Math.abs(viewer.gazeX-(1-1.46*Math.exp(-.46)))<.0001);
  assert.ok(viewer.gazeY<.32 && viewer.eyeX>viewer.gazeX && viewer.eyeY>viewer.gazeY);
  for(let i=0;i<60;i++) {
    const {gazeX,eyeX}=viewer;
    tick();
    assert.ok(gazeX<=viewer.gazeX && viewer.gazeX<=1 && eyeX<=viewer.eyeX && viewer.eyeX<=1);
  }
  // Normalize the two breathing amplitudes to isolate the chest lag.
  const lower = viewer.smoothOffsets.get('上半身');
  const chest = viewer.smoothOffsets.get('上半身2');
  let phaseDifference = 0;
  for(let i=0;i<100;i++) {
    tick();
    phaseDifference = Math.max(phaseDifference, Math.abs(lower.x/.022-chest.x/.026));
  }
  console.log({phaseDifference});
  assert.ok(phaseDifference>.18 && phaseDifference<.31);
  viewer.setAutoBehavior(true);
  viewer.lastMouseTime = performance.now()-1000;
  viewer.nextGlanceIn = 0;
  tick();
  const radius = Math.hypot(viewer.glanceX,viewer.glanceY);
  assert.ok(radius>=.008 && radius<=.015 && viewer.nextGlanceIn>=.9 && viewer.nextGlanceIn<=2.6);
  viewer.setPointer(210,310);
  tick();
  assert.equal(Math.hypot(viewer.glanceX,viewer.glanceY),0);
  viewer.setAutoBehavior(false);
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
  assert.ok(yaw*180/Math.PI>=12 && yaw*180/Math.PI<=14.5 && pitch*180/Math.PI>=6.2 && pitch*180/Math.PI<=8);
  for (const b of trim) assert.ok(b.quaternion.equals(viewer.restQuat.get(b.name)));
  viewer.dispose();
});
function createPoseViewer(t) {
  const viewer = new PmxPetViewer({getBoundingClientRect:()=>({left:0,top:0,width:420,height:620})});
  t.after(()=>viewer.dispose());
  viewer.loader.meshBuilder.materialBuilder.build = () => new THREE.MeshBasicMaterial();
  viewer.loader.load = (file,done) => {
    const b = fs.readFileSync(path.join(root,decodeURIComponent(file.split('/local/')[1])));
    const data = viewer.loader._getParser().parsePmx(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),true);
    done(viewer.loader.meshBuilder.build(data,''));
  };
  viewer.setRendering(true);
  viewer.setAutoBehavior(false);
  viewer.clock.getDelta = () => .05;
  return viewer;
}

test('neutral idle keeps shoulders level and spine centered on all three outfits', {skip: !paths.length}, async t => {
  const viewer = createPoseViewer(t);
  for (const outfit of ['combat','uniform','childhood']) {
    const file = paths.find(p => p.split(path.sep)[0] === outfit);
    assert.ok(file, outfit);
    await viewer.loadPmx(file);
    viewer.setPointer(210,310);
    const pos = name => viewer.boneMap.get(name).getWorldPosition(new THREE.Vector3());
    const peak = {};
    const measure = (key,value) => { peak[key] = Math.max(peak[key] ?? 0, Math.abs(value)); };
    for (const stance of ['relaxedL','relaxedR','attentive','gentleSway']) {
      viewer.idleStance = stance;
      for (let frame=0; frame<160; frame++) {
        callbacks.clear();
        viewer.animate();
        const mid = (pos('左足首').x + pos('右足首').x)/2;
        measure('shoulder',pos('左肩').y-pos('右肩').y);
        measure('arm',pos('左腕').y-pos('右腕').y);
        for (const name of ['頭','上半身2','上半身','下半身']) {
          measure(name,pos(name).x-mid);
          const q = viewer.boneMap.get(name).getWorldQuaternion(new THREE.Quaternion());
          const e = new THREE.Euler().setFromQuaternion(q,'YXZ');
          measure('roll',THREE.MathUtils.radToDeg(e.z));
          measure('yaw',THREE.MathUtils.radToDeg(e.y));
        }
      }
    }
    console.log(outfit,'idle peaks',peak);
    for (const [key,limit] of Object.entries({shoulder:.05,arm:.08,頭:.18,上半身2:.14,上半身:.14,下半身:.14,roll:2,yaw:2})) {
      assert.ok(peak[key]<limit,JSON.stringify({outfit,key,peak,limit}));
    }
  }
});

test('live skirt clears both forearms, wrists, fingers and hand skin', {skip: !paths.length}, async t => {
  const viewer = createPoseViewer(t);
  const normals = Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16),Math.sin(i*Math.PI/16)]);
  for (const file of paths) {
    await viewer.loadPmx(file);
    const {mesh,boneMap} = viewer;
    const {skinIndex,skinWeight} = mesh.geometry.attributes;
    const dress = [], hands = [];
    for (let i=0;i<skinIndex.count;i++) {
      let j=0;
      for(let k=1;k<4;k++) if(skinWeight.getComponent(i,k)>skinWeight.getComponent(i,j)) j=k;
      const name = mesh.skeleton.bones[skinIndex.getComponent(i,j)].name;
      if (/^(上半身|下半身|スカート|腰)/.test(name)) dress.push(i);
      if (/^[左右](手首|[親人中薬小]指)/.test(name)) hands.push(i);
    }
    // Clip skinned triangle edges at each slab boundary, including spans
    // between sparse PMX edge loops. Support planes enclose the entire slab.
    const vertices = new Map(dress.map(i=>[i,new THREE.Vector3()]));
    const indices = mesh.geometry.index.array;
    const edges = [];
    for(let i=0;i<indices.length;i+=3) {
      for(let j=0;j<3;j++) {
        const a=indices[i+j], b=indices[i+(j+1)%3];
        if(vertices.has(a) && vertices.has(b)) edges.push([vertices.get(a),vertices.get(b)]);
      }
    }
    const fingers = mesh.skeleton.bones.filter(b=>/^[左右][親人中薬小]指/.test(b.name));
    assert.ok(fingers.length>=30 && hands.length && dress.length && viewer.hair);
    const p = new THREE.Vector3();
    const pos = name=>boneMap.get(name).getWorldPosition(new THREE.Vector3());
    const stances=['relaxedL','relaxedR','attentive','gentleSway'];
    for (const action of [...stances,'shy','swayDance','walk','music']) {
      if (stances.includes(action)) viewer.idleStance=action;
      else if (action!=='music') viewer.playMotion(action);
      let gap=Infinity, angle=0, worst;
      for (let frame=0;frame<84;frame++) {
        if(action==='music') viewer.setMusicReaction(.5+.5*Math.sin(frame*.7),1,Math.cos(frame*.5));
        callbacks.clear();
        viewer.animate();
        const top=pos('左腕').y-.8;
        const rows=Array.from({length:65},()=>new Float64Array(32).fill(-Infinity));
        function include(row,p) {
          if(!row) return;
          for(let k=0;k<32;k++) row[k]=Math.max(row[k],p.x*normals[k][0]+p.z*normals[k][1]);
        }
        for(const [i,v] of vertices) {
          mesh.applyBoneTransform(i,v.fromBufferAttribute(mesh.geometry.attributes.position,i)).applyMatrix4(mesh.matrixWorld);
          include(rows[Math.floor((top-v.y)*10)],v);
        }
        for(const [a,b] of edges) {
          const u=(top-a.y)*10, v=(top-b.y)*10;
          for(let j=Math.floor(Math.min(u,v))+1;j<=Math.max(u,v);j++) {
            p.lerpVectors(a,b,(j-u)/(v-u));
            include(rows[j-1],p);
            include(rows[j],p);
          }
        }
        function check(p,id) {
          const row=rows[Math.floor((top-p.y)*10)];
          assert.ok(Number.isFinite(p.x+p.y+p.z));
          if(!row) return;
          let d=-Infinity;
          for(let k=0;k<32;k++) d=Math.max(d,p.x*normals[k][0]+p.z*normals[k][1]-row[k]);
          if(d<gap) {gap=d;worst=[id,frame,...p.toArray()];}
        }
        for(const side of ['左','右']) {
          const s=pos(side+'腕'), e=pos(side+'ひじ'), w=pos(side+'手首');
          for(let k=0;k<=10;k++) check(p.lerpVectors(e,w,k/10),side+k);
          angle=Math.max(angle,Math.asin(Math.abs(e.x-s.x)/e.distanceTo(s))*180/Math.PI);
        }
        for(const b of fingers) check(b.getWorldPosition(p),b.name);
        for(const i of hands) check(mesh.applyBoneTransform(i,p.fromBufferAttribute(mesh.geometry.attributes.position,i)).applyMatrix4(mesh.matrixWorld),i);
      }
      console.log(file,action,{gap,angle});
      assert.ok(Number.isFinite(gap) && gap>0, JSON.stringify({file,action,gap,worst}));
      assert.ok(angle < (stances.includes(action) ? 32 : action==='swayDance' ? 44 : 39), JSON.stringify({file,action,angle}));
    }
    viewer.setMusicReaction(0,0,0);
  }
});

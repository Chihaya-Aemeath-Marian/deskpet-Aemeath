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

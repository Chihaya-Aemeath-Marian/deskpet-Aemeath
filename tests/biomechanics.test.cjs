// CPU regression on the unmodified PMX meshes. Only the renderer and texture loader are stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const THREE = require('three');
const { Vector3, Quaternion } = THREE;

require.extensions['.ts'] = (mod, file) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  mod._compile(outputText, file);
};
THREE.WebGLRenderer = class {
  capabilities = { getMaxAnisotropy: () => 4 };
  shadowMap = {};
  domElement = {};
  getPixelRatio() { return 1; }
  getSize(v) { return v.set(420, 620); }
  clear() {}
  setPixelRatio() {}
  setClearColor() {}
  setSize() {}
  render() {}
  dispose() {}
};
global.window = { innerWidth: 420, innerHeight: 620, addEventListener() {}, removeEventListener() {} };
global.requestAnimationFrame = () => 1;
global.cancelAnimationFrame = () => {};

const { PmxPetViewer } = require('../src/pet/PmxPetViewer.ts');
const { IdleMotionScheduler, MOTION_DURATIONS } = require('../src/pet/MotionChoreography.ts');
const root = process.env.PMX_MODEL_ROOT || path.resolve(__dirname, '../models');
const files = fs.existsSync(root) ? fs.readdirSync(root, { recursive: true }).filter(p => /\.pmx$/i.test(p)) : [];
const sides = ['左', '右'];
const fps = 30;
const pos = bone => bone.getWorldPosition(new Vector3());

async function load(t, outfit, realMaterials = false) {
  const file = files.find(p => p.split(path.sep).includes(outfit));
  assert.ok(file, 'Missing outfit in PMX_MODEL_ROOT: ' + outfit);
  const viewer = new PmxPetViewer({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 420, height: 620 }) });
  t.after(() => viewer.dispose());
  if (realMaterials) {
    viewer.loader.meshBuilder.materialBuilder._loadTexture = name =>
      Object.assign(new THREE.Texture(), { name, readyCallbacks: [] });
  } else {
    viewer.loader.meshBuilder.materialBuilder.build = () => new THREE.MeshBasicMaterial();
  }
  viewer.loader.load = (_, done) => {
    const data = fs.readFileSync(path.join(root, file));
    const pmx = viewer.loader._getParser().parsePmx(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), true);
    done(viewer.loader.meshBuilder.build(pmx, ''));
  };
  viewer.setAutoBehavior(false);
  viewer.clock.getDelta = () => 1 / fps;
  viewer.setRendering(true);
  await viewer.loadPmx(file);
  assert.equal(viewer.bodyProfile.outfitKind, outfit);
  return viewer;
}

function play(viewer, action, check) {
  viewer.playMotion('none');
  for (let i = 0; i < fps; i++) viewer.animate();
  const variant = action.startsWith('stretch') && action.at(-1);
  if (variant) viewer.setStretchVariant(variant);
  viewer.playMotion(variant ? 'stretch' : action);
  if (variant) assert.equal(viewer.activeStretchVariant, variant);
  const frames = Math.ceil(viewer.motionDuration * fps);
  for (let i = 1; i <= frames + 10; i++) {
    viewer.animate();
    check(i / frames, i);
  }
}

// Match the reference seam audit: >5% influence from both sets on the same side,
// all adjacent triangles, bind normals in the moving chest frame.
function geometry(viewer) {
  const { mesh } = viewer;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const names = mesh.skeleton.bones.map(b => b.name);
  const flags = names.map(name => {
    let bits = 0;
    sides.forEach((s, j) => {
      if (['上半身1', '上半身2', '首', s+'胸上2', s+'肩', s+'肩調整1', s+'肩調整2', s+'肩調整3'].includes(name)) bits |= 1 << (2*j);
      if ([s+'腕', s+'腕捩1', s+'腕捩2'].includes(name) ||
          /^Bone_Piao(081|082|091|101|102)_/.test(name) && name.endsWith(j ? '_R' : '_L')) bits |= 2 << (2*j);
    });
    return bits;
  });
  const seam = new Uint8Array(position.count);
  const groups = new Map();
  for (let i = 0; i < position.count; i++) {
    let mask = 0, best = 0;
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      if (w > .05) mask |= flags[skinIndex.getComponent(i, k)];
      if (w > skinWeight.getComponent(i, best)) best = k;
    }
    seam[i] = (mask & 3) === 3 || (mask & 12) === 12;
    const name = names[skinIndex.getComponent(i, best)];
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(i);
  }
  function vertices(pattern) {
    const ids = [...groups].filter(([name]) => pattern.test(name)).flatMap(([, ids]) => ids);
    assert.ok(ids.length, String(pattern));
    return ids;
  }
  const index = mesh.geometry.index.array;
  const triangles = [], points = new Map();
  const bind = i => new Vector3().fromBufferAttribute(position, i);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i+1], c = index[i+2];
    if (!(seam[a] || seam[b] || seam[c])) continue;
    const x = bind(a), y = bind(b), z = bind(c);
    const normal = new Vector3().crossVectors(y.clone().sub(x), z.clone().sub(x));
    if (normal.length() < 1e-6) continue;
    for (const id of [a,b,c]) if (!points.has(id)) points.set(id, new Vector3());
    triangles.push({ a: points.get(a), b: points.get(b), c: points.get(c), normal: normal.normalize(),
      ab: x.distanceTo(y), bc: y.distanceTo(z), ca: z.distanceTo(x) });
  }
  assert.ok(triangles.length, 'Empty shoulder seam');
  const u = new Vector3(), v = new Vector3(), n = new Vector3();
  function shoulders(stats) {
    const inverse = viewer.bodyProfile.chestBone.getWorldQuaternion(new Quaternion()).invert();
    for (const [id, p] of points) mesh.getVertexPosition(id, p).applyMatrix4(mesh.matrixWorld);
    let folded = 0;
    for (const {a,b,c,normal,ab,bc,ca} of triangles) {
      n.crossVectors(u.subVectors(b,a), v.subVectors(c,a));
      if (n.normalize().applyQuaternion(inverse).dot(normal) < -.15) folded++;
      stats.edge = Math.max(stats.edge, u.length()/ab, v.length()/ca, b.distanceTo(c)/bc);
    }
    stats.folds = Math.max(stats.folds, folded);
  }
  return {
    shoulders,
    hands: sides.map(s => vertices(new RegExp('^'+s+'(手首|[親人中薬小]指)'))),
    cuffs: sides.map(s => vertices(new RegExp('^'+s+'(ひじ|手捩|袖子[A-D])'))),
    feet: sides.map(s => vertices(new RegExp('^'+s+'(足首|足先|つま先)'))),
    torso: vertices(/^(上半身|下半身|腰|[左右]胸|首|项链|Bone_Piao(001_[MR]|008|021|031|041|051|061|071|072|073|075|131|141|151|17|241|242))/),
    head: vertices(/^(頭|両目|[左右]目|Bone_Piao(001_L|011|25))/)
  };
}

// Signed support-plane gap to each 0.25-unit horizontal slice of the live mesh.
const directions = Array.from({ length: 32 }, (_, k) => [Math.cos(k*Math.PI/16), Math.sin(k*Math.PI/16)]);
function shell(mesh, ids) {
  const rows = new Map(), p = new Vector3();
  for (const id of ids) {
    mesh.getVertexPosition(id, p).applyMatrix4(mesh.matrixWorld);
    const key = Math.floor(p.y * 4);
    let row = rows.get(key);
    if (!row) rows.set(key, row = new Float64Array(32).fill(-Infinity));
    for (let k = 0; k < 32; k++) {
      const [x,z] = directions[k];
      row[k] = Math.max(row[k], p.x*x + p.z*z);
    }
  }
  return point => {
    const row = rows.get(Math.floor(point.y * 4));
    if (!row) return Infinity;
    let gap = -Infinity;
    for (let k = 0; k < 32; k++) {
      const [x,z] = directions[k];
      gap = Math.max(gap, point.x*x + point.z*z - row[k]);
    }
    return gap;
  };
}

function clearance(viewer, geo, action, progress, stats) {
  const { mesh, bodyProfile: profile } = viewer;
  const p = new Vector3();
  if (action === 'shy') {
    // Separation along the lateral axis is a lower bound on 3D separation.
    for (const group of ['hands','cuffs']) {
      const edges = geo[group].map((ids,j) => {
        let edge = Infinity;
        for (const id of ids) edge = Math.min(edge, (j ? -1 : 1)*mesh.getVertexPosition(id,p).applyMatrix4(mesh.matrixWorld).x);
        return edge;
      });
      stats[group] = Math.min(stats[group] ?? Infinity, edges[0]+edges[1]);
    }
    return;
  }
  const torso = shell(mesh, geo.torso);
  const head = action.startsWith('stretch') ? shell(mesh, geo.head) : null;
  for (const [j, ids] of geo.hands.entries()) {
    if (action === 'swayDance' && !j) continue;
    for (const id of ids) {
      mesh.getVertexPosition(id,p).applyMatrix4(mesh.matrixWorld);
      stats.torso = Math.min(stats.torso ?? Infinity, torso(p));
      if (head) stats.head = Math.min(stats.head ?? Infinity, head(p));
    }
  }
  if (action === 'yawn' && progress >= .36 && progress <= .63) {
    const rig = viewer.rightArmRig;
    const palm = profile.headBone.worldToLocal(rig.wrist.localToWorld(rig.palmOffsetLocal.clone()));
    const eye = profile.headBone.worldToLocal(pos(viewer.boneMap.get('右目')));
    stats.lip = Math.min(stats.lip ?? Infinity, palm.z - profile.mouthFrontLocal.z);
    stats.eye = Math.min(stats.eye ?? Infinity, eye.y - palm.y);
  }
}

function jointMonitor(viewer) {
  const trim = viewer.mesh.skeleton.bones.filter(b => /^Bone_Piao/i.test(b.name));
  const arms = [viewer.leftArmRig, viewer.rightArmRig].map((rig, j) => ({
    rig,
    followers: [1,2,3].map(i => {
      const bone = viewer.boneMap.get(sides[j] + '腕捩' + i);
      return { bone, previous: bone.quaternion.clone(), ratio: i/4 };
    })
  }));
  return (stats, label) => {
    for (const bone of trim) assert.ok(bone.quaternion.equals(viewer.restQuat.get(bone.name)), label + bone.name);
    for (const {rig, followers} of arms) {
      const q = rig.upper.quaternion.clone().multiply(rig.upperRestQuat.clone().invert());
      const axis = rig.uDirRest;
      const twist = 2 * Math.atan2(q.x*axis.x + q.y*axis.y + q.z*axis.z, q.w);
      stats.twist = Math.max(stats.twist, Math.abs(THREE.MathUtils.radToDeg(twist)));
      assert.ok(stats.twist <= 28, label + ' upper twist');
      const distal = new Quaternion().setFromAxisAngle(rig.uAxisInUpperTwist, twist * .76 / .24);
      assert.ok(distal.clone().multiply(rig.upperTwistRestQuat).angleTo(rig.upperTwist.quaternion) < 1e-6, label + ' twist split');
      for (const {bone, previous, ratio} of followers) {
        const expected = viewer.restQuat.get(bone.name).clone().multiply(new Quaternion().slerp(distal, ratio));
        assert.ok(expected.angleTo(bone.quaternion) < 1e-6, label + bone.name);
        assert.ok(previous.angleTo(bone.quaternion) < .12, label + ' discontinuity ' + bone.name);
        previous.copy(bone.quaternion);
      }
      const elbow = rig.elbow.quaternion.clone().multiply(rig.elbowRestQuat.clone().invert());
      const vector = new Vector3(elbow.x, elbow.y, elbow.z);
      const flex = 2 * Math.atan2(vector.dot(rig.hingeAxisInElbow), elbow.w) + rig.restFlexAngle;
      assert.ok(vector.cross(rig.hingeAxisInElbow).length() < 1e-7, label + ' off-axis elbow');
      assert.ok(flex > 0 && flex <= THREE.MathUtils.degToRad(136) + 1e-6, label + ' flexion');
      stats.flex = Math.max(stats.flex, flex);
      const elevation = rig.side * (rig.clavicle.rotation.z - viewer.restEuler.get(rig.clavicle.name).z);
      stats.lift[rig.side] = Math.max(stats.lift[rig.side], elevation);
      stats.reach[rig.side] = Math.max(stats.reach[rig.side],
        (pos(rig.wrist).y - pos(rig.upper).y) / (rig.upperLen + rig.lowerLen));
    }
  };
}

function checkLegs(viewer, geo, action, stats, label) {
  const { mesh, boneMap, grantSolver } = viewer;
  // Re-evaluate from identical inputs. Include every target, even duplicate names.
  const targets = mesh.geometry.userData.MMD.grants.map(g => mesh.skeleton.bones[g.index]);
  assert.ok(grantSolver.count > 0);
  const pose = targets.map(b => [b.quaternion.clone(), b.position.clone()]);
  grantSolver.updateAll();
  targets.forEach((b,i) => {
    assert.ok(b.quaternion.equals(pose[i][0]) && b.position.equals(pose[i][1]), label + ' drift ' + b.name);
  });
  const point = new Vector3();
  const ankles = sides.map((side,j) => {
    for (const segment of ['足','ひざ','足首']) {
      const source = boneMap.get(side + segment), follower = boneMap.get(side + segment + 'D');
      assert.ok(source.quaternion.angleTo(follower.quaternion) < 1e-6, label + follower.name);
      assert.ok(pos(source).distanceTo(pos(follower)) < 1e-4, label + ' position ' + follower.name);
    }
    let sole = Infinity;
    for (const id of geo.feet[j]) sole = Math.min(sole, mesh.getVertexPosition(id, point).applyMatrix4(mesh.matrixWorld).y);
    stats.sole = Math.min(stats.sole, sole);
    assert.ok(sole >= -.04 && (action === 'walk' || sole < .09), label + ' sole ' + sole);
    const ankle = pos(boneMap.get(side + '足首D'));
    stats.steps[j].push(ankle.z);
    return ankle;
  });
  if (action === 'walk') {
    const stride = ankles[0].z - ankles[1].z;
    const swing = pos(viewer.rightArmRig.wrist).z - pos(viewer.leftArmRig.wrist).z;
    if (Math.abs(stride) > .9) {
      assert.ok(stride * swing > 0, label + ' ipsilateral gait');
      stats.leads.add(Math.sign(stride));
    }
  }
}

const range = values => Math.max(...values) - Math.min(...values);
const round = x => +x.toFixed(4);
const limits = {
  // stretch A/B, wave, happy, shy, yawn
  combat:    [6, 6, 3, 3, 3, 6],
  uniform:   [18, 18, 5, 7, 10, 18],
  childhood: [32, 32, 30, 30, 35, 32]
};
const seamActions = ['stretchA','stretchB','wave','happy','shy','yawn'];
const actions = [...seamActions, 'swayDance','walk','farewell','pet','nod','tilt','lookAround'];

for (const outfit of Object.keys(limits)) {
  test(outfit + ' PMX biomechanics', { skip: !files.length }, async t => {
    const viewer = await load(t, outfit);
    const geo = geometry(viewer);
    assert.deepEqual(new Set(actions.map(a => a.replace(/^stretch[AB]$/, 'stretch'))), new Set(Object.keys(MOTION_DURATIONS)));
    for (const action of actions) {
      await t.test(action, () => {
        const stats = { folds: 0, edge: 1, twist: 0, flex: 0, lift: {1:0, '-1':0}, reach: {1:0, '-1':0},
          steps: [[],[]], leads: new Set(), sole: Infinity };
        const seam = seamActions.indexOf(action);
        let joints;
        play(viewer, action, (progress, i) => {
          const label = outfit + ' ' + action + ' frame ' + i + ' ';
          joints ??= jointMonitor(viewer);
          joints(stats, label);
          if (seam >= 0) geo.shoulders(stats);
          if (['walk','farewell','happy'].includes(action)) checkLegs(viewer, geo, action, stats, label);
          if (['stretchA','stretchB','shy','swayDance','yawn'].includes(action)) clearance(viewer, geo, action, progress, stats);
        });
        const report = { folds: seam >= 0 ? stats.folds : undefined, edge: seam >= 0 ? stats.edge : undefined,
          twist: stats.twist, sole: stats.sole,
          torso: stats.torso, head: stats.head, lip: stats.lip, eye: stats.eye, hands: stats.hands, cuffs: stats.cuffs };
        const summary = JSON.stringify(report, (_,v) => typeof v === 'number' ? (Number.isFinite(v) ? round(v) : undefined) : v);
        if (seam >= 0 || stats.torso || stats.steps[0].length) console.log(outfit, action, summary);
        assert.ok(stats.flex > .1 && stats.twist > .01, summary);
        if (seam >= 0) assert.ok(stats.folds <= limits[outfit][seam] && stats.edge < 4.5, summary);
        if (action.startsWith('stretch')) {
          for (const side of [1,-1]) {
            const primary = (action === 'stretchA') === (side === -1);
            assert.ok(stats.lift[side] > .15 && stats.lift[side] < .38, JSON.stringify(stats.lift));
            assert.ok(stats.reach[side] > (primary ? .60 : .40), JSON.stringify(stats.reach));
          }
          assert.ok(Number.isFinite(stats.head) && stats.head > 0, summary);
        }
        if (action.startsWith('stretch') || ['yawn','swayDance'].includes(action)) {
          assert.ok(Number.isFinite(stats.torso) && stats.torso > (action === 'swayDance' ? .3 : 0), summary);
        }
        if (action === 'yawn') assert.ok(stats.lip > 0 && stats.lip < 1.2 && stats.eye > 0 && stats.eye < 1.2, summary);
        if (action === 'shy') assert.ok(stats.hands > (outfit === 'childhood' ? 1.2 : .6) && stats.cuffs > .6, summary);
        if (action === 'walk') {
          assert.equal(stats.leads.size, 2);
          assert.ok(stats.steps.every(track => range(track) > .9));
        }
      });
    }
  });
}

test('combat sleeve stays connected through both stretch arcs', { skip: !files.length }, async t => {
  const viewer = await load(t, 'combat');
  const solver = viewer.sleeves.find(s => s.columns[0].nodes[0].bone.name === '左袖子_0_0');
  assert.equal(solver.columns.length, 5);
  assert.ok(solver.hair.length && solver.capsules.length);
  const near = new Vector3();
  const rows = solver.columns.map(({nodes}) => {
    assert.equal(nodes.length, 16);
    return nodes.map(() => new Vector3());
  });
  for (const hz of [20,60]) {
    viewer.clock.getDelta = () => 1 / hz;
    let idle;
    for (const variant of ['idle','A','B']) {
      viewer.playMotion('none');
      for (let f = 0; f < hz; f++) viewer.animate();
      if (variant !== 'idle') {
        viewer.setStretchVariant(variant);
        viewer.playMotion('stretch');
        assert.equal(viewer.activeStretchVariant, variant);
      }
      let rootError = 0, hairGap = Infinity, gap = Infinity, bend = 0, minWidth = Infinity, width = 0;
      const mid = [], tip = [];
      for (let f = 0; f < 4.5*hz; f++) {
        viewer.animate();
        solver.columns.forEach(({ nodes, anchor }, j) => {
          const row = rows[j];
          rootError = Math.max(rootError, nodes[0].bone.position.distanceTo(anchor));
          let previous;
          nodes.forEach(({bone}, k) => {
            const p = bone.getWorldPosition(row[k]);
            for (const c of solver.capsules) {
              gap = Math.min(gap, c.axis.closestPointToPoint(p,true,near).distanceTo(p) - solver.radiusAt(c,k));
            }
            for (const c of solver.hair) {
              hairGap = Math.min(hairGap, c.axis.closestPointToPoint(p,true,near).distanceTo(p) - c.radius);
            }
            if (j) {
              const d = p.distanceTo(rows[j-1][k]);
              width = Math.max(width, d);
              minWidth = Math.min(minWidth, d);
            }
            if (k) {
              const dir = p.clone().sub(row[k-1]);
              if (previous) bend = Math.max(bend, previous.angleTo(dir));
              previous = dir;
            }
          });
        });
        mid.push(rows[2][10].x - rows[2][0].x);
        tip.push(rows[2][15].x - rows[2][0].x);
      }
      const amplitude = [range(mid),range(tip)];
      const report = { hz, variant, rootError, hairGap, gap, bend, minWidth, width, amplitude };
      console.log('sleeve', JSON.stringify(report, (_,v) => typeof v === 'number' ? round(v) : v));
      if (variant === 'idle') idle = amplitude;
      else {
        assert.ok(rootError === 0 && hairGap > 0 && gap > 0 && bend < .225 && minWidth > .12 && width < .85, JSON.stringify(report));
        assert.ok(amplitude.every((r,i) => r > 3*idle[i]), JSON.stringify(report));
      }
    }
  }
});

test('combat sleeve maintains contact clearance and bend on a 60 Hz cheer recovery', { skip: !files.length }, async t => {
  const viewer = await load(t, 'combat');
  viewer.clock.getDelta = () => 1 / 60;
  const solver = viewer.sleeves[0];
  const near = new Vector3();
  for (const x of [0,420]) for (const y of [0,620]) {
    viewer.setPointer(x,y);
    viewer.playMotion('happy');
    for (let f = 0; f < 150; f++) {
      viewer.animate();
      for (const {nodes} of solver.columns) {
        let last, previous;
        for (const [k,node] of nodes.entries()) {
          const p = pos(node.bone);
          for (const c of solver.capsules) {
            assert.ok(c.axis.closestPointToPoint(p,true,near).distanceTo(p) > solver.radiusAt(c,k));
          }
          if (last) {
            const direction = p.clone().sub(last);
            if (previous) assert.ok(previous.angleTo(direction) < .23, node.bone.name + ' frame ' + f);
            previous = direction;
          }
          last = p;
        }
      }
    }
  }
});

for (const [hour, low, high] of [[12,.032,.062], [0,.042,.072]]) {
  test('autonomous cadence, cooldown and history at hour ' + hour, t => {
    let seed = 0x71a53;
    const rng = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2**32;
    t.mock.method(Math, 'random', rng);
    const scheduler = new IdleMotionScheduler();
    const recent = [];
    let stretch = 0, lastStretch = -Infinity, lastYawn = -Infinity;
    for (let i = 0; i < 10000; i++) {
      const time = scheduler.nextActionAtSec;
      assert.ok(scheduler.isDue(time));
      const motion = scheduler.pickNextMotion(time, hour, rng);
      assert.ok(!recent.includes(motion), recent + ' -> ' + motion);
      if (motion === 'stretch') {
        assert.ok(time - lastStretch >= 180);
        lastStretch = time;
        assert.equal(scheduler.consumeStretchVariant(), stretch % 2 ? 'B' : 'A');
        stretch++;
      } else if (motion === 'yawn') {
        assert.ok(time - lastYawn >= 120);
        lastYawn = time;
      }
      recent.push(motion);
      if (recent.length > 3) recent.shift();
      scheduler.recordPlayed(motion, time);
      assert.ok(!scheduler.isDue(time));
    }
    console.log('hour', hour, 'stretch', stretch, '/ 10000');
    assert.ok(stretch / 10000 >= low && stretch / 10000 <= high);
  });
}

test('cooldowns hold until their exact boundaries even after history eviction', () => {
  for (const [motion, seconds] of [['stretch',180],['yawn',120]]) {
    const scheduler = new IdleMotionScheduler();
    [motion,'tilt','nod','lookAround'].forEach((m,i) => scheduler.recordPlayed(m, i*20));
    const pick = time => scheduler.pickNextMotion(time, 12, () => motion === 'stretch' ? 0 : .999999);
    assert.notEqual(pick(seconds - .001), motion);
    assert.equal(pick(seconds), motion);
  }
});

test('re-enabling auto behavior discards an overdue deadline', { skip: !files.length }, async t => {
  const viewer = await load(t, 'combat');
  viewer.elapsed = 600;
  assert.ok(viewer.idleMotionScheduler.isDue(viewer.elapsed));
  viewer.setAutoBehavior(false);
  viewer.setAutoBehavior(true);
  assert.ok(!viewer.idleMotionScheduler.isDue(viewer.elapsed + 11.99));
  viewer.animate();
  assert.equal(viewer.activeMotion, 'none');
  viewer.elapsed += 23;
  viewer.animate();
  assert.notEqual(viewer.activeMotion, 'none');
});

test('3D hit zones accurately distinguish head, face and chest/body across outfits, views and head turns', { skip: !files.length }, async t => {
  const projectToScreen = (viewer, worldPt) => {
    const p = worldPt.clone().project(viewer.camera);
    return [(p.x * 0.5 + 0.5) * 420, (-p.y * 0.5 + 0.5) * 620];
  };
  const projectHeadLocal = (viewer, x, y, z) => {
    const head = viewer.boneMap.get('頭');
    head.updateWorldMatrix(true, false);
    return projectToScreen(viewer, head.localToWorld(new Vector3(x, y, z)));
  };
  const projectChestLocal = (viewer, x, y, z) => {
    const chest = viewer.bodyProfile.chestBone;
    chest.updateWorldMatrix(true, false);
    return projectToScreen(viewer, chest.localToWorld(new Vector3(x, y, z)));
  };

  for (const outfit of ['combat', 'uniform', 'childhood']) {
    await t.test(outfit + ' 3D hit zones and O(1) head-pat projection', async () => {
      const viewer = await load(t, outfit, true);
      const profile = viewer.bodyProfile;
      const fb = profile.faceLocalBounds;
      assert.ok(fb && !fb.isEmpty(), 'faceLocalBounds must be measured');

      const midZ = (fb.min.z + fb.max.z) * 0.5;
      const frontZ = fb.max.z;
      const eyeY = profile.eyeLocalY;
      const chinY = fb.min.y;
      const noseY = (eyeY + chinY) * 0.52;
      const mouthY = chinY + (eyeY - chinY) * 0.25;
      const crownY = Math.min(profile.headTopLocalY - 0.15, eyeY + 1.05);

      for (const viewMode of ['full', 'bust']) {
        viewer.setViewMode(viewMode);
        for (let i = 0; i < 35; i++) viewer.animate();

        // 1. Background corner must be none
        assert.equal(viewer.getHitZone(2, 2), 'none', `${outfit}/${viewMode} background`);

        // 2. Crown & upper forehead bangs must be head
        const [cx, cy] = projectHeadLocal(viewer, 0, crownY, frontZ);
        assert.equal(viewer.getHitZone(cx, cy), 'head', `${outfit}/${viewMode} crown`);

        // 3. Combat hairpin (Bone_Piao001_L sharing 上半身) must be head
        if (outfit === 'combat') {
          const [hx, hy] = projectHeadLocal(viewer, 0.66, 1.38, 1.0);
          assert.equal(viewer.getHitZone(hx, hy), 'head', `combat/${viewMode} hairpin`);
        }

        // 4. Eyes, nose, cheek, mouth (including childhood kou/shetou/bai) must be face
        const facePoints = [
          ['eyeL', 0.34, eyeY, frontZ],
          ['eyeR', -0.34, eyeY, frontZ],
          ['nose', 0, noseY, frontZ],
          ['cheek', 0.42, noseY - 0.05, frontZ],
          ['mouth', 0, mouthY, frontZ]
        ];
        for (const [label, lx, ly, lz] of facePoints) {
          const [fx, fy] = projectHeadLocal(viewer, lx, ly, lz);
          assert.equal(viewer.getHitZone(fx, fy), 'face', `${outfit}/${viewMode} ${label}`);
        }

        // 5. Neck, upper chest, mid chest (incl. combat 声痕/上半身, uniform 裙子/MI_Suit01), shoulders & belly must be body
        const chestPoints = outfit === 'childhood'
          ? [
              ['neck', 0, 1.0, 0.2],
              ['upperChest', 0, 0.2, 0.7],
              ['midChest', 0, -0.5, 0.8],
              ['shoulderL', 1.0, 0.6, 0.1],
              ['belly', 0, -1.6, 0.7]
            ]
          : [
              ['neck', 0, 2.0, 0.1],
              ['upperChest', 0, 1.0, 0.7],
              ['midChest', 0, 0.0, 1.0],
              ['leftBust', 0.55, 0.15, 0.9],
              ['rightBust', -0.55, 0.15, 0.9],
              ['shoulderL', 1.35, 1.4, -0.3]
            ];
        for (const [label, lx, ly, lz] of chestPoints) {
          const [bx, by] = projectChestLocal(viewer, lx, ly, lz);
          assert.equal(viewer.getHitZone(bx, by), 'body', `${outfit}/${viewMode} ${label}`);
        }

        // 6. isPointOverHead must cover crown, reject chest/shoulders, and perform zero raycasts
        const origIntersect = viewer.ray.intersectObject.bind(viewer.ray);
        let rayCalls = 0;
        viewer.ray.intersectObject = (...args) => { rayCalls++; return origIntersect(...args); };
        const [chestX, chestY] = projectChestLocal(viewer, 0, 0.1, 0.9);
        const [shX, shY] = projectChestLocal(viewer, 1.3, 1.3, -0.2);
        const [chinX, chinYScr] = projectHeadLocal(viewer, 0, chinY + 0.05, frontZ);
        for (let k = 0; k < 250; k++) {
          assert.equal(viewer.isPointOverHead(cx, cy), true, `${outfit}/${viewMode} over crown`);
          assert.equal(viewer.isPointOverHead(chestX, chestY), false, `${outfit}/${viewMode} over chest`);
          assert.equal(viewer.isPointOverHead(shX, shY), false, `${outfit}/${viewMode} over shoulder`);
          assert.equal(viewer.isPointOverHead(chinX, chinYScr), false, `${outfit}/${viewMode} over chin`);
        }
        assert.equal(rayCalls, 0, 'isPointOverHead must never invoke mesh raycasting');
        viewer.ray.intersectObject = origIntersect;
      }

      // 7. Turned/tilted head keeps chest as body and face/crown accurate
      viewer.setViewMode('bust');
      for (let i = 0; i < 20; i++) viewer.animate();
      const headBone = viewer.boneMap.get('頭');
      for (const [yawDeg, rollDeg] of [[-26, 0], [26, 0], [0, 15], [0, -15]]) {
        headBone.rotation.set(0, THREE.MathUtils.degToRad(yawDeg), THREE.MathUtils.degToRad(rollDeg));
        viewer.mesh.updateMatrixWorld(true);
        viewer.mesh.skeleton.update();
        const [cx, cy] = projectHeadLocal(viewer, 0, crownY, midZ + 0.2);
        const [nx, ny] = projectHeadLocal(viewer, 0, noseY, frontZ);
        const [bx, by] = projectChestLocal(viewer, 0, 0.05, 0.95);
        assert.equal(viewer.getHitZone(cx, cy), 'head', `${outfit} yaw=${yawDeg} roll=${rollDeg} crown`);
        assert.equal(viewer.getHitZone(nx, ny), 'face', `${outfit} yaw=${yawDeg} roll=${rollDeg} nose`);
        assert.equal(viewer.getHitZone(bx, by), 'body', `${outfit} yaw=${yawDeg} roll=${rollDeg} chest`);
        assert.equal(viewer.isPointOverHead(bx, by), false, `${outfit} yaw=${yawDeg} roll=${rollDeg} chest hover`);
      }

      // 8. When hand covers mouth during yawn, clicking the hand returns body (not face)
      headBone.rotation.set(0, 0, 0);
      viewer.playMotion('yawn');
      for (let i = 0; i < Math.round(viewer.motionDuration * 0.45 * fps); i++) viewer.animate();
      const rRig = viewer.rightArmRig;
      if (rRig) {
        const palmWorld = rRig.wrist.localToWorld(rRig.palmOffsetLocal.clone());
        const [px, py] = projectToScreen(viewer, palmWorld);
        assert.equal(viewer.getHitZone(px, py), 'body', `${outfit} yawn hand covering mouth`);
      }
    });
  }
});

// Expression state machine, stage failsafe, and sparse on-demand morph regression tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const THREE = require('three');

require.extensions['.ts'] = (mod, file) => {
  const result = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  mod._compile(result.outputText, file);
};

const { ExpressionStateController } = require('../src/state/expression-state.ts');

function createFakeClock(start = 1000) {
  let now = start;
  let seq = 0;
  const timers = new Map();
  return {
    clock: {
      now: () => now,
      setTimeout(fn, ms) {
        const id = ++seq;
        timers.set(id, { fn, at: now + ms });
        return id;
      },
      clearTimeout(id) {
        timers.delete(id);
      }
    },
    get pendingCount() {
      return timers.size;
    },
    advance(ms) {
      const target = now + ms;
      while (true) {
        let nextId = null;
        let nextAt = Infinity;
        for (const [id, entry] of timers.entries()) {
          if (entry.at <= target && entry.at < nextAt) {
            nextAt = entry.at;
            nextId = id;
          }
        }
        if (nextId === null) break;
        const entry = timers.get(nextId);
        timers.delete(nextId);
        now = entry.at;
        entry.fn();
      }
      now = target;
    },
    jumpWithoutFiring(ms) {
      now += ms;
    }
  };
}

test('E01-E04: single and rapid repeated body touches always revert to natural base', () => {
  const fake = createFakeClock();
  const applied = [];
  const ctrl = new ExpressionStateController((p) => applied.push(p), fake.clock);

  // E01: Single body touch -> surprised -> reverts to normal at 2800ms
  ctrl.showTransient('surprised', 'touch', 2800);
  assert.equal(ctrl.getActive(), 'surprised');
  assert.equal(ctrl.getBase(), 'normal');
  assert.deepEqual(applied.at(-1), { expression: 'surprised', restoreBase: 'normal', ttlMs: 2800 });

  fake.advance(2799);
  assert.equal(ctrl.getActive(), 'surprised');
  fake.advance(1);
  assert.equal(ctrl.getActive(), 'normal');
  assert.equal(ctrl.getTransient(), null);
  assert.deepEqual(applied.at(-1), { expression: 'normal' });

  // E02: Rapid double-click with identical expression (exact old stuck-expression bug!)
  ctrl.showTransient('surprised', 'touch', 2800);
  fake.advance(400);
  ctrl.showTransient('surprised', 'touch', 2800);
  assert.equal(fake.pendingCount, 1);
  assert.equal(ctrl.getBase(), 'normal');
  fake.advance(2799);
  assert.equal(ctrl.getActive(), 'surprised');
  fake.advance(1);
  assert.equal(ctrl.getActive(), 'normal');
  assert.equal(ctrl.getTransient(), null);

  // E03: Rapid alternating body touches (surprised -> tsun -> angry -> surprised)
  const seq = ['surprised', 'tsun', 'angry', 'surprised', 'tsun'];
  for (const expr of seq) {
    ctrl.showTransient(expr, 'touch', 2800);
    fake.advance(350);
  }
  assert.equal(ctrl.getBase(), 'normal');
  assert.equal(ctrl.getActive(), 'tsun');
  assert.equal(fake.pendingCount, 1);
  fake.advance(2800);
  assert.equal(ctrl.getActive(), 'normal');
  assert.equal(fake.pendingCount, 0);

  // E04: Stress test 100 rapid cross-part touches (body/face/head)
  const pool = ['surprised', 'tsun', 'angry', 'happy', 'heart', 'smile', 'wink'];
  for (let i = 0; i < 100; i++) {
    ctrl.showTransient(pool[i % pool.length], 'touch', 2800);
    fake.advance(10 + (i % 7) * 80);
  }
  assert.equal(ctrl.getBase(), 'normal');
  fake.advance(3000);
  assert.equal(ctrl.getActive(), 'normal');
  assert.equal(ctrl.getTransient(), null);
  assert.equal(fake.pendingCount, 0);
});

test('E05-E09: non-normal base, near-expiry touch, manual override, reminder and replay', () => {
  const fake = createFakeClock();
  const applied = [];
  const ctrl = new ExpressionStateController((p) => applied.push(p), fake.clock);

  // E05: User selects persistent base 'smile', touches body -> reverts to 'smile'
  ctrl.setBase('smile');
  ctrl.showTransient('surprised', 'touch', 2800);
  fake.advance(2800);
  assert.equal(ctrl.getActive(), 'smile');
  assert.equal(ctrl.getBase(), 'smile');

  // E06: Re-tap 1ms before expiry extends cleanly by full 2800ms
  ctrl.setBase('normal');
  ctrl.showTransient('tsun', 'touch', 2800);
  fake.advance(2799);
  ctrl.showTransient('surprised', 'touch', 2800);
  fake.advance(100);
  assert.equal(ctrl.getActive(), 'surprised');
  fake.advance(2700);
  assert.equal(ctrl.getActive(), 'normal');

  // E07: Manual click of SAME expression currently active transiently cancels timer and promotes to base
  ctrl.showTransient('surprised', 'touch', 2800);
  assert.equal(fake.pendingCount, 1);
  ctrl.setBase('surprised');
  assert.equal(fake.pendingCount, 0);
  fake.advance(5000);
  assert.equal(ctrl.getActive(), 'surprised');
  assert.equal(ctrl.getBase(), 'surprised');

  // E08: Manual click of DIFFERENT expression cancels transient immediately
  ctrl.setBase('normal');
  ctrl.showTransient('tsun', 'touch', 2800);
  ctrl.setBase('happy');
  fake.advance(5000);
  assert.equal(ctrl.getActive(), 'happy');

  // E09: Reminder chime and history replay are transient and auto-revert to base
  ctrl.setBase('normal');
  ctrl.showTransient('smile', 'reminder', 3600);
  assert.equal(ctrl.getActive(), 'smile');
  fake.advance(3600);
  assert.equal(ctrl.getActive(), 'normal');

  ctrl.showTransient('star', 'replay', 4200);
  assert.equal(ctrl.getActive(), 'star');
  fake.advance(4200);
  assert.equal(ctrl.getActive(), 'normal');
});

test('E10-E18: async chat revision guard, outfit rollback, hidden-window sync, and farewell lock', () => {
  const fake = createFakeClock();
  const applied = [];
  const ctrl = new ExpressionStateController((p) => applied.push(p), fake.clock);

  // E10: Async LLM reply arriving after user manually picked 'angry' is rejected via expectedRevision
  const chatStartRev = ctrl.getRevision();
  ctrl.setBase('angry');
  const appliedChat = ctrl.showTransient('happy', 'chat', 5200, chatStartRev);
  assert.equal(appliedChat, null);
  assert.equal(ctrl.getActive(), 'angry');

  // E11: Async LLM reply with matching revision applies transiently and reverts to base
  ctrl.setBase('normal');
  const rev2 = ctrl.getRevision();
  assert.notEqual(ctrl.showTransient('wink', 'chat', 5200, rev2), null);
  assert.equal(ctrl.getActive(), 'wink');
  fake.advance(5200);
  assert.equal(ctrl.getActive(), 'normal');

  // E12: Outfit switch rollback only clears its own revision, never a newer manual base
  const outfitRev = ctrl.showTransient('happy', 'outfit', 2200);
  assert.equal(ctrl.clearTransient('outfit', outfitRev), true);
  assert.equal(ctrl.getActive(), 'normal');

  const outfitRev2 = ctrl.showTransient('happy', 'outfit', 2200);
  ctrl.setBase('star');
  assert.equal(ctrl.clearTransient('outfit', outfitRev2), false);
  assert.equal(ctrl.getActive(), 'star');

  // E13: Hidden/throttled window misses setTimeout; sync() reconciles wall-clock expiry immediately
  ctrl.setBase('normal');
  ctrl.showTransient('surprised', 'touch', 2800);
  fake.jumpWithoutFiring(3500);
  assert.equal(ctrl.getActive(), 'surprised');
  ctrl.sync();
  assert.equal(ctrl.getActive(), 'normal');
  assert.equal(ctrl.getTransient(), null);
  assert.deepEqual(applied.at(-1), { expression: 'normal' });

  // E14: Sync while still valid re-emits remaining TTL
  ctrl.showTransient('tsun', 'touch', 2800);
  fake.jumpWithoutFiring(800);
  ctrl.sync();
  assert.deepEqual(applied.at(-1), { expression: 'tsun', restoreBase: 'normal', ttlMs: 2000 });
  fake.advance(2000);
  assert.equal(ctrl.getActive(), 'normal');

  // E15: Farewell locks terminal state and ignores subsequent touch/base/sync overrides
  ctrl.showTransient('surprised', 'touch', 2800);
  ctrl.beginFarewell('smile');
  assert.equal(ctrl.isFarewell(), true);
  assert.equal(ctrl.getActive(), 'smile');
  assert.equal(ctrl.showTransient('angry', 'touch', 2800), null);
  ctrl.setBase('sad');
  assert.equal(ctrl.getActive(), 'smile');
  ctrl.sync();
  assert.deepEqual(applied.at(-1), { expression: 'smile' });
  ctrl.dispose();
});

// Integration test with real PmxPetViewer (CPU-only mock renderer)
const root = process.env.PMX_MODEL_ROOT || path.resolve(__dirname, '../models');
const combatDir = path.join(root, 'combat');
const combatPmx = fs.existsSync(combatDir) ? fs.readdirSync(combatDir).find((f) => /\.pmx$/i.test(f)) : null;

test('PmxPetViewer stage failsafe restores transient surprised/tsun and sparse morphs materialize losslessly', {
  skip: !combatPmx
}, async (t) => {
  const prevWindow = global.window;
  const prevRaf = global.requestAnimationFrame;
  const prevCancel = global.cancelAnimationFrame;
  const prevRenderer = THREE.WebGLRenderer;

  THREE.WebGLRenderer = class {
    capabilities = { getMaxAnisotropy: () => 4 };
    shadowMap = { enabled: false };
    autoClear = true;
    domElement = {};
    getPixelRatio() { return 1; }
    getSize(out) { return out.set(420, 620); }
    clear() {}
    setPixelRatio() {}
    setClearColor() {}
    setSize() {}
    render() {}
    dispose() {}
  };
  global.window = { innerWidth: 420, innerHeight: 620, addEventListener() {}, removeEventListener() {}, setInterval, clearInterval };
  global.requestAnimationFrame = () => 1;
  global.cancelAnimationFrame = () => {};

  const { PmxPetViewer } = require('../src/pet/PmxPetViewer.ts');
  const viewer = new PmxPetViewer({
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 420, height: 620 })
  });
  t.after(() => {
    viewer.dispose();
    THREE.WebGLRenderer = prevRenderer;
    global.window = prevWindow;
    global.requestAnimationFrame = prevRaf;
    global.cancelAnimationFrame = prevCancel;
  });

  viewer.loader.meshBuilder.materialBuilder.build = () => new THREE.MeshBasicMaterial();
  viewer.loader.load = (file, done) => {
    const abs = path.join(combatDir, combatPmx);
    const buffer = fs.readFileSync(abs);
    const data = viewer.loader._getParser().parsePmx(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length), true);
    done(viewer.loader.meshBuilder.build(data, ''));
  };

  viewer.setRendering(true);
  viewer.setAutoBehavior(false);
  viewer.clock.getDelta = () => 0.05;
  const info = await viewer.loadPmx(path.join(combatDir, combatPmx));

  // 1. Verify sparse morph compaction: combat has 199 raw PMX morphs -> only 25 core GPU morphs mounted, rest sparse!
  assert.ok(info.morphCount >= 170, `expected total non-zero morph count >= 170, got ${info.morphCount}`);
  assert.ok(viewer.mesh.geometry.morphAttributes.position.length <= 30,
    `expected <=30 mounted core morphs, got ${viewer.mesh.geometry.morphAttributes.position.length}`);
  assert.ok(viewer.sparseMorphs.size > 100, `expected >100 offloaded sparse morphs, got ${viewer.sparseMorphs.size}`);

  // 2. Verify on-demand materialization reconstructs a sparse morph cleanly with exact index append
  const sparseName = viewer.sparseMorphs.keys().next().value;
  const mountedBefore = viewer.mesh.geometry.morphAttributes.position.length;
  const added = viewer.materializeMorphs([sparseName]);
  assert.equal(added, 1);
  assert.equal(viewer.mesh.geometry.morphAttributes.position.length, mountedBefore + 1);
  assert.equal(viewer.mesh.morphTargetDictionary[sparseName], mountedBefore);
  assert.equal(viewer.mesh.morphTargetInfluences.length, mountedBefore + 1);
  assert.equal(viewer.sparseMorphs.has(sparseName), false);

  // 3. Stage failsafe: setExpression('surprised', 'normal', 1000) auto-reverts without any control-window timer
  viewer.setExpression('surprised', 'normal', 1000);
  assert.equal(viewer.getExpression(), 'surprised');
  for (let i = 0; i < 12; i++) viewer.animate(); // 0.6s -> still surprised
  assert.equal(viewer.getExpression(), 'surprised');
  const surpIdx = viewer.mesh.morphTargetDictionary['びっくり'];
  assert.ok(viewer.mesh.morphTargetInfluences[surpIdx] > 0.5, 'surprised morph should be active');

  for (let i = 0; i < 10; i++) viewer.animate(); // +0.5s = 1.1s -> failsafe fires!
  assert.equal(viewer.getExpression(), 'normal');

  // Continue advancing so morph springs settle cleanly back to 0
  for (let i = 0; i < 20; i++) viewer.animate();
  assert.ok(viewer.mesh.morphTargetInfluences[surpIdx] < 0.01,
    `surprised morph should settle back to 0, got ${viewer.mesh.morphTargetInfluences[surpIdx]}`);

  // 4. Repeat with tsun (斜眼) and verify rapid replacement extends cleanly and returns to normal
  viewer.setExpression('tsun', 'normal', 500);
  for (let i = 0; i < 6; i++) viewer.animate(); // 0.3s
  viewer.setExpression('surprised', 'normal', 500); // replaces before expiry
  for (let i = 0; i < 6; i++) viewer.animate(); // 0.3s -> still surprised
  assert.equal(viewer.getExpression(), 'surprised');
  for (let i = 0; i < 6; i++) viewer.animate(); // +0.3s = 0.6s -> restored to normal
  assert.equal(viewer.getExpression(), 'normal');
  for (let i = 0; i < 20; i++) viewer.animate();
  const tsunIdx = viewer.mesh.morphTargetDictionary['じと目'];
  assert.ok(viewer.mesh.morphTargetInfluences[tsunIdx] < 0.01);
  assert.ok(viewer.mesh.morphTargetInfluences[surpIdx] < 0.01);
});

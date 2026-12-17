const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const THREE = require('three');
const { MMDLoader } = require('three/addons/loaders/MMDLoader.js');

require.extensions['.ts'] = (mod, file) => {
  const result = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  mod._compile(result.outputText, file);
};
const {
  createSharedMaterialUniforms, enhancePmxMaterials, updateSharedMaterialUniforms, MATERIAL_PART_IDS
} = require('../src/pet/MaterialEnhancer.ts');

const root = process.env.PMX_MODEL_ROOT || path.resolve(__dirname, '..', 'models');
const expected = {
  face: 'face', MI_Eye: 'eye', 上半身肌肤: 'skin', 后发: 'hair', 前发: 'hair',
  声痕: 'fx', 环饰: 'fx', 蓝al: 'fx', 颈饰品: 'metal', MI_Suit01: 'cloth', MI_Hair: 'hair', 上衣: 'cloth'
};
const scales = { face: .08, skin: .08, hair: .10, cloth: .04, metal: .04, eye: .26, fx: .55 };
const thickness = { face: .00042, skin: .00050, hair: .00054, cloth: .00062, metal: .00068 };
const satScale = { face: .88, skin: .89, hair: 1.02, cloth: 1, metal: 1.02, eye: 1.04, fx: 1.06 };

function checkShader(mat, shared, vertexShader) {
  const shader = {
    vertexShader: vertexShader ?? mat.vertexShader,
    fragmentShader: mat.fragmentShader,
    uniforms: { ...mat.uniforms }
  };
  mat.onBeforeCompile(shader, {});
  const source = shader.fragmentShader;
  assert.equal(source.match(/#include <tonemapping_fragment>/g)?.length, 1);
  assert.match(source, /float celShadow/);
  assert.match(source, /lit \*= mix\(1\.0, form, uFormStrength/);
  assert.match(source, /sssBand \* uSssStrength/);
  assert.match(source, /satin \* uSatinStrength/);
  assert.match(source, /microSpec \* uMicroSpecStrength/);
  assert.match(source, /uSaturation \* uPartSat \* uCatSatScale/);
  assert.match(source, /\(lit - 0\.18\) \* uContrast \+ 0\.18/);
  assert.match(source, /gl_FragColor\.rgb = graded;\s*}\s*#include <tonemapping_fragment>/);
  assert.equal(shader.uniforms.uKeyDir, shared.uKeyDir);
  let depth = 0;
  for (const brace of source.match(/[{}]/g)) {
    depth += brace === '{' ? 1 : -1;
    assert.ok(depth >= 0);
  }
  assert.equal(depth, 0);
  const declarations = [...source.matchAll(/uniform (float|vec3) (u[A-Z]\w*);/g)];
  const names = new Set(declarations.map(m => m[2]));
  assert.equal(names.size, declarations.length);
  for (const ref of source.match(/\bu[A-Z]\w*/g)) {
    assert.ok(names.has(ref), ref);
    assert.ok(shader.uniforms[ref]?.value != null, ref);
  }
  return { uniforms: shader.uniforms, fragmentShader: source, vertexShader: shader.vertexShader };
}

for (const [outfit, required] of Object.entries({
  combat: ['face', 'MI_Eye', '上半身肌肤', '后发', '前发', '声痕', '环饰', '蓝al', '颈饰品',
    'kou', 'she', 'mei', 'jie', 'qun裙内', '小飘带', '后缎带'],
  uniform: ['face', 'MI_Eye', 'MI_Suit01', 'kou', 'she', 'mei', 'jie', '前发', '后发'],
  childhood: ['face', 'MI_Hair', '上衣', 'kou ', 'shetou', '睫毛', '下带子']
})) {
  const folder = path.join(root, outfit);
  const file = fs.existsSync(folder) && fs.readdirSync(folder).find(name => /\.pmx$/i.test(name));
  test(outfit + ' PMX emission, ink, and MMD shader injection', { skip: !file }, t => {
    const bytes = fs.readFileSync(path.join(folder, file));
    const loader = new MMDLoader();
    const pmx = loader._getParser().parsePmx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), true);
    // Keep Three's actual material builder. Stub only browser texture decoding.
    loader.meshBuilder.materialBuilder._loadTexture = name =>
      Object.assign(new THREE.Texture(), { name, readyCallbacks: [] });
    const mesh = loader.meshBuilder.build(pmx, '');
    const shared = createSharedMaterialUniforms();
    const before = mesh.material.map(m => m.emissive.clone());
    enhancePmxMaterials(mesh, shared);
    const first = mesh.material.map(m => m.emissive.clone());
    enhancePmxMaterials(mesh, shared);
    assert.ok(mesh.geometry.attributes.aSkinGeo, outfit + ' baked aSkinGeo');
    assert.equal(mesh.castShadow, true);
    assert.equal(mesh.receiveShadow, true);
    for (const name of required) assert.ok(mesh.material.some(m => m.name === name), name);
    let outlined = 0;
    let navelSlots = 0;
    mesh.material.forEach((mat, i) => {
      const { __animeCat: cat, outlineParameters: ink, __castShadow: castShadow } = mat.userData;
      if (expected[mat.name]) assert.equal(cat, expected[mat.name], mat.name);
      assert.ok(first[i].equals(before[i].multiplyScalar(scales[cat])), mat.name);
      assert.ok(mat.emissive.equals(first[i]), mat.name);
      const { uniforms: u, fragmentShader: fsSrc, vertexShader: vsSrc } = checkShader(mat, shared);
      assert.match(vsSrc, /attribute vec2 aSkinGeo;/, mat.name);
      assert.match(fsSrc, /#define ANIME_HAS_SKIN_GEO/, mat.name);
      assert.match(fsSrc, /outgoingLight \+= matcapColor\.rgb \* uMatcapWeight;/, mat.name);
      assert.match(fsSrc, /if \( uSkinShading > 0\.0 \)/, mat.name);
      const overlay = mat.opacity < .95 || mat.name.includes('+') || /^(bai|emo|cheek)/i.test(mat.name);
      const detail = ['kou', 'she', 'shetou', 'mei', 'jie', '睫毛'].includes(mat.name.trim());
      const skin = !overlay && cat === 'skin';
      const face = mat.name === 'face';
      if (skin) {
        assert.match(fsSrc, /#define ANIME_SKIN_CAST_SHADOW/, mat.name);
      } else {
        assert.ok(!fsSrc.includes('#define ANIME_SKIN_CAST_SHADOW'), mat.name);
      }
      if (face) {
        assert.equal(
          fsSrc.split('directLight.visible && receiveShadow && uFaceRatio < 0.5 ) ? getShadow( directionalShadowMap[ i ]').length - 1,
          1,
          mat.name
        );
        assert.match(fsSrc, /if \(receiveShadow && uFaceRatio < 0\.5\)/, mat.name);
        assert.match(fsSrc, /faceShadeNormal\(\s*geometryNormal\s*\)/, mat.name);
        assert.match(fsSrc, /faceShadeNormal\(nView\)/, mat.name);
        assert.match(fsSrc, /max\(0\.0, -skinCurv\) \* mix\(0\.26, 0\.0, uFaceRatio\)/, mat.name);
      } else if (cat === 'face' || cat === 'eye') {
        assert.equal(fsSrc.split('false ) ? getShadow( directionalShadowMap[ i ]').length - 1, 1, mat.name);
      } else if (outfit === 'combat' && skin && mat.name === '上半身肌肤') {
        assert.match(vsSrc, /vArmMask =/, mat.name);
        assert.match(fsSrc, /#define ANIME_COMBAT_ARMPIT/, mat.name);
        assert.match(fsSrc, /vArmMask \* 0\.55/, mat.name);
      } else {
        assert.ok(!fsSrc.includes('#define ANIME_COMBAT_ARMPIT'), mat.name);
        assert.ok(fsSrc.includes('#include <lights_fragment_begin>'), mat.name);
      }
      assert.equal(u.uCatSatScale.value, detail || (overlay && cat === 'face') ? 1 : satScale[cat], mat.name);
      assert.deepEqual(
        [u.uFormStrength.value, u.uSssStrength.value, u.uSatinStrength.value, u.uMicroSpecStrength.value],
        skin ? [1, .30, .15, .17] : face ? [.44, .16, .05, .06] : [0, 0, 0, 0],
        mat.name
      );
      assert.equal(u.uSkinShading.value, skin || face ? 1 : 0, mat.name);
      assert.equal(u.uFaceRatio.value, face ? 1 : 0, mat.name);
      assert.equal(u.uMatcapWeight.value, cat === 'skin' || cat === 'face' ? 0 : 1, mat.name);
      if (outfit === 'combat' && mat.name === '上半身') {
        assert.equal(u.uNavelFix.value, 0.65, mat.name);
        assert.match(fsSrc, /bellyMask/, mat.name);
        navelSlots++;
      } else {
        assert.equal(u.uNavelFix.value, 0, mat.name);
      }
      if (overlay || detail) {
        for (const k of ['uShadowStrength', 'uCatRimWeight', 'uCatSpecWeight', 'uCatGlowWeight']) {
          assert.equal(u[k].value, 0, mat.name);
        }
      }
      if (overlay || detail || mat.name.includes('裙内') || cat === 'eye' || cat === 'fx') {
        assert.deepEqual(ink, { visible: false }, mat.name);
        assert.equal(castShadow, false, mat.name);
      } else {
        outlined++;
        assert.equal(castShadow, true, mat.name);
        const isThin = cat === 'hair' || /裙|袖|飘带|缎带|下带子|蝴蝶结|衣领/.test(mat.name.trim());
        assert.equal(mat.shadowSide, isThin ? THREE.DoubleSide : THREE.BackSide, mat.name);
        assert.equal(ink.visible, true);
        const width = mat.name === '前发' ? .00044 :
          ['小飘带', '后缎带', '下带子'].includes(mat.name) ? .00040 : thickness[cat];
        assert.equal(ink.thickness, width, mat.name);
        assert.ok(ink.thickness > 0 && ink.thickness <= .00075);
        assert.ok(ink.alpha > 0 && ink.alpha <= 1);
        assert.equal(ink.color.length, 3);
        assert.ok(new Set(ink.color).size > 1 && ink.color.every(c => c > 0 && c <= 1));
      }
    });
    assert.equal(navelSlots, outfit === 'combat' ? 1 : 0);
    // Verify selective shadow hook skips non-casters and restores group.count cleanly.
    const skipGroup = mesh.geometry.groups.find(g => mesh.material[g.materialIndex].userData.__castShadow === false);
    if (skipGroup) {
      const origCount = skipGroup.count;
      mesh.onBeforeShadow(null, mesh, null, null, mesh.geometry, null, skipGroup);
      assert.equal(skipGroup.count, 0);
      mesh.onAfterShadow(null, mesh, null, null, mesh.geometry, null, skipGroup);
      assert.equal(skipGroup.count, origCount);
    }
    t.diagnostic(outfit + ' materials ' + mesh.material.length + ', outlined ' + outlined);
  });
}

test('facial details and skirt lining stay unoutlined across naming variants', () => {
  const shared = createSharedMaterialUniforms();
  for (const name of ['kou', 'kou ', 'she', 'shetou', 'mei', 'jie', '睫毛', '眉', '口', 'qun裙内']) {
    const mat = new THREE.ShaderMaterial({ fragmentShader: 'varying vec3 vViewPosition;\n#include <tonemapping_fragment>' });
    mat.name = name;
    enhancePmxMaterials({ material: mat }, shared);
    assert.deepEqual(mat.userData.outlineParameters, { visible: false }, name);
    const { uniforms: u } = checkShader(mat, shared);
    assert.deepEqual([u.uCatSatScale.value, u.uFormStrength.value, u.uSssStrength.value, u.uSatinStrength.value],
      [1, 0, 0, 0], name);
  }
});

test('global and part slider limits and invalid key directions', () => {
  const u = createSharedMaterialUniforms();
  for (const x of [-Infinity, Infinity, NaN, -10, 10]) {
    const p = { brightness: x, saturation: x, rim: x, specular: x, glow: x };
    const parts = Object.fromEntries(MATERIAL_PART_IDS.map(id => [id, p]));
    updateSharedMaterialUniforms(u, { ...p, warmth: x, contrast: x, skinSoft: x, parts }, new THREE.Vector3(x, 0, 0));
    assert.ok(Math.abs(u.uKeyDir.value.length() - 1) < 1e-6);
    for (const color of [u.uRimColor, u.uSpecColor]) assert.ok(color.value.toArray().every(Number.isFinite));
    const check = (group, ranges) => {
      for (const [key, [lo, hi]] of Object.entries(ranges)) {
        const value = group[key].value;
        assert.ok(value >= lo && value <= hi, key);
        if (!Number.isNaN(x)) assert.equal(value, x < 0 ? lo : hi);
      }
    };
    check(u, { uRimStrength: [0, 2.2], uSkinSoft: [0, 1], uContrast: [.75, 1.35],
      uSaturation: [.6, 1.4], uSpecular: [0, 2], uGlow: [.45, .95] });
    for (const part of Object.values(u.parts)) check(part, {
      uPartBright: [.6, 1.5], uPartSat: [.5, 1.6], uPartRim: [0, 2], uPartSpec: [0, 2], uPartGlow: [0, 2]
    });
  }
});

// Three r170 NeutralToneMapping, including shadow offset and peak desaturation.
function neutral(rgb, exposure) {
  const x = Math.min(...rgb) * exposure;
  const offset = x < .08 ? x - 6.25 * x * x : .04;
  const color = rgb.map(c => c * exposure - offset);
  const peak = Math.max(...color);
  if (peak < .76) return color;
  const newPeak = 1 - .24 ** 2 / (peak + .24 - .76);
  const g = 1 - 1 / (1 + .15 * (peak - newPeak));
  return color.map(c => THREE.MathUtils.lerp(c * newPeak / peak, newPeak, g));
}

const luma = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;

test('lit PMX swatches retain contrast and slider headroom through Neutral', t => {
  const { PmxPetViewer } = require('../src/pet/PmxPetViewer.ts');
  const defaults = require('../electron/config.cjs').normalizeConfig({}).lighting;
  const viewer = {
    renderer: {}, scheduler: { engage() {} }, materialUniforms: createSharedMaterialUniforms(),
    hemiLight: new THREE.HemisphereLight(), keyLight: new THREE.DirectionalLight(),
    rimLight: new THREE.DirectionalLight()
  };
  // Linear diffuse samples at unit brightness.
  const samples = {
    white: ['MI_Suit01', [.94, .96, 1]],
    skin: ['上半身肌肤', [1, .81, .72]],
    pink: ['MI_Hair', [.83, .28, .39]],
    collar: ['MI_Suit01', [.042, .048, .076]]
  };
  const baseline = {};
  for (const [label, [name, rgb]] of Object.entries(samples)) {
    // Expose vViewPosition before onBeforeCompile, as in MMDLoader.
    const fragmentShader = THREE.ShaderLib.phong.fragmentShader.replace(
      '#include <lights_phong_pars_fragment>', THREE.ShaderChunk.lights_phong_pars_fragment
    );
    const mat = new THREE.ShaderMaterial({ fragmentShader });
    mat.name = name;
    enhancePmxMaterials({ material: mat }, viewer.materialUniforms);
    assert.equal(mat.userData.__animeCat, expected[name]);
    const { uniforms: u } = checkShader(mat, viewer.materialUniforms);
    const values = [.6, 1, 1.4, 1.8].map(brightness => {
      PmxPetViewer.prototype.setLighting.call(viewer, { ...defaults, brightness });
      const scale = viewer.keyLight.intensity / 1.56;
      const exposure = viewer.renderer.toneMappingExposure;
      assert.ok(Math.abs(scale - brightness ** .55) < 1e-12);
      assert.ok(Math.abs(viewer.hemiLight.intensity - .88 * scale) < 1e-12);
      assert.ok(Math.abs(viewer.rimLight.intensity - .68 * scale * defaults.rim) < 1e-12);
      assert.ok(Math.abs(scale * exposure - 1.08 * brightness ** 1.3) < 1e-12);
      // Flat PMX diffuse input isolates the added skin volume. All probes avoid rim and narrow specular bands.
      const swatch = (ndl, ndv, legacy = false, scatter = u.uSssStrength.value) => {
        const { smoothstep, lerp } = THREE.MathUtils;
        const soft = u.uSkinSoft.value;
        const shadow = 1 - smoothstep(ndl, -.02 - u.uShadowSoftness.value, -.02 + u.uShadowSoftness.value);
        const depth = shadow * u.uShadowStrength.value * (1 - soft * u.uCatSkinWeight.value * .32);
        const form = lerp(.84, 1.08, smoothstep(.5 * ndl + .5, .14, .88)) * lerp(.91, 1.03, smoothstep(ndv, .08, .72));
        const sss = Math.exp(-(((ndl - .03) / .27) ** 2)) * scatter * (.78 + .42 * soft);
        // Lit probe has ndv=1. Both turned probes have a zero satin gate.
        const satin = ((1 + ndl) / 2) ** 5.5 * smoothstep(ndl, .04, .66) * u.uSatinStrength.value;
        const glow = u.uGlow.value * u.uPartGlow.value * u.uCatGlowWeight.value;
        const tint = u.uHighlightTint.value.toArray();
        const graded = rgb.map((c, i) => {
          let lit = c * scale * lerp(1, u.uShadowTint.value.toArray()[i], depth);
          lit *= 1 + tint[i] * .18 * shadow * soft * u.uCatSkinWeight.value;
          if (!legacy) {
            lit *= lerp(1, form, u.uFormStrength.value * (1 - soft * .22));
            lit *= 1 + [1, .50, .40][i] * sss;
            lit += [1, .94, .89][i] * satin;
          }
          lit *= (1 + glow * tint[i]) * u.uPartBright.value;
          return Math.max(0, (lit - .18) * u.uContrast.value + .18);
        });
        const sat = u.uSaturation.value * u.uPartSat.value * (legacy ? 1 : u.uCatSatScale.value);
        return neutral(graded.map(c => Math.max(0, lerp(luma(graded), c, sat))), exposure);
      };
      const linear = swatch(.75, 1);
      if (brightness === 1 && label === 'skin') {
        const old = swatch(.75, 1, true);
        const edge = swatch(-.15, .25);
        const band = swatch(.03, .5);
        const chroma = c => Math.max(...c) - Math.min(...c);
        const warmth = c => c[0] / c[2];
        t.diagnostic(`linear chroma ${chroma(old)} -> ${chroma(linear)}, front/edge ${luma(linear)}/${luma(edge)}, R/B ${warmth(linear)} -> ${warmth(band)}`);
        assert.ok(chroma(linear) < chroma(old) * .94);
        assert.ok(luma(linear) > luma(edge) + .055);
        assert.ok(warmth(band) > warmth(swatch(.03, .5, false, 0)) * 1.06);
        assert.ok(warmth(band) > warmth(linear) * 1.10);
      }
      if (brightness === 1) baseline[label] = luma(linear);
      return luma(new THREE.Color(...linear).convertLinearToSRGB().toArray());
    });
    t.diagnostic(label + ' sRGB ' + values.map(v => v.toFixed(4)).join(' / '));
    for (let i = 1; i < values.length; i++) assert.ok(values[i] - values[i - 1] > .005, label);
    if (label === 'white') assert.ok(values[1] >= .88);
    if (label === 'skin') assert.ok(values[1] >= .84);
    if (label === 'collar') assert.ok(values[1] < .18);
  }
  assert.ok((baseline.white + .05) / (baseline.collar + .05) > 10);
});

test('skin geometry baker captures cleavage AO, keeps cheeks clean, and heals uniform knee normal spikes', {
  skip: !fs.existsSync(path.join(root, 'combat')) || !fs.existsSync(path.join(root, 'uniform'))
}, t => {
  const loadBuilt = (outfit) => {
    const folder = path.join(root, outfit);
    const file = fs.readdirSync(folder).find(name => /\.pmx$/i.test(name));
    const bytes = fs.readFileSync(path.join(folder, file));
    const loader = new MMDLoader();
    const pmx = loader._getParser().parsePmx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), true);
    loader.meshBuilder.materialBuilder._loadTexture = name =>
      Object.assign(new THREE.Texture(), { name, readyCallbacks: [] });
    const mesh = loader.meshBuilder.build(pmx, '');
    enhancePmxMaterials(mesh, createSharedMaterialUniforms());
    return mesh;
  };

  // 1. Combat: anatomical AO separates cleavage valley from clean face cheeks
  const combat = loadBuilt('combat');
  const cPos = combat.geometry.attributes.position;
  const cGeo = combat.geometry.attributes.aSkinGeo;
  const cIdx = combat.geometry.index;
  const regionAvgAO = (matName, pred) => {
    const g = combat.geometry.groups.find(gr => combat.material[gr.materialIndex].name === matName);
    const seen = new Set();
    let sum = 0, n = 0;
    for (let i = g.start; i < g.start + g.count; i++) {
      const vi = cIdx.getX(i);
      if (seen.has(vi)) continue;
      seen.add(vi);
      if (pred(cPos.getX(vi), cPos.getY(vi), cPos.getZ(vi))) {
        sum += cGeo.getX(vi);
        n++;
      }
    }
    assert.ok(n > 20, matName);
    return sum / n;
  };
  const cleavageAO = regionAvgAO('上半身肌肤', (x, y, z) => Math.abs(x) < 0.35 && y > 13.8 && y < 15.2 && z > 0.4);
  const cheekAO = regionAvgAO('face', (x, y, z) => Math.abs(x) < 0.8 && y > 17.4 && y < 18.4 && z > 0.2);
  // Armpit crease AO on combat 上半身肌肤 should be gently lifted without washing out depth
  const armSkinG = combat.geometry.groups.find(gr => combat.material[gr.materialIndex].name === '上半身肌肤');
  const armSeen = new Set();
  const armpitAOs = [];
  for (let i = armSkinG.start; i < armSkinG.start + armSkinG.count; i++) {
    const vi = cIdx.getX(i);
    if (armSeen.has(vi)) continue;
    armSeen.add(vi);
    const x = Math.abs(cPos.getX(vi)), y = cPos.getY(vi), z = cPos.getZ(vi);
    if (x >= 1.0 && x <= 2.2 && y >= 14.2 && y <= 16.2 && z > -0.9) armpitAOs.push(cGeo.getX(vi));
  }
  armpitAOs.sort((a, b) => a - b);
  const armpitP05 = armpitAOs[Math.floor(armpitAOs.length * 0.05)];
  const armpitP10 = armpitAOs[Math.floor(armpitAOs.length * 0.10)];
  const armpitMean = armpitAOs.reduce((s, v) => s + v, 0) / armpitAOs.length;
  const armpitDarkRatio = armpitAOs.filter(v => v < 0.72).length / armpitAOs.length;
  t.diagnostic(`combat cleavageAO=${cleavageAO.toFixed(3)}, cheekAO=${cheekAO.toFixed(3)}, armpit p05=${armpitP05.toFixed(3)} p10=${armpitP10.toFixed(3)} mean=${armpitMean.toFixed(3)} dark=${(armpitDarkRatio * 100).toFixed(1)}%`);
  assert.ok(cleavageAO < 0.68, 'cleavage valley should receive contact/cavity AO');
  assert.ok(cheekAO > 0.96, 'face cheeks must remain bright and clean');
  assert.ok(armpitP05 > 0.49 && armpitP05 < 0.62, 'combat armpit p05 AO should be gently lightened');
  assert.ok(armpitP10 > 0.58 && armpitP10 < 0.72, 'combat armpit p10 AO should be gently lightened');
  assert.ok(armpitMean > 0.815 && armpitMean < 0.865, 'combat armpit mean AO should stay softly shaded');
  assert.ok(armpitDarkRatio < 0.19, 'combat armpit heavy-dark vertex share should stay below 19%');

  // 2. Uniform: body-skin normal denoiser eliminates sharp knee normal pinches
  const uniform = loadBuilt('uniform');
  const uPos = uniform.geometry.attributes.position;
  const uNorm = uniform.geometry.attributes.normal;
  const uIdx = uniform.geometry.index;
  const legG = uniform.geometry.groups.find(gr => uniform.material[gr.materialIndex].name === '腿（肌肤）');
  const adj = new Map();
  for (let i = legG.start; i + 2 < legG.start + legG.count; i += 3) {
    const vs = [uIdx.getX(i), uIdx.getX(i + 1), uIdx.getX(i + 2)];
    for (let a = 0; a < 3; a++) {
      let s = adj.get(vs[a]);
      if (!s) { s = new Set(); adj.set(vs[a], s); }
      s.add(vs[(a + 1) % 3]);
      s.add(vs[(a + 2) % 3]);
    }
  }
  let minKneeDot = 1;
  for (const [vi, nbs] of adj) {
    const y = uPos.getY(vi), z = uPos.getZ(vi);
    if (y < 4.8 || y > 7.5 || z < -0.3) continue;
    let ax = 0, ay = 0, az = 0;
    for (const nb of nbs) { ax += uNorm.getX(nb); ay += uNorm.getY(nb); az += uNorm.getZ(nb); }
    const l = Math.hypot(ax, ay, az) || 1;
    const dot = (uNorm.getX(vi) * ax + uNorm.getY(vi) * ay + uNorm.getZ(vi) * az) / l;
    if (dot < minKneeDot) minKneeDot = dot;
  }
  t.diagnostic(`uniform healed front-knee min neighbor dot=${minKneeDot.toFixed(3)}`);
  assert.ok(minKneeDot > 0.91, 'healed knee normals should have no sharp spikes');
});

test('combat navel UV shader correction cuts pink bleed by >55% while sparing cool-white suit fabric', () => {
  const { smoothstep } = THREE.MathUtils;
  const applyNavelFix = (srgb255, u, v, strength = 0.65) => {
    const c = new THREE.Color(srgb255[0] / 255, srgb255[1] / 255, srgb255[2] / 255).convertSRGBToLinear();
    const maskU = 1 - smoothstep(u, 0.048, 0.076);
    const maskV = smoothstep(v, 0.575, 0.615) * (1 - smoothstep(v, 0.745, 0.785));
    const bellyMask = maskU * maskV;
    const brightFabric = smoothstep(Math.min(c.r, c.g, c.b), 0.36, 0.56);
    const pinkExcess = smoothstep(c.r - c.g, -0.008, 0.036);
    const lum = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
    const cool = [lum * 0.958, lum * 0.992, lum * 1.045];
    const w = strength * bellyMask * brightFabric * pinkExcess;
    const out = new THREE.Color(
      THREE.MathUtils.lerp(c.r, cool[0], w),
      THREE.MathUtils.lerp(c.g, cool[1], w),
      THREE.MathUtils.lerp(c.b, cool[2], w)
    ).convertLinearToSRGB();
    return [out.r * 255, out.g * 255, out.b * 255];
  };
  // Measured pink navel pixel on T_R2T1AimisiMd10011Up01_D at u=0.01, v=0.72
  const pinkBefore = [238, 225, 232];
  const pinkAfter = applyNavelFix(pinkBefore, 0.01, 0.72);
  const rgBefore = pinkBefore[0] - pinkBefore[1];
  const rgAfter = pinkAfter[0] - pinkAfter[1];
  assert.ok(rgAfter < rgBefore * 0.40, `expected >60% pink reduction, got ${rgBefore} -> ${rgAfter.toFixed(2)}`);
  // Clean cool-white suit pixel must remain untouched
  const whiteBefore = [217, 224, 232];
  const whiteAfter = applyNavelFix(whiteBefore, 0.02, 0.66);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(whiteAfter[i] - whiteBefore[i]) < 0.05);
  // Outside navel UV box must remain untouched even if pink/gold
  const outside = applyNavelFix([240, 210, 210], 0.20, 0.70);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(outside[i] - [240, 210, 210][i]) < 1e-2);
});

test('face directional shadow gate and smooth normal floor stay valid on Phong shader without mutating global chunks', () => {
  const beforeChunk = THREE.ShaderChunk.lights_fragment_begin;
  const fragmentShader = THREE.ShaderLib.phong.fragmentShader.replace(
    '#include <lights_phong_pars_fragment>',
    THREE.ShaderChunk.lights_phong_pars_fragment
  );
  const mat = new THREE.ShaderMaterial({ fragmentShader });
  mat.name = 'face';
  const shared = createSharedMaterialUniforms();
  enhancePmxMaterials({ material: mat }, shared);
  const { fragmentShader: compiled } = checkShader(mat, shared);
  assert.equal(THREE.ShaderChunk.lights_fragment_begin, beforeChunk);
  assert.equal(
    compiled.split('directLight.visible && receiveShadow && uFaceRatio < 0.5 ) ? getShadow( directionalShadowMap[ i ]').length - 1,
    1
  );
  // Verify C1 smoothness & continuity of faceFloor around -0.04 and 0.44
  const faceFloor = (x, f, k) => 0.5 * (x + f + Math.hypot(x - f, k));
  for (const [f, k] of [[-0.04, 0.08], [0.44, 0.10]]) {
    const lo = faceFloor(f - 1e-3, f, k);
    const mid = faceFloor(f, f, k);
    const hi = faceFloor(f + 1e-3, f, k);
    assert.ok(Number.isFinite(lo) && Number.isFinite(mid) && Number.isFinite(hi));
    assert.ok(lo < mid && mid < hi);
    assert.ok(Math.abs((hi - mid) - (mid - lo)) < 2e-4, 'faceFloor derivative must be smooth across threshold');
  }
});

test('renderStyle switches cleanly between enhanced, cel, and classic with lossless emissive & shadow toggling', () => {
  const { applyRenderStyleToMesh, renderStyleToUniform } = require('../src/pet/MaterialEnhancer.ts');
  const { PmxPetViewer } = require('../src/pet/PmxPetViewer.ts');

  const shared = createSharedMaterialUniforms();
  const faceMat = new THREE.MeshPhongMaterial({ color: 0xffffff, emissive: new THREE.Color(0.5, 0.4, 0.3) });
  faceMat.name = 'face';
  const clothMat = new THREE.MeshPhongMaterial({ color: 0xffffff, emissive: new THREE.Color(0.5, 0.5, 0.5) });
  clothMat.name = 'MI_Suit01';
  const origFaceEmissive = faceMat.emissive.clone();
  const origClothEmissive = clothMat.emissive.clone();
  const mesh = { isMesh: true, castShadow: false, receiveShadow: false, material: [faceMat, clothMat] };

  enhancePmxMaterials(mesh, shared);
  assert.equal(shared.uRenderStyle.value, 2.0);
  assert.equal(faceMat.userData.__matcapWeight.value, 0.0);
  assert.equal(clothMat.userData.__matcapWeight.value, 1.0);
  assert.ok(faceMat.emissive.equals(origFaceEmissive.clone().multiplyScalar(0.08)));

  let renderCalls = 0;
  let outlineCalls = 0;
  const viewer = {
    mesh,
    scene: {},
    camera: {},
    renderer: {
      toneMapping: THREE.NeutralToneMapping,
      toneMappingExposure: 1.08,
      shadowMap: { enabled: true, needsUpdate: false },
      render() { renderCalls++; }
    },
    outline: { render() { outlineCalls++; } },
    scheduler: { engage() {} },
    materialUniforms: shared,
    hemiLight: new THREE.HemisphereLight(),
    keyLight: new THREE.DirectionalLight(),
    rimLight: new THREE.DirectionalLight(),
    renderStyle: 'enhanced'
  };

  // Switch to classic (friend's original v2)
  PmxPetViewer.prototype.setLighting.call(viewer, { brightness: 1.0, warmth: 0, rim: 1.0, renderStyle: 'classic' });
  assert.equal(shared.uRenderStyle.value, renderStyleToUniform('classic'));
  assert.equal(viewer.renderer.toneMapping, THREE.ACESFilmicToneMapping);
  assert.equal(viewer.renderer.shadowMap.enabled, false);
  assert.equal(viewer.keyLight.castShadow, false);
  assert.equal(mesh.castShadow, false);
  assert.ok(Math.abs(viewer.hemiLight.intensity - 1.42) < 1e-12);
  assert.ok(Math.abs(viewer.keyLight.intensity - 0.89) < 1e-12);
  assert.ok(Math.abs(viewer.rimLight.intensity - 0.52) < 1e-12);
  assert.ok(Math.abs(viewer.renderer.toneMappingExposure - 1.06) < 1e-12);
  assert.ok(faceMat.emissive.equals(origFaceEmissive));
  assert.ok(clothMat.emissive.equals(origClothEmissive));
  assert.equal(faceMat.userData.__matcapWeight.value, 1.0);
  PmxPetViewer.prototype.draw.call(viewer);
  assert.equal(renderCalls, 1);
  assert.equal(outlineCalls, 0);

  // Switch to cel (Git v1.1 1c828cb v3)
  PmxPetViewer.prototype.setLighting.call(viewer, { brightness: 1.04, warmth: 0.06, rim: 0.95, renderStyle: 'cel' });
  assert.equal(shared.uRenderStyle.value, 1.0);
  assert.equal(viewer.renderer.toneMapping, THREE.NeutralToneMapping);
  assert.equal(viewer.renderer.shadowMap.enabled, false);
  assert.equal(viewer.keyLight.castShadow, false);
  assert.ok(faceMat.emissive.equals(origFaceEmissive.clone().multiplyScalar(0.08)));
  assert.ok(clothMat.emissive.equals(origClothEmissive.clone().multiplyScalar(0.04)));
  assert.equal(faceMat.userData.__matcapWeight.value, 1.0);
  PmxPetViewer.prototype.draw.call(viewer);
  assert.equal(renderCalls, 1);
  assert.equal(outlineCalls, 1);

  // Switch back to enhanced (2026-12-17 v6)
  PmxPetViewer.prototype.setLighting.call(viewer, { brightness: 1.04, warmth: 0.06, rim: 0.95, renderStyle: 'enhanced' });
  assert.equal(shared.uRenderStyle.value, 2.0);
  assert.equal(viewer.renderer.toneMapping, THREE.NeutralToneMapping);
  assert.equal(viewer.renderer.shadowMap.enabled, true);
  assert.equal(viewer.keyLight.castShadow, true);
  assert.equal(mesh.castShadow, true);
  assert.equal(faceMat.userData.__matcapWeight.value, 0.0);
  assert.ok(faceMat.emissive.equals(origFaceEmissive.clone().multiplyScalar(0.08)));

  // Direct helper round-trip stays lossless
  applyRenderStyleToMesh(mesh, 'classic');
  assert.ok(faceMat.emissive.equals(origFaceEmissive));
  applyRenderStyleToMesh(mesh, 'enhanced');
  assert.ok(faceMat.emissive.equals(origFaceEmissive.clone().multiplyScalar(0.08)));
});

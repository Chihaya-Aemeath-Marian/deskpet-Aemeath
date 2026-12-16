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
const satScale = { face: .85, skin: .86, hair: 1.02, cloth: 1, metal: 1.02, eye: 1.04, fx: 1.06 };

function checkShader(mat, shared) {
  const shader = { fragmentShader: mat.fragmentShader, uniforms: { ...mat.uniforms } };
  mat.onBeforeCompile(shader, {});
  const source = shader.fragmentShader;
  assert.equal(source.match(/#include <tonemapping_fragment>/g)?.length, 1);
  assert.match(source, /float celShadow/);
  assert.match(source, /lit \*= mix\(1\.0, form, uFormStrength/);
  assert.match(source, /sssBand \* uSssStrength/);
  assert.match(source, /satin \* uSatinStrength/);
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
  return shader.uniforms;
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
    for (const name of required) assert.ok(mesh.material.some(m => m.name === name), name);
    let outlined = 0;
    mesh.material.forEach((mat, i) => {
      const { __animeCat: cat, outlineParameters: ink } = mat.userData;
      if (expected[mat.name]) assert.equal(cat, expected[mat.name], mat.name);
      assert.ok(first[i].equals(before[i].multiplyScalar(scales[cat])), mat.name);
      assert.ok(mat.emissive.equals(first[i]), mat.name);
      const u = checkShader(mat, shared);
      const overlay = mat.opacity < .95 || mat.name.includes('+') || /^(bai|emo|cheek)/i.test(mat.name);
      const detail = ['kou', 'she', 'shetou', 'mei', 'jie', '睫毛'].includes(mat.name.trim());
      const skin = !overlay && cat === 'skin';
      const face = mat.name === 'face';
      assert.equal(u.uCatSatScale.value, detail || (overlay && cat === 'face') ? 1 : satScale[cat], mat.name);
      assert.deepEqual([u.uFormStrength.value, u.uSssStrength.value, u.uSatinStrength.value],
        skin ? [1, .22, .14] : face ? [.36, .11, .03] : [0, 0, 0], mat.name);
      if (overlay || detail) {
        for (const k of ['uShadowStrength', 'uCatRimWeight', 'uCatSpecWeight', 'uCatGlowWeight']) {
          assert.equal(u[k].value, 0, mat.name);
        }
      }
      if (overlay || detail || mat.name.includes('裙内') || cat === 'eye' || cat === 'fx') {
        assert.deepEqual(ink, { visible: false }, mat.name);
      } else {
        outlined++;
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
    const u = checkShader(mat, shared);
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
    const u = checkShader(mat, viewer.materialUniforms);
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
        const depth = shadow * u.uShadowStrength.value * (1 - soft * u.uCatSkinWeight.value * .35);
        const form = lerp(.84, 1.07, smoothstep(.5 * ndl + .5, .16, .90)) * lerp(.92, 1.02, smoothstep(ndv, .08, .72));
        const sss = Math.exp(-(((ndl - .04) / .30) ** 2)) * scatter * (.75 + .45 * soft);
        // Lit probe has ndv=1. Both turned probes have a zero satin gate.
        const satin = ((1 + ndl) / 2) ** 6 * smoothstep(ndl, .05, .65) * u.uSatinStrength.value;
        const glow = u.uGlow.value * u.uPartGlow.value * u.uCatGlowWeight.value;
        const tint = u.uHighlightTint.value.toArray();
        const graded = rgb.map((c, i) => {
          let lit = c * scale * lerp(1, u.uShadowTint.value.toArray()[i], depth);
          lit *= 1 + tint[i] * .20 * shadow * soft * u.uCatSkinWeight.value;
          if (!legacy) {
            lit *= lerp(1, form, u.uFormStrength.value * (1 - soft * .25));
            lit *= 1 + [1, .54, .46][i] * sss;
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
        const band = swatch(.04, .5);
        const chroma = c => Math.max(...c) - Math.min(...c);
        const warmth = c => c[0] / c[2];
        t.diagnostic(`linear chroma ${chroma(old)} -> ${chroma(linear)}, front/edge ${luma(linear)}/${luma(edge)}, R/B ${warmth(linear)} -> ${warmth(band)}`);
        assert.ok(chroma(linear) < chroma(old) * .9);
        assert.ok(luma(linear) > luma(edge) + .06);
        assert.ok(warmth(band) > warmth(swatch(.04, .5, false, 0)) * 1.05);
        assert.ok(warmth(band) > warmth(linear) * 1.08);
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

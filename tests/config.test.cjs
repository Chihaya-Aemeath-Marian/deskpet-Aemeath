const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createStore, normalizeConfig} = require('../electron/config.cjs');

function fixture(t, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aemeath-config-'));
  const file = path.join(dir, 'sample.json');
  fs.writeFileSync(file, text);
  t.after(() => {
    for (const name of [file, file + '.bak']) {
      if (fs.existsSync(name)) fs.unlinkSync(name);
    }
    fs.rmdirSync(dir);
  });
  return {file, ...createStore(file)};
}

test('game mode is opt-in and persists independently of character visibility', t=>{
  const {loadConfig,saveConfig}=fixture(t,'{"petHidden":true}');
  assert.equal(loadConfig().gameMode,false);
  assert.equal(normalizeConfig({gameMode:'false'}).gameMode,false);
  saveConfig({gameMode:true});
  assert.equal(loadConfig().gameMode,true);
  assert.equal(saveConfig({gameMode:false}).petHidden,true);
});

test('model index scans one level, prefers root files and keeps existing paths', t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'aemeath-models-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  function make(name){
    const file=path.join(root,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,'');
    return file;
  }
  make('models/uniform/a/nested.pmx');
  make('models/uniform/z.pmx');
  const uniform=make('models/uniform/b.PMX');
  const battle=make('models/combat/pack/model.pmx');
  make('models/childhood/pack/deeper/skip.pmx');
  make('models/childhood/child.rar');
  const file=path.join(root,'config.json');
  const {loadConfig,saveConfig}=createStore(file);
  const cfg=loadConfig();
  assert.deepEqual(cfg.outfits.map(o=>o.pmxPath),[uniform,battle,'']);
  assert.equal(cfg.pmxPath,uniform);
  assert.equal(fs.existsSync(file),false);
  const child=make('models/childhood/model.pmx');
  const manual=make('manual.pmx');
  cfg.outfits[0].pmxPath=manual;
  cfg.outfits[1].pmxPath='missing.pmx';
  const raw=JSON.stringify({outfits:cfg.outfits,activeOutfitId:'battle',pmxPath:'missing.pmx'});
  fs.writeFileSync(file,raw);
  assert.deepEqual(loadConfig().outfits.map(o=>o.pmxPath),[manual,battle,child]);
  assert.equal(loadConfig().pmxPath,battle);
  assert.equal(fs.readFileSync(file,'utf8'),raw);
  fs.writeFileSync(file,JSON.stringify({...JSON.parse(raw),pmxPath:manual}));
  assert.equal(loadConfig().pmxPath,manual);
  assert.equal(saveConfig({gameMode:true}).pmxPath,manual);
  assert.equal(saveConfig({activeOutfitId:'battle'}).pmxPath,manual);
  const renamed=loadConfig().outfits.map(o=>({...o,name:o.id}));
  assert.equal(saveConfig({outfits:renamed}).pmxPath,manual);
  assert.equal(saveConfig({activeOutfitId:'child'}).pmxPath,child);
  assert.equal(loadConfig().pmxPath,child);
});

test('legacy paths survive appearance changes and switching by ID', t => {
  const outfits = ['uniform','battle','child'].map(id => ({id,name:id,pmxPath:'D:/测试/' + id + '.pmx'}));
  const original = JSON.stringify({outfits,pmxPath:outfits[0].pmxPath,activeLang:'en'});
  const {file,saveConfig,loadConfig} = fixture(t,original);
  const old = loadConfig();
  assert.deepEqual([old.theme,old.uiLang,old.activeLang,old.zhScript], ['snow','ja','en','zh-Hans']);
  saveConfig({theme:'cosmos',uiLang:'ko',lighting:{rim:0}});
  assert.equal(loadConfig().activeLang, 'en');
  assert.equal(loadConfig().lighting.brightness,1.04);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).outfits,outfits);
  saveConfig({activeOutfitId:'battle'});
  assert.equal(loadConfig().pmxPath, outfits[1].pmxPath);
  assert.deepEqual(loadConfig().outfits,outfits);
  assert.equal(fs.readFileSync(file + '.bak','utf8'), original);
});

test('traditional / simplified defaults and custom prompts', t => {
  const {saveConfig,loadConfig} = fixture(t,'{}');
  const initial = loadConfig().langProfiles.zh.systemPrompt;
  assert.notEqual(saveConfig({zhScript:'zh-Hant'}).langProfiles.zh.systemPrompt,initial);
  assert.equal(saveConfig({zhScript:'zh-Hans'}).langProfiles.zh.systemPrompt,initial);
  saveConfig({langProfiles:{zh:{systemPrompt:'custom'}}});
  assert.equal(saveConfig({zhScript:'zh-Hant'}).langProfiles.zh.systemPrompt,'custom');
  const ko = saveConfig({activeLang:'ko',langProfiles:{ko:{systemPrompt:'한국어'}}});
  assert.equal(ko.activeLang,'ko');
  assert.equal(ko.langProfiles.ko.promptLang,'ko');
  assert.equal(loadConfig().langProfiles.ko.systemPrompt,'한국어');
  assert.equal(normalizeConfig({}).langProfiles.ko.textLang,'ko');
});

test('invalid configuration is never replaced', t => {
  for (const bad of ['{','null','[]','{"outfits":[null]}','{"outfits":"broken"}']) {
    const {file,saveConfig} = fixture(t,bad);
    assert.throws(() => saveConfig({theme:'snow'}));
    assert.equal(fs.readFileSync(file,'utf8'),bad);
  }
});

test('hidden state defaults to visible and preserves linked outfits', t => {
  const outfits = ['uniform','battle','child'].map(id => ({id,name:id,pmxPath:id+'.pmx'}));
  const {saveConfig,loadConfig} = fixture(t, JSON.stringify({outfits,pmxPath:'uniform.pmx'}));
  assert.equal(loadConfig().petHidden,false);
  saveConfig({petHidden:true});
  assert.equal(loadConfig().petHidden,true);
  assert.deepEqual(loadConfig().outfits,outfits);
  assert.equal(loadConfig().pmxPath,'uniform.pmx');
  assert.equal(saveConfig({petHidden:false}).petHidden,false);
  assert.equal(normalizeConfig({petHidden:'false'}).petHidden,false);
});

const {anchoredBounds} = require('../electron/bounds.cjs');
test('bottom-center resize stays inside negative and offset work areas', () => {
  const area = {x:-1920,y:40,width:1920,height:1040};
  const old = {x:-1220,y:340,width:420,height:620};
  const small = anchoredBounds(old,210,310,area);
  assert.deepEqual(small,{x:-1115,y:650,width:210,height:310});
  assert.deepEqual(anchoredBounds(small,420,620,area),old);
  for (const x of [-1940,-30]) for (const y of [-100,900]) {
    const rect = anchoredBounds({...old,x,y},840,1240,area);
    assert.ok(rect.x >= area.x && rect.x + rect.width <= 0);
    assert.ok(rect.y >= 40 && rect.y + rect.height <= 1080);
    assert.ok(Math.abs(rect.width/rect.height - 420/620) < .002);
  }
});

test('voice settings persist across independent saves in a temporary store', t=>{
  const {loadConfig,saveConfig}=fixture(t,'{}');
  saveConfig({gptSovitsDir:' C:/Voice Engine '});
  saveConfig({activeLang:'ko'});
  saveConfig({speedFactor:1.25});
  const {activeLang,speedFactor,gptSovitsDir}=loadConfig();
  assert.deepEqual([activeLang,speedFactor,gptSovitsDir],['ko',1.25,'C:/Voice Engine']);
});

test('renderStyle defaults to enhanced, sanitizes invalid values, and persists per outfit', t=>{
  const {loadConfig,saveConfig}=fixture(t,'{}');
  assert.equal(loadConfig().lighting.renderStyle, 'enhanced');
  assert.equal(normalizeConfig({lighting:{renderStyle:'bogus'}}).lighting.renderStyle, 'enhanced');
  saveConfig({lighting:{renderStyle:'classic'}});
  assert.equal(loadConfig().lighting.renderStyle, 'classic');
  const outfits = loadConfig().outfits.map(o =>
    o.id === 'battle'
      ? { ...o, lighting: { brightness: 1.0, warmth: 0, rim: 1.0, renderStyle: 'cel' } }
      : o
  );
  saveConfig({outfits});
  const reloaded = loadConfig();
  assert.equal(reloaded.outfits.find(o => o.id === 'battle').lighting.renderStyle, 'cel');
  assert.equal(reloaded.lighting.renderStyle, 'classic');
});

test('appIcon defaults to 01, persists selection, and all 28 icon assets are metadata-free', t=>{
  const { APP_ICONS, DEFAULT_APP_ICON, resolveAppIconPaths } = require('../electron/app-icons.cjs');
  const appRoot = path.resolve(__dirname, '..');
  const {loadConfig,saveConfig} = fixture(t,'{}');

  assert.equal(DEFAULT_APP_ICON, '01');
  assert.equal(APP_ICONS.length, 28);
  assert.equal(APP_ICONS[0].id, '01');
  assert.equal(APP_ICONS[27].id, '28');
  assert.equal(loadConfig().appIcon, '01');
  assert.equal(normalizeConfig({appIcon:'nonexistent'}).appIcon, '01');
  saveConfig({appIcon:'27'});
  assert.equal(loadConfig().appIcon, '27');

  const allowedChunks = new Set(['IHDR', 'IDAT', 'IEND']);
  const forbidden = ['NovelAI', 'Description', 'Comment', 'Software', 'artist:', 'masterpiece', 'stealth_png', 'tEXt', 'iTXt', 'zTXt', 'eXIf'];
  const assertCleanPng = (buf, label) => {
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', label);
    let pos = 8;
    while (pos < buf.length) {
      const len = buf.readUInt32BE(pos);
      const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
      assert.ok(allowedChunks.has(type), `${label}: unexpected chunk ${type}`);
      pos += 12 + len;
    }
    for (const token of forbidden) {
      assert.equal(buf.includes(Buffer.from(token)), false, `${label}: forbidden token ${token}`);
    }
  };
  const assertCleanIco = (buf, label) => {
    assert.equal(buf.readUInt16LE(0), 0, label);
    assert.equal(buf.readUInt16LE(2), 1, label);
    const count = buf.readUInt16LE(4);
    assert.ok(count >= 6, label);
    for (let i = 0; i < count; i++) {
      const base = 6 + i * 16;
      const size = buf.readUInt32LE(base + 8);
      const offset = buf.readUInt32LE(base + 12);
      assertCleanPng(buf.subarray(offset, offset + size), `${label}[${i}]`);
    }
  };

  for (const item of APP_ICONS) {
    const p = resolveAppIconPaths(appRoot, item.id);
    assert.ok(fs.existsSync(p.png), p.png);
    assert.ok(fs.existsSync(p.ico), p.ico);
    assertCleanPng(fs.readFileSync(p.png), item.id + '.png');
    assertCleanIco(fs.readFileSync(p.ico), item.id + '.ico');
  }
  const defPaths = resolveAppIconPaths(appRoot, '01');
  assert.ok(fs.readFileSync(path.join(appRoot, 'assets', 'aemeath-avatar.png')).equals(fs.readFileSync(defPaths.png)));
  assert.ok(fs.readFileSync(path.join(appRoot, 'assets', 'aemeath-avatar.ico')).equals(fs.readFileSync(defPaths.ico)));
  assert.ok(fs.readFileSync(path.join(appRoot, 'assets', 'icon.png')).equals(fs.readFileSync(defPaths.png)));
  assert.ok(fs.readFileSync(path.join(appRoot, 'assets', 'icon.ico')).equals(fs.readFileSync(defPaths.ico)));
});

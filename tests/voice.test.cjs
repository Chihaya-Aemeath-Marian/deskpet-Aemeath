const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod,file) => {
  const {outputText} = ts.transpileModule(fs.readFileSync(file,'utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  });
  mod._compile(outputText,file);
};

const {bindQuickLanguage,bindSpeed,previewVoice} = require('../src/ui/voice.ts');
const {shell} = require('../src/ui/shell.ts');
const {translate} = require('../electron/i18n.cjs');
const languages = ['zh','ja','en','ko'];

test('chat keeps both status indicators and links TTS to settings without a launch button',()=>{
  const talk = shell.slice(shell.indexOf('id="panel-talk"'),shell.indexOf('id="panel-expr"'));
  assert.doesNotMatch(talk,/btn-start-api|btn-start-service|TTS起動/);
  assert.match(talk,/id="llm-dot"[^]*id="llm-status"[^]*id="tts-settings-link"/);
  const link = talk.match(/<button [^>]*id="tts-settings-link"[^]*?<\/button>/)[0];
  assert.match(link,/data-title="openVoiceSettings"[^]*id="tts-dot"[^]*id="tts-status"/);
  assert.equal(translate('zh','openVoiceSettings'),'点击前往语音设置');
  assert.doesNotMatch(fs.readFileSync(require.resolve('../src/main.ts'),'utf8'),/btnStartApi|btn-start-api/);
});

test('appearance owns motion files and voice contains only engine and presets',()=>{
  const [appearance,,voice] = [...shell.matchAll(/<section[^>]*>([^]*?)<\/section>/g)].map(m=>m[1]);
  assert.match(appearance,/btn-reload-model[^]*motionTitle[^]*cfg-vmd-dir[^]*btn-pick-vmd/);
  assert.doesNotMatch(voice,/motionTitle|cfg-vmd-dir|btn-pick-vmd/);
  assert.equal(voice.match(/class="settings-group"/g).length,2);
  assert.match(voice,/engineTitle[^]*btn-start-service[^]*btn-test-tts[^]*cloneTitle[^]*cfg-speed[^]*btn-preview-voice/);
  assert.equal(shell.match(/id="btn-start-service"/g).length,1);
});

test('clicking TTS opens voice settings at the top, normal tabs restore scroll',()=>{
  const vm = require('node:vm');
  const element = id => ({
    id, classList:{toggle(){}}, setAttribute(key,value){this[key]=value;},
    focus(){this.focused=true;}
  });
  const panels=['talk','expr','history','settings'].map(name=>element('panel-'+name));
  const tabs=Array.from({length:4},(_,i)=>element('settings-'+i));
  const pages=tabs.map(tab=>element(tab.id+'-page'));
  const elements={'btn-save-cfg':{parentElement:{}},'tts-settings-link':element('tts-settings-link')};
  for(const panel of panels) elements[panel.id.replace('panel-','tab-')]=element(panel.id);
  const stored=new Map([['settings.page','1'],['settings.scroll.2','360']]);
  const context={
    document:{
      getElementById:id=>elements[id],
      querySelectorAll:selector=>({'.ui-card':panels,'#settings-nav button':tabs,'#panel-settings section':pages}[selector]||[]),
      addEventListener(){}
    },
    localStorage:{getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)},
    requestAnimationFrame:fn=>fn(),window:{setTimeout(){},petAPI:{onFocusChat(){}}}
  };
  function load(name){
    const source=fs.readFileSync(require.resolve('../src/ui/'+name+'.ts'),'utf8');
    const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
    const exports={};
    vm.runInNewContext(outputText,{...context,exports});
    return exports;
  }
  const settings=load('settings').settingsTabs();
  load('panels').initPanels(()=>{},()=>{},settings.openVoice);
  assert.equal(settings.currentPage(),1);
  tabs[2].onclick();
  assert.equal(pages[2].scrollTop,360);
  tabs[0].onclick();
  elements['tts-settings-link'].onclick();
  assert.equal(panels[0].inert,true);
  assert.equal(panels[3].inert,false);
  assert.equal(elements['tab-settings']['aria-expanded'],'true');
  assert.equal(settings.currentPage(),2);
  assert.equal(stored.get('settings.page'),'2');
  assert.equal(tabs[2].focused,true);
  assert.equal(pages[2].hidden,false);
  assert.equal(pages[2].scrollTop,0);
  assert.equal(elements['btn-save-cfg'].parentElement.hidden,false);
});

test('language picker selects any output language in one change',async()=>{
  const markup = shell.match(/<select id="lang-quick-select"[^>]*>([^]*?)<\/select>/)[1];
  assert.deepEqual([...markup.matchAll(/value="(\w+)"/g)].map(m=>m[1]),languages);
  assert.doesNotMatch(shell,/btn-lang-quick/);
  const select = {};
  const changes = [];
  bindQuickLanguage(select,async lang=>changes.push(lang));
  for (const lang of ['ko','zh','en','ja']) {
    select.value=lang;
    await select.onchange();
    assert.equal(changes.at(-1),lang);
    assert.equal(select.disabled,false);
  }
  assert.equal(changes.length,4);
});

test('voice controls use matching translations across all four locales',()=>{
  const ja = require('../src/i18n/ja.ts').default;
  for (const lang of languages) {
    const dict = require('../src/i18n/'+lang+'.ts').default;
    assert.deepEqual(Object.keys(dict).sort(),Object.keys(ja).sort());
    for (const [,key] of shell.matchAll(/data-(?:text|hint|title)="([^"]+)"/g)) assert.ok(dict[key],key);
    for (const key of [...shell.matchAll(/data-(?:text|title)="([a-zA-Z]+)"/g)].map(m=>m[1]).concat(['previewLine','needReference','ttsOffline','previewFailed'])) {
      assert.equal(dict[key],translate(lang,key));
    }
  }
});

test('speed updates immediately and saves only the last slider value',async()=>{
  const input={}, output={}, saved=[];
  assert.match(shell,/id="cfg-speed" type="range" min="0.6" max="1.6" step="0.05"/);
  bindSpeed(input,output,{speedFactor:1},async value=>{saved.push(value);return true;});
  assert.equal(output.value,'1.00x');
  for (const value of ['0.6','1.15','1.6']) {
    input.value=value;
    input.oninput();
  }
  assert.equal(output.value,'1.60x');
  assert.deepEqual(saved,[]);
  await new Promise(resolve=>setTimeout(resolve,350));
  assert.deepEqual(saved,[1.6]);
});

const draft = {ttsUrl:'http://localhost:9881',refAudioPath:'sample.wav',promptText:'draft',speedFactor:1.25};
test('preview uses unsaved form values and the sample in the edited language',async()=>{
  for(const lang of languages) {
    const result=await previewVoice(lang,draft,async url=>url===draft.ttsUrl,async payload=>{
      assert.deepEqual(payload,{...draft,textLang:lang,promptLang:lang,text:translate(lang,'previewLine')});
      return {ok:true};
    });
    assert.equal(result,undefined);
  }
});
test('preview handles missing audio, offline TTS and playback failure',async()=>{
  assert.equal(await previewVoice('zh',{...draft,refAudioPath:''},assert.fail,assert.fail),'needReference');
  assert.equal(await previewVoice('zh',draft,async()=>false,assert.fail),'ttsOffline');
  assert.equal(await previewVoice('zh',draft,async()=>true,async()=>{throw Error();}),'previewFailed');
});

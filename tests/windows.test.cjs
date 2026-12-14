const {test} = require('node:test');
const assert = require('node:assert/strict');
const {visibility,dockBounds,stageConfig,characterMenu} = require('../electron/windows.cjs');
const {translate} = require('../electron/i18n.cjs');
const {normalizeConfig} = require('../electron/config.cjs');

test('application hiding preserves independent character and control visibility',()=>{
  for(const petHidden of [true,false]) for(const controlVisible of [true,false]) {
    const state = {petHidden,controlVisible};
    assert.deepEqual(visibility({...state,appHidden:true}),{pet:false,control:false});
    assert.deepEqual(visibility({...state,appHidden:false}),{pet:!petHidden,control:controlVisible});
  }
});
test('stage projection excludes keys, profiles and history',()=>{
  const config = {...normalizeConfig({}),history:[{text:'private'}],llmApiKey:'secret'};
  assert.deepEqual(Object.keys(stageConfig(config)).sort(),['autoBehavior','lighting','petHidden','pmxPath','theme','uiLang','viewMode']);
});
test('dock respects negative display origins and optional coordinates',()=>{
  const work = {x:-1920,y:-100,width:1920,height:1080};
  const pet = {x:-500,y:100,width:420,height:620};
  const dock = dockBounds(pet,work);
  assert.equal(dock.x+dock.width+6,pet.x);
  assert.equal(dock.y+dock.height,pet.y+pet.height);
  assert.equal(normalizeConfig({controlX:-900,controlY:0}).controlX,-900);
  assert.equal(normalizeConfig({}).controlX,undefined);
});
test('native menu has four localized actions, a separator, a dynamic toggle and a checkbox',()=>{
  for(const lang of ['zh','en','ko','ja']){
    const tr = key=>translate(lang,key);
    let top=false;
    const menu = visible=>characterMenu({controlVisible:visible,alwaysOnTop:true},tr,{top:value=>{top=value;}});
    const rows=menu(true);
    assert.equal(rows.length,5);
    assert.equal(rows[2].type,'separator');
    assert.deepEqual(rows.filter(row=>row.label).map(row=>row.label),['top','hidePet','hidePanel','resetSize'].map(tr));
    assert.equal(rows[0].checked,true);
    assert.equal(rows[0].type,'checkbox');
    rows[0].click({checked:true});
    assert.equal(top,true);
    assert.equal(menu(false)[3].label,tr('showPanel'));
    assert.notEqual(tr('showPanel'),tr('hidePanel'));
  }
});

function launchWindows(onFrameCheck, initial = {}) {
  let tray;
  const vm = require('node:vm');
  const path = require('node:path');
  const fs = require('node:fs');
  const {EventEmitter} = require('node:events');
  const windows=[], handlers={}, shortcuts={}, timers=new Map();
  const frameChecks=[];
  let cfg=normalizeConfig({llmApiKey:'private',...initial});
  class Window extends EventEmitter {
    constructor({x,y,width,height,parent,frame,transparent,thickFrame,titleBarStyle,hasShadow,resizable,skipTaskbar}) {
      super();
      this.skipTaskbar=skipTaskbar;
      assert.equal(frame,false);
      assert.equal(thickFrame,false);
      assert.equal(titleBarStyle,undefined);
      assert.equal(hasShadow,false);
      assert.equal(resizable,false);
      assert.equal(transparent,true);
      assert.equal(parent,undefined);
      this.webContents={send:(topic,data)=>{ if(topic==='runtime')this.last={...data}; }};
      this.rect={x,y,width,height};
      windows.push(this);
    }
    static fromWebContents(sender){return windows.find(win=>win.webContents===sender);}
    removeMenu(){this.menuRemoved=true;}
    setMenuBarVisibility(value){this.menuVisible=value;}
    hookWindowMessage(id,fn){
      if (id===0x0086) this.ncActivate=fn;
      else {assert.equal(id,0x007d);this.styleChanged=fn;}
    }
    loadURL(url){this.role=new URL(url).searchParams.get('window');}
    setAlwaysOnTop(v){this.top=v;}
    setIgnoreMouseEvents(v,options){this.ignore=v;this.forward=options?.forward;}
    setFocusable(v){this.focusable=v;}
    isFocused(){return !!this.focused;}
    focus(){this.focused=true;}
    blur(){this.focused=false;}
    isDestroyed(){return false;}
    isMinimized(){return false;}
    isVisible(){return !!this.visible;}
    showInactive(){this.visible=true;this.emit('show');}
    hide(){this.visible=false;this.emit('hide');}
    getBounds(){return {...this.rect};}
    setBounds(rect){this.rect={...rect};}
    getPosition(){return [this.rect.x,this.rect.y];}
    setPosition(x,y){Object.assign(this.rect,{x,y});}
  }
  const display={workArea:{x:0,y:0,width:2560,height:1440}};
  const bind=(name,fn)=>{handlers[name]=fn;};
  const electron={
    app:{on(){},setAppUserModelId(){},requestSingleInstanceLock:()=>true,whenReady:()=>({then:fn=>fn()})},
    BrowserWindow:Window, ipcMain:{on:bind,handle:bind},
    globalShortcut:{register:(name,fn)=>{shortcuts[name]=fn;}},
    session:{defaultSession:{setDisplayMediaRequestHandler(){}}},
    nativeImage:{createFromDataURL(){}},protocol:{registerSchemesAsPrivileged(){},handle(){}},
    screen:{on(){},getPrimaryDisplay:()=>display,getDisplayMatching:()=>display,getDisplayNearestPoint:()=>display},
    Menu:{setApplicationMenu(){},buildFromTemplate:items=>({items,popup:({callback})=>callback()})},
    Tray:class extends EventEmitter {constructor(){super();tray=this;} setToolTip(){} setContextMenu(menu){this.menu=menu.items;}}
  };
  const filename=require.resolve('../electron/main.cjs');
  const local=require('node:module').createRequire(filename);
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),{
    __dirname:path.dirname(filename),URL,console,queueMicrotask,process:{env:{},platform:'win32'},setInterval(){},
    setTimeout(fn,delay){timers.set(fn,delay);return fn;},clearTimeout(fn){timers.delete(fn);},
    require(name){
      if(name==='electron') return electron;
      if(name==='./win32-frame.cjs')return {stripWin32Caption:wins=>{
        frameChecks.push(Array.from(wins,w=>w.role));
        onFrameCheck?.(wins);
      }};
      if(name==='fs')return {existsSync:()=>false};
      if(name==='./config.cjs')return {loadConfig:()=>cfg,saveConfig:patch=>(cfg={...cfg,...patch})};
      return local(name);
    }
  });
  const [pet,control]=windows;
  assert.deepEqual(windows.map(w=>w.role),['pet','control']);
  const run=(win,action,...args)=>handlers[action]({sender:win.webContents},...args);
  function flushTimers(maxDelay=Infinity){
    for(const [fn,delay] of [...timers]) if(delay<=maxDelay && timers.delete(fn))fn();
  }
  return {pet,control,run,shortcuts,flushTimers,frameChecks,tray,getConfig:()=>cfg};
}

test('game mode blocks mouse overrides, dragging and menus while the stage keeps rendering',()=>{
  const {pet,control,run,shortcuts,tray,getConfig}=launchWindows();
  const game=()=>tray.menu.find(item=>item.label?.includes('Alt+Shift+G'));
  const bounds=pet.getBounds();
  assert.equal(game().checked,false);
  pet.focus();
  run(pet,'set-ignore-mouse',false);
  run(control,'save-config',{gameMode:true});
  assert.equal(game().checked,true);
  assert.equal(pet.last.active,true);
  assert.equal(control.last.controlVisible,false);
  assert.equal(control.visible,false);
  assert.equal(pet.isFocused(),false);
  assert.equal(pet.focusable,false);
  assert.equal(control.focusable,false);
  run(control,'set-ignore-mouse',false);
  assert.equal(control.ignore,false);
  run(pet,'set-ignore-mouse',false);
  run(pet,'move-window-by',50,40);
  assert.equal(run(pet,'character-menu'),undefined);
  assert.deepEqual(pet.getBounds(),bounds);
  assert.equal(pet.ignore,true);
  assert.equal(pet.forward,undefined);
  shortcuts['Alt+Shift+H']();
  assert.equal(pet.visible,false);
  shortcuts['Alt+Shift+H']();
  assert.equal(control.visible,false);
  assert.equal(pet.visible,true);
  game().click({checked:false});
  assert.equal(getConfig().gameMode,false);
  assert.equal(control.visible,true);
  assert.equal(control.focusable,true);
  assert.equal(pet.focusable,true);
  assert.equal(pet.forward,true);
  run(pet,'set-ignore-mouse',false);
  assert.equal(pet.ignore,false);
});

test('saved game mode, G, tray and chat preserve independent character hiding',()=>{
  const {pet,control,shortcuts,tray,getConfig}=launchWindows(undefined,{gameMode:true,petHidden:true});
  assert.equal(pet.focusable,false);
  assert.equal(control.visible,false);
  const toggle=shortcuts['Alt+Shift+G'];
  for(const leave of [toggle,()=>tray.emit('click'),shortcuts['Alt+Shift+A']]){
    assert.equal(getConfig().gameMode,true);
    leave();
    assert.equal(getConfig().gameMode,false);
    assert.equal(control.visible,true);
    assert.equal(pet.visible,false);
    assert.equal(getConfig().petHidden,true);
    if (leave===shortcuts['Alt+Shift+A']) assert.equal(control.isFocused(),true);
    toggle();
  }
});

test('only the control window has a taskbar entry',()=>{
  const {pet,control}=launchWindows();
  assert.equal(pet.skipTaskbar,true);
  assert.equal(control.skipTaskbar,false);
});

test('both transparent windows strip the native frame on show, ready, restore, focus and blur',async()=>{
  const {pet,control,run,flushTimers,frameChecks}=launchWindows();
  async function expectTwoChecks(roles) {
    await new Promise(setImmediate);
    assert.deepEqual(frameChecks.splice(0),[roles]);
    flushTimers(119);
    assert.equal(frameChecks.length,0);
    flushTimers(120);
    await new Promise(setImmediate);
    assert.deepEqual(frameChecks.splice(0),[roles]);
  }
  await expectTwoChecks(['pet','control']);
  for(const win of [pet,control]) {
    assert.equal(win.menuRemoved,true);
    assert.equal(win.menuVisible,false);
    for(const event of ['ready-to-show','show','restore','focus','blur']) {
      win.emit(event);
      await expectTwoChecks([win.role]);
    }
  }
  const field=Buffer.alloc(8);
  field.writeInt32LE(-20); // GWL_EXSTYLE
  pet.styleChanged(field);
  for(const scale of [.5,1,2]) run(pet,'set-window-size',420*scale,620*scale);
  flushTimers();
  assert.equal(frameChecks.length,0);
  field.writeInt32LE(-16); // GWL_STYLE
  for(let i=0;i<20;i++)pet.styleChanged(field);
  flushTimers();
  assert.deepEqual(frameChecks,[['pet']]);
});

test('native activation is debounced and a frame refresh cannot retrigger itself',async()=>{
  const {pet,control,flushTimers,frameChecks}=launchWindows(wins=>{
    for (const win of wins) win.ncActivate();
  });
  await new Promise(setImmediate);
  flushTimers();
  await new Promise(setImmediate);
  frameChecks.length=0;
  flushTimers();
  assert.equal(frameChecks.length,0);
  for(let i=0;i<20;i++) {
    pet.ncActivate();
    control.ncActivate();
  }
  flushTimers(119);
  assert.equal(frameChecks.length,0);
  flushTimers(120);
  await new Promise(setImmediate);
  assert.deepEqual(frameChecks,[['pet','control']]);
  flushTimers();
  assert.equal(frameChecks.length,1);
});

test('main IPC isolates geometry, pass-through, topmost, version and hide/restore',()=>{
  const {pet,control,run,shortcuts,flushTimers,getConfig}=launchWindows();
  assert.equal(run(pet,'load-config').llmApiKey,undefined);
  assert.throws(()=>run(pet,'save-config',{}));
  run(control,'move-window-by',-100,10);
  const before=control.getBounds();
  for(const scale of [.5,1,1.5,2]) {
    run(pet,'set-window-size',420*scale,620*scale);
    assert.deepEqual(control.getBounds(),before);
    assert.equal(pet.getBounds().height,620*scale);
  }
  run(pet,'set-ignore-mouse',false);
  assert.equal(control.ignore,true);
  assert.equal(pet.ignore,false);
  const version=control.last.version;
  run(control,'save-config',{alwaysOnTop:false,petHidden:true});
  flushTimers();
  assert.equal(getConfig().controlX,before.x);
  assert.ok(control.last.version>version);
  assert.equal(control.last.version,pet.last.version);
  assert.equal(control.top,false);
  assert.equal(pet.top,false);
  shortcuts['Alt+Shift+H']();
  assert.equal(control.visible,false);
  shortcuts['Alt+Shift+H']();
  assert.equal(pet.visible,false);
  assert.equal(control.visible,true);
  console.log('control bounds unchanged at 50/100/150/200%',before);
});

test('both helpers force popup and refresh even when the frame style is already clean',async()=>{
  const fs = require('node:fs');
  const vm = require('node:vm');
  const filename = require.resolve('../electron/win32-frame.cjs');
  const calls = [];
  let failPython = false;
  const mod = {};
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),{
    module:mod, console, process:{pid:321,env:{SystemRoot:'C:\\Windows'}},
    require(name){
      if(name !== 'node:child_process')return require(name);
      return {execFile(exe,args,options,done){
        calls.push({exe,args,options});
        if(failPython && exe==='python')done(Object.assign(Error('missing'),{code:'ENOENT'}));
        else done(null,'');
      }};
    }
  });
  const handle = Buffer.alloc(8);
  handle.writeBigUInt64LE(0x100000001n);
  const windows = [{isDestroyed:()=>true},{isDestroyed:()=>false,getNativeWindowHandle:()=>handle}];
  await mod.exports.stripWin32Caption(windows);
  assert.equal(calls.length,1);
  assert.equal(calls[0].exe,'python');
  assert.match(calls[0].args.join(' '),/ctypes/);
  failPython = true;
  await mod.exports.stripWin32Caption(windows);
  await mod.exports.stripWin32Caption(windows);
  assert.equal(calls.length,4);
  assert.equal(calls[1].exe,'python');
  for (const call of calls.slice(2)) assert.match(call.exe,/powershell\.exe$/i);
  for (const {args,options} of calls) {
    const source=args.join(' ');
    assert.equal(options.windowsHide,true);
    assert.ok(source.includes(String(0x00cf0000)));
    assert.ok(source.includes(String(0x0237)));
    assert.match(source,/4294967297/);
    assert.match(source,/GetWindowThreadProcessId/);
    assert.match(source,/WS_POPUP.*0x80000000/);
    assert.match(source,/DwmExtendFrameIntoClientArea/);
    assert.doesNotMatch(source,/DwmSetWindowAttribute|DWMNCRP_DISABLED|DWMWA_NCRENDERING_POLICY/i);
    if (source.includes('ctypes')) {
      assert.match(source,/MARGINS\(-1, -1, -1, -1\)/);
      assert.match(source,/\n    if not u\.SetWindowPos[^]*\n    hr = dwm\.DwmExtendFrameIntoClientArea/);
    } else {
      assert.match(source,/left = -1, right = -1, top = -1, bottom = -1/);
      assert.doesNotMatch(source,/if \(style == clean\) return/);
      assert.match(source,/if \(style != clean && SetWindowLongW[^]*if \(!SetWindowPos[^]*DwmExtendFrameIntoClientArea\(hwnd/);
    }
  }
});

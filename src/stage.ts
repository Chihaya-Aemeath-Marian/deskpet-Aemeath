import {PmxPetViewer} from './pet/PmxPetViewer';
import type {HitZone, Runtime} from './types';
import {bubble} from './ui/bubble';
import {hitTesting} from './ui/hit-test';
import {viewport} from './ui/viewport';

export async function start() {
  const api = window.petAPI;
  const config = await api.loadConfig();
  document.documentElement.dataset.theme = config.theme;
  const canvas = document.querySelector('canvas')!;
  const showBubble = bubble(document.getElementById('speech-bubble')!);
  const viewer = new PmxPetViewer(canvas,name=>api.report({type:'vmd',name:name || undefined}));
  viewer.setTargetFps(config.targetFps ?? 60);
  let menu = false;
  let isDragging = false;
  let downZone: HitZone = 'none';
  let petReversals = 0;
  let state:Runtime | undefined;
  const blocked = () => menu || !state?.active || state.gameMode;
  let overCharacter = false;
  let respond: (hit:boolean)=>void;
  function hover(hit:boolean) {
    overCharacter = hit && !blocked();
    respond(overCharacter);
  }
  const recheck = hitTesting((x,y,apply)=>{
    respond = apply;
    if (blocked()) hover(false);
    else viewer.sampleHover(x,y,hover);
  });
  const controls = viewport(canvas,viewer,config,recheck,()=>blocked() || !overCharacter);
  function sync(next:Runtime) {
    if (state && next.version < state.version) return;
    if (next.gameMode && !state?.gameMode) {
      isDragging = false;
      downZone = 'none';
      petReversals = 0;
      canvas.classList.remove('dragging');
      recheck.reset();
    }
    state = next;
    canvas.classList.toggle('pet-hidden',next.petHidden);
    viewer.setGameMode(next.gameMode);
    viewer.setRendering(next.active && !document.hidden);
    recheck();
  }
  api.onRuntime(sync);
  document.addEventListener('visibilitychange',()=>{if(state) sync(state);});
  await api.getRuntime().then(sync);
  api.onStage(async c=>{
    switch (c.type) {
      case 'load':
        try {
          await viewer.preparePmx(c.path);
          if (state?.active && !canvas.classList.contains('offscreen')) {
            canvas.classList.add('switching');
            await new Promise(resolve=>setTimeout(resolve,120));
          }
          api.report({type:'loaded'});
        } catch(err) { api.report({type:'loaded',error:String(err)}); }
        break;
      case 'commit':
        downZone = 'none';
        viewer.commitPmx();
        canvas.classList.remove('switching','offscreen');
        recheck();
        break;
      case 'rollback':
        downZone = 'none';
        viewer.rollbackPmx();
        canvas.classList.remove('switching');
        break;
      case 'bubble': showBubble(c.text,c.duration); break;
      case 'theme': document.documentElement.dataset.theme=c.theme; break;
      case 'size': controls.update(c.value); break;
      case 'reset': viewer.resetFraming(); controls.update(100); break;
      case 'leave': canvas.classList.add('leaving'); break;
      case 'setViewMode': viewer.setViewMode(...c.args); controls.setView(...c.args); break;
      case 'setTargetFps': viewer.setTargetFps(...c.args); break;
      case 'setExpression': viewer.setExpression(...c.args); break;
      case 'playMotion': viewer.playMotion(...c.args); break;
      case 'setAutoBehavior': viewer.setAutoBehavior(...c.args); break;
      case 'setMusicReaction': viewer.setMusicReaction(...c.args); break;
      case 'setLipSync': viewer.setLipSync(...c.args); break;
      case 'setVmdLibrary': viewer.setVmdLibrary(...c.args); break;
      case 'playRandomVmd': viewer.playRandomVmd(...c.args); break;
      case 'playVmd': viewer.playVmd(...c.args); break;
      case 'stopVmd': viewer.stopVmd(...c.args); break;
      case 'setVmdVolume': viewer.setVmdVolume(...c.args); break;
      case 'setLighting': viewer.setLighting(...c.args); break;
      case 'triggerNod': viewer.triggerNod(...c.args); break;
    }
  });
  api.report({type:'ready'});
  window.addEventListener('pagehide',()=>viewer.dispose(),{once:true});
  canvas.oncontextmenu = e=>e.preventDefault();
  canvas.addEventListener('pointerdown',async e=>{
    if (blocked() || e.button !== 2 || isDragging || !viewer.hitTest(e.clientX,e.clientY)) return;
    e.preventDefault();
    menu = true;
    recheck();
    petReversals = 0;
    try { await api.characterMenu(); }
    finally { menu = false; recheck(); }
  });
  // Drag window, head-pat gesture & body-part tap detection
  let dragMoved = false;
  let lastScreenX = 0;
  let lastScreenY = 0;
  let pendingDragDx = 0;
  let pendingDragDy = 0;
  let dragRafId = 0;
  const flushDragMove = () => {
    dragRafId = 0;
    if (pendingDragDx === 0 && pendingDragDy === 0) return;
    const dx = pendingDragDx;
    const dy = pendingDragDy;
    pendingDragDx = 0;
    pendingDragDy = 0;
    window.petAPI.moveWindowBy(dx, dy);
  };

  let petLastX = 0;
  let petLastDir = 0;
  let petLastMoveAt = 0;
  let petCooldownUntil = 0;

  window.addEventListener('pointermove', (e) => {
    if (blocked()) return;

    if (isDragging) {
      const dx = e.screenX - lastScreenX;
      const dy = e.screenY - lastScreenY;
      // Finger taps naturally wobble 2-6px; once dragging begins, track smoothly every 1px
      const threshold = (!dragMoved && e.pointerType === 'touch') ? 8 : 0;
      if (Math.abs(dx) > threshold || Math.abs(dy) > threshold) {
        dragMoved = true;
        downZone = 'none';
        pendingDragDx += dx;
        pendingDragDy += dy;
        lastScreenX = e.screenX;
        lastScreenY = e.screenY;
        if (!dragRafId) dragRafId = requestAnimationFrame(flushDragMove);
      }
      return;
    }

    viewer.setPointer(e.clientX, e.clientY);

    const now = performance.now();
    if (overCharacter && !e.buttons && now > petCooldownUntil && viewer.isPointOverHead(e.clientX, e.clientY)) {
      if (now - petLastMoveAt > 900) {
        petReversals = 0;
        petLastDir = 0;
        petLastX = e.clientX;
      } else {
        const dx = e.clientX - petLastX;
        if (Math.abs(dx) > 12) {
          const dir = dx > 0 ? 1 : -1;
          if (petLastDir !== 0 && dir !== petLastDir) {
            petReversals++;
            if (petReversals >= 3) {
              petReversals = 0;
              petLastDir = 0;
              petCooldownUntil = now + 3800;
              api.report({type:'head'});
            }
          }
          petLastDir = dir;
          petLastX = e.clientX;
        }
      }
      petLastMoveAt = now;
    }

  });

  canvas.addEventListener('pointerdown', (e) => {
    const isTouch = e.pointerType === 'touch';
    if (blocked() || (!isTouch && e.button !== 0)) return;
    const zone = viewer.getHitZone(e.clientX, e.clientY);
    if (zone === 'none') return;
    downZone = zone;
    isDragging = true;
    dragMoved = false;
    lastScreenX = e.screenX;
    lastScreenY = e.screenY;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    canvas.classList.add('dragging');
  });

  window.addEventListener('pointercancel', () => {
    if (dragRafId) { cancelAnimationFrame(dragRafId); dragRafId = 0; }
    flushDragMove();
    isDragging = false;
    downZone = 'none';
    canvas.classList.remove('dragging');
  });
  window.addEventListener('pointerup', e => {
    const isTouch = e.pointerType === 'touch';
    if ((!isTouch && e.button !== 0) || blocked()) return;
    if (!isDragging) return;
    if (dragRafId) { cancelAnimationFrame(dragRafId); dragRafId = 0; }
    flushDragMove();
    isDragging = false;
    canvas.classList.remove('dragging');
    const zone = downZone;
    downZone = 'none';
    if (!dragMoved) {
      if (zone === 'head') api.report({type:'head'});
      else if (zone === 'face') api.report({type:'face'});
      else if (zone === 'body') api.report({type:'body'});
      else viewer.triggerNod();
    }
  });

  window.addEventListener('blur',()=>{
    if (dragRafId) { cancelAnimationFrame(dragRafId); dragRafId = 0; }
    flushDragMove();
    isDragging=false; downZone='none'; canvas.classList.remove('dragging');
  });
}

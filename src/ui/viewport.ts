import { t } from '../i18n';
import type { PetConfig, ViewMode } from '../types';
import type { PmxPetViewer } from '../pet/PmxPetViewer';
import { icon } from './icons';
import { toast } from './toast';

export function controlsFor(config:PetConfig,save:(patch: Partial<PetConfig>, notify?:boolean)=>Promise<boolean>) {
  const button = document.querySelector<HTMLButtonElement>('#pet-toggle')!;
  function label() {
    const hidden = !!config.petHidden;
    const key = hidden ? '人物を表示' : '人物を隠す';
    button.dataset.title = key;
    button.title = t(key);
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed', String(hidden));
    button.classList.toggle('active',hidden);
    button.innerHTML = icon(hidden ? 'eyeOff' : 'eye') + '<span></span>';
    button.querySelector('span')!.textContent = t(hidden ? '表示する' : '隠す人物');
  }

  label();
  button.onclick = async () => {
    button.disabled = true;
    try {
      if (await save({petHidden:!config.petHidden},false)) toast(t(config.petHidden ? '人物を隠しました' : '人物を表示しました'));
    } finally { label(); button.disabled = false; }
  };
  const sliders = [...document.querySelectorAll<HTMLInputElement>('.pet-range')];
  let target = Math.round(config.windowHeight/6.2);
  let limit = false;
  function display() {
    for (const input of sliders) {
      input.value = String(target);
      input.closest('.pet-size')!.querySelector('output')!.textContent = target + '%';
    }
  }
  function update(value:number) {
    target = Math.max(50,Math.min(200,value));
    display();
    window.petAPI.stage({type:'size',value:target});
  }
  window.petAPI.onReport(e=>{
    if(e.type==='size') { target=e.value; display(); }
    if(e.type==='limit') limit=true;
  });
  display();
  window.petAPI.onResizeSaved(ok => {
    toast(t(!ok ? '保存失敗' : limit ? '画面サイズの上限です' : '保存しました'));
    limit = false;
  });
  for (const slider of sliders) slider.oninput = () => update(slider.valueAsNumber);
  document.querySelectorAll<HTMLButtonElement>('.reset-view').forEach(btn => {
    btn.onclick = () => { window.petAPI.stage({type:'reset'}); };
  });
  document.querySelectorAll<HTMLButtonElement>('.size-preset').forEach(btn => {
    btn.onclick = () => update(Number(btn.dataset.scale));
  });
  const sizeDown = document.getElementById('btn-size-down');
  const sizeUp = document.getElementById('btn-size-up');
  if (sizeDown) sizeDown.onclick = () => update(target - 10);
  if (sizeUp) sizeUp.onclick = () => update(target + 10);

  return {label};
}

export function viewport(canvas:HTMLCanvasElement, viewer:PmxPetViewer, config:PetConfig,
  recheck:()=>void, blocked:()=>boolean) {
  const clamp = (value: number) => Math.min(200,Math.max(50,value));
  // Height defines the persistent scale. Bust mode needs a wider transparent
  // viewport to show the full sleeves at portrait distance without clipping.
  let current = clamp(window.innerHeight / 6.2);
  let target = Math.round(current);
  let widthFactor = window.innerWidth / current;
  let desiredWidth = config.viewMode === 'bust' ? 8.4 : 4.2;
  let moving = false;
  let last = 0;
  // A hidden stage has no RAF clock. Apply its requested size in one step.
  function schedule() {
    if (document.hidden) void step(performance.now());
    else requestAnimationFrame(step);
  }
  function display() { window.petAPI.report({type:'size',value:target}); }
  function update(value: number) {
    target = clamp(Math.round(value));
    display();
    if (moving) return;
    last = performance.now();
    moving = true;
    schedule();
  }
  async function step(now: number) {
    const dt = Math.max(1,now - last);
    last = now;
    const fraction = document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 1 - Math.exp(-dt / 76);
    current += (target - current) * fraction;
    if (Math.abs(target - current) < .25) current = target;
    widthFactor += (desiredWidth - widthFactor) * fraction;
    if (Math.abs(desiredWidth - widthFactor) < .01) widthFactor = desiredWidth;
    const width = Math.round(widthFactor * current);
    const height = Math.round(6.2 * current);
    try {
      const actual = await window.petAPI.setWindowSize(width,height);
      if (actual.windowHeight && actual.windowHeight < height - 1 && target >= current) {
        current = clamp(actual.windowHeight / 6.2);
        target = Math.round(current);
        window.petAPI.report({type:'limit'});
        display();
        moving = widthFactor !== desiredWidth;
      } else moving = current !== target || widthFactor !== desiredWidth;
    } catch (err) {
      console.error(err);
      moving = false;
      current = target = clamp(Math.round(window.innerHeight / 6.2));
      display();
      window.petAPI.report({type:'saveError'});
    }
    recheck();
    if (moving) schedule();
  }
  canvas.addEventListener('wheel',event => {
    if (blocked() || !viewer.isPointOverCharacter(event.clientX,event.clientY)) return;
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
    update(target - Math.sign(delta) * Math.min(12,Math.max(1,Math.abs(delta) * .06)));
  }, {passive:false});
  function setView(mode: ViewMode) {
    const factor = mode === 'bust' ? 8.4 : 4.2;
    if (factor !== desiredWidth) {
      // Snap transparent window width in a single step to avoid per-frame
      // ±1px Windows setBounds rounding jitter; the 3D camera eases smoothly!
      desiredWidth = factor;
      widthFactor = factor;
      update(target);
    }
  }
  if (config.viewMode === 'bust' && Math.abs(widthFactor - desiredWidth) > .03) update(target);
  return {setView,update};
}

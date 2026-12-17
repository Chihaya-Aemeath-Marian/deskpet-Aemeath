export function isOverUI(target: EventTarget | null) {
  return target instanceof Element && !!target.closest('#ui-root');
}

export function hitTesting(probe?: (x:number,y:number,done:(hit:boolean)=>void)=>void) {
  let pointer: { clientX: number; clientY: number; winX: number; winY: number; target: EventTarget | null } | undefined;
  let locked: number | undefined;
  let ignoring = true;
  let frame = 0;
  function record(e: MouseEvent) {
    pointer = {
      clientX: e.clientX,
      clientY: e.clientY,
      winX: window.screenX,
      winY: window.screenY,
      target: e.target
    };
  }
  function apply(hit:boolean) {
    const ignore = locked === undefined && !hit;
    if (ignore === ignoring) return;
    window.petAPI.setIgnoreMouse(ignore);
    ignoring = ignore;
  }
  function check() {
    frame = 0;
    if (!pointer) {
      if (!ignoring && document.querySelector('#pet-canvas.pet-hidden')) {
        ignoring = true;
        window.petAPI.setIgnoreMouse(true);
      }
      return;
    }
    const x = pointer.clientX - (window.screenX - pointer.winX);
    const y = pointer.clientY - (window.screenY - pointer.winY);
    if (locked !== undefined) apply(true);
    else if (probe) probe(x,y,apply);
    else apply(isOverUI(document.elementFromPoint(x,y)));
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(check);
  }
  window.addEventListener('mousemove', e => {
    record(e);
    schedule();
  });
  window.addEventListener('pointerdown', e => {
    record(e);
    if (e.button === 0 && e.target instanceof Element && (e.target.matches('input[type=range],canvas,#dock-handle,.ui-card,.ui-card > :first-child,.ui-card h3'))) {
      locked = e.pointerId;
      e.target.setPointerCapture(e.pointerId);
      schedule();
    }
  }, true);
  function release(e: PointerEvent) {
    if (locked === e.pointerId) {
      locked = undefined;
      if (e.type === 'pointerup') record(e);
      schedule();
    }
  }
  window.addEventListener('pointerup',release);
  window.addEventListener('pointercancel',release);
  window.addEventListener('lostpointercapture',release);
  window.addEventListener('blur', () => { locked = undefined; schedule(); });
  window.addEventListener('resize',schedule);
  new ResizeObserver(schedule).observe(document.getElementById('ui-root')!);
  function recheck() { if (frame) cancelAnimationFrame(frame); check(); }
  recheck.reset = () => {
    if (locked !== undefined && pointer?.target instanceof Element && pointer.target.hasPointerCapture(locked)) {
      pointer.target.releasePointerCapture(locked);
    }
    locked = undefined;
    pointer = undefined;
    ignoring = true;
  };
  return recheck;
}

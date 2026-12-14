import { icon } from './icons';

const items = [
  ['tab-talk','talk','話す'], ['tab-expr','expr','表情'], ['tab-history','history','履歴'],
  ['btn-view','view','全身'], ['pet-toggle','eye','人物を隠す'], ['tab-settings','settings','設定']
] as const;

export const dock = `
  <div id="pill-bar" class="ui-pill">
    <button id="dock-handle" data-title="ドラッグで移動、ダブルクリックで人物のそばに戻す"></button>
    ${items.map(([id,name,key]) => `<button id="${id}" class="btn pill-btn" data-title="${key}">${icon(name)}<span data-text="${key}"></span></button>`).join('')}
  </div>`;


export function initControlDrag(redock: () => void) {
  const handle = document.getElementById('dock-handle')!;
  handle.ondblclick = redock;
  handle.onclick = e => { if (!e.detail) redock(); };
  const root = document.getElementById('ui-root')!;
  let drag: { id: number; x: number; y: number } | undefined;
  root.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !e.isPrimary || !(e.target instanceof HTMLElement)) return;
    const el = e.target;
    const title = el.matches('.ui-card > :first-child, .ui-card h3') ||
      (el.matches('.ui-card') && e.clientY - el.getBoundingClientRect().top <= 16);
    if (el !== handle && !title) return;
    drag = { id: e.pointerId, x: e.screenX, y: e.screenY };
    el.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.screenX - drag.x;
    const dy = e.screenY - drag.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 2) return;
    window.petAPI.moveWindowBy(dx, dy);
    drag.x = e.screenX;
    drag.y = e.screenY;
  });
  root.addEventListener('lostpointercapture', () => { drag = undefined; });
  window.addEventListener('blur', () => { drag = undefined; });
}

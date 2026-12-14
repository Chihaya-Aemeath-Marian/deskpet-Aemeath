const el = document.createElement('div');
el.id = 'toast';
el.role = 'status';
el.hidden = true;

let timer = 0;
export function toast(message: string) {
  if (!el.isConnected) document.body.append(el);
  el.textContent = message;
  el.hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => { el.hidden = true; }, 1500);
}

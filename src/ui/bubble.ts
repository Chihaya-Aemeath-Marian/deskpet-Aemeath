export function bubble(el: HTMLElement) {
  let timer = 0;
  return (text: string, duration = 4000) => {
    clearTimeout(timer);
    el.classList.remove('hidden');
    const chars = Array.from(text);
    function page() {
      let n = Math.min(chars.length, 240);
      el.textContent = chars.slice(0,n).join('');
      while (el.scrollHeight > el.clientHeight && n > 1) {
        n = Math.max(1, Math.floor(n * .85));
        el.textContent = chars.slice(0,n).join('');
      }
      chars.splice(0,n);
      timer = window.setTimeout(() => {
        if (chars.length) page();
        else el.classList.add('hidden');
      }, Math.max(1500, Math.round(duration * n / Math.max(1, Array.from(text).length))));
    }
    page();
  };
}

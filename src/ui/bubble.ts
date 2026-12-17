export function bubble(el: HTMLElement) {
  let timer = 0;
  return (text: string, duration = 4000) => {
    clearTimeout(timer);
    if (!text) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    const chars = Array.from(text);
    const totalLen = Math.max(1, chars.length);
    const hold = duration <= 0;
    function page() {
      let n = Math.min(chars.length, 240);
      el.textContent = chars.slice(0,n).join('');
      while (el.scrollHeight > el.clientHeight && n > 1) {
        n = Math.max(1, Math.floor(n * .85));
        el.textContent = chars.slice(0,n).join('');
      }
      chars.splice(0,n);
      if (chars.length) {
        const pageMs = hold
          ? Math.max(2400, n * 165)
          : Math.max(1500, Math.round(duration * n / totalLen));
        timer = window.setTimeout(page, pageMs);
      } else if (!hold) {
        const lastMs = Math.max(1500, Math.round(duration * n / totalLen));
        timer = window.setTimeout(() => el.classList.add('hidden'), lastMs);
      }
    }
    page();
  };
}

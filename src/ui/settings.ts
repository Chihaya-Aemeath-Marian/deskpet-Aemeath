export function settingsTabs() {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('#settings-nav button')];
  const pages = [...document.querySelectorAll<HTMLElement>('#panel-settings section')];
  for (const label of document.querySelectorAll<HTMLElement>('#panel-settings .label')) {
    const control = label.parentElement?.querySelector('input,textarea,select');
    if (control?.id) {
      label.id = control.id + '-label';
      control.setAttribute('aria-labelledby',label.id);
    }
  }
  const save = document.getElementById('btn-save-cfg')!;
  let index = Number(localStorage.getItem('settings.page')) || 0;
  function select(i: number, fromTop = false) {
    index = i;
    localStorage.setItem('settings.page', String(i));
    pages.forEach((page, n) => {
      page.hidden = i !== n;
      tabs[n].classList.toggle('active', i === n);
      tabs[n].setAttribute('aria-pressed', String(i === n));
    });
    save.parentElement!.hidden = i === 0;
    requestAnimationFrame(() => {
      pages[i].scrollTop = fromTop ? 0 : Number(localStorage.getItem('settings.scroll.' + i)) || 0;
    });
  }
  tabs.forEach((tab,i) => {
    tab.onclick = () => select(i);
    pages[i].onscroll = () => {
      if (!pages[i].hidden) localStorage.setItem('settings.scroll.' + i, String(pages[i].scrollTop));
    };
  });
  select(pages[index] ? index : 0);
  return {
    currentPage: () => index,
    openVoice() {
      select(2, true);
      tabs[2].focus({preventScroll:true});
    }
  };
}

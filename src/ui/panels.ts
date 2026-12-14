export function initPanels(recheck: () => void, toggleGameMode: () => void) {
  const extras = document.getElementById('extras')!;
  const more = document.getElementById('more')!;
  const panels = [...document.querySelectorAll<HTMLElement>('.ui-card')];
  let active = 'talk';

  function menu(open: boolean) {
    extras.hidden = !open;
    more.setAttribute('aria-expanded', String(open));
    recheck();
  }
  function sync() {
    menu(false);
    for (const panel of panels) {
      const name = panel.id.slice(6);
      const tab = document.getElementById('tab-' + name)!;
      const show = active === name;
      tab.classList.toggle('active', show);
      tab.setAttribute('aria-expanded', String(show));
      panel.inert = !show;
      panel.classList.toggle('hidden', !show);
    }
    recheck();
    window.setTimeout(recheck, 190);
  }
  for (const panel of panels) {
    const name = panel.id.slice(6);
    document.getElementById('tab-' + name)!.onclick = () => {
      active = active === name ? '' : name;
      sync();
    };
  }
  document.getElementById('btn-game-mode')!.onclick = () => {
    menu(false);
    toggleGameMode();
  };
  more.onclick = () => menu(extras.hidden);
  document.addEventListener('pointerdown', e => {
    if (!extras.hidden && e.target instanceof Element && !e.target.closest('#more,#extras')) menu(false);
  });
  document.getElementById('btn-hide-ui')!.onclick = () => {
    menu(false);
    window.petAPI.hideWindow();
  };
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.isComposing) return;
    if (!extras.hidden) { menu(false); more.focus(); }
    else if (active) {
      document.getElementById('tab-' + active)?.focus();
      active = '';
      sync();
    }
  });

  window.petAPI.onFocusChat(() => {
    active = 'talk';
    sync();
    document.getElementById('talk-input')?.focus();
  });
  sync();
}

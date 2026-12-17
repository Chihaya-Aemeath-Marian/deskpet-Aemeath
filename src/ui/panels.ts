export function initPanels(recheck: () => void, _toggleGameMode: () => void, openVoice: () => void) {
  const panels = [...document.querySelectorAll<HTMLElement>('.ui-card')];
  let active = 'talk';

  function reportHeight() {
    if (typeof window.petAPI.setPanelHeight !== 'function') return;
    // Use fixed target heights by active tab instead of measuring DOM height,
    // which is clamped by CSS `100vh` and would collapse cards when reopening from compact dock mode.
    const targetH = !active ? 104 : active === 'talk' ? 230 : 640;
    window.petAPI.setPanelHeight(targetH);
  }
  function sync() {
    for (const panel of panels) {
      const name = panel.id.slice(6);
      const tab = document.getElementById('tab-' + name)!;
      const show = active === name;
      tab.classList.toggle('active', show);
      tab.setAttribute('aria-expanded', String(show));
      panel.inert = !show;
      panel.classList.toggle('hidden', !show);
    }
    reportHeight();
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
  document.getElementById('tts-settings-link')!.onclick = () => {
    active = 'settings';
    sync();
    openVoice();
  };
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.isComposing) return;
    if (active) {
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

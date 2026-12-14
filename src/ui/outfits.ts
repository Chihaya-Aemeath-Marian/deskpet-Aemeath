import type {PetConfig} from '../types';
import {t} from '../i18n';

export function outfitButtons(config: PetConfig, pending: string, choose: (id: string) => void) {
  const host = document.getElementById('outfits')!;
  host.replaceChildren();
  for (const item of config.outfits) {
    const button = document.createElement('button');
    const active = config.activeOutfitId === item.id;
    const name = item.name;
    const label = name === '制服' || name === '戦闘服' || name === '小エイメス' ? t(name) : name;
    button.textContent = (pending === item.id ? '… ' : active ? '✓ ' : '') + label;
    button.className = active ? 'btn active' : 'btn';
    button.disabled = Boolean(pending);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-busy', String(pending === item.id));
    button.onclick = () => { if (!active) choose(item.id); };
    host.append(button);
  }
}

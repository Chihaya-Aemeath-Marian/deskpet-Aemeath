import type {PetConfig} from '../types';
import {toast} from '../ui/toast';
import {t} from '../i18n';

export function configStore(state: PetConfig) {
  let queue = Promise.resolve();
  return function save(patch: Partial<PetConfig>, notify = true) {
    const snapshot = structuredClone(patch);
    const task = queue.then(async () => {
      const saved = await window.petAPI.saveConfig(snapshot);
      const keys = new Set(Object.keys(snapshot));
      if (keys.has('activeOutfitId') || keys.has('outfits')) keys.add('pmxPath');
      if (keys.has('zhScript')) keys.add('langProfiles');
      for (const key of keys) {
        if ((key === 'gameMode' || key === 'petHidden' || key === 'alwaysOnTop') && (saved.version ?? 0) < (state.version ?? 0)) continue;
        Reflect.set(state, key, Reflect.get(saved, key));
      }
      if (notify) toast(t('保存しました'));
      return true;
    }).catch(err => {
      console.error(err);
      toast(t('保存失敗'));
      return false;
    });
    queue = task.then(() => {});
    return task;
  };
}

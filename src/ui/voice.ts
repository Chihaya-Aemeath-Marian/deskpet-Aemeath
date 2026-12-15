import type { LanguageCode, PetConfig, TtsSpeakPayload } from '../types';
import { t } from '../i18n';

export function bindQuickLanguage(select: HTMLSelectElement, change: (lang: LanguageCode) => Promise<void>) {
  select.onchange = async () => {
    select.disabled = true;
    try { await change(select.value as LanguageCode); }
    finally { select.disabled = false; }
  };
}

export function bindSpeed(input: HTMLInputElement, output: HTMLOutputElement,
  config: PetConfig, save: (speed: number) => Promise<boolean>) {
  let timer: ReturnType<typeof setTimeout>;
  const render = () => { output.value = Number(input.value).toFixed(2) + 'x'; };
  input.value = String(config.speedFactor || 1);
  render();
  input.oninput = () => {
    render();
    clearTimeout(timer);
    const value = input.value;
    timer = setTimeout(async () => {
      if (!await save(Number(value)) && input.value === value) {
        input.value = String(config.speedFactor);
        render();
      }
    }, 300);
  };
}

export async function previewVoice(
  lang: LanguageCode,
  draft: Required<Pick<TtsSpeakPayload,'ttsUrl'|'refAudioPath'|'promptText'|'speedFactor'>>,
  check: (url: string) => Promise<boolean>,
  speak: (payload: TtsSpeakPayload) => Promise<{ok:boolean}>
) {
  if (!draft.refAudioPath) return 'needReference';
  try {
    if (!await check(draft.ttsUrl)) return 'ttsOffline';
    const result = await speak({...draft, textLang:lang, promptLang:lang, text:t('previewLine',lang)});
    if (!result.ok) return 'previewFailed';
  } catch {
    return 'previewFailed';
  }
}

import ja from './ja';
import zh from './zh';
import ko from './ko';
import en from './en';
import type { LanguageCode } from '../types';

const messages = { ja, zh, ko, en };
export type Key = keyof typeof ja;
export const languages = {
  ja: {short:'日本語', bcp47:'ja-JP'}, zh: {short:'中文', bcp47:'zh-CN'},
  en: {short:'English', bcp47:'en-US'}, ko: {short:'한국어', bcp47:'ko-KR'}
};
export function t(key: Key, lang = document.documentElement.lang as LanguageCode): string {
  return messages[lang]?.[key] ?? ja[key];
}

export function localize(lang: LanguageCode) {
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>('[data-text],[data-title],[data-hint]').forEach(el => {
    const {text, title, hint} = el.dataset;
    if (text) el.textContent = t(text as Key);
    if (title) {
      el.title = t(title as Key);
      el.setAttribute('aria-label', el.title);
    }
    if (hint) el.setAttribute('placeholder', t(hint as Key));
  });
}

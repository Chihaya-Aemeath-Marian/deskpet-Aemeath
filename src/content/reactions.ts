import type {PetConfig} from '../types';
import ja from './ja';
import zh from './zh';
import en from './en';
import ko from './ko';
import hans from './hans';

export function lines(config: PetConfig, lang = config.activeLang) {
  if (lang === 'zh' && config.zhScript === 'zh-Hans') return hans;
  return {ja, zh, en, ko}[lang];
}

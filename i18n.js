import en from './src/locales/en.js';
import zhHans from './src/locales/zh-hans.js';
import zhHant from './src/locales/zh-hant.js';
import ru from './src/locales/ru.js';
import ja from './src/locales/ja.js';
import es from './src/locales/es.js';

export const locales = {
  en,
  'zh-hans': zhHans,
  'zh-hant': zhHant,
  ru,
  ja,
  es
};

export function detectLang() {
  const nav = (navigator.language || 'en').toLowerCase();
  if (nav.startsWith('zh')) {
    return /tw|hk|mo|hant/.test(nav) ? 'zh-hant' : 'zh-hans';
  }
  for (const key of ['ru', 'ja', 'es']) {
    if (nav.startsWith(key)) return key;
  }
  return 'en';
}

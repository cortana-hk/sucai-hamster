(() => {
  const SUPPORTED = ['en', 'zh-hans', 'zh-hant', 'ru', 'ja', 'es'];
  const current = document.documentElement.dataset.lang;
  const path = location.pathname.replace(/\/index\.html$/, '/');
  const isRoot = !/^\/(zh-hans|zh-hant|ru|ja|es)\//.test(path) && current === 'en';
  if (!isRoot) return;

  const saved = localStorage.getItem('preferred_lang');
  if (saved) {
    if (saved !== 'en' && SUPPORTED.includes(saved)) {
      location.replace(new URL(`./${saved}/`, location.href).href);
    }
    return;
  }

  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language || 'en'];
  for (const raw of prefs) {
    const tag = String(raw).toLowerCase();
    if (tag.startsWith('en')) break;
    if (tag.startsWith('zh')) {
      location.replace(new URL(`./${/tw|hk|mo|hant/.test(tag) ? 'zh-hant' : 'zh-hans'}/`, location.href).href);
      return;
    }
    const match = ['ru', 'ja', 'es'].find((code) => tag.startsWith(code));
    if (match) {
      location.replace(new URL(`./${match}/`, location.href).href);
      return;
    }
  }
})();

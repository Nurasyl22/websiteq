/* i18n: kk/ru/en аудармаларды жүктеп, [data-i18n] элементтерін ауыстырады.
   Аударма файлдары: frontend/i18n/<lang>.json.
   Бұрынғы nav.js сөздігімен үйлесімді: localStorage 'sheshenLang' пайдаланылады. */
(() => {
  const STORAGE_KEY = 'sheshenLang';
  const SUPPORTED = ['kk', 'ru', 'en'];
  const cache = new Map();
  let current = 'kk';

  const read = () => {
    try {
      const value = localStorage.getItem(STORAGE_KEY);
      return SUPPORTED.includes(value) ? value : 'kk';
    } catch { return 'kk'; }
  };

  const load = async lang => {
    if (cache.has(lang)) return cache.get(lang);
    const response = await fetch(`/i18n/${lang}.json`, { cache: 'force-cache' });
    if (!response.ok) throw new Error(`i18n: ${lang} жүктелмеді`);
    const data = await response.json();
    cache.set(lang, data);
    return data;
  };

  /** Нүктелі жол бойынша мәнді алады: t('home.reviewTitle'). */
  const resolve = (dict, path) => path.split('.').reduce((node, key) => (node && typeof node === 'object' ? node[key] : undefined), dict);

  const applyTo = (dict, root = document) => {
    root.querySelectorAll('[data-i18n]').forEach(element => {
      const value = resolve(dict, element.dataset.i18n);
      if (typeof value === 'string') element.textContent = value;
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
      const value = resolve(dict, element.dataset.i18nPlaceholder);
      if (typeof value === 'string') element.setAttribute('placeholder', value);
    });
    root.querySelectorAll('[data-i18n-aria]').forEach(element => {
      const value = resolve(dict, element.dataset.i18nAria);
      if (typeof value === 'string') element.setAttribute('aria-label', value);
    });
    root.querySelectorAll('[data-i18n-html]').forEach(element => {
      const value = resolve(dict, element.dataset.i18nHtml);
      if (typeof value === 'string') element.innerHTML = value;
    });
    // <html lang> және <title> де ауысады.
    document.documentElement.lang = current;
    const titleKey = document.documentElement.dataset.titleKey;
    if (titleKey) {
      const value = resolve(dict, titleKey);
      if (value) document.title = value;
    }
  };

  const state = {
    /** Ағымдағы тіл. */
    get lang() { return current; },
    /** Тілді ауыстырады. */
    async setLang(lang) {
      if (!SUPPORTED.includes(lang)) return;
      current = lang;
      try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* localStorage жоқ */ }
      window.SheshenState?.savePrefs({ lang });
      try {
        const dict = await load(lang);
        applyTo(dict);
        window.dispatchEvent(new CustomEvent('sheshen:lang', { detail: { lang, dict } }));
      } catch { /* аударма жүктелмесе — бет қазақша қалады */ }
    },
    /** Кілт бойынша мәтін (синхронды, жүктелген тілден). */
    t(path, fallback = '') {
      const dict = cache.get(current);
      const value = dict ? resolve(dict, path) : undefined;
      return typeof value === 'string' ? value : fallback;
    },
    languages: SUPPORTED
  };

  current = read();
  window.SheshenI18n = state;

  // Беттің өз кілттері бар болса — жүктеп қолданамыз.
  const init = async () => {
    try {
      const dict = await load(current);
      applyTo(dict);
      window.dispatchEvent(new CustomEvent('sheshen:lang', { detail: { lang: current, dict } }));
    } catch { /* i18n жүктелмеді — қазақша мәтін қалады */ }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

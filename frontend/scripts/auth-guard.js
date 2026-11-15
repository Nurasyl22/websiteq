/* Кіру қорғанысы — бұрын әр HTML беттің <head> ішінде inline скрипт ретінде тұрған.
   CSP-тен 'unsafe-inline'-ды алып тастау үшін жалғыз, кэштелетін файлға шығарылды.

   Ерекшеліктері:
   - Жол ӘРҚАШАН абсолют ('/login.html'), сондықтан бет тереңдігіне тәуелді емес.
     Бұрынғы нұсқаларда '../../login.html' деген қате жолдар болған.
   - `defer` жоқ: бұрынғы inline скрипт сияқты синхронды түрде, бет көрінер алдында
     орындалады. Сондықтан қорғалған бет мазмұны жарқ етіп көрінбейді.
   - Желі қатесі де «кірмеген» деп есептеледі — қауіпсіз жаққа ауытқу. */
(() => {
  // Қайта оралу жолы: '/telegram.html?link=K7M2QX9B'. Тек жергілікті жолды
  // қабылдаймыз (сыртқы доменге бағыттау — ашық редирект қаупі).
  const nextPath = () => {
    const next = new URLSearchParams(location.search).get('next') || '';
    if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '';
    return next.slice(0, 512);
  };
  const toLogin = () => {
    // Шексіз циклден қорғаныс: login бетінің өзінде қайта бағыттамаймыз.
    if (location.pathname.endsWith('/login.html')) return;
    const next = nextPath() || `${location.pathname}${location.search}`;
    location.replace(`/login.html?next=${encodeURIComponent(next)}`);
  };
  fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' })
    .then(response => (response.ok ? response.json() : null))
    .then(session => {
      if (!session || session.authenticated !== true) toLogin();
      else document.documentElement.dataset.authed = '1';
    })
    .catch(toLogin);
})();

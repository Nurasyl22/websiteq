/* Ортақ навигация: мобильді мәзір, белсенді бет және дыбыс күйі. */
(() => {
  const nav = document.getElementById('siteNav');
  if (!nav) return;
  const root = document.documentElement;
  const panel = document.getElementById('lk');
  const burger = document.getElementById('bg');
  const sound = document.getElementById('snd');

  // 1. Белсенді бетті pathname бойынша белгілеу.
  const file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const inPersonPage = /\/tulgalar\//.test(location.pathname);
  nav.querySelectorAll('a[data-nav]').forEach(link => {
    const target = link.getAttribute('data-nav');
    const active = inPersonPage ? target === 'tulga.html' : target === file;
    if (!active) return;
    link.setAttribute('aria-current', 'page');
    link.classList.add('is-current');
  });

  // 2. Мобильді мәзір.
  const setOpen = open => {
    if (!panel || !burger) return;
    panel.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    root.classList.toggle('nav-open', open);
  };
  if (panel && burger) {
    burger.addEventListener('click', event => {
      event.stopPropagation();
      setOpen(!panel.classList.contains('open'));
    });
    panel.addEventListener('click', event => {
      if (event.target.closest('a')) setOpen(false);
    });
    document.addEventListener('click', event => {
      if (!event.target.closest('#siteNav')) setOpen(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && panel.classList.contains('open')) {
        setOpen(false);
        burger.focus();
      }
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 1259) setOpen(false);
    }, { passive: true });
  }

  // 3. Дыбыс қосу/өшіру күйі.
  let on = true;
  try {
    on = localStorage.getItem('sheshenSound') !== 'off';
  } catch {
    on = true;
  }
  const paintSound = () => {
    root.dataset.sound = on ? 'on' : 'off';
    if (!sound) return;
    sound.setAttribute('aria-pressed', on ? 'true' : 'false');
    sound.setAttribute('aria-label', on ? 'Дыбысты өшіру' : 'Дыбысты қосу');
    sound.classList.toggle('is-off', !on);
  };
  paintSound();
  if (sound) {
    sound.addEventListener('click', () => {
      on = !on;
      try {
        localStorage.setItem('sheshenSound', on ? 'on' : 'off');
      window.SheshenState?.savePrefs({ sound: on ? 'on' : 'off' });
      } catch {
        /* localStorage қолжетімсіз болса да дыбыс күйі жұмыс істей береді */
      }
      paintSound();
    });
  }

  // 4. Интерфейс тілі (мәзір, батырмалар және футер).
  const L = {
    kk: {
      nav: { 'index.html': 'Басты бет', 'ne.html': 'Шешендік сөз', 'tarih.html': 'Тарихы', 'turler.html': 'Түрлері', 'tulga.html': 'Тұлғалар', 'jinak.html': 'Жинақ', 'oyin.html': 'Ойын', 'derek.html': 'Әдебиет' },
      ai: 'Шешен AI', progress: 'Үлгерім', profile: 'Профиль', sound: 'Дыбыс',
      footer: 'Қазақтың шешендік сөздері — мектеп жобасы', label: 'Интерфейс тілі'
    },
    ru: {
      nav: { 'index.html': 'Главная', 'ne.html': 'Красноречие', 'tarih.html': 'История', 'turler.html': 'Виды', 'tulga.html': 'Личности', 'jinak.html': 'Сборник', 'oyin.html': 'Игра', 'derek.html': 'Литература' },
      ai: 'Шешен AI', progress: 'Успеваемость', profile: 'Профиль', sound: 'Звук',
      footer: '«Шешен сөз» — школьный проект', label: 'Язык интерфейса'
    },
    en: {
      nav: { 'index.html': 'Home', 'ne.html': 'Eloquence', 'tarih.html': 'History', 'turler.html': 'Forms', 'tulga.html': 'Figures', 'jinak.html': 'Collection', 'oyin.html': 'Game', 'derek.html': 'Sources' },
      ai: 'Sheshen AI', progress: 'Progress', profile: 'Profile', sound: 'Sound',
      footer: 'Sheshen Soz — a school project', label: 'Interface language'
    }
  };
  const PILLS = [['.ai-nav-button', 'ai'], ['.progress-nav-button', 'progress'], ['.profile-nav-button', 'profile']];
  let lang = 'kk';
  try { lang = localStorage.getItem('sheshenLang') || 'kk'; } catch { lang = 'kk'; }
  if (!L[lang]) lang = 'kk';

  const switchEl = (foot) => {
    let box = foot.querySelector('.lang-switch');
    if (box) return box;
    box = document.createElement('div');
    box.className = 'lang-switch';
    box.setAttribute('role', 'group');
    ['kk', 'ru', 'en'].forEach(code => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.lang = code;
      b.textContent = code.toUpperCase();
      b.addEventListener('click', () => { lang = code; try { localStorage.setItem('sheshenLang', code); } catch {} window.SheshenState?.savePrefs({ lang: code }); apply(); });
      box.append(b);
    });
    foot.append(box);
    return box;
  };

  const apply = () => {
    const dict = L[lang];
    root.lang = lang;
    nav.querySelectorAll('.lk-links a[data-nav]').forEach(a => {
      const text = dict.nav[a.getAttribute('data-nav')];
      if (text) { a.textContent = text; a.title = text; }
    });
    PILLS.forEach(([sel, key]) => {
      const el = nav.querySelector(sel);
      if (!el) return;
      const span = el.querySelector('span');
      if (span) span.textContent = dict[key];
      el.title = dict[key];
    });
    const snd = nav.querySelector('#snd');
    if (snd) snd.setAttribute('aria-label', dict.sound);
    const foot = document.querySelector('footer');
    if (foot) {
      let text = foot.querySelector('.footer-text');
      if (!text) {
        text = document.createElement('span');
        text.className = 'footer-text';
        text.textContent = foot.textContent.trim();
        foot.textContent = '';
        foot.append(text);
      }
      text.textContent = dict.footer;
      const box = switchEl(foot);
      box.setAttribute('aria-label', dict.label);
      box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang ? 'true' : 'false'));
    }
  };

  // 5. Шақыру сілтемесі (?ref=).
  try {
    const ref = new URLSearchParams(location.search).get('ref');
    if (ref) localStorage.setItem('sheshenRef', String(ref).trim().toUpperCase().slice(0, 12));
  } catch { /* localStorage қолжетімсіз болса өткізіп жібереміз */ }

  // 6. Қарапайым аналитика.
  try {
    const payload = JSON.stringify({ path: location.pathname });
    if (navigator.sendBeacon) navigator.sendBeacon('/api/metrics', new Blob([payload], { type: 'application/json' }));
    else fetch('/api/metrics', { method: 'POST', body: payload, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
  } catch { /* аналитика қолжетімсіз */ }

  // 7. Офлайн режим.
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  apply();
})();

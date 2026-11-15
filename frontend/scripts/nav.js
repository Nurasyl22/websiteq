/* Ортақ навигация: мобильді мәзір, белсенді бет, дыбыс күйі және «Оқу» мәзірі.

   Негізгі ереже: мәзірдің құрамы ОСЫ файлда ғана жазылады.
   Беттердің өз <nav> белгілеуі әртүрлі болып қалған (кейбірінде 8 сілтеме,
   жаңаларында 2–3), сондықтан бұл скрипт жетіспейтін сілтемелерді өзі қосады
   және барлық жаңа беттерді бір «Оқу» мәзіріне жинайды. Осылайша жаңа бет
   қосылғанда 70+ HTML файлды түзетудің қажеті жоқ — тек осы тізімге жазасыз. */
(() => {
  const nav = document.getElementById('siteNav');
  if (!nav) return;
  const root = document.documentElement;

  // 0. Тереңдік: тұлға беттері /tulgalar/<slug>/ ішінде жатыр.
  const BASE = /\/tulgalar\//.test(location.pathname) ? '../../' : '';
  const file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();

  // 1. Мәзірдің толық құрамы (басты беттердегі тәртіппен).
  const LINKS = [
    { file: 'index.html', kk: 'Басты бет' },
    { file: 'ne.html', kk: 'Шешендік сөз' },
    { file: 'tarih.html', kk: 'Тарихы' },
    { file: 'turler.html', kk: 'Түрлері' },
    { file: 'tulga.html', kk: 'Тұлғалар' },
    { file: 'jinak.html', kk: 'Жинақ' },
    { file: 'oyin.html', kk: 'Ойын' },
    { file: 'derek.html', kk: 'Әдебиет' }
  ];
  const ACTIONS = [
    { file: 'ai.html', cls: 'ai-nav-button', kk: 'Шешен AI', icon: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.2l1.7 5.1 5.1 1.7-5.1 1.7L12 16.8l-1.7-5.1L5.2 10l5.1-1.7z" fill="currentColor"/><path d="M18.4 15.2l.8 2.3 2.3.8-2.3.8-.8 2.3-.8-2.3-2.3-.8 2.3-.8z" fill="currentColor" opacity=".7"/></svg>' },
    { file: 'progress.html', cls: 'progress-nav-button', kk: 'Үлгерім', icon: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 20V11M10 20V4M16 20v-6M22 20H2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' },
    { file: 'profile.html', cls: 'profile-nav-button', kk: 'Профиль', icon: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="3.8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4.4 20.6c1.5-3.9 4.2-5.9 7.6-5.9s6.1 2 7.6 5.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' }
  ];
  const SOUND_MARKUP = '<svg class="ic-sound" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9.4h3.3L12 5.3v13.4L7.3 14.6H4z" fill="currentColor"/><path d="M15.4 8.7a4.8 4.8 0 0 1 0 6.6M18 6.2a8.2 8.2 0 0 1 0 11.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><svg class="ic-muted" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9.4h3.3L12 5.3v13.4L7.3 14.6H4z" fill="currentColor"/><path d="M15.8 9.6l4.8 4.8M20.6 9.6l-4.8 4.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

  // 2. Жетіспейтін сілтемелерді қосу (барларына тимейміз).
  const ensureBaseNav = () => {
    let links = nav.querySelector('.lk-links');
    let actions = nav.querySelector('.lk-actions');
    let holder = nav.querySelector('#lk');

    if (!holder) {
      // Мүлде жеңіл бет: толық қабықшаны өзіміз жасаймыз.
      holder = document.createElement('div');
      holder.id = 'lk';
      nav.append(holder);
    }
    if (!links) {
      links = document.createElement('div');
      links.className = 'lk-links';
      holder.prepend(links);
    }
    if (!actions) {
      actions = document.createElement('div');
      actions.className = 'lk-actions';
      holder.append(actions);
    }

    LINKS.forEach(item => {
      if (links.querySelector(`a[data-nav="${item.file}"]`)) return;
      const link = document.createElement('a');
      link.href = BASE + item.file;
      link.dataset.nav = item.file;
      link.title = item.kk;
      link.textContent = item.kk;
      links.append(link);
    });

    ACTIONS.forEach(item => {
      if (actions.querySelector(`a[data-nav="${item.file}"]`)) return;
      const link = document.createElement('a');
      link.className = item.cls;
      link.href = BASE + item.file;
      link.dataset.nav = item.file;
      link.title = item.kk;
      link.innerHTML = `${item.icon}<span>${item.kk}</span>`;
      actions.append(link);
    });

    if (!actions.querySelector('#snd')) {
      const btn = document.createElement('button');
      btn.id = 'snd';
      btn.className = 'nav-sound';
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Дыбысты өшіру');
      btn.setAttribute('aria-pressed', 'true');
      btn.innerHTML = SOUND_MARKUP;
      actions.append(btn);
    }

    // Мобильді бургер: жаңа беттердің көбінде жоқ болған, сондықтан
    // телефонда мәзірді ашу мүмкін емес еді.
    if (!nav.querySelector('#bg')) {
      const burger = document.createElement('button');
      burger.id = 'bg';
      burger.className = 'nav-burger';
      burger.type = 'button';
      burger.setAttribute('aria-label', 'Мәзірді ашу');
      burger.setAttribute('aria-expanded', 'false');
      burger.setAttribute('aria-controls', 'lk');
      burger.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
      nav.append(burger);
    }
  };
  ensureBaseNav();

  const panel = document.getElementById('lk');
  const burger = document.getElementById('bg');
  const sound = document.getElementById('snd');

  // 3. Белсенді бетті pathname бойынша белгілеу.
  const inPersonPage = /\/tulgalar\//.test(location.pathname);
  nav.querySelectorAll('a[data-nav]').forEach(link => {
    const target = link.getAttribute('data-nav');
    const active = inPersonPage ? target === 'tulga.html' : target === file;
    if (!active) return;
    link.setAttribute('aria-current', 'page');
    link.classList.add('is-current');
  });

  // 4. Мобильді мәзір.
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
      // Ашылмалы мәзірдің өз сілтемесі басқанда панель жабылмайды.
      if (event.target.closest('a') && !event.target.closest('.nav-more-menu')) setOpen(false);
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

  // 5. Дыбыс қосу/өшіру күйі.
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

  // 6. Интерфейс тілі (мәзір, батырмалар және футер).
  const L = {
    kk: {
      nav: { 'index.html': 'Басты бет', 'ne.html': 'Шешендік сөз', 'tarih.html': 'Тарихы', 'turler.html': 'Түрлері', 'tulga.html': 'Тұлғалар', 'jinak.html': 'Жинақ', 'oyin.html': 'Ойын', 'derek.html': 'Әдебиет' },
      ai: 'Шешен AI', progress: 'Үлгерім', profile: 'Профиль', sound: 'Дыбыс',
      footer: 'Қазақтың шешендік сөздері — мектеп жобасы', label: 'Интерфейс тілі', more: 'Оқу'
    },
    ru: {
      nav: { 'index.html': 'Главная', 'ne.html': 'Красноречие', 'tarih.html': 'История', 'turler.html': 'Виды', 'tulga.html': 'Личности', 'jinak.html': 'Сборник', 'oyin.html': 'Игра', 'derek.html': 'Литература' },
      ai: 'Шешен AI', progress: 'Успеваемость', profile: 'Профиль', sound: 'Звук',
      footer: '«Шешен сөз» — школьный проект', label: 'Язык интерфейса', more: 'Учёба'
    },
    en: {
      nav: { 'index.html': 'Home', 'ne.html': 'Eloquence', 'tarih.html': 'History', 'turler.html': 'Forms', 'tulga.html': 'Figures', 'jinak.html': 'Collection', 'oyin.html': 'Game', 'derek.html': 'Sources' },
      ai: 'Sheshen AI', progress: 'Progress', profile: 'Profile', sound: 'Sound',
      footer: 'Sheshen Soz — a school project', label: 'Interface language', more: 'Study'
    }
  };
  const PILLS = [['.ai-nav-button', 'ai'], ['.progress-nav-button', 'progress'], ['.profile-nav-button', 'profile']];
  let lang = 'kk';
  try { lang = localStorage.getItem('sheshenLang') || 'kk'; } catch { lang = 'kk'; }
  if (!L[lang]) lang = 'kk';

  // 7. «Оқу» мәзірі: басты мәзірге сыймайтын беттердің барлығы осында.
  //    Жаңа бет қоссаңыз — тізімге бір жол жазу жеткілікті.
  const GROUPS = [
    {
      title: { kk: 'Оқу', ru: 'Учёба', en: 'Study' },
      items: [
        { href: 'review.html', icon: '🔁', label: { kk: 'Қайталау', ru: 'Повторение', en: 'Review' } },
        { href: 'flashcards.html', icon: '🃏', label: { kk: 'Флэшкарталар', ru: 'Флешкарты', en: 'Flashcards' } },
        { href: 'graph.html', icon: '🕸️', label: { kk: 'Байланыс графы', ru: 'Граф связей', en: 'Graph' } },
        { href: 'diagnostic.html', icon: '🧭', label: { kk: 'Диагностика', ru: 'Диагностика', en: 'Diagnostic' } }
      ]
    },
    {
      title: { kk: 'Ойын', ru: 'Игры', en: 'Play' },
      items: [
        { href: 'league.html', icon: '🏆', label: { kk: 'Апталық лига', ru: 'Недельная лига', en: 'League' } },
        { href: 'duel.html', icon: '⚔️', label: { kk: 'Дуэль', ru: 'Дуэль', en: 'Duel' } },
        { href: 'contest.html', icon: '🎙️', label: { kk: 'Шешендік жарыс', ru: 'Конкурс', en: 'Contest' } },
        { href: 'badges.html', icon: '🎖️', label: { kk: 'Жетістіктер', ru: 'Достижения', en: 'Badges' } },
        { href: 'dau.html', icon: '⚖️', label: { kk: 'Би рөлінде', ru: 'В роли бия', en: 'As a judge' } }
      ]
    },
    {
      title: { kk: 'Қауымдастық', ru: 'Сообщество', en: 'Community' },
      items: [
        { href: 'classroom.html', icon: '🏫', label: { kk: 'Сынып', ru: 'Класс', en: 'Class' } },
        { href: 'assignments.html', icon: '📋', label: { kk: 'Тапсырмалар', ru: 'Задания', en: 'Tasks' } },
        { href: 'invite.html', icon: '🤝', label: { kk: 'Достарды шақыру', ru: 'Пригласить', en: 'Invite' } },
        { href: 'feedback.html', icon: '✉️', label: { kk: 'Кері байланыс', ru: 'Обратная связь', en: 'Feedback' } },
        { href: 'telegram.html', icon: '📨', label: { kk: 'Telegram', ru: 'Telegram', en: 'Telegram' } }
      ]
    }
  ];
  let moreMenu = null;
  let moreBtn = null;

  const buildMore = () => {
    const host = nav.querySelector('.lk-links');
    if (!host || host.querySelector('.nav-more')) return;

    const wrap = document.createElement('div');
    wrap.className = 'nav-more';

    moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.id = 'navMoreBtn';
    moreBtn.className = 'nav-more-btn';
    moreBtn.setAttribute('aria-expanded', 'false');
    moreBtn.setAttribute('aria-controls', 'navMoreMenu');
    moreBtn.innerHTML = '<span class="nav-more-text"></span><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9.5l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    moreMenu = document.createElement('div');
    moreMenu.id = 'navMoreMenu';
    moreMenu.className = 'nav-more-menu';
    moreMenu.hidden = true;

    GROUPS.forEach(group => {
      const section = document.createElement('div');
      section.className = 'nav-more-group';

      const heading = document.createElement('span');
      heading.className = 'nav-more-title';
      heading.dataset.moreTitle = JSON.stringify(group.title);
      section.append(heading);

      group.items.forEach(item => {
        const link = document.createElement('a');
        link.href = BASE + item.href;
        link.className = 'nav-more-link';
        link.dataset.moreLabel = JSON.stringify(item.label);
        link.innerHTML = `<span aria-hidden="true">${item.icon}</span><span class="nav-more-link-text"></span>`;
        if (item.href === file) {
          link.classList.add('is-current');
          link.setAttribute('aria-current', 'page');
        }
        section.append(link);
      });
      moreMenu.append(section);
    });

    wrap.append(moreBtn, moreMenu);
    host.append(wrap);

    const setOpen = open => {
      moreMenu.hidden = !open;
      moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      wrap.classList.toggle('is-open', open);
    };

    moreBtn.addEventListener('click', event => {
      event.stopPropagation();
      setOpen(moreMenu.hidden);
    });
    moreMenu.addEventListener('click', event => {
      if (event.target.closest('a')) setOpen(false);
    });
    document.addEventListener('click', event => {
      if (!event.target.closest('.nav-more')) setOpen(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !moreMenu.hidden) {
        setOpen(false);
        moreBtn.focus();
      }
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 820) setOpen(false);
    }, { passive: true });
  };

  const paintMore = () => {
    if (!moreBtn) return;
    moreBtn.querySelector('.nav-more-text').textContent = L[lang].more;
    moreBtn.setAttribute('aria-label', L[lang].more);
    moreMenu.querySelectorAll('[data-more-title]').forEach(el => {
      const dict = JSON.parse(el.dataset.moreTitle);
      el.textContent = dict[lang] || dict.kk;
    });
    moreMenu.querySelectorAll('[data-more-label]').forEach(el => {
      const dict = JSON.parse(el.dataset.moreLabel);
      el.querySelector('.nav-more-link-text').textContent = dict[lang] || dict.kk;
    });
  };

  // 8. Тіл ауыстырғышы (футерде).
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
    paintMore();
  };

  buildMore();
  apply();

  // 9. Шақыру сілтемесі (?ref=).
  try {
    const ref = new URLSearchParams(location.search).get('ref');
    if (ref) localStorage.setItem('sheshenRef', String(ref).trim().toUpperCase().slice(0, 12));
  } catch { /* localStorage қолжетімсіз болса өткізіп жібереміз */ }

  // 10. Қарапайым аналитика.
  try {
    const payload = JSON.stringify({ path: location.pathname });
    if (navigator.sendBeacon) navigator.sendBeacon('/api/metrics', new Blob([payload], { type: 'application/json' }));
    else fetch('/api/metrics', { method: 'POST', body: payload, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
  } catch { /* аналитика қолжетімсіз */ }

  // 11. Офлайн режим.
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
})();

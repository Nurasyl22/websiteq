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
      } catch {
        /* localStorage қолжетімсіз болса да дыбыс күйі жұмыс істей береді */
      }
      paintSound();
    });
  }
})();

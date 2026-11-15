/* Қолжетімділік (Фаза 7.3):
   - үлкен қаріп режимі (A+ батырмасы, localStorage)
   - жоғары контраст режимі
   - prefers-reduced-motion құрметтеу
   - пернетақтамен навигация: «негізгі мазмұнға өту» сілтемесі
   - сыртқы сілтемелерге aria белгісі */
(() => {
  const STORAGE = { large: 'sheshenLargeText', contrast: 'sheshenContrast' };
  const root = document.documentElement;

  const readFlag = key => {
    try { return localStorage.getItem(key) === 'on'; } catch { return false; }
  };
  const writeFlag = (key, on) => {
    try { localStorage.setItem(key, on ? 'on' : 'off'); } catch { /* localStorage жоқ */ }
  };

  // 1. Сақталған күйлерді қалпына келтіру.
  if (readFlag(STORAGE.large)) root.dataset.textSize = 'large';
  if (readFlag(STORAGE.contrast)) root.dataset.contrast = 'high';

  // 2. «Негізгі мазмұнға өту» сілтемесі (пернетақта пайдаланушылары үшін).
  const addSkipLink = () => {
    if (document.querySelector('.skip-link')) return;
    const main = document.querySelector('main');
    if (!main) return;
    if (!main.id) main.id = 'mainContent';
    const link = document.createElement('a');
    link.className = 'skip-link';
    link.href = `#${main.id}`;
    link.textContent = window.SheshenI18n?.t('accessibility.skip', 'Негізгі мазмұнға өту') || 'Негізгі мазмұнға өту';
    link.addEventListener('click', event => {
      event.preventDefault();
      main.setAttribute('tabindex', '-1');
      main.focus();
      main.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
    document.body.prepend(link);
  };

  // 3. Қолжетімділік батырмалары (үлкен қаріп + контраст).
  const addControls = () => {
    if (document.getElementById('a11yTools')) return;
    const tools = document.createElement('div');
    tools.id = 'a11yTools';
    tools.className = 'a11y-tools';
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', 'Қолжетімділік параметрлері');

    const large = document.createElement('button');
    large.type = 'button';
    large.className = 'a11y-btn';
    large.textContent = 'A+';
    large.dataset.a11y = 'large';
    const contrast = document.createElement('button');
    contrast.type = 'button';
    contrast.className = 'a11y-btn';
    contrast.textContent = '◐';
    contrast.dataset.a11y = 'contrast';

    const paint = () => {
      const largeOn = root.dataset.textSize === 'large';
      const contrastOn = root.dataset.contrast === 'high';
      large.setAttribute('aria-pressed', largeOn ? 'true' : 'false');
      large.title = largeOn ? 'Үлкен қаріп өшіру' : 'Үлкен қаріп қосу';
      large.setAttribute('aria-label', large.title);
      contrast.setAttribute('aria-pressed', contrastOn ? 'true' : 'false');
      contrast.title = contrastOn ? 'Жоғары контраст өшіру' : 'Жоғары контраст қосу';
      contrast.setAttribute('aria-label', contrast.title);
    };

    large.addEventListener('click', () => {
      const on = root.dataset.textSize !== 'large';
      if (on) root.dataset.textSize = 'large'; else delete root.dataset.textSize;
      writeFlag(STORAGE.large, on);
      paint();
    });
    contrast.addEventListener('click', () => {
      const on = root.dataset.contrast !== 'high';
      if (on) root.dataset.contrast = 'high'; else delete root.dataset.contrast;
      writeFlag(STORAGE.contrast, on);
      paint();
    });

    tools.append(large, contrast);
    document.body.append(tools);
    paint();
  };

  // 4. prefers-reduced-motion — CSS-те де ескеріледі, бірақ JS анимациялары үшін де белгі қоямыз.
  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const paintMotion = () => { root.dataset.motion = motionQuery?.matches ? 'reduce' : 'full'; };
  paintMotion();
  motionQuery?.addEventListener?.('change', paintMotion);

  // 5. Сыртқы сілтемелерге белгі (скринридер үшін).
  const markExternal = () => {
    document.querySelectorAll('a[target="_blank"]').forEach(link => {
      if (link.querySelector('.sr-only')) return;
      if (!link.rel.includes('noopener')) link.rel = `${link.rel} noopener`.trim();
      const marker = document.createElement('span');
      marker.className = 'sr-only';
      marker.textContent = ' (жаңа қойындыда ашылады)';
      link.append(marker);
    });
  };

  const init = () => {
    addSkipLink();
    addControls();
    markExternal();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

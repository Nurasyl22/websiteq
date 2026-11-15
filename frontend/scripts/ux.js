/* Фаза 7.5: офлайн күйі, skeleton және қате экрандары үшін көмекші.

   window.SheshenUX.skeleton(host, count)  — жүктелу кезіндегі сұлба
   window.SheshenUX.error(host, message)   — қате экраны (қайталау батырмасымен)
   window.SheshenUX.empty(host, title)     — бос күй картасы
   Офлайн болғанда жоғарыда баннер шығады. */
(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

  const notify = (host, html, className = '') => {
    if (!host) return;
    host.innerHTML = html;
    host.className = className ? `${host.className} ${className}`.trim() : host.className;
  };

  const api = {
    /** Жүктелу сұлбасын салады. */
    skeleton(host, lines = 3) {
      if (!host) return;
      const rows = Array.from({ length: lines }, (_, index) =>
        `<div class="skeleton skeleton-line ${index === 0 ? 'is-title' : index === lines - 1 ? 'is-short' : ''}"></div>`
      ).join('');
      host.innerHTML = `<div aria-busy="true" aria-live="polite"><span class="sr-only">Жүктеліп жатыр…</span>${rows}</div>`;
    },

    /** Қате экранын салады, «Қайталау» батырмасы onRetry-ді шақырады. */
    error(host, message = 'Деректі жүктеу мүмкін болмады.', onRetry = null) {
      notify(host, `
        <div class="error-state" role="alert">
          <h2>Қате болды</h2>
          <p>${esc(message)}</p>
          <button class="btn" type="button" data-retry>Қайталау</button>
        </div>`);
      const button = host?.querySelector('[data-retry]');
      if (button && onRetry) button.addEventListener('click', onRetry);
      else if (button) button.addEventListener('click', () => location.reload());
    },

    /** Бос күй картасы. */
    empty(host, title = 'Әзірге дерек жоқ', text = '', actionHtml = '') {
      notify(host, `
        <div class="empty-state-card">
          <strong>${esc(title)}</strong>
          ${text ? `<p>${esc(text)}</p>` : ''}
          ${actionHtml}
        </div>`);
    }
  };

  // ── Офлайн баннері ────────────────────────────────────────────────────
  const installOfflineBanner = () => {
    if (document.querySelector('.offline-banner')) return;
    const banner = document.createElement('div');
    banner.className = 'offline-banner';
    banner.hidden = true;
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.textContent = 'Интернет байланысы жоқ — кэштелген мазмұн көрсетіліп тұр.';
    document.body.prepend(banner);
    const paint = () => {
      banner.hidden = navigator.onLine !== false;
      if (!banner.hidden) {
        const main = document.querySelector('main');
        if (main) main.style.paddingTop = '38px';
      } else {
        const main = document.querySelector('main');
        if (main) main.style.paddingTop = '';
      }
    };
    window.addEventListener('online', paint);
    window.addEventListener('offline', paint);
    paint();
  };

  window.SheshenUX = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installOfflineBanner);
  else installOfflineBanner();
})();

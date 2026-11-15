(() => {
  const status = document.querySelector('#status');
  const dashboard = document.querySelector('#dashboard');
  const tbody = document.querySelector('#users');
  const search = document.querySelector('#search');
  const empty = document.querySelector('#empty');
  let accounts = [];
  const formatDate = value => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? '—' : new Intl.DateTimeFormat('kk-KZ', { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  };
  const render = () => {
    const query = search.value.trim().toLocaleLowerCase('kk');
    const visible = accounts.filter(account => `${account.name} ${account.email}`.toLocaleLowerCase('kk').includes(query));
    tbody.replaceChildren();
    for (const account of visible) {
      const row = document.createElement('tr');
      for (const value of [account.name, account.email, account.xp, `${account.runs} / 10`, `${account.best} / 10`, formatDate(account.createdAt)]) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      tbody.append(row);
    }
    empty.hidden = visible.length > 0;
  };
  search.addEventListener('input', render);
  document.querySelector('#logout').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    location.assign('/login.html');
  });
  fetch('/api/admin/overview', { credentials: 'same-origin', cache: 'no-store' })
    .then(async response => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Әкімші деректерін жүктеу мүмкін болмады.');
      return result;
    })
    .then(result => {
      accounts = result.users || [];
      document.querySelector('#totalUsers').textContent = result.totals?.users ?? accounts.length;
      document.querySelector('#totalXp').textContent = result.totals?.xp ?? 0;
      document.querySelector('#totalQuizzes').textContent = result.totals?.quizzes ?? 0;
      status.hidden = true;
      dashboard.hidden = false;
      render();

      // Беттер статистикасы
      fetch('/api/admin/metrics', { credentials: 'same-origin', cache: 'no-store' })
        .then(response => response.ok ? response.json() : null)
        .then(metrics => {
          if (!metrics) return;
          const card = document.createElement('section');
          card.className = 'metrics-card';
          card.innerHTML = '<div class="admin-list-head"><div><h2>Беттер статистикасы</h2><p>Соңғы 7 күндегі ашылулар: <strong>' + metrics.weekTotal + '</strong></p></div></div>'
            + '<ol class="metrics-list">' + ((metrics.today || []).length
              ? metrics.today.map(row => '<li><span>' + row.page.replace(/[<>&]/g, '') + '</span><b>' + row.count + '</b></li>').join('')
              : '<li class="metrics-empty">Бүгін әзірге дерек жоқ.</li>') + '</ol>';
          dashboard.append(card);
        })
        .catch(() => {});
    })
    .catch(error => {
      status.textContent = error.message;
      status.classList.add('is-error');
    });

  // ── Аудит-лог ──────────────────────────────────────────────────────
  const auditRows = document.querySelector('#auditRows');
  const auditEmpty = document.querySelector('#auditEmpty');
  const auditSearch = document.querySelector('#auditSearch');
  if (auditRows) {
    let entries = [];
    const ACTION_LABELS = {
      'content.update': 'Контент жаңартылды',
      'user.patch': 'Қолданушы өзгертілді',
      'user.delete': 'Қолданушы жойылды',
      'account.self_delete': 'Өз аккаунтын жойды'
    };
    const paint = () => {
      const query = (auditSearch?.value || '').trim().toLowerCase();
      const visible = entries.filter(entry => {
        if (!query) return true;
        return `${entry.actor?.email || ''} ${entry.action} ${entry.target || ''}`.toLowerCase().includes(query);
      });
      auditRows.replaceChildren();
      for (const entry of visible) {
        const row = document.createElement('tr');
        const when = document.createElement('td');
        when.textContent = entry.ts ? new Intl.DateTimeFormat('kk-KZ', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(entry.ts)) : '—';
        const who = document.createElement('td');
        who.textContent = entry.actor?.email || '—';
        const action = document.createElement('td');
        action.textContent = ACTION_LABELS[entry.action] || entry.action || '—';
        const target = document.createElement('td');
        target.textContent = entry.target || '—';
        const details = document.createElement('td');
        details.className = 'admin-audit-details';
        details.textContent = entry.details ? JSON.stringify(entry.details) : '';
        row.append(when, who, action, target, details);
        auditRows.append(row);
      }
      if (auditEmpty) auditEmpty.hidden = visible.length > 0;
    };
    auditSearch?.addEventListener('input', paint);
    fetch('/api/admin/audit?limit=100', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => (response.ok ? response.json() : null))
      .then(result => {
        entries = result?.entries || [];
        paint();
      })
      .catch(() => { if (auditEmpty) auditEmpty.hidden = false; });
  }
})();

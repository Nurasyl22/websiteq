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
})();

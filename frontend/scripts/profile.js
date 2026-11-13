(() => {
  const form = document.querySelector('#profileForm');
  if (!form) return;
  const message = document.querySelector('#profileMessage');
  const showMessage = (text, error = false) => {
    message.textContent = text;
    message.classList.toggle('is-error', error);
  };
  const dateInput = document.querySelector('#profileBirthDate');
  const initial = document.querySelector('#profileInitial');
  dateInput.max = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const updateInitial = () => {
    const firstLetter = document.querySelector('#profileName').value.trim().charAt(0);
    initial.textContent = firstLetter ? firstLetter.toLocaleUpperCase('kk-KZ') : '👤';
  };
  document.querySelector('#profileName').addEventListener('input', updateInitial);

  fetch('/api/auth/profile', { credentials: 'same-origin', cache: 'no-store' })
    .then(async response => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Профильді жүктеу мүмкін болмады.');
      document.querySelector('#profileEmail').textContent = result.email;
      if (result.refCode) {
        const host = document.querySelector('.account-profile-card');
        if (host && !document.querySelector('.referral-card')) {
          const card = document.createElement('section');
          card.className = 'referral-card';
          const link = location.origin + '/login.html?ref=' + encodeURIComponent(result.refCode);
          card.innerHTML = '<span class="dashboard-kicker">Досты шақыру</span><h2>Сілтемеңіз</h2>'
            + '<p>Сілтеме арқылы тіркелген дос үшін сізге <strong>50 XP</strong> қосылады.</p>'
            + '<div class="referral-row"><input id="referralLink" type="text" readonly value="' + link.replace(/"/g, '&quot;') + '"><button class="btn" type="button" id="copyReferral">Көшіру</button></div>'
            + '<p class="referral-count">Шақырған достарыңыз: <strong>' + (result.referrals || 0) + '</strong></p>';
          host?.after(card);
          const copyBtn = card.querySelector('#copyReferral');
          copyBtn.addEventListener('click', async () => {
            try {
              await navigator.clipboard.writeText(link);
              copyBtn.textContent = 'Көшірілді ✓';
            } catch {
              card.querySelector('#referralLink').select();
              copyBtn.textContent = 'Таңдап көшіріңіз';
            }
          });
        }
      }
      if (result.profile) {
        document.querySelector('#profileName').value = result.profile.name || '';
        document.querySelector('#profileGender').value = result.profile.gender || '';
        dateInput.value = result.profile.birthDate || '';
        updateInitial();
      }
    })
    .catch(error => showMessage(error.message || 'Серверге қосылмады.', true));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    showMessage('Сақталып жатыр…');
    try {
      const response = await fetch('/api/auth/profile', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: {
          name: document.querySelector('#profileName').value,
          gender: document.querySelector('#profileGender').value,
          birthDate: dateInput.value
        } })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Сақтау мүмкін болмады.');
      showMessage('Профиль сақталды.');
    } catch (error) { showMessage(error.message || 'Серверге қосылмады.', true); }
    finally { button.disabled = false; }
  });

  document.querySelector('#logoutButton').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    location.replace('login.html');
  });

  // Сынып коды (мұғалім/оқушы)
  (async () => {
    try {
      const response = await fetch('/api/classes', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      const card = document.createElement('section');
      card.className = 'class-card';
      const anchor = document.querySelector('.class-card') || document.querySelector('.account-profile-card');
      const title = '<span class="dashboard-kicker">Сынып</span>';
      if (data.isTeacher) {
        card.innerHTML = title + '<h2>Менің сыныптарым</h2>'
          + '<p>Сынып құрып, оқушыларға код беріңіз. Олар код арқылы қосылады.</p>'
          + '<form class="class-form" id="classForm"><input name="name" maxlength="60" placeholder="Сынып атауы, мысалы 9-А" required><button class="btn" type="submit">Сынып құру</button></form>'
          + '<div id="classList" class="class-list">' + ((data.mine || []).length
            ? data.mine.map(item => '<article class="class-item"><div><strong>' + item.name + '</strong><span class="class-code">' + item.code + '</span></div><span class="class-count">' + item.count + ' оқушы</span><span class="class-actions"><button class="text-link" type="button" data-view="' + item.code + '">Оқушылар →</button><button class="class-mini" type="button" data-link="' + item.code + '" title="Қосылу сілтемесін көшіру" aria-label="Қосылу сілтемесін көшіру">🔗</button><button class="class-mini class-mini-danger" type="button" data-delete="' + item.code + '" title="Сыныпты жою" aria-label="Сыныпты жою">×</button></span><div class="class-members" id="members-' + item.code + '" hidden></div></article>').join('')
            : '<p class="class-empty">Әзірге сынып жоқ.</p>') + '</div>';
      } else {
        card.innerHTML = title + '<h2>Сыныбым</h2>'
          + ((data.joined || []).length
            ? '<p>Қосылған сыныбыңыз: <strong>' + data.joined.map(item => item.name + ' (' + item.code + ')').join(', ') + '</strong></p>'
            : '<p>Мұғалім берген код арқылы сыныпқа қосылыңыз.</p>')
          + '<form class="class-form" id="joinForm"><input name="code" maxlength="12" placeholder="Сынып коды" required><button class="btn" type="submit">Қосылу</button></form>'
          + '<p class="class-note" id="classNote" role="status"></p>';
      }
      if (anchor) anchor.after(card);
      else document.querySelector('.profile-page')?.append(card);

      card.querySelector('#classForm')?.addEventListener('submit', async event => {
        event.preventDefault();
        const input = event.target.querySelector('input[name="name"]');
        const response = await fetch('/api/classes', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: input.value }) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) { alert(result.message || 'Сынып құру мүмкін болмады.'); return; }
        alert('Сынып құрылды. Код: ' + result.code + '\nОқушылар осы кодпен қосылады.');
        location.reload();
      });

      card.querySelector('#joinForm')?.addEventListener('submit', async event => {
        event.preventDefault();
        const input = event.target.querySelector('input[name="code"]');
        const note = card.querySelector('#classNote');
        const response = await fetch('/api/classes/join', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: input.value }) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) { note.textContent = result.message || 'Код қабылданбады.'; return; }
        note.textContent = '«' + result.name + '» сыныбына қосылдыңыз.';
      });

      card.querySelectorAll('[data-view]').forEach(button => {
        button.addEventListener('click', async () => {
          const code = button.getAttribute('data-view');
          const box = card.querySelector('#members-' + code);
          if (!box || !box.hidden) { if (box) box.hidden = true; return; }
          box.hidden = false;
          box.innerHTML = '<p class="class-note">Жүктелуде…</p>';
          const response = await fetch('/api/classes/' + encodeURIComponent(code), { credentials: 'same-origin', cache: 'no-store' });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) { box.innerHTML = '<p class="class-note">' + (result.message || 'Жүктеу мүмкін болмады.') + '</p>'; return; }
          box.innerHTML = (result.members || []).length
            ? '<ol class="class-members-list">' + result.members.map(member => '<li><span>' + member.name + '</span><b>' + member.xp + ' XP</b><small>🔥 ' + member.streak + '</small></li>').join('') + '</ol>'
            : '<p class="class-note">Әзірге оқушы қосылмаған.</p>';
        });
      });

      // Сыныпты жою
      card.querySelectorAll('[data-delete]').forEach(button => {
        button.addEventListener('click', async () => {
          const code = button.getAttribute('data-delete');
          if (!confirm('«' + code + '» сыныбын жою керек пе? Оқушылар тізімі де жойылады.')) return;
          const response = await fetch('/api/classes/' + encodeURIComponent(code), { method: 'DELETE', credentials: 'same-origin' });
          if (!response.ok) { alert('Жою мүмкін болмады.'); return; }
          button.closest('.class-item')?.remove();
        });
      });

      // Қосылу сілтемесін көшіру
      card.querySelectorAll('[data-link]').forEach(button => {
        button.addEventListener('click', async () => {
          const code = button.getAttribute('data-link');
          const url = location.origin + '/profile.html?class=' + encodeURIComponent(code);
          try {
            await navigator.clipboard.writeText(url);
            button.textContent = '✓';
            setTimeout(() => { button.textContent = '🔗'; }, 1600);
          } catch {
            prompt('Қосылу сілтемесін көшіріңіз:', url);
          }
        });
      });

      // ?class=CODE — автоматты қосылу
      const invite = new URLSearchParams(location.search).get('class');
      const joinForm = card.querySelector('#joinForm');
      if (invite && joinForm) {
        const input = joinForm.querySelector('input[name="code"]');
        if (input) input.value = invite.toUpperCase();
        joinForm.requestSubmit();
        history.replaceState(null, '', location.pathname);
      }
    } catch { /* сынып бөлімі қолжетімсіз */ }
  })();
})();

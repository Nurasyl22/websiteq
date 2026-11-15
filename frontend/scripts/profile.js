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

  // ── Аккаунтты және барлық деректерді жою ──────────────────────────
  // Растау: «ЖОЮ» деп жазу + (пароль бар болса) пароль НЕМЕСЕ Google credential.
  const deleteButton = document.querySelector('#deleteAccountButton');
  const deleteDialog = document.querySelector('#deleteAccountDialog');
  if (deleteButton && deleteDialog) {
    const confirmInput = document.querySelector('#deleteConfirmInput');
    const confirmButton = document.querySelector('#deleteConfirm');
    const cancelButton = document.querySelector('#deleteCancel');
    const passwordWrap = document.querySelector('#deletePasswordWrap');
    const passwordInput = document.querySelector('#deletePasswordInput');
    const googleWrap = document.querySelector('#deleteGoogleWrap');
    const dialogMessage = document.querySelector('#deleteDialogMessage');
    let hasPassword = false;
    let credential = '';
    const CONFIRM_WORD = 'ЖОЮ';

    const setDialogMessage = (text, error = false) => {
      dialogMessage.textContent = text;
      dialogMessage.classList.toggle('is-error', error);
    };
    const refreshConfirmState = () => {
      const typed = confirmInput.value.trim().toUpperCase() === CONFIRM_WORD;
      const hasVerifier = (hasPassword && passwordInput.value.length > 0) || Boolean(credential);
      confirmButton.disabled = !(typed && hasVerifier);
    };

    // Профиль жүктелгенде hasPassword мәнін аламыз.
    fetch('/api/auth/profile', { credentials: 'same-origin', cache: 'no-store' })
      .then(async response => (response.ok ? response.json() : null))
      .then(result => {
        hasPassword = Boolean(result && result.hasPassword);
        if (hasPassword) passwordWrap.hidden = false;
        else googleWrap.hidden = true;
      })
      .catch(() => {});

    deleteButton.addEventListener('click', () => {
      confirmInput.value = '';
      passwordInput.value = '';
      credential = '';
      setDialogMessage('');
      confirmButton.disabled = true;
      deleteDialog.showModal();
      confirmInput.focus();
    });

    cancelButton.addEventListener('click', () => deleteDialog.close());
    confirmInput.addEventListener('input', refreshConfirmState);
    passwordInput.addEventListener('input', refreshConfirmState);

    confirmButton.addEventListener('click', async () => {
      confirmButton.disabled = true;
      setDialogMessage('Жойылып жатыр…');
      try {
        const payload = { confirm: true };
        if (hasPassword && passwordInput.value) payload.password = passwordInput.value;
        else if (credential) payload.credential = credential;
        const response = await fetch('/api/auth/account', {
          method: 'DELETE', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || 'Аккаунтты жою мүмкін болмады.');
        setDialogMessage('Аккаунтыңыз жойылды. Бет жабылып жатыр…');
        // Барлық жергілікті көшірмелерді де тазалаймыз.
        try {
          for (const key of ['sheshenTheme', 'sheshenLang', 'sheshenSound', 'aiEffort', 'done', 'sheshenDaily', 'sheshenLearning', 'sheshenRef', 'sheshen-chats', 'sheshen-saved']) localStorage.removeItem(key);
        } catch { /* localStorage қолжетімсіз */ }
        setTimeout(() => location.replace('login.html'), 900);
      } catch (error) {
        setDialogMessage(error.message || 'Серверге қосылмады.', true);
        confirmButton.disabled = false;
      }
    });

    // Google растауы (пароль жоқ аккаунттар үшін).
    const setupGoogleDelete = async () => {
      if (hasPassword) return;
      try {
        const config = await (await fetch('/api/auth/config', { cache: 'no-store' })).json();
        if (!config.googleClientId || !window.google?.accounts?.id) return;
        window.google.accounts.id.initialize({
          client_id: config.googleClientId,
          callback: response => { credential = response.credential; refreshConfirmState(); }
        });
        window.google.accounts.id.renderButton(googleWrap, { type: 'standard', theme: 'outline', size: 'medium', shape: 'pill', text: 'continue_with' });
      } catch { /* Google жоқ болса пароль жолы қалады */ }
    };
    deleteDialog.addEventListener('toggle', () => { if (deleteDialog.open) setupGoogleDelete(); });
  }
})();

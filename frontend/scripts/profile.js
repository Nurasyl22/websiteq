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
})();

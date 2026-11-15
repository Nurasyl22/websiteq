(() => {
  const googleStep = document.querySelector('#googleStep');
  if (!googleStep) return;

  const loginForm = document.querySelector('#loginForm');
  const registerForm = document.querySelector('#registerForm');
  const resetForm = document.querySelector('#resetForm');
  const message = document.querySelector('#loginMessage');
  const hint = document.querySelector('#googleHint');
  let flow = 'login';
  let credential = '';
  let gmail = '';

  // Кіруден кейін қайда қайта ораламыз: `?next=/telegram.html?link=K7M2QX9B`.
  // Тек жергілікті жол қабылданады (ашық редиректке жол бермейміз).
  const afterAuth = () => {
    const next = new URLSearchParams(location.search).get('next') || '';
    if (next.startsWith('/') && !next.startsWith('//') && !next.includes('\\')) return next.slice(0, 512);
    return '/index.html';
  };
  const goAfterAuth = () => location.replace(afterAuth());

  const showMessage = (text, error = false) => {
    message.textContent = text;
    message.classList.toggle('is-error', error);
  };
  const hideForms = () => {
    loginForm.hidden = true;
    registerForm.hidden = true;
    resetForm.hidden = true;
    googleStep.hidden = false;
  };
  const request = async (url, body) => {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    } catch {
      throw new Error('Серверге қосылмады. Node.js серверінің іске қосылғанын тексеріңіз.');
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'Сұрауды орындау мүмкін болмады.');
    return result;
  };
  const setGoogleFlow = next => {
    flow = next;
    hideForms();
    message.textContent = '';
    document.querySelectorAll('.login-tab').forEach(tab => {
      tab.classList.toggle('is-active', tab.dataset.flow === (next === 'reset' ? 'login' : next));
    });
    const intro = {
      login: 'Google арқылы Gmail аккаунтыңызды растаңыз. Егер бұрын тіркелсеңіз, парольмен кіресіз.',
      register: 'Google арқылы Gmail-ды растаңыз. Жаңа аккаунт болса, пароль жасап тіркелесіз.',
      reset: 'Парольді жаңарту үшін алдымен тіркелген Gmail аккаунтыңызды растаңыз.'
    };
    document.querySelector('#loginIntro').textContent = intro[next];
  };

  fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' })
    .then(response => response.json())
    .then(session => { if (session.authenticated) goAfterAuth(); })
    .catch(() => {});

  document.querySelector('#registerBirthDate').max = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  document.querySelectorAll('.login-tab').forEach(tab => tab.addEventListener('click', () => setGoogleFlow(tab.dataset.flow)));
  document.querySelector('#forgotPassword').addEventListener('click', () => setGoogleFlow('reset'));
  document.querySelector('#backToLogin').addEventListener('click', () => setGoogleFlow('login'));

  const handleGoogleCredential = async response => {
    credential = response.credential;
    showMessage('Gmail аккаунты тексерілуде…');
    try {
      const result = await request('/api/auth/google', { credential });
      gmail = result.email;
      googleStep.hidden = true;
      if (result.status === 'registered') {
        if (flow === 'reset') {
          document.querySelector('#resetEmail').textContent = gmail;
          resetForm.hidden = false;
          showMessage('Аккаунтыңыз бұрын тіркелген. Жаңа пароль орнатыңыз.');
        } else {
          document.querySelector('#loginEmail').textContent = gmail;
          const usernameField = document.querySelector('#loginUsername');
          if (usernameField) usernameField.value = gmail;
          loginForm.hidden = false;
          showMessage('Бұл Gmail бұрын тіркелген. Парольмен кіріңіз.');
          document.querySelector('#loginPassword').focus();
        }
      } else if (flow === 'reset') {
        googleStep.hidden = false;
        showMessage('Бұл Gmail сайтта тіркелмеген. Алдымен тіркелу керек.', true);
      } else {
        document.querySelector('#registerEmail').textContent = gmail;
        registerForm.hidden = false;
        showMessage('Аккаунт табылмады. Жаңа пароль жасап тіркеліңіз.');
        document.querySelector('#registerPassword').focus();
      }
    } catch (error) { showMessage(error.message, true); }
  };

  const getGoogleConfig = async () => {
    try {
      const response = await fetch('/api/auth/config', { cache: 'no-store' });
      const config = await response.json();
      if (!config.googleClientId) {
        hint.textContent = 'Google кіруін қосу үшін backend/.env файлына GOOGLE_CLIENT_ID енгізіңіз.';
        return;
      }
      const waitForGoogle = setInterval(() => {
        if (!window.google?.accounts?.id) return;
        clearInterval(waitForGoogle);
        window.google.accounts.id.initialize({ client_id: config.googleClientId, callback: handleGoogleCredential });
        window.google.accounts.id.renderButton(document.querySelector('#googleButton'), {
          type: 'standard', theme: 'outline', size: 'large', shape: 'pill',
          text: 'continue_with', width: 280, locale: 'kk'
        });
        hint.textContent = '';
      }, 100);
      setTimeout(() => {
        clearInterval(waitForGoogle);
        if (!window.google?.accounts?.id && !hint.textContent) hint.textContent = 'Google кіру қызметі жүктелмеді. Интернетті тексеріп, бетті жаңартыңыз.';
      }, 10000);
    } catch { hint.textContent = 'Google кіру баптауын серверден ала алмадық.'; }
  };
  getGoogleConfig();

  loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = loginForm.querySelector('[type="submit"]');
    button.disabled = true;
    showMessage('Кіріп жатырсыз…');
    try {
      await request('/api/auth/login', { email: gmail, password: document.querySelector('#loginPassword').value, remember: document.querySelector('#rememberMe')?.checked !== false });
      goAfterAuth();
    } catch (error) { showMessage(error.message, true); }
    finally { button.disabled = false; }
  });

  registerForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = registerForm.querySelector('[type="submit"]');
    button.disabled = true;
    showMessage('Аккаунт жасалып жатыр…');
    try {
      await request('/api/auth/register', {
        credential,
        profile: {
          name: document.querySelector('#registerName').value,
          gender: document.querySelector('#registerGender').value,
          birthDate: document.querySelector('#registerBirthDate').value
        },
        password: document.querySelector('#registerPassword').value,
        passwordConfirm: document.querySelector('#registerPasswordConfirm').value,
        ref: (() => { try { return localStorage.getItem('sheshenRef') || ''; } catch { return ''; } })()
      });
      goAfterAuth();
    } catch (error) { showMessage(error.message, true); }
    finally { button.disabled = false; }
  });

  resetForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = resetForm.querySelector('[type="submit"]');
    button.disabled = true;
    showMessage('Жаңа пароль сақталып жатыр…');
    try {
      await request('/api/auth/reset-password', {
        credential,
        password: document.querySelector('#resetPassword').value,
        passwordConfirm: document.querySelector('#resetPasswordConfirm').value
      });
      goAfterAuth();
    } catch (error) { showMessage(error.message, true); }
    finally { button.disabled = false; }
  });
})();

/* Фаза 8: кері байланыс, шақыру және Telegram беттерінің логикасы. */
(() => {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const api = async (path, options = {}) => {
    const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Сервер қатесі.');
    return data;
  };

  // ── Кері байланыс ─────────────────────────────────────────────────────
  const feedbackForm = $('feedbackForm');
  if (feedbackForm) {
    const message = $('feedbackMessage');
    const counter = $('feedbackCounter');
    const status = $('feedbackStatus');
    const paint = () => {
      if (!counter) return;
      const length = message.value.length;
      counter.textContent = `${length} / 2000`;
      counter.classList.toggle('is-warn', length > 2000);
    };
    message?.addEventListener('input', paint);
    paint();

    feedbackForm.addEventListener('submit', async event => {
      event.preventDefault();
      const button = feedbackForm.querySelector('[type="submit"]');
      button.disabled = true;
      if (status) { status.textContent = 'Жіберіліп жатыр…'; status.classList.remove('is-error'); }
      try {
        const data = await api('/api/feedback', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: $('feedbackKind').value,
            message: message.value,
            email: $('feedbackEmail').value || null,
            page: location.pathname
          })
        });
        if (status) { status.textContent = data.message || 'Хабарламаңыз қабылданды. Рақмет!'; }
        feedbackForm.reset();
        paint();
      } catch (error) {
        if (status) { status.textContent = error.message; status.classList.add('is-error'); }
      } finally { button.disabled = false; }
    });
  }

  // ── Шақыру ────────────────────────────────────────────────────────────
  const inviteLink = $('inviteLink');
  if (inviteLink) {
    const message = $('inviteMessage');
    const setMessage = (text, error = false) => {
      if (!message) return;
      message.textContent = text;
      message.classList.toggle('is-error', error);
    };

    api('/api/auth/referrals')
      .then(data => {
        const link = data.inviteLink || `${location.origin}/login.html?ref=${data.refCode || ''}`;
        inviteLink.value = link;
        if ($('inviteCode')) $('inviteCode').textContent = data.refCode || '—';
        if ($('invitedTotal')) $('invitedTotal').textContent = data.totalInvited ?? 0;
        if ($('invitedToday')) $('invitedToday').textContent = `${data.todayCount ?? 0} / ${data.dailyCap ?? 5}`;
        if ($('earnedXp')) $('earnedXp').textContent = data.earnedXp ?? 0;
        const list = $('invitedList');
        if (list) {
          list.innerHTML = data.invitedNames?.length
            ? data.invitedNames.map(name => `<li>${esc(name)}</li>`).join('')
            : '<li class="fb">Әзірге ешкім шақырылмаған.</li>';
        }
        // Нативті бөлісу қолжетімді болса — батырманы көрсетеміз.
        if (navigator.share && $('shareNative')) $('shareNative').hidden = false;
      })
      .catch(error => setMessage(error.message, true));

    $('copyInvite')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(inviteLink.value);
        $('copyInvite').textContent = 'Көшірілді ✓';
      } catch {
        inviteLink.select();
        $('copyInvite').textContent = 'Таңдап көшіріңіз';
      }
    });

    const shareText = () => `«Шешен сөз» — қазақ шешендік өнері туралы оқу платформасы. Менің сілтемеммен тіркелсең, екеуімізге де XP беріледі: ${inviteLink.value}`;
    $('shareTelegram')?.addEventListener('click', () => {
      window.open(`https://t.me/share/url?url=${encodeURIComponent(inviteLink.value)}&text=${encodeURIComponent('«Шешен сөз» платформасына қосыл!')}`, '_blank', 'noopener');
    });
    $('shareWhatsapp')?.addEventListener('click', () => {
      window.open(`https://wa.me/?text=${encodeURIComponent(shareText())}`, '_blank', 'noopener');
    });
    $('shareNative')?.addEventListener('click', async () => {
      try { await navigator.share({ title: 'Шешен сөз', text: shareText(), url: inviteLink.value }); }
      catch { /* пайдаланушы бас тартты */ }
    });
  }

  // ── Telegram ──────────────────────────────────────────────────────────
  const telegramLinkButton = $('telegramLink');
  if (telegramLinkButton) {
    const message = $('telegramMessage');
    const setMessage = (text, error = false) => {
      if (!message) return;
      message.textContent = text;
      message.classList.toggle('is-error', error);
    };

    const loadState = () => {
      api('/api/auth/telegram')
        .then(data => {
          if (!data.configured) {
            if ($('telegramNotConfigured')) $('telegramNotConfigured').hidden = false;
            if ($('telegramContent')) $('telegramContent').hidden = true;
            return;
          }
          if ($('telegramNotConfigured')) $('telegramNotConfigured').hidden = true;
          if ($('telegramContent')) $('telegramContent').hidden = false;
          if (data.linked) {
            if ($('telegramLinked')) $('telegramLinked').hidden = false;
            if ($('telegramUnlinked')) $('telegramUnlinked').hidden = true;
            if ($('telegramUsername')) $('telegramUsername').textContent = data.username ? `@${data.username}` : 'байланысқан';
            if ($('prefDailyWord')) $('prefDailyWord').checked = data.dailyWord !== false;
            if ($('prefReminders')) $('prefReminders').checked = data.reminders !== false;
          } else {
            if ($('telegramLinked')) $('telegramLinked').hidden = true;
            if ($('telegramUnlinked')) $('telegramUnlinked').hidden = false;
          }
        })
        .catch(error => setMessage(error.message, true));
    };

    telegramLinkButton.addEventListener('click', async () => {
      telegramLinkButton.disabled = true;
      try {
        const data = await api('/api/auth/telegram/link', { method: 'POST' });
        if ($('telegramCodeBox')) $('telegramCodeBox').hidden = false;
        if ($('telegramCode')) $('telegramCode').textContent = data.code;
        if ($('telegramBotLink')) $('telegramBotLink').href = data.botUrl;
        setMessage(data.message);
      } catch (error) {
        setMessage(error.message, true);
      } finally { telegramLinkButton.disabled = false; }
    });

    $('telegramUnlink')?.addEventListener('click', async () => {
      if (!confirm('Telegram байланысын өшіргіңіз келе ме?')) return;
      try {
        await api('/api/auth/telegram', { method: 'DELETE' });
        setMessage('Байланыс өшірілді.');
        loadState();
      } catch (error) { setMessage(error.message, true); }
    });

    // Хабарлама баптаулары: өзгеріс бірден серверге жазылады.
    const savePrefs = async (patch, checkbox) => {
      if (checkbox) checkbox.disabled = true;
      try {
        const data = await api('/api/auth/telegram', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch)
        });
        if ($('prefDailyWord')) $('prefDailyWord').checked = data.dailyWord !== false;
        if ($('prefReminders')) $('prefReminders').checked = data.reminders !== false;
        setMessage('Баптау сақталды.');
      } catch (error) {
        // Сақтау сәтсіз болса, күйді серверден қайта аламыз.
        loadState();
        setMessage(error.message, true);
      } finally {
        if (checkbox) checkbox.disabled = false;
      }
    };
    $('prefDailyWord')?.addEventListener('change', event => savePrefs({ dailyWord: event.target.checked }, event.target));
    $('prefReminders')?.addEventListener('change', event => savePrefs({ reminders: event.target.checked }, event.target));

    loadState();
  }
})();

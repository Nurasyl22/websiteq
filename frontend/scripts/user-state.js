/* Қолданушы күйі: баптаулар мен чаттар аккаунтта (серверде) сақталады. */
(() => {
  const KEYS = { theme: 'sheshenTheme', lang: 'sheshenLang', sound: 'sheshenSound', aiEffort: 'aiEffort' };
  const state = {
    prefs: {},
    chats: null,
    ready: null,
    savePrefs(patch) {
      Object.assign(state.prefs, patch || {});
      Object.assign(pendingPrefs, patch || {});
      schedule();
    },
    saveChats(chats) {
      state.chats = chats;
      pendingChats = chats;
      schedule();
    }
  };

  let timer = null;
  let pendingPrefs = {};
  let pendingChats = null;

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 900);
  }

  async function flush() {
    timer = null;
    const body = {};
    if (Object.keys(pendingPrefs).length) body.prefs = { ...pendingPrefs };
    if (pendingChats) body.chats = pendingChats;
    pendingPrefs = {};
    pendingChats = null;
    if (!body.prefs && !body.chats) return;
    try {
      await fetch('/api/auth/state', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    } catch { /* желі жоқ — кейін қайта жіберіледі */ }
  }

  function apply(prefs) {
    if (!prefs || typeof prefs !== 'object') return;
    if (prefs.theme === 'light' || prefs.theme === 'dark') {
      document.documentElement.dataset.theme = prefs.theme;
      try { localStorage.setItem(KEYS.theme, prefs.theme); } catch { /* ignore */ }
    }
    if (['kk', 'ru', 'en'].includes(prefs.lang)) {
      try { localStorage.setItem(KEYS.lang, prefs.lang); } catch { /* ignore */ }
    }
    if (prefs.sound === 'on' || prefs.sound === 'off') {
      try { localStorage.setItem(KEYS.sound, prefs.sound); } catch { /* ignore */ }
      document.documentElement.dataset.sound = prefs.sound;
    }
    if (['low', 'medium', 'high'].includes(prefs.aiEffort)) {
      try { localStorage.setItem(KEYS.aiEffort, prefs.aiEffort); } catch { /* ignore */ }
    }
  }

  state.ready = fetch('/api/auth/state', { credentials: 'same-origin', cache: 'no-store' })
    .then(response => (response.ok ? response.json() : null))
    .then(data => {
      if (!data) return null;
      const prefs = data.prefs || {};
      if (Object.keys(prefs).length) apply(prefs);
      state.prefs = prefs;
      if (Array.isArray(data.chats) && data.chats.length) state.chats = data.chats;
      return data;
    })
    .catch(() => null);

  window.SheshenState = state;
})();

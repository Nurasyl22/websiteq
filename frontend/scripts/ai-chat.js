/* Шешен AI — чат тарихы және ықшам интерфейс. */
(() => {
  const $ = id => document.getElementById(id);
  const thread = $('thread');
  const input = $('prompt');
  const send = $('send');
  const mode = $('mode');
  const effort = $('effort');
  const historyList = $('historyList');
  const chatTitle = $('chatTitle');
  const welcome = $('welcome');
  const chips = $('chips');
  const sidebar = $('sidebar');
  const backdrop = $('backdrop');
  const openSidebar = $('openSidebar');
  const newChat = $('newChat');
  const clearAll = $('clearAll');

  const STORE = 'sheshenChats';
  const CURRENT = 'sheshenCurrentChat';
  const EFFORT_KEY = 'aiEffort';
  const MAX_CHATS = 30;

  const EFFORT_INFO = {
    low: 'Қысқа әрі жылдам жауап.',
    medium: 'Теңгерімді жауап.',
    high: 'Терең талдау — көбірек уақыт алады.'
  };

  const load = () => {
    try {
      const value = JSON.parse(localStorage.getItem(STORE) || '[]');
      return Array.isArray(value) ? value.filter(chat => chat && typeof chat.id === 'string') : [];
    } catch {
      return [];
    }
  };
  const persist = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(chats.slice(0, MAX_CHATS)));
      window.SheshenState?.saveChats(chats.slice(0, MAX_CHATS));
      if (currentId) localStorage.setItem(CURRENT, currentId);
      else localStorage.removeItem(CURRENT);
    } catch { /* localStorage қолжетімсіз */ }
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = text => esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

  let chats = load();
  let currentId = (() => { try { return localStorage.getItem(CURRENT) || null; } catch { return null; } })();
  let busy = false;

  const current = () => chats.find(chat => chat.id === currentId) || null;

  const closeSidebar = () => {
    sidebar.classList.remove('open');
    backdrop.classList.remove('show');
  };
  const openMobileSidebar = () => {
    sidebar.classList.add('open');
    backdrop.classList.add('show');
  };

  const renderHistory = () => {
    historyList.innerHTML = '';
    const sorted = [...chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!sorted.length) {
      historyList.innerHTML = '<li class="ai-empty">Әзірге чат жоқ</li>';
      return;
    }
    for (const chat of sorted) {
      const li = document.createElement('li');
      li.className = 'ai-hist' + (chat.id === currentId ? ' is-active' : '');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ai-hist-btn';
      btn.textContent = chat.title || 'Жаңа чат';
      btn.addEventListener('click', () => { currentId = chat.id; persist(); renderMessages(); renderHistory(); closeSidebar(); });
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'ai-hist-del';
      del.setAttribute('aria-label', 'Чатты жою');
      del.textContent = '×';
      del.addEventListener('click', event => {
        event.stopPropagation();
        chats = chats.filter(item => item.id !== chat.id);
        if (currentId === chat.id) currentId = chats[0]?.id || null;
        persist();
        renderMessages();
        renderHistory();
      });
      li.append(btn, del);
      historyList.append(li);
    }
  };

  const bubble = (role, text, typing = false) => {
    const row = document.createElement('div');
    row.className = 'ai-msg ' + role + (typing ? ' is-typing' : '');
    if (role === 'bot') {
      const avatar = document.createElement('div');
      avatar.className = 'ai-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent = '✦';
      row.append(avatar);
    }
    const box = document.createElement('div');
    box.className = 'ai-bubble';
    box.innerHTML = typing ? '<span class="ai-dots"><i></i><i></i><i></i></span>' : fmt(text);
    row.append(box);
    thread.append(row);
    thread.scrollTop = thread.scrollHeight;
    return box;
  };

  const renderMessages = () => {
    thread.innerHTML = '';
    const chat = current();
    if (!chat || !chat.messages.length) {
      thread.append(welcome);
      welcome.hidden = false;
      chips.hidden = false;
      chatTitle.textContent = 'Жаңа чат';
      return;
    }
    welcome.hidden = true;
    chips.hidden = true;
    chatTitle.textContent = chat.title || 'Чат';
    for (const message of chat.messages) bubble(message.role === 'user' ? 'user' : 'bot', message.text);
    thread.scrollTop = thread.scrollHeight;
  };

  const grow = () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 180) + 'px';
  };

  const showEffort = () => { $('effortNote').textContent = EFFORT_INFO[effort.value] || ''; };

  async function ask(text) {
    const prompt = String(text ?? input.value).trim();
    if (!prompt || busy) return;
    let chat = current();
    if (!chat) {
      chat = { id: uid(), title: prompt.slice(0, 64), createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
      chats.unshift(chat);
      currentId = chat.id;
    }
    busy = true;
    send.disabled = true;
    welcome.hidden = true;
    chips.hidden = true;
    input.value = '';
    grow();

    chat.messages.push({ role: 'user', text: prompt });
    chat.updatedAt = Date.now();
    if (!chat.title || chat.title === 'Жаңа чат') chat.title = prompt.slice(0, 64);
    chatTitle.textContent = chat.title;
    bubble('user', prompt);
    const bot = bubble('bot', '', true);

    const history = chat.messages
      .slice(0, -1)
      .slice(-8)
      .map(item => ({ role: item.role === 'user' ? 'user' : 'assistant', content: item.text }));

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, task: mode.value, effort: effort.value, history })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Қате болды. Қайталап көріңіз.');
      bot.parentElement.classList.remove('is-typing');
      bot.innerHTML = fmt(data.answer);
      chat.messages.push({ role: 'bot', text: data.answer });
    } catch (error) {
      bot.parentElement.classList.remove('is-typing');
      bot.parentElement.classList.add('err');
      bot.textContent = error.message;
    } finally {
      chat.updatedAt = Date.now();
      persist();
      renderHistory();
      busy = false;
      send.disabled = false;
      input.focus();
      thread.scrollTop = thread.scrollHeight;
    }
  }

  input.addEventListener('input', grow);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      ask();
    }
  });
  send.addEventListener('click', () => ask());

  mode.addEventListener('change', () => input.focus());
  effort.addEventListener('change', () => {
    showEffort();
    try { localStorage.setItem(EFFORT_KEY, effort.value); } catch { /* ignore */ }
  });

  newChat.addEventListener('click', () => {
    currentId = null;
    persist();
    chatTitle.textContent = 'Жаңа чат';
    renderMessages();
    renderHistory();
    closeSidebar();
    input.focus();
  });

  clearAll.addEventListener('click', () => {
    if (!chats.length) return;
    if (!confirm('Барлық чат тарихын жою керек пе?')) return;
    chats = [];
    currentId = null;
    persist();
    renderMessages();
    renderHistory();
  });

  openSidebar.addEventListener('click', openMobileSidebar);
  backdrop.addEventListener('click', closeSidebar);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSidebar(); });

  document.querySelectorAll('[data-prompt]').forEach(button => {
    button.addEventListener('click', () => {
      if (button.dataset.mode) mode.value = button.dataset.mode;
      input.value = button.dataset.prompt;
      grow();
      ask();
    });
  });

  try {
    const saved = localStorage.getItem(EFFORT_KEY);
    if (EFFORT_INFO[saved]) effort.value = saved;
  } catch { /* ignore */ }
  showEffort();

  const init = async () => {
    if (window.SheshenState) {
      await window.SheshenState.ready;
      if (Array.isArray(window.SheshenState.chats) && window.SheshenState.chats.length) {
        chats = window.SheshenState.chats;
      } else if (chats.length) {
        window.SheshenState.saveChats(chats);
      }
    }
    if (!currentId && chats.length) {
      currentId = [...chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0].id;
      persist();
    }
    renderHistory();
    renderMessages();
    const q = new URLSearchParams(location.search).get('q');
    if (q) {
      try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ }
      currentId = null;
      persist();
      renderMessages();
      renderHistory();
      ask(q.slice(0, 5000));
    }
  };
  init();
})();

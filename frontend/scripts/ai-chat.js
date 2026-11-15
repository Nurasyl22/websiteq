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

  // ── Фаза 6.1: дереккөз сілтемелері ───────────────────────────────────
  const renderSources = sources => {
    if (!Array.isArray(sources) || !sources.length) return '';
    const links = sources
      .filter(item => item && item.title && item.url)
      .map(item => `<a href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.title)}</a>`)
      .join(' · ');
    return links ? `<div class="ai-sources"><span>Дереккөз:</span> ${links}</div>` : '';
  };

  // ── Фаза 6.5: «Дұрыс емес жауап туралы хабарлау» ──────────────────────
  const appendReportButton = (bubbleEl, context) => {
    const bar = document.createElement('div');
    bar.className = 'ai-report-bar';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ai-report-btn';
    button.textContent = '⚑ Қате туралы хабарла';
    button.addEventListener('click', async () => {
      const reason = window.prompt('Бұл жауапта қандай қате бар? Қысқаша жазыңыз (кемінде 5 таңба):');
      if (!reason || reason.trim().length < 5) return;
      button.disabled = true;
      try {
        const response = await fetch('/api/ai/report', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: reason.trim(), answer: context.answer.slice(0, 4000), prompt: context.prompt.slice(0, 2000) })
        });
        if (!response.ok) throw new Error('Жіберілмеді.');
        button.textContent = '✓ Хабарланды. Рақмет!';
        button.classList.add('is-sent');
      } catch {
        button.textContent = 'Жіберу сәтсіз — қайталап көріңіз';
        button.disabled = false;
      }
    });
    bar.append(button);
    bubbleEl.parentElement.append(bar);
  };
  const inlineMd = text => text
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');

  const fmt = text => {
    // Фаза 6.3: дәлел құрылымы тегтерін түсті блоктарға айналдырамыз.
    const raw = esc(text);
    const withArgument = raw
      .replace(/&lt;thesis&gt;([\s\S]*?)&lt;\/thesis&gt;/g, '<div class="arg-block arg-thesis"><span class="arg-label">Тезис</span>$1</div>')
      .replace(/&lt;evidence&gt;([\s\S]*?)&lt;\/evidence&gt;/g, '<div class="arg-block arg-evidence"><span class="arg-label">Дәлел</span>$1</div>')
      .replace(/&lt;conclusion&gt;([\s\S]*?)&lt;\/conclusion&gt;/g, '<div class="arg-block arg-conclusion"><span class="arg-label">Қорытынды</span>$1</div>');
    const lines = withArgument.split('\n');
    let html = '';
    let list = null;
    const close = () => { if (list) { html += '</' + list + '>'; list = null; } };
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) { close(); continue; }
      if (/^###\s+/.test(line)) { close(); html += '<h4>' + inlineMd(line.replace(/^###\s+/, '')) + '</h4>'; continue; }
      if (/^#{1,2}\s+/.test(line)) { close(); html += '<h3>' + inlineMd(line.replace(/^#{1,2}\s+/, '')) + '</h3>'; continue; }
      if (/^[-*•]\s+/.test(line)) {
        if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; }
        html += '<li>' + inlineMd(line.replace(/^[-*•]\s+/, '')) + '</li>';
        continue;
      }
      if (/^\d+[.)]\s+/.test(line)) {
        if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; }
        html += '<li>' + inlineMd(line.replace(/^\d+[.)]\s+/, '')) + '</li>';
        continue;
      }
      if (/^---+$/.test(line)) { close(); html += '<hr>'; continue; }
      close();
      html += '<p>' + inlineMd(line) + '</p>';
    }
    close();
    return html;
  };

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
    box.innerHTML = typing ? '<span class="ai-dots"><i></i><i></i><i></i></span>' : (role === 'user' ? esc(text) : fmt(text));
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
        body: JSON.stringify({ prompt, task: mode.value, effort: effort.value, history, stream: true })
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || 'Қате болды. Қайталап көріңіз.');
      }
      bot.parentElement.classList.remove('is-typing');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let answer = '';
      let sources = [];
      let moderated = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const part of events) {
          const line = part.trim();
          if (!line.startsWith('data:')) continue;
          let payload;
          try { payload = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (payload.error) throw new Error(payload.error);
          if (payload.moderated) moderated = true;
          // Фаза 6.1: дереккөздер бөлек оқиға ретінде келеді.
          if (Array.isArray(payload.sources)) sources = payload.sources;
          if (payload.delta) {
            answer += payload.delta;
            bot.innerHTML = fmt(answer) + renderSources(sources);
            thread.scrollTop = thread.scrollHeight;
          }
        }
      }
      if (!answer.trim()) throw new Error('Бос жауап келді. Қайталап көріңіз.');
      bot.innerHTML = fmt(answer) + renderSources(sources);
      // Фаза 6.5: «Қате туралы хабарла» батырмасы (модерация жауабында керек емес).
      if (!moderated) appendReportButton(bot, { prompt, answer });
      chat.messages.push({ role: 'bot', text: answer });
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

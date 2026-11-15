/* Фаза 3: оқу функцияларының фронтенд логикасы.
   - Бүгін қайталайтын сұрақ саны (басты бет картасы)
   - «Саған ұсыныс» блогы (диагностика нәтижесі)
   - Флэшкарталар (білемін / білмеймін)
   - Қайталау беті (spaced repetition)
   - Байланыс графы (SVG, сыртқы кітапханасыз)
   - Уақыт сызығы және өңірлер картасы
   - Аудио: Web Speech параметрлері (жылдамдық, қайта ойнату)
*/
(() => {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const api = async (path, options = {}) => {
    const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Сервер қатесі.');
    return data;
  };

  // ── 1. Бүгін қайталайтын сұрақ картасы ────────────────────────────────
  const reviewCard = $('reviewTodayCard');
  if (reviewCard) {
    api('/api/auth/review/summary')
      .then(summary => {
        const due = Number(summary.due) || 0;
        reviewCard.hidden = false;
        const count = reviewCard.querySelector('[data-review-count]');
        if (count) count.textContent = due;
        reviewCard.classList.toggle('has-due', due > 0);
        const hint = reviewCard.querySelector('[data-review-hint]');
        if (hint) {
          hint.textContent = due > 0
            ? 'Қайталауға дайын. Бүгін бекітіп ал.'
            : 'Бүгін қайталайтын сұрақ жоқ. Жаңа тапсырма орында.';
        }
        const action = reviewCard.querySelector('[data-review-action]');
        if (action) action.href = due > 0 ? 'review.html' : 'oyin.html';
      })
      .catch(() => { reviewCard.hidden = true; });
  }

  // ── 2. «Саған ұсыныс» блогы ───────────────────────────────────────────
  const recommendBlock = $('recommendBlock');
  if (recommendBlock) {
    api('/api/auth/diagnostic')
      .then(data => {
        const list = data.recommendations || [];
        if (!list.length) return;
        recommendBlock.hidden = false;
        const topicBox = recommendBlock.querySelector('[data-recommend-list]');
        if (topicBox) {
          topicBox.innerHTML = list.map(item =>
            `<a class="recommend-item" href="${esc(item.page)}"><strong>${esc(item.label)}</strong><span>${esc(item.hint)}</span></a>`
          ).join('');
        }
        const weak = recommendBlock.querySelector('[data-weak-topics]');
        if (weak) {
          const topics = data.previous?.weakTopics || [];
          weak.textContent = topics.length ? 'Әлсіз тақырыптар: ' + topics.join(', ') : '';
          weak.hidden = !topics.length;
        }
      })
      .catch(() => { recommendBlock.hidden = true; });
  }

  // ── 3. Диагностикалық тест ────────────────────────────────────────────
  const diagnosticHost = $('diagnosticHost');
  if (diagnosticHost) {
    let questions = [];
    let index = 0;
    const answers = [];
    const message = $('diagnosticMessage');
    const progressFill = $('diagnosticProgress');

    const paint = () => {
      if (index >= questions.length) { finish(); return; }
      const question = questions[index];
      if (progressFill) progressFill.style.width = `${Math.round(index / questions.length * 100)}%`;
      diagnosticHost.innerHTML = `
        <div class="quiz-controls"><span class="ctx">Сұрақ ${index + 1} / ${questions.length}</span></div>
        <p class="q">${esc(question.prompt)}</p>
        <div class="diagnostic-options">
          ${question.options.map(option => `<button class="opt" type="button" data-option="${esc(option.id)}">${esc(option.label)}</button>`).join('')}
        </div>`;
      diagnosticHost.querySelectorAll('[data-option]').forEach(button => {
        button.addEventListener('click', () => {
          answers.push({ questionId: question.id, answerId: button.dataset.option });
          index += 1;
          paint();
        });
      });
    };

    const finish = async () => {
      if (message) message.textContent = 'Нәтиже есептеліп жатыр…';
      try {
        const result = await api('/api/auth/diagnostic', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers }) });
        const weak = result.weakTopics.length ? result.weakTopics.join(', ') : 'әлсіз тақырып жоқ';
        diagnosticHost.innerHTML = `
          <div class="diagnostic-result">
            <h2>Нәтиже: ${result.correct} / ${result.total}</h2>
            <p>Әлсіз тақырыптар: <strong>${esc(weak)}</strong></p>
            <div class="recommend-list">${result.recommendations.map(item =>
              `<a class="recommend-item" href="${esc(item.page)}"><strong>${esc(item.label)}</strong><span>${esc(item.hint)}</span></a>`
            ).join('')}</div>
            <a class="btn" href="index.html">Басты бетке →</a>
          </div>`;
        if (message) message.textContent = '';
      } catch (error) {
        if (message) message.textContent = error.message;
      }
    };

    api('/api/auth/diagnostic')
      .then(data => {
        questions = data.questions || [];
        if (!questions.length) { diagnosticHost.innerHTML = '<p class="fb">Сұрақтар табылмады.</p>'; return; }
        paint();
      })
      .catch(error => { diagnosticHost.innerHTML = `<p class="fb">${esc(error.message)}</p>`; });
  }

  // ── 4. Флэшкарталар ───────────────────────────────────────────────────
  const flashHost = $('flashcardHost');
  if (flashHost) {
    let cards = [];
    let position = 0;
    let flipped = false;
    const counter = $('flashcardCounter');
    const progressEl = $('flashcardProgress');

    const paintCard = () => {
      if (!cards.length) { flashHost.innerHTML = '<p class="fb">Карта табылмады.</p>'; return; }
      if (position >= cards.length) {
        flashHost.innerHTML = '<div class="flashcard-done"><h2>Барлық карта қаралды!</h2><p>Қайталауға жіберілген карталар «Қайталау» бөлімінде шығады.</p><a class="btn" href="review.html">Қайталауға өту →</a></div>';
        if (counter) counter.textContent = `${cards.length} / ${cards.length}`;
        return;
      }
      const card = cards[position];
      if (counter) counter.textContent = `${position + 1} / ${cards.length}`;
      if (progressEl) progressEl.style.width = `${Math.round(position / cards.length * 100)}%`;
      flashHost.innerHTML = `
        <div class="flashcard ${flipped ? 'is-flipped' : ''}" data-card>
          <span class="flashcard-kind">${card.kind === 'person' ? 'Тұлға' : 'Термин'}</span>
          <p class="flashcard-front">${esc(card.front)}</p>
          ${flipped ? `<p class="flashcard-back">${esc(card.back)}</p>` : '<p class="flashcard-hint">Жауабын көру үшін бас</p>'}
        </div>
        <div class="flashcard-actions">
          ${flipped
            ? `<button class="flashcard-btn is-unknown" type="button" data-answer="false">Білмеймін</button>
               <button class="flashcard-btn is-known" type="button" data-answer="true">Білемін</button>`
            : '<button class="btn" type="button" data-flip>Аудару</button>'}
        </div>`;
      flashHost.querySelector('[data-card]')?.addEventListener('click', () => { flipped = !flipped; paintCard(); });
      flashHost.querySelector('[data-flip]')?.addEventListener('click', () => { flipped = !flipped; paintCard(); });
      flashHost.querySelectorAll('[data-answer]').forEach(button => {
        button.addEventListener('click', async () => {
          const known = button.dataset.answer === 'true';
          try {
            await api('/api/auth/flashcards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardId: card.id, known }) });
          } catch { /* сақталмаса да жалғастырамыз */ }
          position += 1;
          flipped = false;
          paintCard();
        });
      });
    };

    const filterBox = $('flashcardFilter');
    const loadCards = () => {
      api('/api/auth/flashcards')
        .then(data => {
          cards = data.cards || [];
          const filter = filterBox?.value || 'all';
          if (filter === 'unknown') cards = cards.filter(card => !card.known);
          if (filter === 'new') cards = cards.filter(card => !card.seen);
          position = 0;
          flipped = false;
          paintCard();
          const summary = $('flashcardSummary');
          if (summary) summary.textContent = `Білемін: ${data.summary.known} · Білмеймін: ${data.summary.unknown}`;
        })
        .catch(error => { flashHost.innerHTML = `<p class="fb">${esc(error.message)}</p>`; });
    };
    filterBox?.addEventListener('change', loadCards);
    loadCards();
  }

  // ── 5. Қайталау беті ──────────────────────────────────────────────────
  const reviewHost = $('reviewHost');
  if (reviewHost) {
    let items = [];
    let position = 0;
    let answered = 0;
    let correctCount = 0;
    const statusEl = $('reviewStatus');
    const progressEl = $('reviewProgress');

    const paintReview = () => {
      if (position >= items.length) {
        reviewHost.innerHTML = `<div class="review-done"><h2>Қайталау аяқталды</h2><p>Дұрыс жауап: <strong>${correctCount} / ${answered}</strong></p><a class="btn" href="index.html">Басты бетке →</a></div>`;
        if (statusEl) statusEl.textContent = '';
        return;
      }
      const item = items[position];
      if (progressEl) progressEl.style.width = `${Math.round(position / items.length * 100)}%`;
      if (statusEl) statusEl.textContent = `${position + 1} / ${items.length}`;
      const options = item.options?.length
        ? item.options.map(option => `<button class="opt" type="button" data-review-option="${esc(option.id)}">${esc(option.label)}</button>`).join('')
        : '<p class="fb">Бұл сұрақтың нұсқалары табылмады. «Білдім» немесе «Білмедім» таңдаңыз.</p>';
      reviewHost.innerHTML = `
        <p class="q">${esc(item.prompt)}</p>
        ${item.context ? `<p class="ctx">${esc(item.context)}</p>` : ''}
        <div class="review-options">${options}</div>
        <div class="review-fallback">
          <button class="btn o" type="button" data-review-self="true">Білдім ✓</button>
          <button class="btn o" type="button" data-review-self="false">Білмедім ✗</button>
        </div>
        <p class="fb" id="reviewFeedback" role="status" aria-live="polite"></p>`;
      const feedback = $('reviewFeedback');
      const submit = async correct => {
        reviewHost.querySelectorAll('button').forEach(button => { button.disabled = true; });
        try {
          const result = await api('/api/auth/review', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ questionId: item.questionId, correct })
          });
          answered += 1;
          if (correct) correctCount += 1;
          if (feedback) {
            feedback.textContent = correct
              ? `Дұрыс! +${result.earned} XP. ${result.graduated ? 'Бұл сұрақ меңгерілді.' : 'Келесі қайталау жақындайды.'}`
              : 'Қате. Бұл сұрақ ертең қайта шығады.';
          }
          setTimeout(() => { position += 1; paintReview(); }, 650);
        } catch (error) {
          if (feedback) feedback.textContent = error.message;
          reviewHost.querySelectorAll('button').forEach(button => { button.disabled = false; });
        }
      };
      reviewHost.querySelectorAll('[data-review-option]').forEach(button => {
        button.addEventListener('click', () => {
          // Клиент дұрыс жауапты білмейді: таңдау серверге жіберіледі, ол өзі тексереді.
          submitSelected(button.dataset.reviewOption, button);
        });
      });
      function submitSelected(answerId, button) {
        button?.classList.add('sel');
        reviewHost.querySelectorAll('button').forEach(item => { item.disabled = true; });
        fetch('/api/auth/review', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ questionId: item.questionId, answerId })
        })
          .then(async response => {
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.message || 'Сақталмады.');
            answered += 1;
            const correct = result.correct === true;
            if (correct) correctCount += 1;
            if (feedback) {
              feedback.textContent = correct
                ? `Дұрыс! +${result.earned || 0} XP. ${result.graduated ? 'Бұл сұрақ меңгерілді.' : 'Келесі қайталау жақындайды.'}`
                : 'Қате. Бұл сұрақ ертең қайта шығады.';
            }
            setTimeout(() => { position += 1; paintReview(); }, 700);
          })
          .catch(error => {
            if (feedback) feedback.textContent = error.message;
            reviewHost.querySelectorAll('button').forEach(item => { item.disabled = false; });
          });
      }
      reviewHost.querySelectorAll('[data-review-self]').forEach(button => {
        button.addEventListener('click', () => submit(button.dataset.reviewSelf === 'true'));
      });
    };

    api('/api/auth/review')
      .then(data => {
        items = (data.items || []).map(item => ({ ...item, answerId: item.answerId || null }));
        if (!items.length) {
          reviewHost.innerHTML = '<div class="review-empty"><h2>Бүгін қайталайтын сұрақ жоқ 🎉</h2><p>Жаңа тапсырма орындап, кейін осында орал.</p><a class="btn" href="oyin.html">Ойынға өту →</a></div>';
          return;
        }
        paintReview();
      })
      .catch(error => { reviewHost.innerHTML = `<p class="fb">${esc(error.message)}</p><a class="btn" href="login.html">Кіру бетіне →</a>`; });
  }

  // ── 6. Байланыс графы (SVG, сыртқы кітапханасыз) ─────────────────────
  const graphHost = $('relationsGraph');
  if (graphHost) {
    let graph = { nodes: [], edges: [] };
    let activeType = 'all';
    const detail = $('graphDetail');

    const TYPE_COLORS = {
      'замандас': '#2f6fb2',
      'ұстаз-шәкірт': '#b8892a',
      'қарсылас': '#b23a3a',
      'туыс': '#3a8f6a',
      'ізбасар': '#6b5bb2'
    };

    const paintGraph = () => {
      const edges = activeType === 'all' ? graph.edges : graph.edges.filter(edge => edge.type === activeType);
      // Тек байланысы бар түйіндерді көрсетеміз (граф оқылымды болуы үшін).
      const used = new Set();
      edges.forEach(edge => { used.add(edge.from); used.add(edge.to); });
      const nodes = graph.nodes.filter(node => used.has(node.id));
      if (!nodes.length) {
        graphHost.innerHTML = '<p class="fb">Бұл сүзгіде байланыс жоқ.</p>';
        return;
      }

      // Шеңбер бойып орналастыру.
      const size = 640;
      const radius = size / 2 - 90;
      const center = size / 2;
      const positioned = new Map();
      nodes.forEach((node, index) => {
        const angle = (index / nodes.length) * Math.PI * 2 - Math.PI / 2;
        positioned.set(node.id, {
          ...node,
          x: center + Math.cos(angle) * radius,
          y: center + Math.sin(angle) * radius
        });
      });

      const edgeMarkup = edges.map(edge => {
        const from = positioned.get(edge.from);
        const to = positioned.get(edge.to);
        if (!from || !to) return '';
        const color = TYPE_COLORS[edge.type] || '#888';
        return `<line x1="${from.x.toFixed(1)}" y1="${from.y.toFixed(1)}" x2="${to.x.toFixed(1)}" y2="${to.y.toFixed(1)}" stroke="${color}" stroke-width="2" stroke-opacity=".55" />`;
      }).join('');

      const nodeMarkup = [...positioned.values()].map(node => `
        <g class="graph-node" data-slug="${esc(node.id)}" tabindex="0" role="button" aria-label="${esc(node.name)}">
          <circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="26" />
          <text x="${node.x.toFixed(1)}" y="${(node.y + 42).toFixed(1)}" text-anchor="middle">${esc(node.name.length > 16 ? node.name.slice(0, 15) + '…' : node.name)}</text>
        </g>`).join('');

      graphHost.innerHTML = `
        <svg viewBox="0 0 ${size} ${size}" class="graph-svg" role="img" aria-label="Тұлғалар арасындағы байланыс графы">
          ${edgeMarkup}${nodeMarkup}
        </svg>
        <div class="graph-legend">${Object.entries(TYPE_COLORS).map(([type, color]) =>
          `<button type="button" class="graph-legend-item ${activeType === type ? 'is-active' : ''}" data-graph-type="${type}"><span style="background:${color}"></span>${type}</button>`
        ).join('')}<button type="button" class="graph-legend-item ${activeType === 'all' ? 'is-active' : ''}" data-graph-type="all">Барлығы</button></div>`;

      graphHost.querySelectorAll('[data-graph-type]').forEach(button => {
        button.addEventListener('click', () => { activeType = button.dataset.graphType; paintGraph(); });
      });
      graphHost.querySelectorAll('.graph-node').forEach(node => {
        const open = () => {
          const slug = node.dataset.slug;
          const related = graph.edges.filter(edge => edge.from === slug || edge.to === slug);
          if (detail) {
            detail.hidden = false;
            detail.innerHTML = `<h3>${esc(node.querySelector('text').textContent)}</h3><ul>${
              related.map(edge => {
                const otherSlug = edge.from === slug ? edge.to : edge.from;
                const other = graph.nodes.find(item => item.id === otherSlug);
                return `<li><b>${esc(other?.name || otherSlug)}</b> — <em>${esc(edge.type)}</em><br><small>${esc(edge.note)}</small></li>`;
              }).join('') || '<li>Байланыс жоқ</li>'
            }</ul><a class="text-link" href="tulgalar/${esc(slug)}/index.html">Профильді ашу →</a>`;
          }
        };
        node.addEventListener('click', open);
        node.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
      });
    };

    api('/api/people/graph')
      .then(data => { graph = data; paintGraph(); })
      .catch(error => { graphHost.innerHTML = `<p class="fb">${esc(error.message)}</p>`; });
  }

  // ── 7. Уақыт сызығы және өңірлер ─────────────────────────────────────
  const timelineHost = $('peopleTimeline');
  if (timelineHost) {
    api('/api/people/timeline')
      .then(data => {
        timelineHost.innerHTML = (data.groups || []).map(group => `
          <section class="timeline-period">
            <h3>${esc(group.period)}</h3>
            <div class="timeline-people">
              ${group.people.map(person => `<a href="tulgalar/${esc(person.slug)}/index.html"><strong>${esc(person.name)}</strong><small>${esc(person.years)}</small></a>`).join('')}
            </div>
          </section>`).join('');
      })
      .catch(error => { timelineHost.innerHTML = `<p class="fb">${esc(error.message)}</p>`; });
  }

  const regionsHost = $('peopleRegions');
  if (regionsHost) {
    api('/api/people/regions')
      .then(data => {
        regionsHost.innerHTML = (data.regions || []).map(group => `
          <article class="region-group">
            <h3>${esc(group.region)} <small>${group.count}</small></h3>
            <ul>${group.people.map(person => `<li><a href="tulgalar/${esc(person.slug)}/index.html">${esc(person.name)}</a> <small>${esc(person.years)}</small></li>`).join('')}</ul>
          </article>`).join('');
      })
      .catch(error => { regionsHost.innerHTML = `<p class="fb">${esc(error.message)}</p>`; });
  }

  // ── 8. Аудио: Web Speech параметрлері ────────────────────────────────
  const speechPanel = $('speechControls');
  if (speechPanel) {
    const rateInput = $('speechRate');
    const rateLabel = $('speechRateLabel');
    const statusEl = $('speechStatus');
    const replayButton = $('speechReplay');
    let lastText = '';
    const voicesReady = () => typeof speechSynthesis !== 'undefined';
    const kkVoices = () => (voicesReady() ? speechSynthesis.getVoices().filter(voice => voice.lang.toLowerCase().startsWith('kk')) : []);

    const updateAvailability = () => {
      if (!voicesReady()) {
        if (statusEl) statusEl.textContent = 'Бұл браузерде дауыстау мүмкіндігі жоқ.';
        if (replayButton) replayButton.disabled = true;
        return;
      }
      const voices = kkVoices();
      if (statusEl) {
        statusEl.textContent = voices.length
          ? `Қазақша дауыс табылды: ${voices[0].name}`
          : 'Қазақша дауыс орнатылмаған. Браузердің орысша дауысымен оқылуы мүмкін — жүйеге kk-KZ дауысын қоссаңыз, дұрыс оқиды.';
      }
    };
    updateAvailability();
    if (voicesReady()) speechSynthesis.addEventListener?.('voiceschanged', updateAvailability);

    const rate = () => (rateInput ? Number(rateInput.value) : 1);
    const paintRate = () => { if (rateLabel) rateLabel.textContent = `${rate().toFixed(1)}×`; };
    rateInput?.addEventListener('input', paintRate);
    paintRate();

    const speak = text => {
      if (!voicesReady() || !text) return;
      speechSynthesis.cancel();
      lastText = text;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'kk-KZ';
      utterance.rate = rate();
      utterance.pitch = 0.95;
      const voices = kkVoices();
      if (voices[0]) utterance.voice = voices[0];
      utterance.onstart = () => { if (statusEl) statusEl.textContent = 'Оқылып жатыр…'; };
      utterance.onend = () => { updateAvailability(); };
      utterance.onerror = () => { if (statusEl) statusEl.textContent = 'Дауыстау кезінде қате болды. Қайта көріңіз.'; };
      speechSynthesis.speak(utterance);
    };

    replayButton?.addEventListener('click', () => speak(lastText));
    // Кез келген [data-speak] батырмасы жаңа параметрлермен оқылады.
    document.addEventListener('click', event => {
      const button = event.target.closest('[data-speak]');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      speak(button.dataset.speak || button.dataset.speakText || '');
    }, true);
  }
})();

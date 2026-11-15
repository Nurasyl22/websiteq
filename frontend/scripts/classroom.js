/* Фаза 5: мұғалім кабинеті және оқушы тапсырмаларының логикасы. */
(() => {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const api = async (path, options = {}) => {
    const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Сервер қатесі.');
    return data;
  };
  const KIND_LABELS = { quiz: 'Квиз', person: 'Тұлға оқу', debate: 'Дау кейсі', flashcards: 'Флэшкарталар' };
  const STATUS_LABELS = { pending: 'Орындалмаған', in_progress: 'Орындалып жатыр', done: 'Орындалды' };
  const KIND_PAGES = { quiz: 'oyin.html', person: 'tulga.html', debate: 'dau.html', flashcards: 'flashcards.html' };

  // ── Мұғалім кабинеті ──────────────────────────────────────────────────
  const classForm = $('classForm');
  if (classForm) {
    let currentClassId = null;
    const classList = $('classList');
    const classMessage = $('classMessage');
    const detail = $('classDetail');
    const roleHint = $('roleHint');

    const setMessage = (text, error = false) => {
      if (!classMessage) return;
      classMessage.textContent = text;
      classMessage.classList.toggle('is-error', error);
    };

    const loadClasses = async () => {
      try {
        const data = await api('/api/auth/classes');
        if (roleHint) {
          roleHint.textContent = data.role === 'admin'
            ? 'Сіз әкімшісіз: сынып құрып, мұғалім рөлін бере аласыз.'
            : data.role === 'teacher'
              ? 'Сіз мұғалімсіз: сынып құрып, тапсырма бере аласыз.'
              : 'Сіз оқушысыз. Сынып кодын алу үшін мұғаліміңізге хабарласыңыз.';
          roleHint.classList.toggle('is-error', data.role === 'student');
        }
        if (!data.classes.length) {
          classList.innerHTML = '<p class="fb">Әзірге сынып жоқ. Жоғарыдан жаңа сынып құрыңыз.</p>';
          detail.hidden = true;
          return;
        }
        classList.innerHTML = data.classes.map(item => `
          <button class="class-card ${item.id === currentClassId ? 'is-active' : ''}" type="button" data-class="${esc(item.id)}">
            <strong>${esc(item.name)}</strong>
            <small>${esc(item.school || 'Мектеп көрсетілмеген')}</small>
            ${item.joinCode ? `<code>${esc(item.joinCode)}</code>` : ''}
            <small>Оқушы: ${item.memberCount ?? 0} · Тапсырма: ${item.assignmentCount ?? 0}</small>
          </button>`).join('');
        classList.querySelectorAll('[data-class]').forEach(button => {
          button.addEventListener('click', () => openClass(button.dataset.class));
        });
        if (!currentClassId) openClass(data.classes[0].id);
      } catch (error) {
        classList.innerHTML = `<p class="fb">${esc(error.message)}</p>`;
      }
    };

    const openClass = async classId => {
      currentClassId = classId;
      classList.querySelectorAll('[data-class]').forEach(button => {
        button.classList.toggle('is-active', button.dataset.class === classId);
      });
      detail.hidden = false;
      try {
        const data = await api(`/api/auth/classes/${encodeURIComponent(classId)}`);
        $('classDetailName').textContent = data.class.name;
        $('classJoinCode').textContent = data.class.joinCode || '—';
        $('exportCsv').href = `/api/auth/classes/${encodeURIComponent(classId)}/export.csv`;
        $('classLeague').href = `league.html?class=${encodeURIComponent(classId)}`;
        $('classStats').innerHTML = `
          <div><span>Оқушы</span><strong>${data.stats.members}</strong></div>
          <div><span>Бүгін белсенді</span><strong>${data.stats.activeToday}</strong></div>
          <div><span>Орташа XP</span><strong>${data.stats.averageXp}</strong></div>`;
        const body = $('rosterBody');
        if (!data.rows.length) {
          body.innerHTML = '<tr><td colspan="8" class="fb">Әзірге оқушы қосылмаған. Кодты оқушыларға беріңіз.</td></tr>';
        } else {
          body.innerHTML = data.rows.map(row => `
            <tr class="${row.activeToday ? 'is-active' : ''}">
              <td>${esc(row.name)}</td>
              <td>${row.xp}</td>
              <td>${row.runs}</td>
              <td>${row.best}/10</td>
              <td>🔥 ${row.streak}</td>
              <td>${row.weeklyXp}</td>
              <td>${esc(row.lastActiveDate || '—')}</td>
              <td><button class="teacher-remove" type="button" data-remove="${esc(row.sub)}" aria-label="${esc(row.name)}-ды сыныптан шығару">Шығару</button></td>
            </tr>`).join('');
          body.querySelectorAll('[data-remove]').forEach(button => {
            button.addEventListener('click', async () => {
              if (!confirm('Бұл оқушыны сыныптан шығарғыңыз келе ме?')) return;
              try {
                await api(`/api/auth/classes/${encodeURIComponent(classId)}/${encodeURIComponent(button.dataset.remove)}`, { method: 'DELETE' });
                openClass(classId);
                loadClasses();
              } catch (error) { setMessage(error.message, true); }
            });
          });
        }
        $('weakTopics').innerHTML = data.weakTopics.length
          ? data.weakTopics.map(item => `<span class="weak-topic"><b>${esc(item.topic)}</b> — ${item.count} оқушы</span>`).join('')
          : '<p class="fb">Әзірге диагностика деректері жоқ.</p>';
        loadAssignments(classId);
      } catch (error) {
        detail.hidden = true;
        setMessage(error.message, true);
      }
    };

    const loadAssignments = async classId => {
      const host = $('assignmentList');
      if (!host) return;
      try {
        // Мұғалім өз сыныбының тапсырмаларын ?class= арқылы алады.
        const list = await api(`/api/auth/assignments?class=${encodeURIComponent(classId)}`);
        const mine = list.assignments.filter(item => item.classId === classId);
        host.innerHTML = mine.length ? mine.map(item => `
          <article class="assignment-card">
            <header>
              <div><span class="assignment-kind">${esc(KIND_LABELS[item.kind] || item.kind)}</span> <strong>${esc(item.title)}</strong></div>
              <small class="${item.overdue ? 'assignment-due is-overdue' : 'assignment-due'}">${item.dueAt ? 'Мерзімі: ' + esc(new Intl.DateTimeFormat('kk-KZ', { dateStyle: 'medium' }).format(new Date(item.dueAt))) : 'Мерзімсіз'}</small>
            </header>
            ${item.instructions ? `<p>${esc(item.instructions)}</p>` : ''}
            <div class="assignment-actions">
              <a class="btn o" href="${esc(KIND_PAGES[item.kind] || 'oyin.html')}">Ашу</a>
              <button type="button" data-delete-assignment="${esc(item.id)}">Өшіру</button>
            </div>
          </article>`).join('') : '<p class="fb">Әзірге тапсырма берілмеген.</p>';
        host.querySelectorAll('[data-delete-assignment]').forEach(button => {
          button.addEventListener('click', async () => {
            if (!confirm('Тапсырманы өшіргіңіз келе ме?')) return;
            try {
              await api(`/api/auth/classes/${encodeURIComponent(classId)}/${encodeURIComponent(button.dataset.deleteAssignment)}`, { method: 'DELETE' });
              loadAssignments(classId);
              loadClasses();
            } catch (error) { setMessage(error.message, true); }
          });
        });
      } catch (error) {
        host.innerHTML = `<p class="fb">${esc(error.message)}</p>`;
      }
    };

    classForm.addEventListener('submit', async event => {
      event.preventDefault();
      const button = classForm.querySelector('[type="submit"]');
      button.disabled = true;
      setMessage('Сынып құрылып жатыр…');
      try {
        const data = await api('/api/auth/classes', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: $('className').value, school: $('classSchool').value })
        });
        setMessage(`Сынып құрылды. Қосу коды: ${data.class.joinCode}`);
        $('className').value = '';
        $('classSchool').value = '';
        currentClassId = data.class.id;
        loadClasses();
      } catch (error) { setMessage(error.message, true); }
      finally { button.disabled = false; }
    });

    $('copyJoinCode')?.addEventListener('click', async () => {
      const code = $('classJoinCode').textContent.trim();
      try {
        await navigator.clipboard.writeText(code);
        $('copyJoinCode').textContent = 'Көшірілді ✓';
      } catch { $('copyJoinCode').textContent = 'Қолмен көшіріңіз'; }
    });

    $('assignmentForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      if (!currentClassId) return setMessage('Алдымен сынып таңдаңыз.', true);
      const button = event.target.querySelector('[type="submit"]');
      button.disabled = true;
      const message = $('assignmentMessage');
      if (message) message.textContent = 'Сақталып жатыр…';
      try {
        const dueDate = $('assignmentDue').value;
        await api(`/api/auth/classes/${encodeURIComponent(currentClassId)}/assignments`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: $('assignmentKind').value,
            title: $('assignmentTitle').value,
            targetRef: $('assignmentTarget').value || null,
            dueAt: dueDate ? `${dueDate}T23:59:00.000Z` : null,
            instructions: $('assignmentInstructions').value
          })
        });
        if (message) message.textContent = 'Тапсырма берілді.';
        $('assignmentTitle').value = '';
        $('assignmentInstructions').value = '';
        loadAssignments(currentClassId);
        loadClasses();
      } catch (error) { if (message) message.textContent = error.message; }
      finally { button.disabled = false; }
    });

    loadClasses();
  }

  // ── Оқушы тапсырмалары ────────────────────────────────────────────────
  const joinForm = $('joinForm');
  if (joinForm) {
    const joinMessage = $('joinMessage');
    const host = $('assignmentHost');

    const loadAssignments = async () => {
      try {
        const data = await api('/api/auth/assignments');
        if (!data.assignments.length) {
          host.innerHTML = '<p class="fb">Әзірге тапсырма жоқ. Сынып кодын енгізіп, мұғалімнің тапсырмасын күтіңіз.</p>';
          return;
        }
        host.innerHTML = data.assignments.map(item => `
          <article class="student-assignment ${item.status === 'done' ? 'is-done' : ''} ${item.overdue ? 'is-overdue' : ''}">
            <header>
              <div><span class="assignment-kind">${esc(KIND_LABELS[item.kind] || item.kind)}</span> <strong>${esc(item.title)}</strong></div>
              <span class="status-pill is-${item.status === 'done' ? 'done' : item.status === 'in_progress' ? 'progress' : 'pending'}">${esc(STATUS_LABELS[item.status] || item.status)}</span>
            </header>
            <small>${esc(item.className)} · ${esc(item.teacherName)}${item.dueAt ? ' · мерзімі: ' + esc(new Intl.DateTimeFormat('kk-KZ', { dateStyle: 'medium' }).format(new Date(item.dueAt))) : ''}</small>
            ${item.instructions ? `<p>${esc(item.instructions)}</p>` : ''}
            ${item.overdue ? '<p class="assignment-due is-overdue">Мерзімі өтті — мұғалімге хабарласыңыз.</p>' : ''}
            <div class="assignment-actions">
              <a class="btn o" href="${esc(KIND_PAGES[item.kind] || 'oyin.html')}">Орындауға өту</a>
              ${item.status !== 'done' ? `<button type="button" data-complete="${esc(item.id)}">Орындалды деп белгілеу</button>` : ''}
            </div>
          </article>`).join('');
        host.querySelectorAll('[data-complete]').forEach(button => {
          button.addEventListener('click', async () => {
            button.disabled = true;
            try {
              await api('/api/auth/assignments', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ assignmentId: button.dataset.complete, status: 'done' })
              });
              loadAssignments();
            } catch (error) {
              if (joinMessage) { joinMessage.textContent = error.message; joinMessage.classList.add('is-error'); }
              button.disabled = false;
            }
          });
        });
      } catch (error) {
        host.innerHTML = `<p class="fb">${esc(error.message)}</p>`;
      }
    };

    joinForm.addEventListener('submit', async event => {
      event.preventDefault();
      const button = joinForm.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        const data = await api('/api/auth/classes/join', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: $('joinCode').value })
        });
        if (joinMessage) {
          joinMessage.textContent = data.alreadyMember
            ? `Сіз «${data.class.name}» сыныбындасыз.`
            : `«${data.class.name}» сыныбына қосылдыңыз. Мұғалім: ${data.teacher}.`;
          joinMessage.classList.remove('is-error');
        }
        const privacyBox = $('joinPrivacy');
        if (privacyBox && data.privacy) {
          privacyBox.hidden = false;
          privacyBox.innerHTML = `
            <h3>Қандай дерегіңіз көрінеді?</h3>
            <p><strong>Мұғалім көреді:</strong> ${data.privacy.teacherSees.map(esc).join(', ')}.</p>
            <p class="no-see"><strong>Мұғалім көрмейді:</strong> ${data.privacy.teacherDoesNotSee.map(esc).join(', ')}.</p>`;
        }
        loadAssignments();
      } catch (error) {
        if (joinMessage) { joinMessage.textContent = error.message; joinMessage.classList.add('is-error'); }
      } finally { button.disabled = false; }
    });

    loadAssignments();
  }
})();

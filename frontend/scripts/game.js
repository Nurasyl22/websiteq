/* Фаза 4: ойын және мотивация модулі.
   - Жетістік белгілері
   - Сынып/мектеп лигасы
   - Дуэль (SSE)
   - Шешендік жарыс
   - Би рөлінде: тармақталған кейстер
   - QR код (сыртқы кітапханасыз)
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

  // ── 1. Жетістік белгілері ─────────────────────────────────────────────
  const badgeHost = $('badgeHost');
  if (badgeHost) {
    api('/api/auth/badges')
      .then(data => {
        const earned = data.badges.filter(badge => badge.earned);
        const summary = $('badgeSummary');
        if (summary) summary.textContent = `${earned.length} / ${data.badges.length} белгі`;
        badgeHost.innerHTML = data.badges.map(badge => `
          <article class="badge-card ${badge.earned ? 'is-earned' : ''}">
            <span class="badge-icon" aria-hidden="true">${esc(badge.icon)}</span>
            <strong>${esc(badge.title)}</strong>
            <small>${esc(badge.description)}</small>
            ${badge.earned ? `<span class="badge-date">${esc(new Intl.DateTimeFormat('kk-KZ', { dateStyle: 'short' }).format(new Date(badge.awardedAt)))}</span>` : ''}
          </article>`).join('');
        if (data.newlyAwarded?.length) {
          const toast = $('badgeToast');
          if (toast) {
            toast.hidden = false;
            toast.textContent = `Жаңа белгі: ${data.newlyAwarded.map(item => item.title).join(', ')}`;
          }
        }
      })
      .catch(error => { badgeHost.innerHTML = `<p class="fb">${esc(error.message)}</p>`; });
  }

  // ── 2. Лига ───────────────────────────────────────────────────────────
  const leagueBody = $('leagueBody');
  if (leagueBody) {
    const params = new URLSearchParams(location.search);
    const classId = params.get('class') || '';
    api('/api/auth/league' + (classId ? `?class=${encodeURIComponent(classId)}` : ''))
      .then(data => {
        const weekEl = $('leagueWeek');
        if (weekEl) weekEl.textContent = data.week;
        if (!data.members.length) {
          leagueBody.innerHTML = '<tr><td colspan="4" class="fb">Әзірге нәтиже жоқ. Бірінші болып жина!</td></tr>';
          return;
        }
        leagueBody.innerHTML = data.members.map(member => `
          <tr class="${member.me ? 'is-me' : ''} ${member.rank <= 3 ? 'league-top3' : ''}">
            <td class="league-rank">${member.rank}</td>
            <td>${esc(member.name)}${member.me ? ' <small>(сіз)</small>' : ''}</td>
            <td>🔥 ${member.streak}</td>
            <td class="league-xp">${member.weeklyXp} XP</td>
          </tr>`).join('');
      })
      .catch(error => { leagueBody.innerHTML = `<tr><td colspan="4" class="fb">${esc(error.message)}</td></tr>`; });
  }

  // ── 3. Дуэль ──────────────────────────────────────────────────────────
  const duelHost = $('duelHost');
  if (duelHost) {
    let roomCode = sessionStorage.getItem('duelRoom') || '';
    let questions = [];
    let index = 0;
    let eventSource = null;
    const statusEl = $('duelStatus');
    const mySide = () => sessionStorage.getItem('duelSide') || 'host';

    const setStatus = text => { if (statusEl) statusEl.textContent = text; };

    const paintPlayers = state => {
      const hostEl = $('duelHostPlayer');
      const guestEl = $('duelGuestPlayer');
      if (hostEl) {
        hostEl.querySelector('strong').textContent = state.host.score;
        hostEl.querySelector('[data-name]').textContent = state.host.name;
        hostEl.classList.toggle('is-ready', Boolean(state.host.ready));
      }
      if (guestEl) {
        if (state.guest) {
          guestEl.hidden = false;
          guestEl.querySelector('strong').textContent = state.guest.score;
          guestEl.querySelector('[data-name]').textContent = state.guest.name;
          guestEl.classList.toggle('is-ready', Boolean(state.guest.ready));
        } else {
          guestEl.hidden = true;
        }
      }
    };

    const connect = code => {
      eventSource?.close();
      eventSource = new EventSource(`/api/duel/${encodeURIComponent(code)}/events`);
      eventSource.addEventListener('state', event => handleState(JSON.parse(event.data)));
      eventSource.addEventListener('joined', event => handleState(JSON.parse(event.data)));
      eventSource.addEventListener('started', event => { handleState(JSON.parse(event.data)); startQuestions(); });
      eventSource.addEventListener('next', event => handleState(JSON.parse(event.data)));
      eventSource.addEventListener('answer', event => handleState(JSON.parse(event.data)));
      eventSource.onerror = () => setStatus('Байланыс үзілді. Бетті жаңартыңыз.');
    };

    const handleState = state => {
      paintPlayers(state);
      if (state.status === 'finished') {
        const winner = state.host.score === state.guest?.score
          ? 'Тең ойын!'
          : (state.host.score > (state.guest?.score || 0) ? state.host.name : state.guest.name) + ' жеңді!';
        setStatus(winner);
        duelHost.innerHTML = `<div class="duel-result">
          <h2>Дуэль аяқталды</h2>
          <p class="contest-score">${state.host.score} : ${state.guest?.score ?? 0}</p>
          <p>${esc(winner)}</p>
          <a class="btn" href="duel.html">Жаңа дуэль →</a></div>`;
        eventSource?.close();
      }
    };

    const startQuestions = async () => {
      try {
        const data = await api(`/api/duel/${encodeURIComponent(roomCode)}/questions`);
        questions = data.questions;
        index = 0;
        paintQuestion();
      } catch (error) { setStatus(error.message); }
    };

    const paintQuestion = () => {
      if (index >= questions.length) { setStatus('Барлық сұраққа жауап бердіңіз. Қарсыласты күтіңіз…'); duelHost.innerHTML = '<p class="duel-status">Қарсыласты күтіп тұрмыз…</p>'; return; }
      const question = questions[index];
      setStatus(`Сұрақ ${index + 1} / ${questions.length}`);
      duelHost.innerHTML = `
        <p class="q">${esc(question.prompt)}</p>
        ${question.context ? `<p class="ctx">${esc(question.context)}</p>` : ''}
        <div class="quiz-options">${question.options.map(option =>
          `<button class="opt" type="button" data-duel-option="${esc(option.id)}">${esc(option.label)}</button>`).join('')}</div>
        <p class="fb" id="duelFeedback" role="status" aria-live="polite"></p>`;
      duelHost.querySelectorAll('[data-duel-option]').forEach(button => {
        button.addEventListener('click', async () => {
          duelHost.querySelectorAll('button').forEach(item => { item.disabled = true; });
          try {
            const result = await api(`/api/duel/${encodeURIComponent(roomCode)}/answer`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ questionIndex: index, answerId: button.dataset.duelOption })
            });
            const feedback = $('duelFeedback');
            if (feedback) feedback.textContent = result.correct ? 'Дұрыс! ✓' : 'Қате ✗';
            index += 1;
            setTimeout(paintQuestion, 800);
          } catch (error) { setStatus(error.message); }
        });
      });
    };

    const createButton = $('duelCreate');
    createButton?.addEventListener('click', async () => {
      try {
        const data = await api('/api/duel', { method: 'POST' });
        roomCode = data.roomCode;
        sessionStorage.setItem('duelRoom', roomCode);
        sessionStorage.setItem('duelSide', 'host');
        const box = $('duelCodeBox');
        if (box) {
          box.hidden = false;
          box.querySelector('[data-code]').textContent = roomCode;
        }
        setStatus('Кодты досыңызға жіберіңіз. Қосылған соң «Бастау» басыңыз.');
        connect(roomCode);
      } catch (error) { setStatus(error.message); }
    });

    const copyButton = $('duelCopy');
    copyButton?.addEventListener('click', async () => {
      const code = box => box.querySelector('[data-code]').textContent;
      const target = $('duelCodeBox');
      try {
        await navigator.clipboard.writeText(code(target));
        copyButton.textContent = 'Көшірілді ✓';
      } catch { copyButton.textContent = 'Қолмен көшіріңіз'; }
    });

    const joinButton = $('duelJoin');
    joinButton?.addEventListener('click', async () => {
      const input = $('duelJoinCode');
      const value = (input?.value || '').trim().toUpperCase();
      if (!value) return setStatus('Бөлме кодын енгізіңіз.');
      try {
        await api(`/api/duel/${encodeURIComponent(value)}/join`, { method: 'POST' });
        roomCode = value;
        sessionStorage.setItem('duelRoom', roomCode);
        sessionStorage.setItem('duelSide', 'guest');
        setStatus('Бөлмеге қосылдыңыз. Басталуын күтіңіз…');
        connect(roomCode);
      } catch (error) { setStatus(error.message); }
    });

    const startButton = $('duelStart');
    startButton?.addEventListener('click', async () => {
      try {
        await api(`/api/duel/${encodeURIComponent(roomCode)}/start`, { method: 'POST' });
        startQuestions();
      } catch (error) { setStatus(error.message); }
    });

    // Бет қайта жүктелсе — бұрынғы бөлмеге қайта қосыламыз.
    if (roomCode) {
      const box = $('duelCodeBox');
      if (box) {
        box.hidden = false;
        const codeEl = box.querySelector('[data-code]');
        if (codeEl) codeEl.textContent = roomCode;
      }
      connect(roomCode);
    }
  }

  // ── 4. Шешендік жарыс ─────────────────────────────────────────────────
  const contestForm = $('contestForm');
  if (contestForm) {
    const textArea = $('contestText');
    const counter = $('contestCounter');
    const topicSelect = $('contestTopic');
    const message = $('contestMessage');
    const resultBox = $('contestResult');
    let topicsLoaded = false;

    const paintCounter = () => {
      if (!counter || !textArea) return;
      const words = textArea.value.trim().split(/\s+/).filter(Boolean).length;
      const chars = textArea.value.length;
      counter.textContent = `${chars} таңба · ${words} сөз`;
      counter.classList.toggle('is-warn', chars > 3000 || chars < 120);
    };
    textArea?.addEventListener('input', paintCounter);
    paintCounter();

    const loadState = () => {
      api('/api/auth/contest')
        .then(data => {
          if (!topicsLoaded && topicSelect && data.topics) {
            topicSelect.innerHTML = '<option value="">Тақырып таңдау (міндетті емес)</option>' +
              data.topics.map(topic => `<option value="${esc(topic)}">${esc(topic)}</option>`).join('');
            topicsLoaded = true;
          }
          const listBox = $('contestTop');
          if (listBox) {
            listBox.innerHTML = data.top.length
              ? data.top.map((item, index) => `<tr class="${item.me ? 'is-me' : ''}"><td class="league-rank">${index + 1}</td><td>${esc(item.name)}${item.me ? ' <small>(сіз)</small>' : ''}</td><td class="league-xp">${item.score}</td></tr>`).join('')
              : '<tr><td colspan="3" class="fb">Бұл аптада әзірге ешкім қатыспады.</td></tr>';
          }
          const weekEl = $('contestWeek');
          if (weekEl) weekEl.textContent = data.week;
          if (data.mine) {
            contestForm.hidden = true;
            if (resultBox) renderResult(data.mine);
            if (message) message.textContent = 'Бұл аптада мәтініңіз қабылданды. Келесі аптада қайта қатыса аласыз.';
          }
        })
        .catch(error => { if (message) message.textContent = error.message; });
    };

    const renderResult = contest => {
      if (!resultBox) return;
      resultBox.hidden = false;
      const feedback = contest.feedback || {};
      resultBox.innerHTML = `
        <p class="contest-score">${contest.score} / 100</p>
        <ul class="contest-feedback">
          ${feedback.structure ? `<li><b>Құрылым:</b> ${esc(feedback.structure)}</li>` : ''}
          ${feedback.evidence ? `<li><b>Дәлел:</b> ${esc(feedback.evidence)}</li>` : ''}
          ${feedback.language ? `<li><b>Тіл байлығы:</b> ${esc(feedback.language)}</li>` : ''}
          ${feedback.advice ? `<li><b>Кеңес:</b> ${esc(feedback.advice)}</li>` : ''}
        </ul>`;
    };

    contestForm.addEventListener('submit', async event => {
      event.preventDefault();
      const button = contestForm.querySelector('[type="submit"]');
      button.disabled = true;
      if (message) message.textContent = 'AI бағалап жатыр… (10–20 секунд)';
      try {
        const data = await api('/api/auth/contest', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: textArea.value, topic: topicSelect?.value || '' })
        });
        if (message) message.textContent = 'Бағаланды!';
        renderResult(data.contest);
        contestForm.hidden = true;
        loadState();
      } catch (error) {
        if (message) message.textContent = error.message;
        button.disabled = false;
      }
    });

    loadState();
  }

  // ── 5. Би рөлінде: тармақталған кейстер ───────────────────────────────
  const caseHost = $('caseBranchHost');
  if (caseHost) {
    const selectedId = new URLSearchParams(location.search).get('case');
    fetch('/api/auth/cases?mode=branch', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => response.json())
      .then(data => {
        const cases = data.cases || [];
        const target = selectedId ? cases.find(item => item.id === selectedId) : cases[0];
        if (!target) { caseHost.innerHTML = '<p class="fb">Кейс табылмады.</p>'; return; }
        const list = $('caseList');
        if (list) {
          list.innerHTML = cases.map(item =>
            `<a class="case-chip ${item.id === target.id ? 'is-active' : ''}" href="dau.html?case=${encodeURIComponent(item.id)}">${esc(item.title)}</a>`).join('');
        }
        caseHost.innerHTML = `
          <h2>${esc(target.title)}</h2>
          <p class="case-context">${esc(target.context)}</p>
          <div class="case-sides">
            <div><b>${esc(target.sideA.who)}:</b> ${esc(target.sideA.claim)}</div>
            <div><b>${esc(target.sideB.who)}:</b> ${esc(target.sideB.claim)}</div>
          </div>
          <div class="case-options" role="group" aria-label="Шешім таңдаңыз">
            ${target.options.map(option => `<button class="opt case-option" type="button" data-case-option="${esc(option.id)}">${esc(option.label)}</button>`).join('')}
          </div>
          <p class="fb" id="caseFeedback" role="status" aria-live="polite"></p>`;
        caseHost.querySelectorAll('[data-case-option]').forEach(button => {
          button.addEventListener('click', () => {
            const chosen = button.dataset.caseOption;
            const branch = (target.branches || []).find(item => item.optionId === chosen);
            const isCorrect = chosen === target.answer;
            button.classList.add(isCorrect ? 'is-correct' : 'is-chosen');
            const correctButton = caseHost.querySelector(`[data-case-option="${target.answer}"]`);
            correctButton?.classList.add('is-correct');
            caseHost.querySelectorAll('[data-case-option]').forEach(item => { item.disabled = true; });
            const feedback = $('caseFeedback');
            if (feedback) {
              feedback.innerHTML = `
                <div class="case-branch">
                  <h3>${isCorrect ? '✓ Дұрыс шешім' : '✗ Басқа жол'}</h3>
                  <p>${esc(branch?.consequence || '')}</p>
                  <p class="case-lesson"><b>Сабақ:</b> ${esc(branch?.lesson || '')}</p>
                  <p>${esc(target.explanation)}</p>
                </div>`;
            }
          });
        });
      })
      .catch(error => { caseHost.innerHTML = `<p class="fb">${esc(error.message)}</p><a class="btn" href="login.html">Кіру →</a>`; });
  }

  // ── 6. QR код (сыртқы кітапханасыз) ───────────────────────────────────
  // Қарапайым QR: байт режимі, M деңгейі, 1–4 нұсқа. Тек осы жерде қолданылады.
  window.SheshenQR = { draw: drawQR };
  if ($('certificateQr')) {
    api('/api/auth/certificate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rank: document.querySelector('[data-cert-rank]')?.textContent || '' })
    })
      .then(data => {
        const canvas = $('certificateQrCanvas');
        const codeEl = $('certificateCode');
        const url = `${location.origin}/verify/${data.id}`;
        if (codeEl) codeEl.textContent = data.id;
        if (canvas) drawQR(canvas, url, 220);
        const link = $('certificateVerifyLink');
        if (link) { link.href = `/verify/${data.id}`; link.textContent = 'Тексеру бетін ашу →'; }
      })
      .catch(() => { /* сертификатқа қатысы жоқ болса үнсіз өткіземіз */ });
  }

  function drawQR(canvas, text, size) {
    const qr = QR.encode(text);
    if (!qr) return;
    const count = qr.size;
    const scale = Math.max(2, Math.floor(size / (count + 8)));
    const pixelSize = (count + 8) * scale;
    canvas.width = pixelSize;
    canvas.height = pixelSize;
    canvas.style.width = `${pixelSize}px`;
    canvas.style.height = `${pixelSize}px`;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, pixelSize, pixelSize);
    context.fillStyle = '#0f2a52';
    for (let row = 0; row < count; row++) {
      for (let column = 0; column < count; column++) {
        if (qr.get(row, column)) context.fillRect((column + 4) * scale, (row + 4) * scale, scale, scale);
      }
    }
  }

  // ── QR энкодер ────────────────────────────────────────────────────────
  // ── QR энкодер (v1–v4, M-деңгей, байт режимі, mask 0) ────────────────
  // Сыртқы кітапханасыз. Тек сертификат сілтемесін кодтауға арналған.
  const QR = (() => {
    // QR спецификациясы: [дереккодсөз саны, блок саны, әр блоктың EC кодсөз саны].
    const SPEC = {
      1: { data: 16, blocks: 1, ecc: 10 },
      2: { data: 28, blocks: 1, ecc: 16 },
      3: { data: 44, blocks: 1, ecc: 26 },
      4: { data: 64, blocks: 2, ecc: 18 }
    };
    const ALIGNMENT = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26] };
    // Байт режимі үшін пайдалы сыйымдылық: дереккодсөз − (4 бит режим + 8 бит ұзындық).
    const byteCapacity = version => SPEC[version].data - 2;

    // GF(256) кестелері.
    const EXP = new Array(512);
    const LOG = new Array(256);
    (() => {
      let value = 1;
      for (let i = 0; i < 255; i++) {
        EXP[i] = value;
        LOG[value] = i;
        value <<= 1;
        if (value & 0x100) value ^= 0x11D;
      }
      for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
    })();
    const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

    /** Генератор полиномы бойынша Reed–Solomon EC кодсөздерін есептейді. */
    function reedSolomon(data, eccCount) {
      let generator = [1];
      for (let i = 0; i < eccCount; i++) {
        const next = new Array(generator.length + 1).fill(0);
        for (let j = 0; j < generator.length; j++) {
          next[j] ^= generator[j];
          next[j + 1] ^= gfMul(generator[j], EXP[i]);
        }
        generator = next;
      }
      const remainder = new Array(eccCount).fill(0);
      for (const byte of data) {
        const factor = byte ^ remainder[0];
        remainder.shift();
        remainder.push(0);
        for (let i = 0; i < eccCount; i++) remainder[i] ^= gfMul(generator[i + 1], factor);
      }
      return remainder;
    }

    /** Format ақпараты: 5 бит (EC деңгейі + mask) + 10 бит BCH. */
    function formatBits(eccLevel, mask) {
      const data = (eccLevel << 3) | mask;
      let remainder = data;
      for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
      return ((data << 10) | remainder) ^ 0x5412;
    }

    function encode(text) {
      const bytes = new TextEncoder().encode(text);
      let version = 0;
      for (const candidate of [1, 2, 3, 4]) {
        if (bytes.length <= byteCapacity(candidate)) { version = candidate; break; }
      }
      // Сыйымдылықтан үлкен болса, кодтау мүмкін емес (шақырушы жағы қысқартады).
      if (!version) return null;

      const spec = SPEC[version];
      const size = 17 + version * 4;
      const matrix = Array.from({ length: size }, () => new Array(size).fill(false));
      const reserved = Array.from({ length: size }, () => new Array(size).fill(false));
      const setModule = (row, column, dark) => {
        if (row < 0 || column < 0 || row >= size || column >= size) return;
        matrix[row][column] = dark;
        reserved[row][column] = true;
      };

      // 1. Табу үлгілері мен сепараторлар.
      const placeFinder = (top, left) => {
        for (let r = -1; r <= 7; r++) {
          for (let c = -1; c <= 7; c++) {
            const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
            const dark = inside && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
            setModule(top + r, left + c, dark);
          }
        }
      };
      placeFinder(0, 0);
      placeFinder(0, size - 7);
      placeFinder(size - 7, 0);

      // 2. Timing үлгілері.
      for (let i = 8; i < size - 8; i++) {
        setModule(6, i, i % 2 === 0);
        setModule(i, 6, i % 2 === 0);
      }

      // 3. Alignment үлгілері (версия ≥ 2).
      for (const row of ALIGNMENT[version] || []) {
        for (const column of ALIGNMENT[version] || []) {
          if (reserved[row][column]) continue;
          for (let r = -2; r <= 2; r++) {
            for (let c = -2; c <= 2; c++) {
              setModule(row + r, column + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
            }
          }
        }
      }

      // 4. Format аймағын резервтеу + dark module.
      for (let i = 0; i < 9; i++) { reserved[8][i] = true; reserved[i][8] = true; }
      for (let i = 0; i < 8; i++) { reserved[8][size - 1 - i] = true; reserved[size - 1 - i][8] = true; }
      matrix[size - 8][8] = true;
      reserved[size - 8][8] = true;

      // 5. Деректерді битке айналдыру (режим 0100 = байт, 8 бит ұзындық).
      const bits = [];
      const pushBits = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
      pushBits(4, 4);
      pushBits(bytes.length, 8);
      for (const byte of bytes) pushBits(byte, 8);
      const totalDataBits = spec.data * 8;
      for (let i = 0; i < 4 && bits.length < totalDataBits; i++) bits.push(0);
      while (bits.length % 8 !== 0) bits.push(0);
      const dataCodewords = [];
      for (let i = 0; i < bits.length; i += 8) {
        let value = 0;
        for (let j = 0; j < 8; j++) value = (value << 1) | bits[i + j];
        dataCodewords.push(value);
      }
      // Паддинг: 0xEC, 0x11 кезектесіп.
      for (let padIndex = 0; dataCodewords.length < spec.data; padIndex += 1) {
        dataCodewords.push(padIndex % 2 === 0 ? 0xEC : 0x11);
      }

      // 6. Блоктарға бөлу + EC есептеу + аралиқтау.
      const blockSize = Math.floor(spec.data / spec.blocks);
      const blocks = [];
      for (let index = 0; index < spec.blocks; index++) {
        const chunk = dataCodewords.slice(index * blockSize, (index + 1) * blockSize);
        blocks.push({ data: chunk, ecc: reedSolomon(chunk, spec.ecc) });
      }
      const interleaved = [];
      // Дереккодсөздер: әр блоктан кезекпен.
      for (let position = 0; position < blockSize; position++) {
        for (const block of blocks) interleaved.push(block.data[position] ?? 0);
      }
      // EC кодсөздер: әр блоктан кезекпен.
      for (let position = 0; position < spec.ecc; position++) {
        for (const block of blocks) interleaved.push(block.ecc[position] ?? 0);
      }

      const totalBits = [];
      for (const byte of interleaved) for (let i = 7; i >= 0; i--) totalBits.push((byte >>> i) & 1);

      // 7. Модульдерді зигзагпен орналастыру + mask 0.
      let bitIndex = 0;
      let upward = true;
      for (let column = size - 1; column > 0; column -= 2) {
        if (column === 6) column -= 1;   // timing бағанын өткізіп жібереміз
        for (let step = 0; step < size; step++) {
          const row = upward ? size - 1 - step : step;
          for (let offset = 0; offset < 2; offset++) {
            const c = column - offset;
            if (reserved[row][c]) continue;
            let dark = bitIndex < totalBits.length ? totalBits[bitIndex] === 1 : false;
            bitIndex += 1;
            if ((row + c) % 2 === 0) dark = !dark;   // mask 0
            matrix[row][c] = dark;
          }
        }
        upward = !upward;
      }

      // 8. Format ақпаратын жазу (M деңгейі = 0, mask 0).
      const format = formatBits(0, 0);
      for (let i = 0; i <= 5; i++) matrix[8][i] = ((format >> i) & 1) === 1;
      matrix[8][7] = ((format >> 6) & 1) === 1;
      matrix[8][8] = ((format >> 7) & 1) === 1;
      matrix[7][8] = ((format >> 8) & 1) === 1;
      for (let i = 9; i < 15; i++) matrix[14 - i][8] = ((format >> i) & 1) === 1;
      for (let i = 0; i < 8; i++) matrix[size - 1 - i][8] = ((format >> i) & 1) === 1;
      for (let i = 8; i < 15; i++) matrix[8][size - 15 + i] = ((format >> i) & 1) === 1;
      matrix[size - 8][8] = true;

      return { size, version, get: (row, column) => matrix[row][column] };
    }

    return { encode, byteCapacity };
  })();
})();

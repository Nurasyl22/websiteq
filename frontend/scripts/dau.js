/* «Би рөлінде»: дау кейстерін шешу ойыны. */
(() => {
  const host = document.getElementById('dauGame');
  if (!host) return;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let cases = [];
  let index = 0;
  const answers = new Map();
  let finished = false;

  const renderIntro = () => {
    host.innerHTML = '<div class="dau-intro"><h2>' + cases.length + ' кейс</h2>'
      + '<p>Әр кейсте екі тараптың уәжін оқып, бір шешім таңда. Жауап дұрыс/бұрыс деп бөлінбейді — маңыздысы әдет-ғұрып ұстанымына сай шешім қабылдау.</p>'
      + '<button class="btn" type="button" id="dauStart">Бастау</button></div>';
    host.querySelector('#dauStart').addEventListener('click', () => { index = 0; renderCase(); });
  };

  const renderCase = () => {
    const item = cases[index];
    const progress = '<div class="dau-progress"><span>Кейс ' + (index + 1) + ' / ' + cases.length + '</span><div class="dau-track"><span style="width:' + Math.round((index / cases.length) * 100) + '%"></span></div></div>';
    host.innerHTML = progress
      + '<h2 class="dau-title">' + esc(item.title) + '</h2>'
      + '<p class="dau-context">' + esc(item.context) + '</p>'
      + '<div class="dau-sides">'
      + '<article class="dau-side"><span class="dau-who">' + esc(item.sideA.who) + '</span><p>' + esc(item.sideA.claim) + '</p></article>'
      + '<article class="dau-side"><span class="dau-who">' + esc(item.sideB.who) + '</span><p>' + esc(item.sideB.claim) + '</p></article>'
      + '</div>'
      + '<p class="dau-prompt">Сіздің шешіміңіз:</p>'
      + '<div class="dau-options">' + item.options.map(option => '<button class="opt" type="button" data-option="' + esc(option.id) + '">' + esc(option.label) + '</button>').join('') + '</div>';

    host.querySelectorAll('[data-option]').forEach(button => {
      button.addEventListener('click', () => {
        answers.set(item.id, button.getAttribute('data-option'));
        if (index + 1 < cases.length) { index += 1; renderCase(); } else { submit(); }
      });
    });
  };

  const submit = async () => {
    host.innerHTML = '<p class="fb">Нәтиже тексеріліп жатыр…</p>';
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    try {
      const response = await fetch('/api/auth/progress', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'case',
          title: 'Би рөлінде: дау шешу',
          eventId: 'case:' + today,
          score: 0,
          answers: [...answers].map(([caseId, optionId]) => ({ caseId, optionId }))
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Нәтижені сақтау мүмкін болмады.');
      showResult(data.caseResults || [], data.progress);
    } catch (error) {
      host.innerHTML = '<div class="res"><h2>Нәтиже сақталмады</h2><p>' + esc(error.message) + '</p><a class="btn" href="dau.html">Қайта көру</a></div>';
    }
  };

  const showResult = (results, progress) => {
    finished = true;
    const score = results.filter(item => item.correct).length;
    const total = results.length || cases.length;
    const rank = window.sheshenProgress ? window.sheshenProgress.rankFor((progress && progress.xp) || 0) : null;
    host.innerHTML = '<div class="dau-result"><h2>Дау шешілді</h2>'
      + '<p class="dau-score">' + score + ' / ' + total + ' шешім әдет-ғұрып ұстанымымен сәйкес келді</p>'
      + (rank ? '<p class="dau-rank">Дәрежеңіз: ' + esc(rank.name) + '</p>' : '')
      + '</div>'
      + '<ol class="dau-review">' + results.map((item, i) => {
        const c = cases[i] || {};
        return '<li class="' + (item.correct ? 'is-correct' : 'is-miss') + '"><strong>' + esc(c.title || '') + '</strong>'
          + '<p class="dau-verdict">' + esc((c.options || []).find(option => option.id === item.answer)?.label || '') + '</p>'
          + '<p>' + esc(item.explanation) + '</p></li>';
      }).join('') + '</ol>'
      + '<div class="dau-actions"><a class="btn" href="oyin.html">Ойын бөліміне оралу</a><a class="btn o" href="dau.html">Қайта қарау</a></div>';
  };

  fetch('/api/auth/cases', { credentials: 'same-origin', cache: 'no-store' })
    .then(async response => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Кейстер жүктелмеді.');
      return data;
    })
    .then(data => {
      cases = data.cases || [];
      if (!cases.length) { host.innerHTML = '<p class="fb">Кейстер табылмады.</p>'; return; }
      if (data.done) {
        host.innerHTML = '<div class="res"><h2>Бүгінгі дау шешілді</h2><p>Бүгін бұл ойынды орындадыңыз. Ертең жаңа кейстермен қайта келіңіз.</p><a class="btn" href="oyin.html">Ойын бөліміне оралу</a></div>';
        return;
      }
      renderIntro();
    })
    .catch(error => { host.innerHTML = '<p class="fb">' + esc(error.message) + '</p>'; });
})();

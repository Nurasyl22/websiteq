/* Терминдерге түсіндірме: мәтіндегі қиын сөздердің асты сызылып, басқанда түсіндірме шығады. */
(() => {
  const TERMS = {
    'айтыс': 'Ақындардың сөз сайысы: суырыпсалмалықпен, әзіл-оспақпен өтетін дәстүрлі өнер.',
    'ақын': 'Өлең шығаратын, сөз өнерін меңгерген адам.',
    'батыр': 'Ел қорғаған, ерлігімен танылған жауынгер.',
    'би': 'Дау шешіп, төрелік айтатын, халық сенімін арқалаған адам.',
    'жарғы': 'Заң мен ережелер жиынтығы. Мысалы, Тәуке ханның «Жеті жарғысы».',
    'жырау': 'Толғау айтатын, ханға ақыл беретін ақын; ел тағдырын жырлайды.',
    'жүз': 'Қазақ руларының ірі бірлестігі: Ұлы жүз, Орта жүз, Кіші жүз.',
    'күй': 'Домбырамен орындалатын аспаптық шығарма.',
    'мақал': 'Ойды ықшам, бейнелі жеткізетін халық даналығы.',
    'мәтел': 'Мақалға жақын, бірақ толық ойды білдірмейтін тұрақты сөз тіркесі.',
    'нақыл': 'Ақыл-өсиет ретінде айтылатын қысқа дана сөз.',
    'сал': 'Әнші-күйші, өнерпаз; ел аралап өнер көрсететін адам.',
    'сері': 'Ән-күйімен, әзіл-қалжыңымен елге танылған өнерпаз.',
    'төрелік': 'Бидің әділ шешімі, үкімі.',
    'толғау': 'Жыраудың ой-толғанысын жеткізетін өлең түрі.',
    'хан': 'Мемлекет басқарған билеуші.',
    'шешен': 'Сөзге шебер, тапқыр, ойын дәл жеткізетін адам.',
    'дау': 'Екі тарап арасындағы талас; шешімі биге түсетін мәселе.',
    'домбыра': 'Екі ішекті қазақтың ұлттық аспабы.'
  };

  const names = Object.keys(TERMS).sort((a, b) => b.length - a.length);
  const pattern = new RegExp('(^|[^\\p{L}])(' + names.join('|') + ')([а-яәғқңөұүһі]*)', 'giu');
  const SKIP = new Set(['A', 'BUTTON', 'H1', 'H2', 'H3', 'SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'CODE', 'PRE']);

  const root = document.querySelector('main') || document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || SKIP.has(parent.tagName) || parent.closest('.term, .term-tip, a, .profile-photo, .kz-map, dialog')) return NodeFilter.FILTER_REJECT;
      if (!node.nodeValue || node.nodeValue.trim().length < 3) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  const found = [];
  while (walker.nextNode()) found.push(walker.currentNode);
  if (!found.length) return;

  const used = new Set();
  let placed = 0;

  for (const node of found) {
    const text = node.nodeValue;
    pattern.lastIndex = 0;
    let match;
    let last = 0;
    let html = '';
    let changed = false;
    while ((match = pattern.exec(text)) !== null && placed < 40) {
      const word = match[2].toLowerCase();
      if (used.has(word)) continue;
      used.add(word);
      placed += 1;
      const start = match.index + match[1].length;
      const whole = match[2] + match[3];
      html += text.slice(last, start).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
      html += '<span class="term" tabindex="0" role="button" data-tip="' +
        TERMS[word].replace(/"/g, '&quot;').replace(/</g, '&lt;') + '">' + whole + '</span>';
      last = start + whole.length;
      changed = true;
    }
    if (!changed) continue;
    html += text.slice(last).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const holder = document.createElement('span');
    holder.innerHTML = html;
    node.replaceWith(holder);
  }

  const closeAll = except => {
    document.querySelectorAll('.term.is-open').forEach(el => { if (el !== except) el.classList.remove('is-open'); });
  };
  document.addEventListener('click', event => {
    const term = event.target.closest('.term');
    if (!term) { closeAll(null); return; }
    event.preventDefault();
    const open = !term.classList.contains('is-open');
    closeAll(term);
    term.classList.toggle('is-open', open);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    closeAll(null);
  });
})();

/* ============================================================================
   Негізгі беттерді SEO-ға дайындау (tools/seo/main-pages.mjs)

   Әр бетке: жеке title / description / canonical / og:* / JSON-LD / H1.
   H1 жаңа бетке қосылады, ескі h2 "тақырып" сөзі сақталады (дизайн ағымдағы
   section h2 стилімен қалады). auth-guard.js ақпараттық беттерден алынады.

   Іске қосу:  node tools/seo/main-pages.mjs
============================================================================ */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend');
const SITE = 'https://zhaik.xyz';

/* [файл, canonical-жол, title, description, h1, ogType, ldBuilder] */
const PAGES = [
  {
    file: 'index.html', path: '/', type: 'website',
    title: 'Қазақтың шешендік сөздері — билер, жыраулар, 50 тұлға және ойындар',
    desc: 'Қазақтың шешендік сөздері: Төле би, Қазыбек би, Әйтеке би мен жыраулардың нақыл сөздері, 50 тарихи тұлғаның өмірбаяны, танымдық ойындар және AI көмекші.',
    h1: 'Қазақтың <em>шешендік сөздері</em>',
    ld: () => ({
      '@context': 'https://schema.org', '@graph': [
        { '@type': 'WebSite', name: 'Шешен сөз', alternateName: 'Қазақтың шешендік сөздері', url: `${SITE}/`, inLanguage: 'kk', description: 'Қазақтың шешендік сөздері, билер мен жыраулар мұрасы, 50 тарихи тұлға және танымдық ойындар.' },
        { '@type': 'WebPage', name: 'Басты бет', url: `${SITE}/`, description: 'Қазақтың шешендік сөздері: билер, жыраулар, 50 тұлға, ойындар мен AI көмекші.', isPartOf: { '@id': `${SITE}/#website` } }
      ]
    })
  },
  {
    file: 'ne.html', path: '/ne.html', type: 'article', openAuth: true,
    title: 'Шешендік сөз дегеніміз не? — Қазақ шешендік өнері туралы',
    desc: 'Шешендік сөз деген не? Қазақ шешендік өнерінің мәні: дау шешу, ел басқару, тәрбие беру және тілді сақтау — қазақтың сөз өнері туралы толық шолу.',
    h1: 'Шешендік сөз дегеніміз не?',
    h2old: 'Шешендік сөз дегеніміз не?',
    ld: () => ({
      '@context': 'https://schema.org', '@type': 'Article', headline: 'Шешендік сөз дегеніміз не?',
      description: 'Қазақ шешендік өнерінің мәні: дау шешу, ел басқару, тәрбие беру және тілді сақтау.',
      inLanguage: 'kk', url: `${SITE}/ne.html`, mainEntityOfPage: `${SITE}/ne.html`,
      isPartOf: { name: 'Шешен сөз', url: `${SITE}/` }
    })
  },
  {
    file: 'tarih.html', path: '/tarih.html', type: 'article', openAuth: true,
    title: 'Қазақ шешендік өнерінің тарихы — жыраулар мен билер дәуірі',
    desc: 'Қазақ шешендік сөздерінің шығу тарихы: көне дәуірден Тәуке хан заманына дейін — жыраулар, билер мен «Жеті жарғы» дәуіріндегі сөз өнерінің дамуы.',
    h1: 'Қазақ шешендік өнерінің тарихы',
    h2old: 'Шығу тарихы',
    ld: () => ({
      '@context': 'https://schema.org', '@type': 'Article', headline: 'Қазақ шешендік өнерінің тарихы',
      description: 'Көне дәуірден Тәуке хан заманына дейінгі қазақ шешендік сөзінің даму тарихы.',
      inLanguage: 'kk', url: `${SITE}/tarih.html`, mainEntityOfPage: `${SITE}/tarih.html`,
      isPartOf: { name: 'Шешен сөз', url: `${SITE}/` }
    })
  },
  {
    file: 'turler.html', path: '/turler.html', type: 'article', openAuth: true,
    title: 'Шешендік сөздердің түрлері — билік сөздер, толғау, арнау, нақыл',
    desc: 'Шешендік сөздердің түрлері: билік сөздер, толғау, арнау және нақыл сөздер — қазақ ауыз әдебиетіндегі сөз жанрларының ерекшеліктері.',
    h1: 'Шешендік сөздердің түрлері',
    h2old: 'Шешендік сөздердің түрлері',
    ld: () => ({
      '@context': 'https://schema.org', '@type': 'Article', headline: 'Шешендік сөздердің түрлері',
      description: 'Билік сөздер, толғау, арнау және нақыл сөздер — қазақ шешендік сөздерінің жанрлары.',
      inLanguage: 'kk', url: `${SITE}/turler.html`, mainEntityOfPage: `${SITE}/turler.html`,
      isPartOf: { name: 'Шешен сөз', url: `${SITE}/` }
    })
  },
  {
    file: 'tulga.html', path: '/tulga.html', type: 'website',
    title: 'Қазақ шешендері мен билері — 50 тарихи тұлғаның өмірбаяны',
    desc: 'Қазақ шешендері, билері мен жыраулары: Төле би, Қазыбек би, Әйтеке би, Бұқар жырау, Абай, Абылай хан — 50 тарихи тұлғаның өмірбаяны мен мұрасы.',
    h1: 'Шешендер мен жыраулар',
    h2old: 'Шешендер мен жыраулар',
    ld: () => ({
      '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Қазақ шешендері мен билері',
      description: '50 тарихи тұлғаның өмірбаяны мен мұрасы: билер, шешендер, жыраулар, батырлар.',
      inLanguage: 'kk', url: `${SITE}/tulga.html`, mainEntityOfPage: `${SITE}/tulga.html`,
      isPartOf: { name: 'Шешен сөз', url: `${SITE}/` }
    })
  },
  {
    file: 'jinak.html', path: '/jinak.html', type: 'website',
    title: 'Шешендік сөздер жинағы — Төле би, Әйтеке би нақыл сөздері',
    desc: 'Қазақ шешендері мен билерінің нақыл сөздері жинағы: Төле би, Әйтеке би, Қазыбек би, Бұқар жырау сөздері — тақырып пен тұлға бойынша іздеу.',
    h1: 'Шешендік сөздер жинағы',
    h2old: 'Шешендік сөздер жинағы',
    ld: () => ({
      '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Шешендік сөздер жинағы',
      description: 'Қазақ шешендері мен билерінің нақыл сөздері — тақырып пен тұлға бойынша іздеу.',
      inLanguage: 'kk', url: `${SITE}/jinak.html`, mainEntityOfPage: `${SITE}/jinak.html`,
      isPartOf: { name: 'Шешен сөз', url: `${SITE}/` }
    })
  },
  {
    file: 'derek.html', path: '/derek.html', type: 'article', openAuth: true,
    title: 'Әдебиеттер мен дереккөздер — қазақ билері туралы әдебиет',
    desc: 'Қазақ шешендері мен билері туралы әдебиеттер мен дереккөздер: adebiportal.kz, e-history.kz және басқа сенімді тарихи-әдеби порттардың сілтемелері.',
    h1: 'Пайдаланылған әдебиеттер',
    h2old: 'Пайдаланылған әдебиеттер',
    ld: () => ({
      '@context': 'https://schema.org', '@type': 'Article', headline: 'Пайдаланылған әдебиеттер',
      description: 'Қазақ шешендері мен билері туралы әдебиеттер мен дереккөздер тізімі.',
      inLanguage: 'kk', url: `${SITE}/derek.html`, mainEntityOfPage: `${SITE}/derek.html`,
      isPartOf: { name: 'Шешен сөз', url: `${SITE}/` }
    })
  },
  {
    file: 'oyin.html', path: '/oyin.html', type: 'website',
    title: 'Шешендік ойын — квиз, сөз ойындары мен би төрелігі',
    desc: 'Шешендік ойындар: квиз, сөйлемді жалғастыр, сөз авторын тап және «Би рөлінде» дау шешу ойыны — қазақ шешендік өнерін ойнап үйрену.',
    h1: 'Шешендік ойын',
    h2old: 'Ойын бөлімі',
    ld: () => ({
      '@context': 'https://schema.org', '@type': 'WebPage', name: 'Шешендік ойын',
      description: 'Қазақ шешендік өнері бойынша квиз мен ойындар.',
      inLanguage: 'kk', url: `${SITE}/oyin.html`, mainEntityOfPage: `${SITE}/oyin.html`,
      isPartOf: { name: 'Шешен сөз', url: `${SITE}/` }
    })
  },
  {
    file: 'ai.html', path: '/ai.html', type: 'website',
    title: 'Шешен AI — шешендік өнер бойынша AI көмекші',
    desc: 'Шешен AI: шешендік өнер, билер мен жыраулар, пікірталас және мәтін жазу бойынша көмекші. Қазақ шешендері туралы сұрақ қойып, жауап алыңыз.',
    h1: 'Шешен AI',
    h2old: null,
    ld: () => ({
      '@context': 'https://schema.org', '@type': 'WebPage', name: 'Шешен AI',
      description: 'Шешендік өнер бойынша AI көмекші.',
      inLanguage: 'kk', url: `${SITE}/ai.html`, mainEntityOfPage: `${SITE}/ai.html`,
      isPartOf: { name: 'Шешен сөз', url: `${SITE}/` }
    })
  },
  {
    file: 'dau.html', path: '/dau.html', type: 'website',
    title: 'Би рөлінде — дау шешу ойыны, қазақ билерінің төрелігі',
    desc: '«Би рөлінде» ойыны: қазақтың әдет-ғұрпы бойынша дау кейстерін шешіп, бидің төрелігін үйрену.',
    h1: 'Би рөлінде',
    h2old: null,
    ld: () => ({
      '@context': 'https://schema.org', '@type': 'WebPage', name: 'Би рөлінде',
      description: 'Дау кейстерін шешіп, бидің төрелігін үйренетін ойын.',
      inLanguage: 'kk', url: `${SITE}/dau.html`, mainEntityOfPage: `${SITE}/dau.html`,
      isPartOf: { name: 'Шешен сөз', url: `${SITE}/` }
    })
  }
];

/* ── Құралдар ─────────────────────────────────────────────────────────── */
const escAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function ensureH1(body, h1, h2old) {
  if (/<h1[\s>]/i.test(body)) return body;
  if (h2old && body.includes(`<h2>${h2old}</h2>`)) {
    // Ескі h2 орнына H1 қойылады; көрінісі .page-title стилімен h2мен бірдей.
    return body.replace(`<h2>${h2old}</h2>`, `<h1 class="page-title">${h1}</h1>`);
  }
  return body.replace('</nav>', `</nav><h1 class="page-title">${h1}</h1>`);
}

/* ── Өңдеу ────────────────────────────────────────────────────────────── */
for (const page of PAGES) {
  const fp = path.join(FRONTEND, page.file);
  let html = await readFile(fp, 'utf8');

  // 1) Кіру қорғанысын алу (ақпараттық беттер).
  if (page.openAuth) html = html.replace(/<script src="scripts\/auth-guard\.js"><\/script>/, '<!-- auth-guard алынды: бет Google индекстеуіне ашық -->');

  // 2) Description.
  html = html.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${escAttr(page.desc)}">`);

  // 3) Canonical + og:url.
  if (!html.includes('rel="canonical"')) {
    html = html.replace('</title>', `</title><link rel="canonical" href="${SITE}${page.path}">`);
  }
  html = html.replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${escAttr(page.title)}">`);
  html = html.replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${escAttr(page.desc)}">`);
  if (!html.includes('og:url')) html = html.replace('<meta property="og:type"', `<meta property="og:url" content="${SITE}${page.path}"><meta property="og:type"`);

  // 4) Title.
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escAttr(page.title)}</title>`);

  // 5) JSON-LD.
  const ld = JSON.stringify(page.ld()).replace(/</g, '\\u003c');
  if (/<script type="application\/ld\+json">/.test(html)) {
    html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${ld}</script>`);
  } else {
    html = html.replace('</head>', `<script type="application/ld+json">${ld}</script>\n</head>`);
  }

  // 6) H1 (тек жоқ болса).
  html = ensureH1(html, page.h1, page.h2old);

  await writeFile(fp, html, 'utf8');
  console.log(`✓ ${page.file}`);
}
console.log('Негізгі беттер дайын.');

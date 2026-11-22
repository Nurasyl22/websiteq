/* ============================================================================
   Тұлға беттерін SEO-генерациялау (tools/seo/build-person-pages.mjs)

   frontend/tulgalar/<slug>/index.html — 50 бетті қайта құрады:
   - жеке <title>, meta description, canonical
   - жеке H1, толық мазмұн (lead, фактілер, слайдтар, дәйексөз)
   - Schema.org: Person + BreadcrumbList (@graph)
   - ішкі сілтемелер (ұқсас тұлғалар)
   Дизайн мен скрипттер өзгеріссіз: бар беттен nav көшіріліп, сол класс аттары қолданылады.

   Іске қосу:  node tools/seo/build-person-pages.mjs
   Тек тексеру: node tools/seo/build-person-pages.mjs --check
============================================================================ */
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import a from './people-a.mjs';
import b from './people-b.mjs';
import c from './people-c.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FRONTEND = path.join(ROOT, 'frontend');
const SITE = 'https://zhaik.xyz';
const CHECK = process.argv.includes('--check');

const PEOPLE = [...a, ...b, ...c];
const bySlug = new Map(PEOPLE.map(p => [p.slug, p]));

const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

/* ── 1. Бар тұлға бетінен ортақ NAV алу (дизайн өзгеріссіз) ───────────── */
const samplePath = path.join(FRONTEND, 'tulgalar', 'tole-bi', 'index.html');
const sample = await readFile(samplePath, 'utf8');
const navStart = sample.indexOf('<body>');
const navEnd = sample.indexOf('</nav>') + '</nav>'.length;
const NAV = sample.slice(navStart, navEnd);

/* ── 2. script.js ішінен P және S деректерін алу ──────────────────────── */
const scriptJs = await readFile(path.join(FRONTEND, 'scripts', 'script.js'), 'utf8');
const grab = name => {
  const start = scriptJs.indexOf(`${name}=[`);
  if (start < 0) throw new Error(`script.js ішінде ${name} табылмады`);
  const bodyStart = scriptJs.indexOf('[', start) + 1;
  const bodyEnd = scriptJs.indexOf('\n];', bodyStart);
  if (bodyEnd < 0) throw new Error(`${name} массивінің соңы табылмады`);
  return JSON.parse(`[${scriptJs.slice(bodyStart, bodyEnd)}]`);
};
const P = grab('P');
const S = grab('S');
if (P.length !== 50) throw new Error(`P ұзындығы ${P.length} — 50 болуы керек`);

const NAME_TO_SLUG = {
  'Жиренше шешен':'zhirenshe','Асан қайғы':'asan-qaygy','Қазтуған жырау':'qaztugan','Шалкиіз жырау':'shalkiiz',
  'Бұқар жырау':'bukhar','Төле би':'tole-bi','Қазыбек би':'qazybek-bi','Әйтеке би':'aiteke-bi',
  'Сырым Датұлы':'syrym-datuly','Мөңке би':'monke','Доспамбет жырау':'dospambet','Ақтамберді жырау':'ahtamberdi',
  'Жиембет жырау':'zhiembet','Үмбетей жырау':'umbetey','Махамбет Өтемісұлы':'mahambet'
};
const slugOfIndex = i => (i < 15 ? NAME_TO_SLUG[P[i][0]] : `person-${i + 1}`);

/* ── 3. Ескі беттен Wikipedia сілтемелерін (sameAs) сақтау ────────────── */
async function oldSameAs(slug) {
  try {
    const old = await readFile(path.join(FRONTEND, 'tulgalar', slug, 'index.html'), 'utf8');
    const m = old.match(/"sameAs":\\[(.*?)\\]/s);
    if (!m) return [];
    return JSON.parse(`[${m[1]}]`);
  } catch { return []; }
}

/* ── 4. JSON-LD ───────────────────────────────────────────────────────── */
function personLd(p, i, img, sameAs) {
  const person = {
    '@type': 'Person', name: p.name, url: `${SITE}/tulgalar/${p.slug}/index.html`,
    description: p.d, jobTitle: p.role, mainEntityOfPage: `${SITE}/tulgalar/${p.slug}/index.html`
  };
  if (p.birth) person.birthDate = p.birth;
  if (p.death) person.deathDate = p.death;
  if (img) person.image = `${SITE}/images/portraits/${p.slug}.jpg`;
  if (sameAs.length) person.sameAs = sameAs;
  return {
    '@context': 'https://schema.org', '@graph': [
      person,
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Басты бет', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Тұлғалар', item: `${SITE}/tulga.html` },
          { '@type': 'ListItem', position: 3, name: p.name, item: person.url }
        ]
      }
    ]
  };
}

/* ── 5. Мазмұн блогтары ───────────────────────────────────────────────── */
function quoteBlock(p, i) {
  const s = S.find(x => x[0] === i);
  if (!s) return '';
  return `<section class="box figure-quote-panel" aria-label="${esc(p.name)} сөзі"><p class="q">«${esc(s[1])}»</p><p class="ctx"><b>${esc(p.name)}</b><br>${esc(s[2])}</p></section>`;
}

function relatedBlock(p) {
  const cards = (p.related || []).map(slug => {
    const r = bySlug.get(slug);
    if (!r) throw new Error(`related табылмады: ${slug} (${p.slug})`);
    const idx = P.findIndex(x => (slugOfIndex(P.indexOf(x)) === slug));
    const years = r.years || '';
    const role = r.role || '';
    const img = existsSync(path.join(FRONTEND, 'images', 'portraits', `${slug}.jpg`))
      ? `<span class="portrait"><img class="av av-photo" src="../../images/portraits/${slug}.jpg" alt="${esc(r.name)}" loading="lazy" decoding="async"></span>`
      : '';
    return `<a class="box card figure-card" href="../${slug}/index.html"><span class="figure-arrow" aria-hidden="true">↗</span>${img}<span class="figure-role">${esc(role)}</span><h3>${esc(r.name)}</h3><span class="figure-years">${esc(years)}</span><span class="figure-link">Тұлға бетіне өту <b>→</b></span></a>`;
  }).join('');
  return `<nav class="related-people" aria-label="Осыған ұқсас тұлғалар"><h2 class="intro-title">Осыған ұқсас тұлғалар</h2><div class="grid figure-grid">${cards}</div></nav>`;
}

/* ── 6. Бет құрастыру ─────────────────────────────────────────────────── */
function buildPage(p, i) {
  const [years, region, role, blurb] = [P[i][1], P[i][2], P[i][3], P[i][4]];
  const url = `${SITE}/tulgalar/${p.slug}/index.html`;
  const img = existsSync(path.join(FRONTEND, 'images', 'portraits', `${p.slug}.jpg`));
  const aiQ = encodeURIComponent(`${p.name} туралы айтып бер: кім болған, қандай сөздері қалған және бүгінгі ұрпаққа қандай ой тастайды.`);
  const ld = personLd(p, i, img, oldSameAsCache.get(p.slug) || []);

  const head = `<!doctype html><html lang="kk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="description" content="${esc(p.d)}">` +
    `<meta name="theme-color" content="#0f2a52">` +
    `<link rel="canonical" href="${url}">` +
    `<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" type="image/svg+xml" href="/icons/favicon.svg"><link rel="apple-touch-icon" href="/icons/icon-192.png">` +
    `<meta property="og:type" content="profile"><meta property="og:locale" content="kk_KZ">` +
    `<meta property="og:title" content="${esc(p.t)}">` +
    `<meta property="og:description" content="${esc(p.d)}">` +
    `<meta property="og:url" content="${url}">` +
    `<meta property="og:image" content="${img ? `${SITE}/images/portraits/${p.slug}.jpg` : `${SITE}/icons/og-image.png`}">` +
    `<meta name="twitter:card" content="summary_large_image">` +
    `<title>${esc(p.t)}</title>` +
    `<link rel="stylesheet" href="../../styles/styles.css">\n  <link rel="stylesheet" href="../../styles/a11y.css">` +
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script></head>`;

  const body = `${NAV}<main class="profile-page"><section class="profile-content">` +
    `<p class="back-link"><a href="../../tulga.html">← Барлық тұлғаларға қайту</a></p>` +
    `<header class="profile-hero">` +
    (img ? `<figure class="profile-figure"><img class="profile-photo" src="../../images/portraits/${p.slug}.jpg" alt="${esc(p.name)}" loading="lazy" decoding="async"></figure>` : '') +
    `<span class="profile-eyebrow">Қазақтың ұлы тұлғалары</span><span class="profile-mark" aria-hidden="true">✦</span>` +
    `<h1>${esc(p.name)}</h1>` +
    `</header>` +
    `<p class="person-ask"><a class="btn ai-ask" href="../../ai.html?q=${aiQ}"><span aria-hidden="true">✨</span> Осы тұлға туралы AI-дан сұра</a></p>` +
    `<h2 class="intro-title">Тұлғамен танысу</h2>` +
    `<div class="intro-panel"><div class="intro-meta"><span>Өмір сүрген кезеңі</span><strong>${esc(years)}</strong></div>` +
    `<p class="intro-lead">${esc(p.lead)}</p>` +
    `<div class="profile-facts">` +
    `<article><span class="fact-icon">✦</span><h3>Қысқаша мәлімет</h3><p>${esc(p.factShort)}</p></article>` +
    `<article><span class="fact-icon">⚖</span><h3>Елге қосқан үлесі</h3><p>${esc(p.factGain)}</p></article>` +
    `</div>` +
    `<p class="intro-lead person-region"><b>Өңірі:</b> ${esc(region)} · <b>Қызметі:</b> ${esc(role)}</p>` +
    `<p>${esc(p.p1)}</p><p>${esc(p.p2)}</p>` +
    `</div>` +
    `<div class="presentation" aria-label="${esc(p.name)} туралы шағын таныстырылым">` +
    `<div class="pres-slide active"><span class="pres-kicker">1 / 3 · Өмір жолы</span><h3>${esc(p.name)}</h3><p><b>Кезеңі:</b> ${esc(years)} · <b>Өңірі:</b> ${esc(region)}</p><p>${esc(p.p1)}</p></div>` +
    `<div class="pres-slide"><span class="pres-kicker">2 / 3 · Еңбегі</span><h3>Елге сіңірген еңбегі</h3><p>${esc(p.factGain)}</p></div>` +
    `<div class="pres-slide"><span class="pres-kicker">3 / 3 · Мұрасы</span><h3>Бүгінгі маңызы</h3><p>${esc(p.p2)}</p></div>` +
    `<div class="pres-controls"><button class="btn pres-prev" type="button">← Алдыңғы</button><span class="pres-count">1 / 3</span><button class="btn pres-next" type="button">Келесі →</button></div>` +
    `</div>` +
    quoteBlock(p, i) +
    relatedBlock(p) +
    `</section></main><footer>Қазақтың шешендік сөздері — мектеп жобасы</footer>` +
    `<script src="../../scripts/presentation.js" defer></script><script src="../../scripts/features.js" defer></script><script src="../../scripts/videos.js" defer></script><script src="../../scripts/learning.js" defer></script><script src="../../scripts/user-state.js" defer></script><script src="../../scripts/nav.js" defer></script><script src="../../scripts/glossary.js" defer></script><script src="../../scripts/i18n.js" defer></script>\n` +
    `<script src="../../scripts/a11y.js" defer></script>\n<script src="../../scripts/ux.js" defer></script>\n</body></html>`;

  return `${head}\\n${body}`;
}

/* ── 7. Жазу / тексеру ────────────────────────────────────────────────── */
const oldSameAsCache = new Map();
for (const p of PEOPLE) oldSameAsCache.set(p.slug, await oldSameAs(p.slug));

let missing = [];
for (let i = 0; i < 50; i++) {
  const slug = slugOfIndex(i);
  const p = bySlug.get(slug);
  if (!p) { missing.push(slug); continue; }
  const html = buildPage(p, i);
  if (CHECK) continue;
  await writeFile(path.join(FRONTEND, 'tulgalar', slug, 'index.html'), html, 'utf8');
}
if (missing.length) throw new Error(`Контент жоқ: ${missing.join(', ')}`);
console.log(`Тұлға беттері дайын: 50/${CHECK ? 'тексерілді' : 'жазылды'}`);

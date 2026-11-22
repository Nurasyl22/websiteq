// Фаза 7: i18n, SEO, қолжетімділік және PWA тесттері.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, makeClient } from './helpers.js';
import { buildSitemap, publicPages } from '../generate-sitemap.js';

const BACKEND = path.dirname(fileURLToPath(import.meta.url));
// tests/ → backend/ → frontend/
const FRONTEND = path.resolve(BACKEND, '..', '..', 'frontend');

const readJson = async rel => JSON.parse(await readFile(path.join(FRONTEND, rel), 'utf8'));

/** Барлық HTML файлдарын жинайды. */
async function allHtml() {
  const out = [];
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        await walk(full);
      } else if (entry.name.endsWith('.html')) out.push(full);
    }
  }
  await walk(FRONTEND);
  return out;
}

describe('Фаза 7.4: i18n файлдары', () => {
  test('үш тіл де бар және бірдей құрылымда', async () => {
    const kk = await readJson('i18n/kk.json');
    const ru = await readJson('i18n/ru.json');
    const en = await readJson('i18n/en.json');
    const keys = object => Object.keys(object).sort();
    assert.deepEqual(keys(ru), keys(kk), 'ru мен kk бөлімдері бірдей болуы керек');
    assert.deepEqual(keys(en), keys(kk), 'en мен kk бөлімдері бірдей болуы керек');
  });

  test('барлық кілттер үш тілде толтырылған', async () => {
    const kk = await readJson('i18n/kk.json');
    const ru = await readJson('i18n/ru.json');
    const en = await readJson('i18n/en.json');
    const flatten = (object, prefix = '') => Object.entries(object).flatMap(([key, value]) =>
      value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [`${prefix}${key}`]
    );
    const kkKeys = flatten(kk);
    const ruKeys = flatten(ru);
    const enKeys = flatten(en);
    const missingRu = kkKeys.filter(key => !ruKeys.includes(key));
    const missingEn = kkKeys.filter(key => !enKeys.includes(key));
    assert.deepEqual(missingRu, [], `ru-да жетіспейді: ${missingRu.join(', ')}`);
    assert.deepEqual(missingEn, [], `en-де жетіспейді: ${missingEn.join(', ')}`);
    assert.ok(kkKeys.length >= 60, `кілт саны: ${kkKeys.length}`);
  });

  test('аудармалар бос емес', async () => {
    for (const lang of ['kk', 'ru', 'en']) {
      const dict = await readJson(`i18n/${lang}.json`);
      const flatten = (object, prefix = '') => Object.entries(object).flatMap(([key, value]) =>
        value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]]
      );
      for (const [key, value] of flatten(dict)) {
        assert.equal(typeof value, 'string', `${lang}.${key} мәтін болуы керек`);
        assert.ok(value.trim().length > 0, `${lang}.${key} бос`);
      }
    }
  });

  test('қауіпті аймақ мәтіндері үш тілде де бар', async () => {
    for (const lang of ['kk', 'ru', 'en']) {
      const dict = await readJson(`i18n/${lang}.json`);
      assert.ok(dict.profile.dangerTitle, `${lang}: dangerTitle жоқ`);
      assert.ok(dict.profile.deleteAccount, `${lang}: deleteAccount жоқ`);
      assert.ok(dict.profile.deleteConfirm, `${lang}: deleteConfirm жоқ`);
    }
  });
});

describe('Фаза 7.6: SEO', () => {
  test('sitemap тек жария беттерді қамтиды', async () => {
    const xml = await buildSitemap();
    // Тұлға беттері болуы керек.
    assert.ok(xml.includes('/tulgalar/tole-bi/index.html'));
    const count = (xml.match(/<url>/g) || []).length;
    // 50 тұлға беті + ашық мазмұндық беттер.
    assert.ok(count >= 55, `беттер саны: ${count}`);
    // Басты бет canonical жолмен '/'.
    assert.ok(xml.includes('<loc>https://zhaik.xyz/</loc>'), 'басты бет / түрінде тұруы керек');
    // Кіру қажет беттер болмауы керек.
    for (const forbidden of ['/index.html', '/progress.html', '/login.html', '/admin.html', '/profile.html', '/review.html']) {
      assert.equal(xml.includes(`<loc>https://zhaik.xyz${forbidden}</loc>`), false, `${forbidden} sitemap-та болмауы керек`);
    }
    // Ашық мазмұндық беттер бар болуы керек.
    for (const expected of ['ne.html', 'tarih.html', 'turler.html', 'tulga.html', 'jinak.html', 'derek.html']) {
      assert.ok(xml.includes(`<loc>https://zhaik.xyz/${expected}</loc>`), `${expected} sitemap-та болуы керек`);
    }
  });

  test('тұлға беттерінде schema.org/Person JSON-LD бар', async () => {
    const pages = await publicPages();
    const personPages = pages.filter(p => p.path.startsWith('tulgalar/'));
    assert.ok(personPages.length >= 50);
    let withLd = 0;
    for (const page of personPages) {
      const html = await readFile(path.join(FRONTEND, page.path), 'utf8');
      if (html.includes('application/ld+json') && html.includes('"@type":"Person"')) withLd += 1;
    }
    assert.equal(withLd, personPages.length, `JSON-LD бар беттер: ${withLd} / ${personPages.length}`);
    // Ашық мазмұндық беттерде JSON-LD бар (Person болмауы мүмкін).
    for (const rel of ['ne.html', 'tarih.html', 'turler.html', 'tulga.html', 'jinak.html', 'derek.html', 'index.html']) {
      const html = await readFile(path.join(FRONTEND, rel), 'utf8');
      assert.ok(html.includes('application/ld+json'), `${rel}: JSON-LD жоқ`);
    }
  });

  test('тұлға беттерінде Open Graph суреті бар', async () => {
    const pages = await publicPages();
    for (const page of pages.slice(0, 10)) {
      const html = await readFile(path.join(FRONTEND, page.path), 'utf8');
      assert.ok(html.includes('og:image'), `${page.path}: og:image жоқ`);
    }
  });
});

describe('Навигация: барлық беттерден жаңа беттерге жол бар', () => {
  // nav.js ішіндегі тізім — навигацияның жалғыз дереккөзі.
  const navSource = async () => readFile(path.join(FRONTEND, 'scripts', 'nav.js'), 'utf8');

  // Басты мәзірде тұрақты тұратын беттер.
  const CORE = ['index.html', 'ne.html', 'tarih.html', 'turler.html', 'tulga.html', 'jinak.html', 'oyin.html', 'derek.html'];

  // Басты мәзірге сыймайтын, бірақ «Оқу» мәзірінен қолжетімді болуы тиіс беттер.
  const IN_MORE_MENU = [
    'review.html', 'graph.html', 'diagnostic.html',
    'league.html', 'duel.html', 'contest.html', 'badges.html', 'dau.html',
    'classroom.html', 'assignments.html', 'invite.html', 'feedback.html'
  ];

  test('nav.js басты сілтемелердің толық тізімін қамтиды', async () => {
    const source = await navSource();
    for (const page of CORE) {
      assert.ok(source.includes(`'${page}'`), `nav.js-те ${page} жоқ`);
    }
  });

  test('nav.js «Оқу» мәзірінде жаңа беттердің барлығы бар', async () => {
    const source = await navSource();
    const missing = IN_MORE_MENU.filter(page => !source.includes(`'${page}'`));
    assert.deepEqual(missing, [], `«Оқу» мәзірінде жетіспейді: ${missing.join(', ')}`);
  });

  test('«Оқу» мәзірінің әр сілтемесі нақты файлға сілтейді', async () => {
    const source = await navSource();
    const listed = [...source.matchAll(/href:\s*'([a-z0-9-]+\.html)'/g)].map(match => match[1]);
    assert.ok(listed.length >= IN_MORE_MENU.length, `табылған сілтеме: ${listed.length}`);
    for (const page of listed) {
      const exists = await stat(path.join(FRONTEND, page)).then(s => s.isFile()).catch(() => false);
      assert.ok(exists, `nav.js сілтемесі жоқ файлға көрсетеді: ${page}`);
    }
  });

  test('навигациясы бар әр бет nav.js және бургер қамтиды', async () => {
    for (const file of await allHtml()) {
      const html = await readFile(file, 'utf8');
      if (!html.includes('id="siteNav"')) continue;
      const name = path.basename(file);
      assert.ok(html.includes('scripts/nav.js'), `${name}: nav.js жүктелмейді`);
      // Бургер nav.js қосады, бірақ оның стилі бар болуы керек.
      assert.ok(html.includes('styles/a11y.css'), `${name}: a11y.css жоқ`);
    }
  });

  test('nav.js жетіспейтін сілтемелерді өзі қосады', async () => {
    const source = await navSource();
    // ensureBaseNav: бар сілтемелерге тимей, жоқтарын толықтырады.
    assert.ok(source.includes('ensureBaseNav'), 'толықтыру функциясы жоқ');
    assert.ok(source.includes('nav.querySelector(`a[data-nav="${item.file}"]`)') ||
              source.includes("a[data-nav=\"${item.file}\"]"), 'бар сілтемені тексеру жоқ');
    assert.ok(source.includes("document.getElementById('bg')") || source.includes('nav.querySelector(\'#bg\')'),
      'бургерді тексеру жоқ');
  });

  test('nav.js түбір жолын тұлға беттерінде дұрыс есептейді', async () => {
    const source = await navSource();
    // /tulgalar/<slug>/ ішінен шығу үшін '../../' керек.
    assert.ok(source.includes("'../../'"), 'тереңдік жолы жоқ');
    assert.match(source, /\\\/tulgalar\\\//, 'тұлға бетін анықтау жоқ');
  });

  test('«Оқу» мәзірінің CSS-і бар және nav кесуін болдырмайды', async () => {
    const css = await readFile(path.join(FRONTEND, 'styles', 'styles.css'), 'utf8');
    assert.ok(css.includes('.nav-more-menu'), 'nav-more-menu стилі жоқ');
    assert.ok(css.includes('.nav-more-link'), 'nav-more-link стилі жоқ');
    // Ашылмалы мәзір #siteNav-тан шығады: overflow-x:auto оны қиып тастайды.
    assert.ok(css.includes('#siteNav{overflow:visible}'), 'nav кесуін болдырмайтын ереже жоқ');
  });

  test('барлық бетте навигация табылады', async () => {
    // login/offline/verify сияқты жеке беттерде мәзір жоқ — олар санамаланбайды.
    const EXEMPT = new Set(['login.html', 'offline.html', 'admin.html']);
    const missing = [];
    for (const file of await allHtml()) {
      const name = path.basename(file);
      if (EXEMPT.has(name)) continue;
      const html = await readFile(file, 'utf8');
      if (!html.includes('id="siteNav"')) missing.push(name);
    }
    assert.deepEqual(missing, [], `навигация жоқ беттер: ${missing.join(', ')}`);
  });
});

describe('Фаза 7.3: қолжетімділік', () => {
  test('барлық беттерде lang атрибуты бар', async () => {
    for (const file of await allHtml()) {
      const html = await readFile(file, 'utf8');
      assert.match(html, /<html[^>]*lang="[a-z]{2}"/, `${path.basename(file)}: lang жоқ`);
    }
  });

  test('барлық беттерде viewport бар', async () => {
    for (const file of await allHtml()) {
      const html = await readFile(file, 'utf8');
      assert.ok(html.includes('name="viewport"'), `${path.basename(file)}: viewport жоқ`);
    }
  });

  test('a11y.css және a11y.js барлық беттерде', async () => {
    for (const file of await allHtml()) {
      const html = await readFile(file, 'utf8');
      assert.ok(html.includes('styles/a11y.css'), `${path.basename(file)}: a11y.css жоқ`);
      assert.ok(html.includes('scripts/a11y.js'), `${path.basename(file)}: a11y.js жоқ`);
    }
  });

  test('i18n.js және ux.js барлық беттерде', async () => {
    for (const file of await allHtml()) {
      const html = await readFile(file, 'utf8');
      assert.ok(html.includes('scripts/i18n.js'), `${path.basename(file)}: i18n.js жоқ`);
      assert.ok(html.includes('scripts/ux.js'), `${path.basename(file)}: ux.js жоқ`);
    }
  });

  test('a11y.css prefers-reduced-motion құрметтейді', async () => {
    const css = await readFile(path.join(FRONTEND, 'styles/a11y.css'), 'utf8');
    assert.ok(css.includes('prefers-reduced-motion'), 'reduce media query жоқ');
    assert.ok(css.includes('data-text-size="large"'), 'үлкен қаріп режимі жоқ');
    assert.ok(css.includes('data-contrast="high"'), 'жоғары контраст режимі жоқ');
  });

  test('суреттерде alt атрибуты бар (тұлға беттері)', async () => {
    const pages = await publicPages();
    let checked = 0;
    for (const page of pages.slice(0, 15)) {
      const html = await readFile(path.join(FRONTEND, page.path), 'utf8');
      const images = html.match(/<img\b[^>]*>/g) || [];
      for (const image of images) {
        assert.match(image, /alt="/, `${page.path}: alt жоқ — ${image.slice(0, 80)}`);
        checked += 1;
      }
    }
    assert.ok(checked > 0, 'тексерілетін сурет табылды');
  });
});

describe('Фаза 7.5: PWA және sw.js', () => {
  test('sw.js бар және нұсқасы жаңартылған', async () => {
    const sw = await readFile(path.join(FRONTEND, 'sw.js'), 'utf8');
    assert.ok(sw.includes("'sheshen-v3'"), 'кэш нұсқасы v3 болуы керек');
    assert.ok(sw.includes('network-first') || sw.includes('жаңару бірден'), 'стратегия түсіндірілген');
  });

  test('sw.js POST сұрауларын кэштемеуі', async () => {
    const sw = await readFile(path.join(FRONTEND, 'sw.js'), 'utf8');
    assert.ok(sw.includes("request.method !== 'GET'"), 'GET емес сұраулар кэштелмеуі керек');
  });

  test('offline.html бар', async () => {
    const html = await readFile(path.join(FRONTEND, 'offline.html'), 'utf8');
    assert.ok(html.length > 100);
    assert.match(html, /lang=/);
  });

  test('manifest дұрыс JSON және қажетті өрістері бар', async () => {
    const manifest = await readJson('manifest.webmanifest');
    assert.ok(manifest.name, 'name жоқ');
    assert.ok(manifest.start_url, 'start_url жоқ');
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'иконкалар жеткіліксіз');
  });
});

describe('Фаза 7: басты беттегі басты әрекет және API', () => {
  let server;
  before(async () => { server = await startServer(); });
  after(async () => { await server?.stop(); });

  test('басты бетте бір басты әрекет бар', async () => {
    const html = await readFile(path.join(FRONTEND, 'index.html'), 'utf8');
    assert.ok(html.includes('class="primary-action"'), 'primary-action блогы жоқ');
    assert.match(html, /Бүгінгі тапсырмаға өту/, 'CTA мәтіні жоқ');
  });

  test('robots.txt әкімші бетті жабады', async () => {
    const robots = await readFile(path.join(FRONTEND, 'robots.txt'), 'utf8');
    assert.match(robots, /Disallow: \/admin\.html/);
    assert.match(robots, /Sitemap:/);
  });

  test('тұлға беті кірусіз ашылады және кэштеледі', async () => {
    const client = makeClient(server.base);
    const response = await client.request('/tulgalar/tole-bi/index.html', { raw: true });
    assert.equal(response.status, 200);
    // HTML беттері no-store (сессияға тәуелді).
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });

  test('i18n JSON файлдары қолжетімді', async () => {
    const client = makeClient(server.base);
    for (const lang of ['kk', 'ru', 'en']) {
      const { status, data } = await client.request(`/i18n/${lang}.json`);
      assert.equal(status, 200);
      assert.ok(data.nav, `${lang}: nav бөлімі жоқ`);
    }
  });

  test('sw.js және a11y.css қолжетімді', async () => {
    const client = makeClient(server.base);
    assert.equal((await client.request('/sw.js', { raw: true })).status, 200);
    assert.equal((await client.request('/styles/a11y.css', { raw: true })).status, 200);
  });
});


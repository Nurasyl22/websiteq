// ============================================================================
//  Sitemap генераторы (Фаза 7.6).
//
//  frontend/ ішіндегі барлық нақты беттерді тауып, sitemap.xml құрайды.
//  Соңғы өзгеру уақыты файлдың mtime-інен алынады.
//
//    npm run sitemap
// ============================================================================
import { readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BACKEND = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(BACKEND, '../frontend');
const SITE = process.env.SITE_URL || 'https://zhaik.xyz';

// Жарияланбайтын беттер (кіру қажет, ішкі).
const EXCLUDE = new Set(['login.html', 'admin.html', 'offline.html']);
// Google индекстеуіне ашық, мазмұндық беттер.
const PUBLIC_PAGES = new Set([
  'index.html', 'ne.html', 'tarih.html', 'turler.html', 'tulga.html', 'jinak.html',
  'derek.html', 'oyin.html', 'ai.html', 'dau.html'
]);

async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      files.push(...await walk(full));
    } else if (entry.name.endsWith('.html')) {
      files.push(full);
    }
  }
  return files;
}

/** Жария (кірусіз) беттер тізімі. */
export async function publicPages() {
  const files = await walk(FRONTEND);
  const pages = [];
  for (const file of files) {
    const rel = path.relative(FRONTEND, file).replace(/\\/g, '/');
    if (EXCLUDE.has(rel)) continue;
    // Тұлға беттері — жария; қалғандарынан тек ашық мазмұндық беттер алынады.
    const isPersonPage = rel.startsWith('tulgalar/') && rel.endsWith('/index.html');
    if (!isPersonPage && !PUBLIC_PAGES.has(rel)) continue;
    const info = await stat(file);
    const isRoot = rel === 'index.html';
    pages.push({ path: rel, lastmod: info.mtime.toISOString().slice(0, 10), priority: isRoot ? '1.0' : '0.8' });
  }
  // Тұлғаларды аты бойынша реттейміз (тұрақты нәтиже).
  return pages.sort((a, b) => a.path.localeCompare(b.path));
}

export async function buildSitemap() {
  const pages = await publicPages();
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';
  const body = pages.map(page => {
    // Басты бет үшін canonical жол — '/'
    const loc = page.path === 'index.html' ? `${SITE}/` : `${SITE}/${page.path}`;
    return `  <url><loc>${loc}</loc><lastmod>${page.lastmod}</lastmod><priority>${page.priority}</priority></url>`;
  }).join('\n');
  return `${head}\n${body}\n</urlset>\n`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const xml = await buildSitemap();
  await writeFile(path.join(FRONTEND, 'sitemap.xml'), xml, 'utf8');
  const count = (xml.match(/<url>/g) || []).length;
  console.log(`sitemap.xml жаңартылды: ${count} бет`);
}

// Навигацияның құрылымын тексереді: әр бетте nav бар ма, бургер мен сілтемелер толық па.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const FRONTEND = process.argv[2] || path.resolve('..', 'frontend');
const pages = process.argv.slice(3);

for (const page of pages) {
  let html;
  try {
    html = readFileSync(path.join(FRONTEND, page), 'utf8');
  } catch {
    console.log(`${page.padEnd(20)} ФАЙЛ ЖОҚ`);
    continue;
  }
  const navMatch = html.match(/<nav id="siteNav"[\s\S]*?<\/nav>/);
  if (!navMatch) {
    console.log(`${page.padEnd(20)} NAV ЖОҚ`);
    continue;
  }
  const nav = navMatch[0];
  const flags = [
    ['lk', /id="lk"/.test(nav)],
    ['links', /class="lk-links"/.test(nav)],
    ['actions', /class="lk-actions"/.test(nav)],
    ['bg', /id="bg"/.test(nav)],
    ['snd', /id="snd"/.test(nav)]
  ];
  const navLinks = (nav.match(/data-nav=/g) || []).length;
  const parts = flags.map(([name, ok]) => `${name}=${ok ? '✓' : '✗'}`).join(' ');
  console.log(`${page.padEnd(20)} ${parts}  navlinks=${navLinks}`);
}

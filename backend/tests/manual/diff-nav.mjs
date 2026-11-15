// Бір беттің nav блогын канондық нұсқасымен салыстырып көрсетеді.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, '..', '..', '..', 'frontend');

const rel = process.argv[2] || 'index.html';
const html = await readFile(path.join(FRONTEND, rel), 'utf8');
const match = html.match(/<nav id="siteNav"[\s\S]*?<\/nav>/);
if (!match) {
  console.log('nav табылмады');
  process.exit(0);
}
console.log('=== ҚАЗІРГІ (' + match[0].length + ' таңба) ===');
console.log(match[0].slice(0, 700));
console.log('');
console.log('=== ЖАҢА (бірінші 700 таңба) ===');

const script = await readFile(path.join(HERE, 'sync-nav.mjs'), 'utf8');
const depth = rel.split('/').length - 1;
const base = depth > 0 ? '../'.repeat(depth) : '';
const LINKS = [['index.html', 'Басты бет'], ['ne.html', 'Шешендік сөз'], ['tarih.html', 'Тарихы'], ['turler.html', 'Түрлері'], ['tulga.html', 'Тұлғалар'], ['jinak.html', 'Жинақ'], ['oyin.html', 'Ойын'], ['derek.html', 'Әдебиет']];
const links = LINKS.map(([f, l]) => `<a href="${base}${f}" data-nav="${f}" title="${l}">${l}</a>`).join('');
console.log(`<nav ...><div class="lk-links">${links}</div>...`);
console.log('');
console.log('Скрипт бар ма:', script.includes('buildNav'));

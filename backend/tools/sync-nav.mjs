// Барлық HTML беттегі <nav id="siteNav"> блогын канондық толық мәзірге ауыстырады.
//
// Неге бұл керек: жаңа беттердің навигациясы 2–3 сілтемеден тұратын,
// бургер мен дыбыс батырмасы мүлде жоқ еді. Нәтижесінде телефонда мәзір
// ашылмай, жаңа беттер сайттан «жоғалып» қалған.
//
// Скрипт идемпотентті: қайта іске қосқанда бірдей нәтиже береді.
// Іске қосу: node tools/sync-nav.mjs [--check]
//   --check  өзгертусіз, тек айырмашылық бар беттерді көрсетеді (CI үшін).

import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, '..', '..', 'frontend');
const CHECK_ONLY = process.argv.includes('--check');

// Мәзірде болмайтын беттер (өз қабықшасы бар).
const SKIP = new Set(['login.html', 'offline.html', 'admin.html']);

const ICON_AI = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.2l1.7 5.1 5.1 1.7-5.1 1.7L12 16.8l-1.7-5.1L5.2 10l5.1-1.7z" fill="currentColor"/><path d="M18.4 15.2l.8 2.3 2.3.8-2.3.8-.8 2.3-.8-2.3-2.3-.8 2.3-.8z" fill="currentColor" opacity=".7"/></svg>';
const ICON_PROGRESS = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 20V11M10 20V4M16 20v-6M22 20H2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICON_PROFILE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="3.8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4.4 20.6c1.5-3.9 4.2-5.9 7.6-5.9s6.1 2 7.6 5.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICON_SOUND = '<svg class="ic-sound" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9.4h3.3L12 5.3v13.4L7.3 14.6H4z" fill="currentColor"/><path d="M15.4 8.7a4.8 4.8 0 0 1 0 6.6M18 6.2a8.2 8.2 0 0 1 0 11.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><svg class="ic-muted" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9.4h3.3L12 5.3v13.4L7.3 14.6H4z" fill="currentColor"/><path d="M15.8 9.6l4.8 4.8M20.6 9.6l-4.8 4.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICON_BURGER = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const LOGO = '<svg class="logo-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle cx="16" cy="16" r="13.4" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="16" cy="16" r="7.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M16 2.6v5.4M16 24v5.4M2.6 16H8M24 16h5.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';

const LINKS = [
  ['index.html', 'Басты бет'],
  ['ne.html', 'Шешендік сөз'],
  ['tarih.html', 'Тарихы'],
  ['turler.html', 'Түрлері'],
  ['tulga.html', 'Тұлғалар'],
  ['jinak.html', 'Жинақ'],
  ['oyin.html', 'Ойын'],
  ['derek.html', 'Әдебиет']
];

const ACTIONS = [
  ['ai.html', 'ai-nav-button', 'Шешен AI', ICON_AI],
  ['progress.html', 'progress-nav-button', 'Үлгерім', ICON_PROGRESS],
  ['profile.html', 'profile-nav-button', 'Профиль', ICON_PROFILE]
];

/** Беттің тереңдігіне қарай түбір жолын қайтарады. */
function baseFor(relPath) {
  const depth = relPath.split(/[\\/]/).length - 1; // frontend/ түбіріне қатысты
  return depth > 0 ? '../'.repeat(depth) : '';
}

function buildNav(relPath) {
  const base = baseFor(relPath);
  const links = LINKS
    .map(([file, label]) => `<a href="${base}${file}" data-nav="${file}" title="${label}">${label}</a>`)
    .join('');
  const actions = ACTIONS
    .map(([file, cls, label, icon]) => `<a class="${cls}" href="${base}${file}" data-nav="${file}" title="${label}">${icon}<span>${label}</span></a>`)
    .join('');
  return `<nav id="siteNav" aria-label="Негізгі мәзір"><a class="logo" href="${base}index.html" aria-label="Шешен сөз — басты бет">${LOGO}<span>Шешен сөз</span></a><div id="lk"><div class="lk-links">${links}</div><div class="lk-actions">${actions}<button id="snd" class="nav-sound" type="button" aria-label="Дыбысты өшіру" aria-pressed="true">${ICON_SOUND}</button></div></div><button id="bg" class="nav-burger" type="button" aria-label="Мәзірді ашу" aria-expanded="false" aria-controls="lk">${ICON_BURGER}</button></nav>`;
}

async function walk(dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

const files = await walk(FRONTEND);
let changed = 0;
let skipped = 0;
const drifted = [];

for (const file of files) {
  const rel = path.relative(FRONTEND, file);
  if (SKIP.has(rel)) { skipped += 1; continue; }

  const html = await readFile(file, 'utf8');
  const match = html.match(/<nav id="siteNav"[\s\S]*?<\/nav>/);
  if (!match) {
    console.log(`  ⚠ nav жоқ: ${rel}`);
    skipped += 1;
    continue;
  }

  const wanted = buildNav(rel);
  if (match[0] === wanted) continue;

  drifted.push(rel);
  if (CHECK_ONLY) continue;

  // BOM-сыз UTF-8 болып жазылады (тесттер BOM-ды қабылдамайды).
  const next = html.replace(match[0], wanted);
  await writeFile(file, next, 'utf8');
  changed += 1;
}

if (CHECK_ONLY) {
  if (drifted.length) {
    console.log(`Навигациясы ескірген беттер (${drifted.length}):`);
    for (const rel of drifted) console.log(`  • ${rel}`);
    process.exitCode = 1;
  } else {
    console.log('Барлық бетте навигация бірдей.');
  }
} else {
  console.log(`Жаңартылды: ${changed} бет. Өткізілді: ${skipped}.`);
}

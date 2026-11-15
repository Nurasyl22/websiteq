// Серверден беттерді алып, навигацияның HTML-де толық екенін тексереді.
const BASE = process.argv[2] || 'http://127.0.0.1:3311';
const pages = process.argv.slice(3);

for (const page of pages) {
  try {
    const res = await fetch(`${BASE}/${page}`, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      console.log(`${page.padEnd(24)} ${res.status} → ${res.headers.get('location')}`);
      continue;
    }
    const html = await res.text();
    const navLinks = (html.match(/data-nav=/g) || []).length;
    const burger = html.includes('id="bg"');
    const snd = html.includes('id="snd"');
    console.log(`${page.padEnd(24)} ${res.status} navlinks=${navLinks} bg=${burger} snd=${snd}`);
  } catch (error) {
    console.log(`${page.padEnd(24)} ҚАТЕ: ${error.message}`);
  }
}

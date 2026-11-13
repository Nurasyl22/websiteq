const SYSTEM = `Сен — «Шешен сөз» қазақ тіліндегі білім беру платформасының AI көмекшісісің. Негізгі міндетің: шешендік өнер, қазақ билері мен жыраулары, пікірталас, аргумент құру, мәтін жазу және сөйлеу мәдениеті бойынша көмектесу. Әдепті, нақты, түсінікті қазақ тілінде жауап бер. Оқушыға дайын жауаппен бірге қысқа түсіндірме бер. Дерекке сенімді болмасаң, ойдан шығарма және белгіле. Қауіпті немесе заңсыз әрекетке көмектеспе.`;

const TASKS = {
  chat: 'Оқушының сұрағына қазақ тілінде жауап бер.',
  coach: 'Шешендік сөз сөйлеу бойынша жаттықтырушы бол. Мына мәтінді құрылым, дәлел, тіл байлығы, әсерлілік бойынша бағалап, нақты жақсарту жолдарын ұсын.',
  debate: 'Пікірталас жаттықтырушысы бол. Тақырып бойынша екі жақтың дәлелдерін, қарсы уәждерін және қорытындысын құр. Біржақты үгіттеме.',
  essay: 'Қазақ тілінде сауатты, құрылымды эссе немесе сөз мәтінін жазуға көмектес. Кіріспе, негізгі бөлім, қорытындыны ажырат.',
  quiz: 'Берілген тақырып бойынша 5 тест сұрағын жаса. Әр сұрақта 4 нұсқа, бір дұрыс жауап және соңында жауап кілті болсын.',
  explain: 'Күрделі ұғымды оқушыға қарапайым тілмен түсіндіріп, мысал келтір.'
};

const providers = () => [
  process.env.GROQ_API_KEY && { name: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', key: process.env.GROQ_API_KEY, model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile', kind: 'openai' },
  process.env.GEMINI_API_KEY && { name: 'Gemini', key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || 'gemini-2.5-flash', kind: 'gemini' },
  process.env.OPENROUTER_API_KEY && { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', key: process.env.OPENROUTER_API_KEY, model: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free', kind: 'openai' }
].filter(Boolean);

async function ask(provider, prompt, task, history = []) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35000);
  try {
    let response;
    if (provider.kind === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent?key=${encodeURIComponent(provider.key)}`;
      response = await fetch(url, { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM + '\n' + task }] }, contents: [...history.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), { role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7, maxOutputTokens: 1400 } }) });
    } else {
      response = await fetch(provider.url, { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.key}`, ...(provider.name === 'OpenRouter' ? { 'HTTP-Referer': process.env.SITE_URL || 'https://zhaik.xyz', 'X-Title': 'Sheshen Soz' } : {}) }, body: JSON.stringify({ model: provider.model, messages: [{ role: 'system', content: SYSTEM + '\n' + task }, ...history, { role: 'user', content: prompt }], temperature: 0.7, max_tokens: 1400 }) });
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`${provider.name} HTTP ${response.status}: ${data?.error?.message || data?.message || 'сұрау орындалмады'}`);
    const answer = provider.kind === 'gemini' ? data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('\n').trim() : data?.choices?.[0]?.message?.content?.trim();
    if (!answer) throw new Error(`${provider.name}: бос жауап`);
    return answer;
  } finally { clearTimeout(timeout); }
}

export async function generateAI(prompt, task = 'chat', history = []) {
  const list = providers();
  if (!list.length) throw Object.assign(new Error('AI API кілті орнатылмаған. Render → Environment ішіне тегін API кілттерінің бірін қосыңыз.'), { status: 503 });
  const errors = [];
  for (const provider of list) {
    try { return { answer: await ask(provider, prompt, TASKS[task] || TASKS.chat, history), provider: provider.name }; }
    catch (error) { errors.push(`${provider.name}: ${error.message}`); }
  }
  console.error('[AI providers failed]', errors.join(' | '));
  throw Object.assign(new Error('Қазір тегін AI сервистері жауап бермей тұр немесе лимиті біткен. Біраздан кейін қайталап көріңіз.'), { status: 503 });
}

export function aiProviderStatus() {
  return providers().map(({ name, model }) => ({ name, model, configured: true }));
}

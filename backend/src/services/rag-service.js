// ============================================================================
//  Фаза 6.1: RAG — контенттен іздеу (BM25, сыртқы векторлық ДҚ жоқ).
//
//  Индекс: 50 тұлға бетінің мазмұны + жинақ сөздері + дау кейстері.
//  Сұраққа ең қатысты үзінділерді тауып, AI-ға контекст ретінде береді.
//  Жауап соңында дереккөз сілтемесі көрсетіледі.
// ============================================================================

const STOP_WORDS = new Set([
  'және', 'мен', 'бен', 'пен', 'үшін', 'туралы', 'болды', 'болған', 'бар', 'жоқ', 'бұл', 'ол', 'осы',
  'қандай', 'қалай', 'кім', 'не', 'қайда', 'қашан', 'неге', 'деген', 'дейін', 'кейін', 'сияқты',
  'и', 'в', 'на', 'с', 'по', 'для', 'что', 'как', 'кто', 'это', 'the', 'a', 'an', 'is', 'are', 'of', 'to',
  'and', 'or', 'in', 'on', 'for', 'what', 'who', 'how'
]);

/** Мәтінді іздеуге жарамды токендерге бөледі. */
export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map(token => token.trim())
    .filter(token => token.length >= 2 && !STOP_WORDS.has(token));
}

/**
 * BM25 индексті құрады.
 * @param {Array<{id, title, text, url, kind}>} documents
 */
export function buildIndex(documents) {
  const docs = documents.map((doc, index) => {
    const tokens = tokenize(`${doc.title} ${doc.text}`);
    const termFreq = new Map();
    for (const token of tokens) termFreq.set(token, (termFreq.get(token) || 0) + 1);
    return {
      index,
      id: doc.id,
      title: doc.title,
      text: doc.text,
      url: doc.url,
      kind: doc.kind || 'page',
      length: tokens.length,
      termFreq
    };
  });

  const docFreq = new Map();
  for (const doc of docs) {
    for (const token of doc.termFreq.keys()) docFreq.set(token, (docFreq.get(token) || 0) + 1);
  }

  const avgLength = docs.length ? docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length : 0;
  return { docs, docFreq, avgLength, total: docs.length };
}

const K1 = 1.5;
const B = 0.75;

/**
 * BM25 бойынша ең қатысты құжаттарды табады.
 * @returns {Array<{doc, score}>}
 */
export function search(index, query, { limit = 4, minScore = 0.5 } = {}) {
  if (!index || !index.docs.length) return [];
  const queryTokens = tokenize(query);
  if (!queryTokens.length) return [];
  const scored = [];
  for (const doc of index.docs) {
    let score = 0;
    for (const token of new Set(queryTokens)) {
      const freq = doc.termFreq.get(token) || 0;
      if (!freq) continue;
      const df = index.docFreq.get(token) || 0;
      const idf = Math.log(1 + (index.total - df + 0.5) / (df + 0.5));
      const denominator = freq + K1 * (1 - B + B * (doc.length / (index.avgLength || 1)));
      score += idf * ((freq * (K1 + 1)) / denominator);
    }
    if (score >= minScore) scored.push({ doc, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * AI-ға берілетін контекст блогын құрады.
 * @returns {{context: string, sources: Array<{title, url}>}}
 */
export function buildContext(index, query, { limit = 4, maxChars = 2400 } = {}) {
  const hits = search(index, query, { limit });
  if (!hits.length) return { context: '', sources: [] };
  const parts = [];
  const sources = [];
  let used = 0;
  for (const hit of hits) {
    // Үзіндіні сұраққа ең жақын бөлігінен аламыз (қарапайым терезе).
    const snippet = extractSnippet(hit.doc.text, query, 500);
    const piece = `### ${hit.doc.title}\n${snippet}`;
    if (used + piece.length > maxChars) break;
    parts.push(piece);
    sources.push({ title: hit.doc.title, url: hit.doc.url, score: Math.round(hit.score * 100) / 100 });
    used += piece.length;
  }
  return { context: parts.join('\n\n'), sources };
}

/** Мәтіннен сұрақ сөздері бар үзінді алады. */
export function extractSnippet(text, query, maxChars = 500) {
  const source = String(text || '').replace(/\s+/g, ' ').trim();
  if (source.length <= maxChars) return source;
  const tokens = tokenize(query);
  let bestStart = 0;
  let bestHits = -1;
  for (let start = 0; start < source.length; start += 120) {
    const windowText = source.slice(start, start + maxChars).toLowerCase();
    const hits = tokens.filter(token => windowText.includes(token)).length;
    if (hits > bestHits) { bestHits = hits; bestStart = start; }
  }
  return (bestStart > 0 ? '…' : '') + source.slice(bestStart, bestStart + maxChars) + (bestStart + maxChars < source.length ? '…' : '');
}

/**
 * Контенттен индекстелетін құжаттар тізімін құрады.
 * @param {{people, quotes, cases, glossary}} content
 */
export function buildDocuments(content) {
  const documents = [];
  for (const person of content.people || []) {
    documents.push({
      id: `person:${person.slug}`,
      title: person.name,
      text: `${person.name}. ${person.role}. ${person.years}. ${person.region}. ${person.blurb}`,
      url: `/tulgalar/${person.slug}/index.html`,
      kind: 'person'
    });
  }
  for (const quote of content.quotes || []) {
    documents.push({
      id: `quote:${quote.id || quote.author}`,
      title: quote.title || quote.author,
      text: `«${quote.text}» — ${quote.author}. ${quote.context || ''}`,
      url: quote.url || '/jinak.html',
      kind: 'quote'
    });
  }
  for (const item of content.cases || []) {
    documents.push({
      id: `case:${item.id}`,
      title: item.title,
      text: `${item.title}. ${item.context} ${item.explanation || ''}`,
      url: `/dau.html?case=${item.id}`,
      kind: 'case'
    });
  }
  for (const term of content.glossary || []) {
    documents.push({
      id: `term:${term.term}`,
      title: term.term,
      text: `${term.term} — ${term.definition}`,
      url: '/jinak.html',
      kind: 'term'
    });
  }
  return documents;
}

// ============================================================================
//  Оқу функцияларының дерек қабаты (Фаза 3).
//
//  Бұл модуль ЖАДТАҒЫ `userDb` құжатын пайдаланады (server.js осыны береді),
//  сондықтан JSON fallback режимінде де, PostgreSQL режимінде де бірдей
//  жұмыс істейді. Нормаланған кестелерге көшу кезең-кезеңімен жүреді:
//  бұл қабат интерфейсті ұстап тұрады, ішкі іске асыру ауыса алады.
//
//  Әр оқушының оқу күйі user.learning ішінде сақталады:
//    {
//      review:      { [questionId]: { source, dueAt, step, correctStreak } },
//      diagnostic:  { takenAt, answers, topicScores, weakTopics },
//      duel:        { roomCode, role, score, finishedAt }
//    }
// ============================================================================

import { REVIEW_MAX_STEP } from '../config/constants.js';

/** Оқушының оқу күйін қамтамасыз етеді (болмаса құрады). */
export function ensureLearning(user) {
  user.learning ||= {};
  user.learning.review ||= {};
  return user.learning;
}

// ── Spaced repetition ──────────────────────────────────────────────────────

/**
 * Сұрақты қайталау қатарына қосады.
 *
 * Әдепкіде мерзім — дәл қазір (қате жауап бірден қайталауға шығады).
 * `options.delayDays` берілсе, мерзім сонша күннен кейінге жылжиды
 * (дұрыс жауап берілген тапсырма ертеңнен бастап қайталанады).
 * `options.force` — бұрынғы жазбаның сатысына қарамай қайта жазу
 * (қате жауап әрқашан бірінші сатыға түседі).
 */
export function addToReview(user, questionId, source = 'quiz', now = new Date(), options = {}) {
  const learning = ensureLearning(user);
  const existing = learning.review[questionId];
  const nextStep = Math.max(0, Number(options.step) || 0);
  // Бұрынғы жазба тереңірек сатыда болса және мәжбүрлеу болмаса — оны кейінге
  // жылжытпаймыз: дұрыс жауап бұрын қойылған кестені бұзбауы керек.
  if (existing && !options.force && Number(existing.step) > nextStep) return existing;
  const delayDays = Math.max(0, Number(options.delayDays) || 0);
  learning.review[questionId] = {
    source,
    dueAt: new Date(now.getTime() + delayDays * 86400000).toISOString(),
    step: nextStep,
    correctStreak: 0,
    updatedAt: now.toISOString()
  };
  return learning.review[questionId];
}

/** Қайталау нәтижесін жазады. */
export function recordReviewResult(user, questionId, correct, next, now = new Date()) {
  const learning = ensureLearning(user);
  if (next.graduated) {
    delete learning.review[questionId];
    return null;
  }
  const previous = learning.review[questionId] || {};
  learning.review[questionId] = {
    source: previous.source || 'quiz',
    dueAt: next.dueAt.toISOString(),
    step: next.step,
    correctStreak: correct ? (Number(previous.correctStreak) || 0) + 1 : 0,
    updatedAt: now.toISOString()
  };
  return learning.review[questionId];
}

/** Бүгін қайталауға тиісті сұрақтар. */
export function dueReviewItems(user, now = new Date()) {
  const learning = ensureLearning(user);
  return Object.entries(learning.review)
    // Ескерту: жазба өрісі `step` деп аталады. Бұрын мұнда `intervalStep`
    // тексерілетін — ол өріс ешқашан жазылмағандықтан, тізім әрқашан бос
    // қалып, «Бүгінгі қайталау» ешқашан сұрақ көрсетпейтін.
    .map(([questionId, item]) => ({ questionId, ...item }))
    .filter(item => Number(item.step ?? 0) < REVIEW_MAX_STEP && item.dueAt && new Date(item.dueAt) <= now)
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
}

/** Қайталау статистикасы. */
export function reviewSummary(user, now = new Date()) {
  const learning = ensureLearning(user);
  const all = Object.values(learning.review);
  return {
    total: all.length,
    due: all.filter(item => Number(item.step ?? 0) < REVIEW_MAX_STEP && item.dueAt && new Date(item.dueAt) <= now).length,
    graduated: 0,
    nextDueAt: all.length
      ? all.map(item => item.dueAt).filter(Boolean).sort()[0] || null
      : null
  };
}

// ── Диагностикалық тест ────────────────────────────────────────────────────

/**
 * Диагностика нәтижесін талдап, әлсіз тақырыптарды анықтайды.
 * @param {Array<{topic:string, correct:boolean}>} answers
 */
export function analyzeDiagnostic(answers, now = new Date()) {
  const topicScores = {};
  for (const answer of Array.isArray(answers) ? answers : []) {
    const topic = String(answer?.topic || 'басқа').slice(0, 40);
    topicScores[topic] ||= { total: 0, correct: 0 };
    topicScores[topic].total += 1;
    if (answer.correct) topicScores[topic].correct += 1;
  }
  // Әлсіз = дұрыс жауап үлесі 60%-дан төмен (немесе 1 сұрақ қана болса — 0 дұрыс).
  const weakTopics = Object.entries(topicScores)
    .map(([topic, value]) => ({ topic, ...value, ratio: value.total ? value.correct / value.total : 0 }))
    .filter(item => item.ratio < 0.6)
    .sort((a, b) => a.ratio - b.ratio)
    .map(item => item.topic);
  return { takenAt: now.toISOString(), answers, topicScores, weakTopics };
}

/** Диагностика нәтижесін сақтайды. */
export function saveDiagnostic(user, result) {
  const learning = ensureLearning(user);
  learning.diagnostic = result;
  return learning.diagnostic;
}

/** Тақырып бойынша ұсыныс (әлсіз тақырыптардан). */
export function recommendations(user) {
  const learning = ensureLearning(user);
  const weak = learning.diagnostic?.weakTopics || [];
  const topics = [
    { id: 'билер', label: 'Билер', page: 'tulga.html', hint: 'Төле, Қазыбек, Әйтеке билердің шешендік сөздерін оқы.' },
    { id: 'жыраулар', label: 'Жыраулар', page: 'tulga.html', hint: 'Жыраулардың толғауларымен таныс.' },
    { id: 'тарих', label: 'Тарих', page: 'tarih.html', hint: 'Шешендік сөздің тарихын қара.' },
    { id: 'түрлері', label: 'Түрлері', page: 'turler.html', hint: 'Шешендік сөздің түрлерін үйрен.' },
    { id: 'дау', label: 'Дау кейстері', page: 'dau.html', hint: 'Би рөлінде дау шешіп көр.' }
  ];
  const missing = topics.filter(topic => weak.includes(topic.id));
  const fallback = topics.filter(topic => !weak.includes(topic.id)).slice(0, 2);
  return (missing.length ? missing : fallback).slice(0, 3);
}

// ── Байланыс графы және уақыт сызығы (клиентке керек деректер) ────────────

/** relations.json пішімін тексеріп, граф түйіндері мен қырларын қайтарады. */
export function buildGraph(relations, people) {
  const nodes = (Array.isArray(people) ? people : []).map(person => ({
    id: person.slug,
    name: person.name,
    role: person.role || '',
    years: person.years || ''
  }));
  const known = new Set(nodes.map(node => node.id));
  const edges = (Array.isArray(relations) ? relations : [])
    .filter(edge => edge && known.has(edge.from) && known.has(edge.to))
    .map(edge => ({
      from: edge.from,
      to: edge.to,
      type: ['замандас', 'ұстаз-шәкірт', 'қарсылас', 'туыс', 'ізбасар'].includes(edge.type) ? edge.type : 'замандас',
      note: String(edge.note || '').slice(0, 200)
    }));
  return { nodes, edges };
}

/** Уақыт сызығы: тұлғаларды ғасыр/жыл бойынша топтайды. */
export function buildTimeline(people) {
  const groups = new Map();
  for (const person of Array.isArray(people) ? people : []) {
    const years = String(person.years || '');
    const match = years.match(/(\d{3,4})/);
    const year = match ? Number(match[1]) : null;
    const century = year ? Math.floor(year / 100) * 100 : null;
    const key = century ? `${century}-ші ғасыр` : 'Кезеңі белгісіз';
    if (!groups.has(key)) groups.set(key, { period: key, century, people: [] });
    groups.get(key).people.push({
      slug: person.slug,
      name: person.name,
      years,
      region: person.region || '',
      role: person.role || ''
    });
  }
  return [...groups.values()]
    .sort((a, b) => (a.century || 9999) - (b.century || 9999))
    .map(group => ({ ...group, people: group.people.sort((a, b) => a.name.localeCompare(b.name, 'kk')) }));
}

/** Аймақ бойынша топтау (карта үшін). */
export function buildRegions(people) {
  const regions = new Map();
  for (const person of Array.isArray(people) ? people : []) {
    const region = String(person.region || 'Белгісіз').trim() || 'Белгісіз';
    if (!regions.has(region)) regions.set(region, []);
    regions.get(region).push({ slug: person.slug, name: person.name, years: person.years || '', role: person.role || '' });
  }
  return [...regions.entries()]
    .map(([region, list]) => ({ region, count: list.length, people: list.sort((a, b) => a.name.localeCompare(b.name, 'kk')) }))
    .sort((a, b) => b.count - a.count);
}

// ── Қазақстан картасы: өңірлер бойынша топтау ─────────────────────────────
//  Координаталар frontend/images/kazakhstan.svg көрінісінде (viewBox 0 0 1000 546).
//  Әр аймақ «Қазақстанның қай жері» екенін білдіреді; people.json ішіндегі
//  `region` мәтіндері осы аймақтарға сәйкестендіріледі.
export const REGION_ZONES = [
  { key: 'west', title: 'Орал · Атырау', x: 110, y: 300, regions: ['Батыс Қазақстан'] },
  { key: 'bokei', title: 'Бөкей Ордасы', x: 165, y: 326, regions: ['Бөкей Ордасы'] },
  { key: 'aktobe', title: 'Ақтөбе', x: 245, y: 300, regions: [] },
  { key: 'torgai', title: 'Торғай', x: 350, y: 240, regions: ['Торғай өңірі'] },
  { key: 'kostanay', title: 'Қостанай', x: 420, y: 175, regions: ['Қостанай өңірі'] },
  { key: 'north', title: 'Солтүстік Қазақстан', x: 520, y: 120, regions: ['Солтүстік Қазақстан'] },
  { key: 'kokshetau', title: 'Көкшетау', x: 520, y: 185, regions: ['Көкшетау өңірі'] },
  { key: 'arka', title: 'Ақмола · Арқа', x: 560, y: 235, regions: ['Ақмола өңірі', 'Арқа'] },
  { key: 'pavlodar', title: 'Павлодар · Баянауыл', x: 700, y: 195, regions: ['Павлодар өңірі', 'Баянауыл өңірі'] },
  { key: 'east', title: 'Шығыс Қазақстан', x: 790, y: 270, regions: [] },
  { key: 'center', title: 'Орталық · Орта жүз', x: 610, y: 290, regions: ['Орта жүз', 'Орта жүз, Абылай хан заманы'] },
  { key: 'zhetisu', title: 'Жетісу', x: 750, y: 360, regions: ['Жетісу'] },
  { key: 'alatau', title: 'Алатау · Ұлы жүз', x: 690, y: 430, regions: ['Алатау бөктері', 'Ұлы жүз'] },
  { key: 'syr', title: 'Сыр бойы', x: 355, y: 375, regions: ['Сыр бойы'] },
  { key: 'south', title: 'Оңтүстік · Кіші жүз', x: 472, y: 454, regions: ['Кіші жүз', 'Кіші жүз, Есім хан заманы'] },
  { key: 'taraz', title: 'Тараз', x: 560, y: 430, regions: [] }
];

/**
 * Тұлғаларды карта аймақтарына топтайды.
 * Географиялық емес (дәуірге байланысты) жазбалар — `unplaced` ішінде,
 * себебі оларды картадағы нақты нүктеге қою дұрыс болмас еді.
 */
export function buildRegionMap(people) {
  const byRegion = new Map();
  for (const person of Array.isArray(people) ? people : []) {
    const region = String(person.region || 'Белгісіз').trim() || 'Белгісіз';
    if (!byRegion.has(region)) byRegion.set(region, []);
    byRegion.get(region).push({ slug: person.slug, name: person.name, years: person.years || '', role: person.role || '', region });
  }
  const claimed = new Set();
  const zones = REGION_ZONES.map(zone => {
    const people_ = [];
    for (const region of zone.regions) {
      claimed.add(region);
      people_.push(...(byRegion.get(region) || []));
    }
    return {
      key: zone.key,
      title: zone.title,
      x: zone.x,
      y: zone.y,
      count: people_.length,
      regions: zone.regions.filter(region => byRegion.has(region)),
      people: people_.sort((a, b) => a.name.localeCompare(b.name, 'kk'))
    };
  });
  const unplaced = [...byRegion.entries()]
    .filter(([region]) => !claimed.has(region))
    .map(([region, list]) => ({ region, count: list.length, people: list.sort((a, b) => a.name.localeCompare(b.name, 'kk')) }))
    .sort((a, b) => b.count - a.count);
  return { zones, unplaced };
}

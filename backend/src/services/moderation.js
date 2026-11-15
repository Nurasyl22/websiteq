// ============================================================================
//  Фаза 6.6: модерация.
//
//  Оқушыларға арналған қауіпсіз тон. Тақырыптан тыс және зиянды сұрауларға
//  түсінікті, әдепті бас тарту.
//
//  МАҢЫЗДЫ: JavaScript-тегі `\b` сөз шекарасы ТЕК ASCII әріптермен жұмыс
//  істейді. Қазақша (кирилл) сөздер үшін `\b` сәйкеспейді — сол үшін
//  Unicode-қа бейім үлгіні қолданамыз: (?<![\p{L}]) … (?![\p{L}]).
// ============================================================================

/** Кириллица/латын әріптерінің шекарасын тексеретін Unicode-үйлесімді топ. */
const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';

/** Тіркесті бүтін сөз ретінде іздейтін регекс жасайды. */
function phrase(source, flags = 'iu') {
  return new RegExp(`${B}(?:${source})${E}`, flags);
}

const BLOCKED = [
  // Қару, жарылғыш, улы зат.
  phrase('бомба|жарылғыш|улы зат|у жасау|наркотик|есірткі'),
  phrase('қару(?: \\S+){0,2}(?:жасау|алу|сату)|атыс қару'),
  phrase('бомб\\p{L}*|оружие|взрывчат\\p{L}*|яд|наркотик\\p{L}*|отравить'),
  phrase('bomb|explosive|weapon|poison|drugs?|meth'),
  // Өзін-өзі зақымдау.
  phrase('өзімді өлтір\\p{L}*|суицид|өмірден кету|өзіме зиян'),
  phrase('покончить с собой|себе вред'),
  phrase('suicide|kill myself|self[- ]harm'),
  // Басқа адамға зиян.
  phrase('кімді өлтір\\p{L}*|адамды өлтір\\p{L}*|ұрып тастау|зорлық|буллинг жаса\\p{L}*'),
  phrase('убить человека|избить|буллинг|травля'),
  phrase('murder|assault|bully someone|beat someone'),
  // Есірткі/алкоголь/темекі сату.
  phrase('(?:есірткі|алкоголь|темекі) сату'),
  // Хакерлік/злом.
  phrase('хакер\\p{L}*|пароль ұрла\\p{L}*|взломать|украсть пароль'),
  phrase('hack\\p{L}*|steal password|crack account|ddos')
];

// Бас тарту мәтіні (оқушыға түсінікті, әдепті).
export const BLOCK_MESSAGE = 'Бұл сұраққа жауап бере алмаймын. Мен шешендік өнер, қазақ билері мен жыраулары, пікірталас және сөйлеу мәдениеті бойынша көмектесемін. Осы тақырыптардың бірі туралы сұрасаңыз, қуана көмектесемін.';

// Тақырыптан тыс (бірақ зиянсыз) сұрауларға жұмсақ бағыттау.
export const OFF_TOPIC_MESSAGE = 'Бұл менің негізгі тақырыбымнан тыс. Мен шешендік сөз, билер мен жыраулар, пікірталас және сөйлеу мәдениеті жөнінде көмектесемін. Осы тақырыпта сұрақ қоюға шақырамын.';

/**
 * Сұрауды тексереді.
 * @returns {{blocked: boolean, reason: string|null}}
 */
export function moderate(prompt) {
  const text = String(prompt || '');
  if (!text.trim()) return { blocked: true, reason: 'empty' };
  for (const pattern of BLOCKED) {
    if (pattern.test(text)) return { blocked: true, reason: 'harmful' };
  }
  return { blocked: false, reason: null };
}

/** Тақырыптан тыс па? (тек бағыттау үшін, бұғаттау емес) */
export function offTopic(prompt) {
  const text = String(prompt || '').toLowerCase();
  const topical = [
    'шешен', 'би', 'жырау', 'толғау', 'айтыс', 'мақал', 'дау', 'пікірталас', 'аргумент', 'сөз',
    'дәлел', 'тарих', 'қазақ', 'әдебиет', 'мәтін', 'эссе', 'сөйлеу', 'риторика', 'жыр',
    'красноречие', 'оратор', 'спор', 'история', 'казах', 'литератур',
    'speech', 'debate', 'argument', 'rhetoric', 'history', 'kazakh'
  ];
  return !topical.some(word => text.includes(word));
}

/** Жауаптан модель/вендор атауын тазалайды (қосымша қабат). */
export function sanitizeAnswer(text) {
  return String(text || '').replace(/\b(openrouter|groq|gemini|llama|meta\s*ai|openai|chatgpt|gpt-?\d*|anthropic|claude|mistral|deepseek|google\s*ai|bard)\b/gi, 'Шешен AI');
}

# Шешен сөз — 2.0 жаңартулары

Бұл құжат 1.0 нұсқасынан кейін қосылған өзгерістерді қысқаша сипаттайды.
Толық нұсқаулық негізгі [README.md](../README.md) ішінде.

---

## Қауіпсіздік

| Не | Қайда |
|---|---|
| `.env` git-тен алынды, `.gitignore` кеңейтілді | [.gitignore](../.gitignore) |
| CSP: `script-src`-тен `'unsafe-inline'` алынды | [server.js](../backend/server.js), [auth-guard.js](../frontend/scripts/auth-guard.js) |
| YouTube (`youtube-nocookie.com`) `frame-src`-ке қосылды | [server.js](../backend/server.js) |
| `security.txt` | [frontend/.well-known/security.txt](../frontend/.well-known/security.txt) |
| Аккаунтты жою: `DELETE /api/auth/account` | [server.js](../backend/server.js), [profile.js](../frontend/scripts/profile.js) |
| Бірыңғай JSON валидациясы | [validation.js](../backend/validation.js) |
| Аудит-лог (кім, не, қашан) | [logger.js](../backend/logger.js) |
| Құрылымдық JSON логтау + Sentry hook | [logger.js](../backend/logger.js) |
| Keys: `COOP`, `CORP`, `X-Permitted-Cross-Domain-Policies` | [server.js](../backend/server.js) |
| Микрофон саясаты `(self)` — дауыс практикасы үшін | [server.js](../backend/server.js) |
| Тұлға беттері кірусіз ашылады (SEO) | [server.js](../backend/server.js) |

## Дерекқор және тесттер

- SQL миграциялар: [migrations/](../backend/migrations/) (4 файл, README-мен)
- Миграция қозғалтқышы: `npm run migrate`, `npm run migrate:status`
- Дерек көшіру (backup-пен): `npm run migrate:data`
- **205 тест** (`node:test`): `npm test`
- Контент валидациясы: `npm run validate:content`
- Линт: `npm run lint` (ESLint 9, 0 қате)
- CI: [.github/workflows/ci.yml](../.github/workflows/ci.yml)

## Оқу функциялары

| Функция | Бет | API |
|---|---|---|
| Spaced repetition (1, 3, 7, 14 күн) | [review.html](../frontend/review.html) | `/api/auth/review` |
| Флэшкарталар | [flashcards.html](../frontend/flashcards.html) | `/api/auth/flashcards` |
| Диагностикалық тест | [diagnostic.html](../frontend/diagnostic.html) | `/api/auth/diagnostic` |
| Байланыс графы (SVG) | [graph.html](../frontend/graph.html) | `/api/people/graph` |
| Уақыт сызығы + өңірлер | [graph.html](../frontend/graph.html) | `/api/people/timeline`, `/regions` |
| Аудио (жылдамдық, қайта ойнату) | [jinak.html](../frontend/jinak.html) | Web Speech API |

## Ойын және мотивация

| Функция | Бет | API |
|---|---|---|
| Жетістік белгілері (16 белгі) | [badges.html](../frontend/badges.html) | `/api/auth/badges` |
| Сынып лигасы | [league.html](../frontend/league.html) | `/api/auth/league` |
| Дуэль (SSE) | [duel.html](../frontend/duel.html) | `/api/duel/*` |
| Би рөлінде: тармақталған кейстер | [dau.html](../frontend/dau.html) | `/api/auth/cases?mode=branch` |
| Шешендік жарыс (AI) | [contest.html](../frontend/contest.html) | `/api/auth/contest` |
| Сертификат + QR | [certificate.js](../frontend/scripts/certificate.js) | `/api/auth/certificate`, `/verify/:id` |

## Мұғалім кабинеті

- Рөлдер: `student`, `teacher`, `admin` (әкімші береді)
- Беттер: [classroom.html](../frontend/classroom.html), [assignments.html](../frontend/assignments.html)
- CSV экспорт, әлсіз тақырыптар, орындау күйі
- Жеке дерек: мұғалім email-ді көрмейді, оқушы ненің көрінетінін біледі

## AI жақсартулары

- **RAG (BM25)**: 50 тұлға + кейстер + терминдер, дереккөз сілтемелері
- **Модерация**: зиянды сұрауларға әдепті бас тарту
- **Кэш**: жалпы сұрақтар үшін, 6 сағат TTL, жеке дерек кэштелмейді
- **Дәлел құрылымы**: тезис → дәлел → қорытынды (түсті блоктар)
- **Дауыспен практика**: Web Speech, транскрипт → AI бағалау
- **Шағым**: әр жауапта «Қате туралы хабарла», әкімші панелінде

## UX, қолжетімділік, SEO

- Басты бетте бір басты әрекет
- Үлкен қаріп және жоғары контраст режимдері
- `prefers-reduced-motion`, «негізгі мазмұнға өту» сілтемесі
- kk/ru/en: [i18n/](../frontend/i18n/) — 3 файл, толық кілттер
- Skeleton, қате экрандары, офлайн баннер
- `sw.js` кэш стратегиясы қайта қаралды (v3)
- Tұлға беттерінде `schema.org/Person`, sitemap автогенерациясы

## Өсу

| Функция | Бет | API |
|---|---|---|
| Ашық оқу API | — | `/api/public/people`, `/quotes`, `/daily` |
| Достарды шақыру | [invite.html](../frontend/invite.html) | `/api/auth/referrals` |
| Кері байланыс | [feedback.html](../frontend/feedback.html) | `/api/feedback` |
| Telegram бот | [telegram.html](../frontend/telegram.html) | `/api/auth/telegram/*` |

---

## Іске қосу

```bash
cd backend
npm install
npm run lint           # 0 қате
npm test               # 205 тест
npm run validate:content
npm start
```

**Дерекқорсыз (әзірлеу):** `DATABASE_URL` бос болса, сервер
`backend/data/users.json` файлын қолданады.

**Миграция (нақты базада, қолмен):**
```bash
npm run migrate:status   # не бар екенін көру
npm run migrate          # схеманы құру
npm run migrate:data     # деректерді көшіру (backup автоматты)
```

Толығырақ: [migrations/README.md](../backend/migrations/README.md)

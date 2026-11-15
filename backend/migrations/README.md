# Миграциялар

Бұл бумада PostgreSQL схемасының SQL файлдары мен орындалу тәртібі бар.

## Файлдар

| Файл | Мазмұны |
|---|---|
| `001_init.sql` | Негізгі кестелер: `users`, `profiles`, `progress`, `completed_items`, `quiz_attempts`, `ai_chats`, `user_prefs`, `metrics`, `app_meta` |
| `002_learning.sql` | Оқу: `review_items` (spaced repetition), `flashcard_state`, `diagnostic_attempts` |
| `003_gamification.sql` | Ойын: `user_badges`, `duel_matches`, `speech_contests`, `certificates`, `classes`, `class_members`, `assignments`, `assignment_status`, `ai_reports`, `feedback` |
| `004_telegram.sql` | Telegram: `telegram_links`, `telegram_link_codes` |

## Іске қосу

```bash
cd backend

# 1. Не бар екенін тексеру
npm run migrate:status

# 2. Схеманы құру (қайта іске қосу қауіпсіз)
npm run migrate

# 3. Тек бір файл
npm run migrate -- --only 001_init.sql

# 4. Не істелетінін көру (жазбай)
npm run migrate -- --dry-run
```

## Деректерді көшіру (app_state → нормаланған кестелер)

```bash
cd backend

# Алдын ала тексеру (өзгерістер кері қайтарылады)
npm run migrate:data -- --dry-run

# Нақты көшіру (АЛДЫНДА backup автоматты жасалады)
npm run migrate:data

# Тек backup жасау
npm run migrate:data -- --backup-only
```

Көшіру алдында `backend/backups/app_state-<уақыт>.json` файлы автоматты жасалады
(соңғы 10 backup сақталады). Көшіру **идемпотентті**: қайта іске қосқанда бар
жазбалар қайталанбайды (`ON CONFLICT`).

## Маңызды ескертулер

1. **Ескі `app_state` кестесі өшірілмейді.** Ол backup ретінде қалады және
   көшіру скрипті оқи береді. Өшіру тек қолмен, барлық тексеруден кейін.
2. **Көшу біртіндеп жасалады.** `server.js` әзірше `userDb` (жадтағы құжат)
   режимінде жұмыс істейді. Нормаланған кестелерге толық көшу — бөлек жұмыс.
3. **Бір инстанс.** `app_state` бір JSONB жолын толық қайта жазады, сондықтан
   бір уақытта тек бір Render instance қолданыңыз.
4. **Backup-сыз көшірмеңіз.** Скрипт автоматты backup жасайды, бірақ оны
   тексеріп, қауіпсіз жерге көшіріп қою ұсынылады.

## Схема байланыстары

Барлық жеке дерек кестелері `users(sub)`-ке `ON DELETE CASCADE` арқылы
байланысқан. Сондықтан аккаунт жойылғанда (`DELETE /api/auth/account`) барлық
жеке дерек автоматты түрде өшеді — бұл «right to erasure» талабын орындайды.

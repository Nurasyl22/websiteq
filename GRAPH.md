# username.github.io — «Шешен сөз» | Графический обзор

> **Статус:** Продакшн (zhaik.xyz) | **Тип:** Полноценный образовательный портал | **Приоритет:** ⭐⭐⭐⭐⭐

---

## 📊 Ключевые метрики проекта

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#2a78d6', 'primaryTextColor': '#0b0b0b', 'primaryBorderColor': '#c3c2b7', 'lineColor': '#c3c2b7', 'secondaryColor': '#fcfcfb', 'tertiaryColor': '#f9f9f7'}}}%%
pie title Распределение файлов по типам
    "HTML страницы (50+)" : 35
    "JavaScript модули" : 20
    "CSS стили" : 10
    "Изображения (портреты, иконки)" : 15
    "Backend (Node.js, тесты, контент)" : 20
```

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#2a78d6', 'primaryTextColor': '#0b0b0b', 'primaryBorderColor': '#c3c2b7', 'lineColor': '#c3c2b7', 'secondaryColor': '#fcfcfb', 'tertiaryColor': '#f9f9f7'}}}%%
bar title Контентные метрики
    x-axis [Персоны, Портреты, Квиз сұрақтары, Сөз ойындары, Дау кейстері, AI режимдері]
    y-axis "Сан" 0 --> 350
    series "Кол-во" [50, 38, 300, 40, 6, 5]
```

---

## 🏗️ Архитектура системы

```mermaid
flowchart LR
    subgraph Client["🌐 Браузер / PWA"]
        U[Пользователь]
        SW[Service Worker]
        Cache[(Cache Storage)]
    end
    
    subgraph Server["⚙️ Node.js HTTP Server (backend/)"]
        Static[Статика: HTML, CSS, JS, Images]
        API[API Routes]
        Auth[Google OAuth + Session]
        AI_SVC[AI Service (SSE)]
    end
    
    subgraph DB["🗄️ Neon PostgreSQL"]
        AppState[(app_state JSONB)]
    end
    
    subgraph External["☁️ Внешние сервисы"]
        Google[Google Identity]
        AI_API[Custom AI Provider]
        YouTube[YouTube Embed]
        Wiki[Wikimedia Commons]
    end
    
    U -->|HTTPS| Static
    U -->|API| API
    Static --> SW
    SW --> Cache
    API --> Auth
    API --> AI_SVC
    API --> AppState
    Auth --> Google
    AI_SVC --> AI_API
    Static --> YouTube
    Static --> Wiki
    
    style Client fill:#e8f4fd,stroke:#2a78d6
    style Server fill:#fff3e0,stroke:#eb6834
    style DB fill:#e8f5e9,stroke:#1baf7a
    style External fill:#fce4ec,stroke:#e87ba4
```

---

## 📁 Структура проекта

```mermaid
graph TD
    Root[username.github.io]
    
    Root --> Frontend[frontend/]
    Root --> Backend[backend/]
    Root --> README[README.md 700+ строк]
    
    Frontend --> Pages[Страницы 15+]
    Frontend --> Profiles[profiles/ 50 тұлғалар]
    Frontend --> Styles[styles/]
    Frontend --> Scripts[scripts/]
    Frontend --> Images[images/ + icons/]
    Frontend --> PWA[sw.js + manifest]
    
    Pages --> Main[index.html - Дашборд]
    Pages --> Learn[ne.html, tarih.html, turler.html]
    Pages --> Catalog[tulga.html - Каталог]
    Pages --> Games[oyin.html, dau.html]
    Pages --> AI[ai.html - Шешен AI]
    Pages --> Progress[progress.html]
    Pages --> Auth[login.html, admin.html]
    
    Profiles --> P1[tulgalar/asan-qaygy/]
    Profiles --> P2[tulgalar/tole-bi/]
    Profiles --> P3[... 48 других]
    
    Backend --> Server[server.js]
    Backend --> AI[ai-service.js]
    Backend --> Content[content/ JSON]
    Backend --> Tests[tests/ 290 тестов]
    Backend --> Tools[tools/]
    Backend --> Migrate[migrate-json-to-postgres.js]
    
    Content --> C1[game-questions.json 300]
    Content --> C2[game-answers.json]
    Content --> C3[word-games.json 40]
    Content --> C4[debate-cases.json 6]
```

---

## 🎮 Игровая система и геймификация

```mermaid
flowchart TD
    subgraph Games["🎮 Ойын режимдері"]
        Quiz[Квиз<br/>10/300 сұрақ<br/>5 XP/жауап]
        Complete[Сөйлемді жалғастыр<br/>10/40 сұрақ<br/>5 XP/жауап]
        Author[Сөз авторын тап<br/>10/40 сұрақ<br/>5 XP/жауап]
        Judge[Би рөлінде<br/>6 кейс<br/>5 XP/шак]
        Daily[Күн тапсырмасы<br/>1 сұрақ/күн<br/>8 XP]
    end
    
    subgraph Progression["📈 Прогрессия"]
        XP[XP жинау]
        Levels[5 деңгей<br/>Шәкірт → Шешен]
        Streak[Streak күн сайын<br/>Asia/Almaty]
        Weekly[Апталық тапсырма<br/>+100 XP]
        Achievements[Жетістіктер 16+]
        Cert[Сертификат PNG<br/>10/10 квиз]
        Referral[Рефералдар +50 XP]
    end
    
    Games --> XP
    XP --> Levels
    XP --> Streak
    XP --> Weekly
    XP --> Achievements
    Quiz --> Cert
    Daily --> XP
    Games --> Referral
    
    style Games fill:#fff3e0,stroke:#eb6834
    style Progression fill:#e8f5e9,stroke:#1baf7a
```

---

## 🤖 Шешен AI — Архитектура

```mermaid
flowchart LR
    subgraph AI["🤖 Шешен AI (ai.html)"]
        UI[Чат интерфейс]
        Modes[5 режимдер]
        Depth[3 тереңдік]
    end
    
    subgraph ModesList["Режимдер"]
        M1[💬 Сұрақ-жауап]
        M2[🎤 Сөзді бағалау]
        M3[⚖️ Пікірталас]
        M4[✍️ Эссе]
        M5[📚 Түсіндіру]
    end
    
    subgraph DepthList["Тереңдік деңгейлері"]
        D1[⚡ Жылдам<br/>2-4 сөйлем, 25с]
        D2[⚖️ Теңгерімді<br/>40с]
        D3[🧩 Терең<br/>75с, цепочка рассуждений]
    end
    
    subgraph Tech["Техника"]
        SSE[SSE Streaming]
        RateLimit[8 req/min]
        History[История 2-8.msg<br/>30 чат аккаунтта]
        Custom[Custom OpenAI Provider]
    end
    
    UI --> Modes
    Modes --> ModesList
    Modes --> Depth
    Depth --> DepthList
    UI --> Tech
    
    style AI fill:#f3e5f5,stroke:#e87ba4
    style Tech fill:#e8eaf6,stroke:#2a78d6
```

---

## 🔐 Авторизация и безопасность

```mermaid
sequenceDiagram
    participant U as Пользователь
    participant G as Google OAuth
    participant S as Server (Node.js)
    participant DB as Neon PG
    
    U->>G: Нажимает "Войти через Google"
    G-->>U: ID Token (JWT)
    U->>S: POST /api/auth/google {id_token}
    S->>S: google-auth-library verify
    S->>S: Проверка email_verified + @gmail.com
    S->>DB: Найти/создать пользователь
    S->>S: scrypt hash пароля (если регистрация)
    S->>S: HMAC-SHA256 подпись сессии
    S-->>U: Set-Cookie: sheshen_session (HttpOnly, SameSite=Lax)
    U->>S: Последующие запросы с cookie
    S->>S: Проверка HMAC + sessionVersion
    S-->>U: Доступ разрешен
```

**Rate Limits:**
| Действие | Лимит |
|----------|-------|
| Регистрация | 10 / 15 мин |
| Вход | 5 / 15 мин |
| Google Verify | 30 / 15 мин |
| AI чат | 8 / мин |
| Password Reset | 5 / 15 мин |

---

## 🗄️ Схема базы данных

```mermaid
erDiagram
    APP_STATE {
        TEXT state_key PK
        JSONB state_value
        TIMESTAMPTZ updated_at
    }
    
    state_value_users {
        TEXT id PK
        TEXT email UK
        TEXT password_hash
        TEXT name
        TEXT gender
        DATE birth_date
        INTEGER xp
        INTEGER level
        INTEGER streak
        JSONB progress_history
        JSONB game_history
        JSONB ai_chat_history
        JSONB settings
        TEXT referral_code
        INTEGER referral_xp
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }
    
    state_value_content {
        TEXT gameQuestions "300 вопросов"
        TEXT gameAnswers "Правильные ответы"
        TEXT wordGames "40 сөз ойындары"
    }
    
    APP_STATE ||--|| state_value_users : "users key"
    APP_STATE ||--|| state_value_content : "content keys"
```

> ⚠️ **Проблема:** Вся схема в одной таблице `app_state` с JSONB — не масштабируемо. Планируется нормализация (v2.0).

---

## 🚀 Деплой и инфраструктура

```mermaid
flowchart TB
    subgraph Dev["💻 Разработка"]
        Local[Localhost:3000]
        Env[backend/.env]
        Docker[Docker опционально]
    end
    
    subgraph CI["🔄 CI/CD"]
        GitHub[GitHub Push]
        Actions[GitHub Actions<br/>Тесты + Линт]
    end
    
    subgraph Prod["☁️ Продакшн (Render + Neon)"]
        Render[Render Web Service<br/>Root Dir: backend/]
        Neon[Neon PostgreSQL<br/>app_state таблица]
        Domain[Custom Domain<br/>HTTPS авто]
        GoogleCloud[Google Cloud Console<br/>OAuth Origins]
    end
    
    Local -->|Push| GitHub
    GitHub --> Actions
    Actions -->|Deploy| Render
    Render --> Neon
    Render --> Domain
    Domain --> GoogleCloud
    
    Env -.->|COOKIE_SECRET<br/>GOOGLE_CLIENT_ID<br/>DATABASE_URL<br/>AI_*| Render
    
    style Dev fill:#e3f2fd,stroke:#2a78d6
    style CI fill:#fff8e1,stroke:#eda100
    style Prod fill:#e8f5e9,stroke:#1baf7a
```

---

## 🧪 Тестирование

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#2a78d6', 'primaryTextColor': '#0b0b0b', 'primaryBorderColor': '#c3c2b7', 'lineColor': '#c3c2b7', 'secondaryColor': '#fcfcfb', 'tertiaryColor': '#f9f9f7'}}}%%
pie title Покрытие тестами (290 тестов)
    "API endpoints" : 45
    "Auth flow" : 20
    "Game logic" : 15
    "AI service" : 10
    "Content validation" : 5
    "Utils/Helpers" : 5
```

**Команды:**
```powershell
cd backend
node --test tests/*.test.js           # Все 290 тестов
node node_modules/eslint/bin/eslint.js .   # Линт (0 ошибок)
node tests/validate-content.js        # Валидация JSON контента
```

**Ручное тестирование (чек-лист):**
- [ ] Сервер запускается, `/api/health` отвечает
- [ ] Google OAuth: вход, регистрация, сброс пароля
- [ ] Авторизация: редирект на login.html
- [ ] Квиз: 10 вопросов, повторная попытка блокируется
- [ ] Игры: результаты сохраняются
- [ ] Прогресс: XP, уровни, streak, рейтинг
- [ ] Сертификат: 10/10 → PNG скачивается
- [ ] Профиль: сохранение, реферальная ссылка
- [ ] Админка: доступ только ADMIN_EMAILS
- [ ] AI: 5 режимов × 3 глубины работают
- [ ] Мобильная: меню, игры, чат удобны
- [ ] PWA: офлайн страница работает
- [ ] Темы: светлая/темная, 3 языка переключаются

---

## 📈 Планы развития (v2.0)

```mermaid
gantt
    title Дорожная карта v2.0
    dateFormat  YYYY-MM-DD
    axisFormat  %m/%Y
    
    section База данных
    Нормализация БД           :active, db1, 2026-11-22, 30d
    Миграция данных             :db2, after db1, 14d
    
    section Обучение
    Spaced Repetition         :learn1, 2026-12-01, 30d
    Диагностические тесты       :learn2, after learn1, 21d
    Граф связей + Таймлайн      :learn3, after learn2, 21d
    
    section Геймификация
    16 достижений              :game1, 2026-12-15, 21d
    Классная лига + Дуели       :game2, after game1, 30d
    QR Сертификаты             :game3, after game2, 14d
    
    section AI
    RAG (BM25)                :ai1, 2027-01-01, 30d
    Модерация + Кэш ответов    :ai2, after ai1, 21d
    Голосовая практика         :ai3, after ai2, 30d
    
    section UX/Инфраструктура
    CI/CD GitHub Actions       :ux1, 2026-11-22, 14d
    Monitoring (Sentry)        :ux2, after ux1, 14d
    Полные переводы + SEO      :ux3, 2027-01-15, 30d
```

---

## ⚡ Быстрые команды для ИИ

```bash
# Запуск проекта
cd backend && npm install && npm start

# Тесты
cd backend && node --test tests/*.test.js

# Линт
cd backend && node node_modules/eslint/bin/eslint.js .

# Миграция в Neon
cd backend && $env:DATABASE_URL="..." && node migrate-json-to-postgres.js

# Проверка здоровья
curl https://zhaik.xyz/api/health
```

---

## 🎯 Приоритеты для следующей сессии

| # | Задача | Сложность | Время |
|---|--------|-----------|-------|
| 1 | **Нормализация БД** (users, progress, metrics) | 🔴 Высокая | 2-3 недели |
| 2 | **Исправить CSP** (добавить youtube-nocookie.com) | 🟢 Низкая | 30 мин |
| 3 | **Добавить 12 портретов** | 🟡 Средняя | 1-2 дня |
| 4 | **Настроить GitHub Actions CI** | 🟡 Средняя | 1 день |
| 5 | **Spaced Repetition движок** | 🔴 Высокая | 3-4 недели |

---

*Создано: 2026-11-22 | Для быстрого контекста ИИ при работе с проектом*
-- ============================================================================
--  001_init.sql — app_state JSONB-тан нормаланған кестелерге көшу
--
--  Идемпотентті: екі рет іске қосылса да қате бермейді (IF NOT EXISTS).
--  Ескі app_state кестесі ӨШІРІЛМЕЙДІ — ол backup ретінде қалады және
--  көшіру скрипті оқи береді. Өшіру тек 004_cleanup.sql-де, қолмен.
--
--  Барлық кесте user_id-ге CASCADE байланысқан: аккаунт жойылғанда
--  барлық жеке дерек бірге өшеді (GDPR-тәрізді «right to erasure»).
-- ============================================================================

BEGIN;

-- ── users ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  sub                TEXT PRIMARY KEY,                        -- Google sub
  email              TEXT NOT NULL UNIQUE,
  password_hash      TEXT,                                    -- scrypt: salt:hash
  session_version    INTEGER NOT NULL DEFAULT 0,
  role               TEXT NOT NULL DEFAULT 'student'
                     CHECK (role IN ('student', 'teacher', 'admin')),
  ref_code           TEXT,
  referred_by        TEXT REFERENCES users(sub) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS users_email_idx ON users (email);
CREATE INDEX IF NOT EXISTS users_ref_code_idx ON users (ref_code);
CREATE INDEX IF NOT EXISTS users_role_idx ON users (role);

-- ── profiles ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS profiles (
  user_id      TEXT PRIMARY KEY REFERENCES users(sub) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  gender       TEXT NOT NULL DEFAULT 'unspecified'
               CHECK (gender IN ('male', 'female', 'unspecified')),
  birth_date   DATE NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── progress ────────────────────────────────────────────────────────────────
-- Жалпы үлгерім: бір оқушыға бір жол.
CREATE TABLE IF NOT EXISTS progress (
  user_id           TEXT PRIMARY KEY REFERENCES users(sub) ON DELETE CASCADE,
  xp                INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  runs              INTEGER NOT NULL DEFAULT 0 CHECK (runs >= 0),
  best              INTEGER NOT NULL DEFAULT 0 CHECK (best >= 0),
  streak            INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
  last_active_date  DATE,
  daily_xp_date     DATE,
  daily_xp          INTEGER NOT NULL DEFAULT 0 CHECK (daily_xp >= 0),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── completed_items ─────────────────────────────────────────────────────────
-- Орындалған тапсырмалар тарихы (ескі progress.completed массиві).
CREATE TABLE IF NOT EXISTS completed_items (
  user_id     TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  event_id    TEXT NOT NULL,
  kind        TEXT NOT NULL,
  title       TEXT NOT NULL,
  score       INTEGER NOT NULL DEFAULT 0,
  xp          INTEGER NOT NULL DEFAULT 0,
  on_date     DATE NOT NULL,
  xp_rule     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX IF NOT EXISTS completed_items_user_date_idx ON completed_items (user_id, on_date DESC);

-- ── quiz_attempts ───────────────────────────────────────────────────────────
-- Квиз әрекеттері: белсенді квиз (уақытша) және аяқталған нәтиже.
CREATE TABLE IF NOT EXISTS quiz_attempts (
  user_id       TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  attempt_date  DATE NOT NULL,
  attempt_no    INTEGER NOT NULL DEFAULT 1,
  question_ids  JSONB NOT NULL,
  answers       JSONB,
  score         INTEGER,
  expires_at    TIMESTAMPTZ NOT NULL,
  finished_at   TIMESTAMPTZ,
  PRIMARY KEY (user_id, attempt_date, attempt_no)
);
CREATE INDEX IF NOT EXISTS quiz_attempts_user_idx ON quiz_attempts (user_id, attempt_date DESC);

-- ── ai_chats ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ai_chats (
  user_id     TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  chat_id     TEXT NOT NULL,
  title       TEXT NOT NULL DEFAULT '',
  messages    JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, chat_id)
);
CREATE INDEX IF NOT EXISTS ai_chats_user_updated_idx ON ai_chats (user_id, updated_at DESC);

-- ── user_prefs ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_prefs (
  user_id     TEXT PRIMARY KEY REFERENCES users(sub) ON DELETE CASCADE,
  prefs       JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── metrics ─────────────────────────────────────────────────────────────────
-- Бет ашу санағы. Жеке тұлғаға байланбайды: күн + бет жолы.
CREATE TABLE IF NOT EXISTS metrics (
  on_date   DATE NOT NULL,
  page      TEXT NOT NULL,
  views     INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  PRIMARY KEY (on_date, page)
);
CREATE INDEX IF NOT EXISTS metrics_date_idx ON metrics (on_date DESC);

-- ── app_meta ────────────────────────────────────────────────────────────────
-- Кілт-мән қоймасы: аудит-лог, контент нұсқалары, миграция күйі.
CREATE TABLE IF NOT EXISTS app_meta (
  meta_key    TEXT PRIMARY KEY,
  meta_value  JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;

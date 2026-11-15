-- ============================================================================
--  003_gamification.sql — Фаза 4 (жетістіктер, лига, дуэль, жарыс)
--  және Фаза 5 (мұғалім кабинеті: сыныптар, тапсырмалар)
-- ============================================================================

BEGIN;

-- ── badges: берілген жетістік белгілері ────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_badges (
  user_id     TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  badge_id    TEXT NOT NULL,
  awarded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, badge_id)
);
CREATE INDEX IF NOT EXISTS user_badges_user_idx ON user_badges (user_id, awarded_at DESC);

-- ── duel_matches: дуэль режимі ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS duel_matches (
  room_code     TEXT PRIMARY KEY,
  host_id       TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  guest_id      TEXT REFERENCES users(sub) ON DELETE SET NULL,
  question_ids  JSONB NOT NULL DEFAULT '[]'::jsonb,
  host_score    INTEGER,
  guest_score   INTEGER,
  status        TEXT NOT NULL DEFAULT 'waiting'
                CHECK (status IN ('waiting', 'active', 'finished', 'abandoned')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at    TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS duel_status_idx ON duel_matches (status, expires_at);

-- ── speech_contests: шешендік жарыс (AI бағалайды) ────────────────────────
CREATE TABLE IF NOT EXISTS speech_contests (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  topic       TEXT,
  score       INTEGER,
  feedback    JSONB,
  week        TEXT NOT NULL,                    -- '2026-W46'
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS speech_contests_week_idx ON speech_contests (week, score DESC);

-- ── certificates: тексеру QR коды үшін ────────────────────────────────────
CREATE TABLE IF NOT EXISTS certificates (
  id           TEXT PRIMARY KEY,                -- жалпыға көрінетін verify коды
  user_id      TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  holder_name  TEXT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'quiz-perfect',
  rank         TEXT,
  issued_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  meta         JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS certificates_user_idx ON certificates (user_id);

-- ── classes: мұғалім сыныбы ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS classes (
  id          TEXT PRIMARY KEY,
  teacher_id  TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  join_code   TEXT NOT NULL UNIQUE,
  school      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived    BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS classes_teacher_idx ON classes (teacher_id, archived);

-- ── class_members: оқушылар ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS class_members (
  class_id   TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  joined_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (class_id, user_id)
);
CREATE INDEX IF NOT EXISTS class_members_user_idx ON class_members (user_id);

-- ── assignments: мұғалім тапсырмалары ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS assignments (
  id          TEXT PRIMARY KEY,
  class_id    TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  teacher_id  TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('quiz', 'person', 'debate', 'flashcards')),
  target_ref  TEXT,                              -- person slug / case id
  title       TEXT NOT NULL,
  instructions TEXT,
  due_at      TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS assignments_class_idx ON assignments (class_id, due_at);

-- ── assignment_status: оқушының орындау күйі ───────────────────────────────
CREATE TABLE IF NOT EXISTS assignment_status (
  assignment_id  TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  user_id        TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'in_progress', 'done')),
  score          INTEGER,
  completed_at   TIMESTAMPTZ,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (assignment_id, user_id)
);
CREATE INDEX IF NOT EXISTS assignment_status_user_idx ON assignment_status (user_id, status);

-- ── ai_feedback: AI жауабы туралы шағымдар (Фаза 6) ───────────────────────
CREATE TABLE IF NOT EXISTS ai_reports (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(sub) ON DELETE SET NULL,
  message     TEXT NOT NULL,
  answer      TEXT,
  prompt      TEXT,
  resolved    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ai_reports_created_idx ON ai_reports (resolved, created_at DESC);

-- ── feedback: жалпы кері байланыс (Фаза 8) ────────────────────────────────
CREATE TABLE IF NOT EXISTS feedback (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(sub) ON DELETE SET NULL,
  kind        TEXT NOT NULL DEFAULT 'general',
  message     TEXT NOT NULL,
  email       TEXT,
  page        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;

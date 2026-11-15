-- ============================================================================
--  002_learning.sql — Фаза 3 оқу функциялары
--  spaced repetition, флэшкарталар, диагностика
-- ============================================================================

BEGIN;

-- ── review_items: қате жауап берілген сұрақтарды қайталау ──────────────────
-- interval_step: 0=1 күн, 1=3 күн, 2=7 күн, 3=14 күн, 4=аяқталды
CREATE TABLE IF NOT EXISTS review_items (
  user_id        TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  question_id    TEXT NOT NULL,
  source         TEXT NOT NULL DEFAULT 'quiz'
                 CHECK (source IN ('quiz', 'wordgame', 'flashcard', 'diagnostic')),
  due_at         TIMESTAMPTZ NOT NULL,
  interval_step  SMALLINT NOT NULL DEFAULT 0 CHECK (interval_step BETWEEN 0 AND 4),
  correct_streak SMALLINT NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, question_id)
);
CREATE INDEX IF NOT EXISTS review_items_due_idx ON review_items (user_id, due_at);
CREATE INDEX IF NOT EXISTS review_items_step_idx ON review_items (user_id, interval_step);

-- ── flashcards: тұлғалар мен терминдер бойынша карталар ────────────────────
CREATE TABLE IF NOT EXISTS flashcard_state (
  user_id     TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  card_id     TEXT NOT NULL,
  known       BOOLEAN NOT NULL DEFAULT FALSE,
  seen_count  INTEGER NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, card_id)
);

-- ── diagnostic_attempts: кіру диагностикалық тесті ────────────────────────
CREATE TABLE IF NOT EXISTS diagnostic_attempts (
  user_id      TEXT PRIMARY KEY REFERENCES users(sub) ON DELETE CASCADE,
  taken_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  answers      JSONB NOT NULL DEFAULT '[]'::jsonb,
  topic_scores JSONB NOT NULL DEFAULT '{}'::jsonb,   -- {билер: 1, жыраулар: 3, ...}
  weak_topics  JSONB NOT NULL DEFAULT '[]'::jsonb
);

COMMIT;

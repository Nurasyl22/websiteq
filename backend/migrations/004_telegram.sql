-- ============================================================================
--  004_telegram.sql — Фаза 8: Telegram байланысы
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS telegram_links (
  user_id       TEXT PRIMARY KEY REFERENCES users(sub) ON DELETE CASCADE,
  chat_id       BIGINT NOT NULL UNIQUE,
  username      TEXT,
  linked_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  daily_word    BOOLEAN NOT NULL DEFAULT TRUE,
  reminders     BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS telegram_chat_idx ON telegram_links (chat_id);

-- Байланыстыру кодтары (бір реттік, қысқа мерзімді)
CREATE TABLE IF NOT EXISTS telegram_link_codes (
  code        TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;

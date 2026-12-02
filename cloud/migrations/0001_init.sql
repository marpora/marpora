-- Marpora Cloud: teacher accounts, courses and classroom records.
-- Times are ISO 8601 UTC strings, so they compare correctly as text.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  last_seen_at TEXT,
  invite_id TEXT
);

CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  note TEXT,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  created_at TEXT NOT NULL
);

-- One pending code per email; a new request replaces it.
CREATE TABLE IF NOT EXISTS login_codes (
  email TEXT PRIMARY KEY,
  code_hmac TEXT NOT NULL,
  invite_id TEXT,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

-- Every code request, allowed or not, for per-email limits. Pruned after a day.
CREATE TABLE IF NOT EXISTS code_sends (
  email TEXT NOT NULL,
  sent_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS code_sends_email ON code_sends (email, sent_at);
CREATE INDEX IF NOT EXISTS code_sends_time ON code_sends (sent_at);

CREATE TABLE IF NOT EXISTS tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tokens_user ON tokens (user_id);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  archived_at TEXT
);
CREATE INDEX IF NOT EXISTS courses_user ON courses (user_id);

CREATE TABLE IF NOT EXISTS records (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  deck_file TEXT,
  deck_sha256 TEXT,
  title TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  participants INTEGER NOT NULL,
  polls INTEGER NOT NULL,
  signals INTEGER NOT NULL,
  body TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS records_list ON records (user_id, started_at);
CREATE INDEX IF NOT EXISTS records_course ON records (user_id, course_id, started_at);

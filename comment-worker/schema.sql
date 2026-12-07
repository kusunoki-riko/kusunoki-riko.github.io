CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  page TEXT NOT NULL,
  nickname TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  author_reply INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS comments_page ON comments(page, created_at);

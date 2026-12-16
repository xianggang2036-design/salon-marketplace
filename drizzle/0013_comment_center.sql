CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL DEFAULT '小红书',
  account_label TEXT NOT NULL DEFAULT '',
  post_title TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT '',
  author_handle TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  external_id TEXT NOT NULL DEFAULT '',
  commented_at TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '待回复',
  draft TEXT NOT NULL DEFAULT '',
  reply_text TEXT NOT NULL DEFAULT '',
  reply_status TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS comments_external_id_uq ON comments(external_id) WHERE external_id <> '';

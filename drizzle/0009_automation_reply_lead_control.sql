CREATE TABLE automation_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope_type TEXT NOT NULL DEFAULT '总控',
  scope_key TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  proactive_mode TEXT NOT NULL DEFAULT '关闭',
  passive_mode TEXT NOT NULL DEFAULT '只生成草稿',
  dm_mode TEXT NOT NULL DEFAULT '人工确认后发',
  comment_mode TEXT NOT NULL DEFAULT '人工确认后发',
  comment_lead_mode TEXT NOT NULL DEFAULT '只生成草稿',
  email_mode TEXT NOT NULL DEFAULT '关闭',
  sales_mode TEXT NOT NULL DEFAULT '人工确认后发',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

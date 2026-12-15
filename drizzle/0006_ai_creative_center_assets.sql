CREATE TABLE creative_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id TEXT NOT NULL DEFAULT '',
  product_id INTEGER NOT NULL DEFAULT 0,
  product_name TEXT NOT NULL DEFAULT '',
  category_name TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '文案方案',
  style TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  hashtags TEXT NOT NULL DEFAULT '',
  cover_text TEXT NOT NULL DEFAULT '',
  voiceover TEXT NOT NULL DEFAULT '',
  script TEXT NOT NULL DEFAULT '',
  storyboard TEXT NOT NULL DEFAULT '',
  prompt_text TEXT NOT NULL DEFAULT '',
  negative_prompt TEXT NOT NULL DEFAULT '',
  ratio TEXT NOT NULL DEFAULT '',
  duration_secs INTEGER NOT NULL DEFAULT 0,
  language TEXT NOT NULL DEFAULT '',
  goal TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '待确认',
  source TEXT NOT NULL DEFAULT '本地规则引擎',
  provider TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  result_blob_key TEXT NOT NULL DEFAULT '',
  result_mime TEXT NOT NULL DEFAULT '',
  result_url TEXT NOT NULL DEFAULT '',
  check_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX creative_assets_batch_idx ON creative_assets (batch_id);
--> statement-breakpoint
CREATE INDEX creative_assets_product_idx ON creative_assets (product_id);
--> statement-breakpoint
CREATE INDEX creative_assets_status_idx ON creative_assets (status);

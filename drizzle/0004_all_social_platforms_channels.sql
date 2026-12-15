CREATE TABLE platforms (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, region TEXT NOT NULL DEFAULT '', content_types TEXT NOT NULL DEFAULT '', api_capability TEXT NOT NULL DEFAULT '', review_req TEXT NOT NULL DEFAULT '', safety_rules TEXT NOT NULL DEFAULT '', default_size TEXT NOT NULL DEFAULT '', recommended_mode TEXT NOT NULL DEFAULT '人工操作', status TEXT NOT NULL DEFAULT '启用', is_custom INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE platform_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, platform_name TEXT NOT NULL DEFAULT '', account_name TEXT NOT NULL DEFAULT '', handle TEXT NOT NULL DEFAULT '', profile_url TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '', owner TEXT NOT NULL DEFAULT '', execution_mode TEXT NOT NULL DEFAULT '人工操作', connection_status TEXT NOT NULL DEFAULT '待授权', daily_limit INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
ALTER TABLE publish_items ADD COLUMN platform_name TEXT NOT NULL DEFAULT 'TikTok';
--> statement-breakpoint
ALTER TABLE publish_items ADD COLUMN group_id TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE publish_items ADD COLUMN cover_url TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE publish_items ADD COLUMN size_spec TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE publish_items ADD COLUMN content_type TEXT NOT NULL DEFAULT '视频';
--> statement-breakpoint
ALTER TABLE publish_items ADD COLUMN publish_url TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE leads ADD COLUMN platform_name TEXT NOT NULL DEFAULT '';

ALTER TABLE products ADD COLUMN images_json TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN username TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN password_hash TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');

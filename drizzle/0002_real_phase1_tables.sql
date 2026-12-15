DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
DROP TABLE IF EXISTS entries;
--> statement-breakpoint
CREATE TABLE categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, keywords TEXT NOT NULL DEFAULT '', script_template TEXT NOT NULL DEFAULT '', prompt_template TEXT NOT NULL DEFAULT '', handoff_keywords TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '启用', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE products (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category_id INTEGER, category_name TEXT NOT NULL DEFAULT '', sku TEXT NOT NULL DEFAULT '', price REAL NOT NULL DEFAULT 0, floor_price REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'USD', specs TEXT NOT NULL DEFAULT '', stock INTEGER NOT NULL DEFAULT 0, selling_points TEXT NOT NULL DEFAULT '', taboos TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', image_url TEXT NOT NULL DEFAULT '', attributes_json TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT '在售', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE customers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, platform TEXT NOT NULL DEFAULT 'TikTok', handle TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '跟进中', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL, direction TEXT NOT NULL DEFAULT 'in', body TEXT NOT NULL, status TEXT NOT NULL DEFAULT '已记录', category_name TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE leads (id INTEGER PRIMARY KEY AUTOINCREMENT, company TEXT NOT NULL DEFAULT '', contact_name TEXT NOT NULL DEFAULT '', role_title TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '待核实', next_date TEXT NOT NULL DEFAULT '', decision_score INTEGER NOT NULL DEFAULT 0, credibility_score INTEGER NOT NULL DEFAULT 0, intent_score INTEGER NOT NULL DEFAULT 0, batch TEXT NOT NULL DEFAULT '', verdict TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE publish_items (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', hashtags TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '', product_name TEXT NOT NULL DEFAULT '', account TEXT NOT NULL DEFAULT '', scheduled_at TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '待授权', notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE agent_tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, goal TEXT NOT NULL, category_name TEXT NOT NULL DEFAULT '', owner_agent TEXT NOT NULL DEFAULT '总智能体', status TEXT NOT NULL DEFAULT '待执行', subtasks_json TEXT NOT NULL DEFAULT '[]', log_json TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE ai_providers (id INTEGER PRIMARY KEY AUTOINCREMENT, provider TEXT NOT NULL, model TEXT NOT NULL DEFAULT '', purpose TEXT NOT NULL DEFAULT '客服回复', key_mask TEXT NOT NULL DEFAULT '', env_name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '未配置Key', priority INTEGER NOT NULL DEFAULT 1, notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE members (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT '客服', status TEXT NOT NULL DEFAULT '启用', notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);

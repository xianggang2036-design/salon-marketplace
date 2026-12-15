CREATE TABLE email_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  company TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '', group_name TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '未确认', consent_source TEXT NOT NULL DEFAULT '', consent_at TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', lead_id INTEGER NOT NULL DEFAULT 0,
  customer_id INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE email_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT '', subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '启用', notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE email_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT '', template_id INTEGER NOT NULL DEFAULT 0,
  subject TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', group_name TEXT NOT NULL DEFAULT '',
  category_name TEXT NOT NULL DEFAULT '', scheduled_at TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '草稿', provider TEXT NOT NULL DEFAULT '',
  total_count INTEGER NOT NULL DEFAULT 0, sent_count INTEGER NOT NULL DEFAULT 0,
  opened_count INTEGER NOT NULL DEFAULT 0, clicked_count INTEGER NOT NULL DEFAULT 0,
  replied_count INTEGER NOT NULL DEFAULT 0, bounced_count INTEGER NOT NULL DEFAULT 0,
  unsubscribed_count INTEGER NOT NULL DEFAULT 0, compliance_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE email_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_id INTEGER NOT NULL DEFAULT 0,
  contact_id INTEGER NOT NULL DEFAULT 0, email TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '待配置发送服务', sent_at TEXT NOT NULL DEFAULT '',
  opened INTEGER NOT NULL DEFAULT 0, clicked INTEGER NOT NULL DEFAULT 0, replied INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE email_inbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT, from_name TEXT NOT NULL DEFAULT '', from_email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '其他',
  customer_id INTEGER NOT NULL DEFAULT 0, lead_id INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT '待处理', reply_draft TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '手动录入',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE collection_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT '', type TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '待接入', notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE collection_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '', company_type TEXT NOT NULL DEFAULT '',
  keywords TEXT NOT NULL DEFAULT '', sources_json TEXT NOT NULL DEFAULT '[]',
  schedule TEXT NOT NULL DEFAULT '手动', schedule_time TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '待接入数据服务', last_run_at TEXT NOT NULL DEFAULT '',
  next_run_at TEXT NOT NULL DEFAULT '', result_count INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE collection_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL DEFAULT 0,
  company TEXT NOT NULL DEFAULT '', contact_name TEXT NOT NULL DEFAULT '', role_title TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', raw_notes TEXT NOT NULL DEFAULT '',
  decision_score INTEGER NOT NULL DEFAULT 0, credibility_score INTEGER NOT NULL DEFAULT 0,
  intent_score INTEGER NOT NULL DEFAULT 0, verdict TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '待核实', duplicate_of INTEGER NOT NULL DEFAULT 0,
  lead_id INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE robot_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT '', trigger_type TEXT NOT NULL DEFAULT '',
  platform_name TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '',
  keywords TEXT NOT NULL DEFAULT '', hook_material TEXT NOT NULL DEFAULT '',
  destination TEXT NOT NULL DEFAULT '私信', tracking_code TEXT NOT NULL DEFAULT '',
  tracking_link TEXT NOT NULL DEFAULT '', reply_template TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '启用', daily_limit INTEGER NOT NULL DEFAULT 30,
  stop_conditions TEXT NOT NULL DEFAULT '', trigger_count INTEGER NOT NULL DEFAULT 0,
  conversion_count INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE sales_sequences (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT '', category_name TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT '', steps_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT '启用', stop_conditions TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE robot_work_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, work_date TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT '跟进', rule_id INTEGER NOT NULL DEFAULT 0, sequence_id INTEGER NOT NULL DEFAULT 0,
  target_name TEXT NOT NULL DEFAULT '', platform_name TEXT NOT NULL DEFAULT '',
  category_name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '待执行',
  deal_stage TEXT NOT NULL DEFAULT '新线索', script TEXT NOT NULL DEFAULT '',
  log_json TEXT NOT NULL DEFAULT '[]', due_at TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);

ALTER TABLE agent_tasks ADD COLUMN description TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN template_key TEXT NOT NULL DEFAULT '自定义';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN assignee_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN product_id INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN product_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN platform_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN account_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN priority TEXT NOT NULL DEFAULT '普通';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN due_at TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN schedule_type TEXT NOT NULL DEFAULT '一次';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN schedule_time TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN approval_required INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN approval_status TEXT NOT NULL DEFAULT '无需审批';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN result_url TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN result_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN last_error TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE agent_tasks ADD COLUMN linked_json TEXT NOT NULL DEFAULT '[]';

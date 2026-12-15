CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  member_id integer NOT NULL,
  expires_at integer NOT NULL,
  created_at integer NOT NULL,
  last_seen_at integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE login_failures (
  username text PRIMARY KEY,
  fail_count integer NOT NULL DEFAULT 0,
  locked_until integer NOT NULL DEFAULT 0,
  updated_at integer NOT NULL
);

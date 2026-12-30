CREATE TABLE `ai_control_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`control_key` text NOT NULL,
	`previous_state` text NOT NULL,
	`next_state` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_controls` (
	`key` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`monthly_limit_cents` integer,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO ai_controls(key,enabled,monthly_limit_cents,revision,updated_at) VALUES ('text',1,NULL,1,0),('image',1,NULL,1,0);

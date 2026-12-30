CREATE TABLE `ai_monthly_usage` (
	`period` text NOT NULL,
	`scope_key` text NOT NULL,
	`limit_micros` integer NOT NULL,
	`used_micros` integer DEFAULT 0 NOT NULL,
	`requests` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`period`, `scope_key`)
);
--> statement-breakpoint
CREATE TABLE `ai_text_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`period` text NOT NULL,
	`scope_key` text NOT NULL,
	`module` text NOT NULL,
	`created_by` text NOT NULL,
	`fingerprint` text NOT NULL,
	`context_hash` text NOT NULL,
	`status` text NOT NULL,
	`reserved_micros` integer NOT NULL,
	`charged_micros` integer NOT NULL,
	`output` text,
	`usage` text,
	`provider_request_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_ai_requests_cache` ON `ai_text_requests` (`created_by`,`scope_key`,`fingerprint`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_ai_requests_usage` ON `ai_text_requests` (`period`,`scope_key`,`status`);--> statement-breakpoint
CREATE TABLE `ai_usage_events` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`action` text NOT NULL,
	`detail` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `ai_text_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_ai_usage_events` ON `ai_usage_events` (`request_id`,`created_at`);
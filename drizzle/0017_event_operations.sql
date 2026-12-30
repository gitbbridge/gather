CREATE TABLE `event_task_activity` (
	`id` text PRIMARY KEY NOT NULL,
	`auction_id` text NOT NULL,
	`task_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`detail` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`auction_id`) REFERENCES `auctions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `event_tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_event_task_activity` ON `event_task_activity` (`auction_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `event_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`auction_id` text NOT NULL,
	`title` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`phase` text NOT NULL,
	`responsible_person` text DEFAULT '' NOT NULL,
	`due_at` integer,
	`template_key` text,
	`status` text DEFAULT 'open' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	`completed_by` text,
	`archived_at` integer,
	FOREIGN KEY (`auction_id`) REFERENCES `auctions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_event_tasks_auction` ON `event_tasks` (`auction_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `event_task_template` ON `event_tasks` (`auction_id`,`template_key`);
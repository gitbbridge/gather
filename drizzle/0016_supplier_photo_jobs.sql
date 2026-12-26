CREATE TABLE `supplier_photo_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_id` text NOT NULL,
	`source_id` text NOT NULL,
	`request_key` text NOT NULL,
	`position` integer NOT NULL,
	`plan_hash` text NOT NULL,
	`view_id` text NOT NULL,
	`view_title` text NOT NULL,
	`source` text NOT NULL,
	`prompt` text NOT NULL,
	`model` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`asset_path` text NOT NULL,
	`provider_request_id` text,
	`usage` text,
	`created_by` text NOT NULL,
	`reviewed_by` text,
	`reviewed_at` integer,
	`published_url` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_photo_request_position` ON `supplier_photo_jobs` (`request_key`,`position`);--> statement-breakpoint
CREATE INDEX `supplier_photo_source` ON `supplier_photo_jobs` (`supplier_id`,`source_id`,`created_at`);
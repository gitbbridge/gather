ALTER TABLE `supplier_photo_jobs` ADD `generation_started_at` integer;--> statement-breakpoint
CREATE INDEX `supplier_photo_generation_started` ON `supplier_photo_jobs` (`generation_started_at`);
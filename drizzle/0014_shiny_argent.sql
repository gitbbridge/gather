CREATE TABLE `planner_module_readiness` (
	`module_id` text NOT NULL,
	`area` text NOT NULL,
	`status` text DEFAULT 'Not started' NOT NULL,
	`evidence` text DEFAULT '' NOT NULL,
	`remaining_work` text DEFAULT '' NOT NULL,
	`updated_by` text DEFAULT 'system' NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`module_id`, `area`),
	FOREIGN KEY (`module_id`) REFERENCES `planner_modules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_planner_module_readiness_status` ON `planner_module_readiness` (`status`,`updated_at`);
--> statement-breakpoint
INSERT OR IGNORE INTO `planner_module_readiness` (`module_id`,`area`,`status`,`evidence`,`remaining_work`,`updated_by`,`updated_at`)
SELECT `planner_modules`.`id`, `areas`.`area`, 'Not started', '', '', 'system', unixepoch() * 1000
FROM `planner_modules`
CROSS JOIN (
	SELECT 'screen' AS `area` UNION ALL
	SELECT 'database' UNION ALL
	SELECT 'api' UNION ALL
	SELECT 'auth' UNION ALL
	SELECT 'providers' UNION ALL
	SELECT 'errors' UNION ALL
	SELECT 'mobile' UNION ALL
	SELECT 'tests' UNION ALL
	SELECT 'sandbox' UNION ALL
	SELECT 'production'
) AS `areas`;

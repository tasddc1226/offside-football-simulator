CREATE TABLE `portrait_grants` (
	`profile_id` text NOT NULL,
	`period` text NOT NULL,
	`qty` integer NOT NULL,
	PRIMARY KEY(`profile_id`, `period`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `portrait_renders` (
	`profile_id` text NOT NULL,
	`id` text NOT NULL,
	`created` text NOT NULL,
	`kind` text NOT NULL,
	`source` text NOT NULL,
	`retry_of` text,
	`image` text,
	PRIMARY KEY(`profile_id`, `id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `portrait_retry` ON `portrait_renders` (`profile_id`,`retry_of`);--> statement-breakpoint
CREATE INDEX `portrait_library` ON `portrait_renders` (`profile_id`,`created`,`id`);--> statement-breakpoint
CREATE INDEX `portrait_debits` ON `portrait_renders` (`profile_id`,`kind`);--> statement-breakpoint
CREATE INDEX `portrait_pending` ON `portrait_renders` (`profile_id`,`created`) WHERE image IS NULL;--> statement-breakpoint
CREATE INDEX `memberships_until_idx` ON `memberships` (`until`,`profile_id`);
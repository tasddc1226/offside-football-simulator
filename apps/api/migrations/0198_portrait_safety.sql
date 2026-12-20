CREATE TABLE `portrait_events` (
	`id` text PRIMARY KEY NOT NULL,
	`created` text NOT NULL,
	`profile_id` text,
	`network` text,
	`kind` text NOT NULL,
	`state` text NOT NULL,
	`mills` integer NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `portrait_time` ON `portrait_events` (`created`,`mills`);--> statement-breakpoint
CREATE INDEX `portrait_network` ON `portrait_events` (`network`,`created`);--> statement-breakpoint
CREATE INDEX `portrait_actor` ON `portrait_events` (`profile_id`,`created`);--> statement-breakpoint
CREATE TABLE `portrait_stops` (
	`scope` text PRIMARY KEY NOT NULL,
	`updated` text NOT NULL,
	`actor` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `portrait_stop_time` ON `portrait_stops` (`updated`);--> statement-breakpoint
ALTER TABLE `portrait_renders` ADD `reported` text;--> statement-breakpoint
CREATE INDEX `portrait_reported` ON `portrait_renders` (`reported`) WHERE reported IS NOT NULL;
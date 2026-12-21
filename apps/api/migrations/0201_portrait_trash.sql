CREATE TABLE `portrait_trash` (
	`profile_id` text NOT NULL,
	`id` text NOT NULL,
	`expires` text NOT NULL,
	`image` text NOT NULL,
	`source` text NOT NULL,
	`reported` text,
	PRIMARY KEY(`profile_id`, `id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `portrait_trash_owner` ON `portrait_trash` (`profile_id`,`expires`,`id`);--> statement-breakpoint
CREATE INDEX `portrait_trash_expiry` ON `portrait_trash` (`expires`);
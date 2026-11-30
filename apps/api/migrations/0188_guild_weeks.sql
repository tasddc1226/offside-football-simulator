CREATE TABLE `guild_week_members` (
	`week` text NOT NULL,
	`profile_id` text NOT NULL,
	`guild_id` text NOT NULL,
	`contribution` integer NOT NULL,
	`claimed_at` text,
	PRIMARY KEY(`week`, `profile_id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `guild_weeks` (
	`guild_id` text NOT NULL,
	`week` text NOT NULL,
	`mission` text NOT NULL,
	`progress` integer NOT NULL,
	`stage` integer NOT NULL,
	`members` integer NOT NULL,
	`closed_at` text NOT NULL,
	PRIMARY KEY(`guild_id`, `week`)
);

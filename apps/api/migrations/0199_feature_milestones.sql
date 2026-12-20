CREATE TABLE `feature_milestones` (
	`profile_id` text NOT NULL,
	`day` text NOT NULL,
	`step` text NOT NULL,
	`created` text NOT NULL,
	PRIMARY KEY(`profile_id`, `day`, `step`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `feature_milestones_time` ON `feature_milestones` (`created`,`step`,`profile_id`);--> statement-breakpoint
CREATE TABLE `guild_practice` (
	`id` text PRIMARY KEY NOT NULL,
	`guild_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`opponent` text NOT NULL,
	`created` text NOT NULL,
	`score` text NOT NULL,
	`shared` text,
	FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`opponent`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `practice_profile` ON `guild_practice` (`profile_id`,`created`);--> statement-breakpoint
CREATE INDEX `practice_shared` ON `guild_practice` (`profile_id`,`shared`);--> statement-breakpoint
CREATE INDEX `practice_time` ON `guild_practice` (`created`);--> statement-breakpoint
CREATE INDEX `practice_opponent` ON `guild_practice` (`opponent`);--> statement-breakpoint
CREATE INDEX `practice_guild` ON `guild_practice` (`guild_id`);--> statement-breakpoint
ALTER TABLE `guild_members` ADD `practice_off` integer DEFAULT 0 NOT NULL;
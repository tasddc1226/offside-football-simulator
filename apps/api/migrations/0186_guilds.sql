CREATE TABLE `guild_applications` (
	`guild_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	PRIMARY KEY(`guild_id`, `profile_id`),
	FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `guild_applications_profile_idx` ON `guild_applications` (`profile_id`);--> statement-breakpoint
CREATE TABLE `guild_bans` (
	`profile_id` text NOT NULL,
	`guild_id` text NOT NULL,
	`until` text NOT NULL,
	PRIMARY KEY(`profile_id`, `guild_id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `guild_members` (
	`profile_id` text PRIMARY KEY NOT NULL,
	`guild_id` text NOT NULL,
	`role` text NOT NULL,
	`joined_at` text NOT NULL,
	`seen_at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `guild_members_guild_idx` ON `guild_members` (`guild_id`,`role`);--> statement-breakpoint
CREATE TABLE `guilds` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`code` text NOT NULL,
	`emblem_json` text NOT NULL,
	`intro` text DEFAULT '' NOT NULL,
	`lang` text NOT NULL,
	`join_mode` text NOT NULL,
	`welcome_new` integer DEFAULT false NOT NULL,
	`member_count` integer DEFAULT 1 NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`renamed_at` text,
	`last_active_at` text NOT NULL,
	`disbanded_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guilds_name_key_unique` ON `guilds` (`name_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `guilds_code_unique` ON `guilds` (`code`);--> statement-breakpoint
CREATE INDEX `guilds_list_idx` ON `guilds` (`lang`,`last_active_at`);--> statement-breakpoint
CREATE INDEX `guilds_active_idx` ON `guilds` (`last_active_at`);
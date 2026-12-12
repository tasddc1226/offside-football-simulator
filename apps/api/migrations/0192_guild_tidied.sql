CREATE TABLE `guild_tidied` (
	`profile_id` text PRIMARY KEY NOT NULL,
	`guild_id` text NOT NULL,
	`joined_at` text NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);

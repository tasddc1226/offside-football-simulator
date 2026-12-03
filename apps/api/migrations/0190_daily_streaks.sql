CREATE TABLE `daily_streaks` (
	`profile_id` text PRIMARY KEY NOT NULL,
	`current` integer NOT NULL,
	`best` integer NOT NULL,
	`last_day` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);

CREATE TABLE `career_season_packs` (
	`career_id` text PRIMARY KEY NOT NULL,
	`n` integer NOT NULL,
	`seasons` text NOT NULL,
	`signals` text,
	`packed_at` text NOT NULL,
	FOREIGN KEY (`career_id`) REFERENCES `careers`(`id`) ON UPDATE no action ON DELETE cascade
);

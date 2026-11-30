CREATE TABLE `daily_challenges` (
	`day` text PRIMARY KEY NOT NULL,
	`seed` integer NOT NULL,
	`engine_rev` integer NOT NULL,
	`bal_v` integer NOT NULL,
	`cs_v` integer NOT NULL,
	`spec_json` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `daily_runs` (
	`day` text NOT NULL,
	`profile_id` text NOT NULL,
	`run_id` text NOT NULL,
	`status` text NOT NULL,
	`rev` integer NOT NULL,
	`score` integer,
	`summary_json` text,
	`journal_key` text,
	`journal_json` text,
	`linked` integer DEFAULT 0 NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`verified_at` text,
	PRIMARY KEY(`day`, `profile_id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `daily_runs_run_idx` ON `daily_runs` (`run_id`);--> statement-breakpoint
CREATE INDEX `daily_runs_board_idx` ON `daily_runs` (`day`,`linked`,`status`,`score`,`finished_at`);
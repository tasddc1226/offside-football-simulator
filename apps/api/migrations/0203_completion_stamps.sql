CREATE TABLE `completion_stamp_log` (
	`id` integer PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`kind` text NOT NULL,
	`ref` text,
	`grp` text NOT NULL,
	`shown` integer NOT NULL,
	`have` integer DEFAULT 0 NOT NULL,
	`qty` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `completion_stamp_log_ref_idx` ON `completion_stamp_log` (`ref`);--> statement-breakpoint
CREATE INDEX `completion_stamp_log_created_idx` ON `completion_stamp_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `completion_stamp_log_profile_idx` ON `completion_stamp_log` (`profile_id`);--> statement-breakpoint
CREATE TABLE `completion_stamps` (
	`profile_id` text PRIMARY KEY NOT NULL,
	`stamps` integer DEFAULT 0 NOT NULL,
	`total` integer DEFAULT 0 NOT NULL,
	`week` text,
	`week_grants` integer DEFAULT 0 NOT NULL,
	`sure_left` integer DEFAULT 0 NOT NULL,
	`sure_used` integer DEFAULT 0 NOT NULL,
	`held` integer DEFAULT 0 NOT NULL,
	`released_at` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);

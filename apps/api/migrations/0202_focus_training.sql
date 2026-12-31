CREATE TABLE `focus_runs` (
	`career_id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`coach` text NOT NULL,
	`start_level` integer NOT NULL,
	`level` integer NOT NULL,
	`stack` integer NOT NULL,
	`tries` integer NOT NULL,
	`over` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `card_enhance_log` ADD `run_id` text;--> statement-breakpoint
ALTER TABLE `card_enhance_log` ADD `run_try` integer;--> statement-breakpoint
ALTER TABLE `card_enhance_log` ADD `coach` text;--> statement-breakpoint
ALTER TABLE `card_enhance_log` ADD `kind` text;--> statement-breakpoint
ALTER TABLE `card_enhance_log` ADD `great_bp` integer;--> statement-breakpoint
ALTER TABLE `card_enhance_log` ADD `sure` integer;--> statement-breakpoint
ALTER TABLE `card_enhance_log` ADD `zone` integer;--> statement-breakpoint
ALTER TABLE `cards` ADD `ft_focus` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cards` ADD `ft_zone` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cards` ADD `ft_miss` integer DEFAULT 0 NOT NULL;
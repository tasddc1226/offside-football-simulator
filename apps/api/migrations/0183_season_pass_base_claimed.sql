ALTER TABLE `season_passes` ADD `base_claimed` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `season_passes` ADD `revoked_json` text;--> statement-breakpoint
ALTER TABLE `season_passes` ADD `refund_op` text;--> statement-breakpoint
ALTER TABLE `season_passes` ADD `refund_event_ms` integer;
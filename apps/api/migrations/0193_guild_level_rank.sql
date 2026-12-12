ALTER TABLE `guild_weeks` ADD `target` integer;--> statement-breakpoint
ALTER TABLE `guild_weeks` ADD `base_members` integer;--> statement-breakpoint
ALTER TABLE `guild_weeks` ADD `active` integer;--> statement-breakpoint
ALTER TABLE `guild_weeks` ADD `score` integer;--> statement-breakpoint
ALTER TABLE `guild_weeks` ADD `rank` integer;--> statement-breakpoint
ALTER TABLE `guild_weeks` ADD `xp` integer;--> statement-breakpoint
CREATE INDEX `guild_weeks_week_rank_idx` ON `guild_weeks` (`week`,`rank`);--> statement-breakpoint
ALTER TABLE `guilds` ADD `xp` integer DEFAULT 0 NOT NULL;
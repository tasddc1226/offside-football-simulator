CREATE TABLE `ad_free_entitlements` (
	`store` text NOT NULL,
	`transaction_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`test` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`revoked_at` text,
	PRIMARY KEY(`store`, `transaction_id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ad_free_entitlements_profile_idx` ON `ad_free_entitlements` (`profile_id`);
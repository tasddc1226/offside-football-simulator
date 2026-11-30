CREATE TABLE `iap_refund_events` (
	`store` text NOT NULL,
	`transaction_id` text NOT NULL,
	`event_ms` integer NOT NULL,
	`kind` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`store`, `transaction_id`)
);
--> statement-breakpoint
ALTER TABLE `starter_packs` ADD `refund_op` text;
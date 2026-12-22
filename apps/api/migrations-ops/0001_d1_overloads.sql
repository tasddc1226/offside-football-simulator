CREATE TABLE `d1_overloads` (
	`bucket` text NOT NULL,
	`scope` text NOT NULL,
	`operation` text NOT NULL,
	`cause` text NOT NULL,
	`failures` integer NOT NULL,
	`last_at` text NOT NULL,
	PRIMARY KEY(`bucket`, `scope`, `operation`, `cause`)
);

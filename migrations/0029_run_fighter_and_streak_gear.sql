-- The fighter an expedition, a Boss Rush or a Survival was begun with (its kit): every fight of the run is theirs,
-- whatever champion the account plays meanwhile. Null on runs from before: their next fight writes it down.
ALTER TABLE `arena_runs` ADD `kit_json` text;
--> statement-breakpoint
ALTER TABLE `arena_gauntlets` ADD `kit_json` text;
--> statement-breakpoint
-- The last day a worn pet gave a streak freeze (it gives one every so many days).
ALTER TABLE `user_progress` ADD `streak_gear_on` text;

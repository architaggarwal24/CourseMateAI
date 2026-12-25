-- Accessibility: a player may ask for half again as long on every answer clock in the arena (Hero settings).
ALTER TABLE `user_progress` ADD `relaxed_clock` integer DEFAULT 0 NOT NULL;

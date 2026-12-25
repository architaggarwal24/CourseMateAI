-- A course may have an exam date (a calendar day, YYYY-MM-DD). Review plans towards it in the two weeks before.
ALTER TABLE `courses` ADD `exam_date` text;
--> statement-breakpoint
-- A review of a learned card before it was due (Review brings such cards forward before an exam): the day's share of
-- them is counted from these, apart from the day's ordinary reviews.
ALTER TABLE `review_logs` ADD `early` integer DEFAULT 0 NOT NULL;

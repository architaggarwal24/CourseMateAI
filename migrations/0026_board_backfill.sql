-- Security audit run 3: runs and scores recorded before game/board.ts existed used the document's file hash as the
-- shared board key even when the server never checked that hash (a Word, text or image upload declares it). Give
-- those rows the owner-only key "u<user>:<hash>", as new rows get. A course's key and a checked PDF's stay as they are.
UPDATE `arena_runs` SET `board_hash` = CASE
    WHEN `doc_hash` LIKE 'course:%' THEN `doc_hash`
    WHEN EXISTS (SELECT 1 FROM `documents` d WHERE d.`id` = `arena_runs`.`session_id` AND d.`pdf_stored` = 1 AND d.`file_hash` = `arena_runs`.`doc_hash`) THEN `doc_hash`
    ELSE 'u' || `user_id` || ':' || `doc_hash`
  END
  WHERE `board_hash` IS NULL;
--> statement-breakpoint
UPDATE `arena_scores` SET `doc_hash` = 'u' || `user_id` || ':' || `doc_hash`
  WHERE `doc_hash` IS NOT NULL AND `doc_hash` NOT LIKE 'u%' AND `doc_hash` NOT LIKE 'course:%'
    AND NOT EXISTS (
      SELECT 1 FROM `arena_battles` b JOIN `documents` d ON d.`id` = b.`session_id`
      WHERE b.`id` = `arena_scores`.`battle_id` AND d.`pdf_stored` = 1 AND d.`file_hash` = `arena_scores`.`doc_hash`
    );

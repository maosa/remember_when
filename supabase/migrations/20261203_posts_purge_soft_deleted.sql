-- Posts: switch from soft delete to hard delete — part 1 of 2 (data).
--
-- Deletion is permanent (PRIVACY_POLICY.md §6), but posts and post_media were
-- only ever marked deleted_at, leaving text and photo references behind
-- indefinitely. This removes those rows for good. Their Storage files are
-- removed by scripts/purge-orphan-post-media.mjs, which must run FIRST (it
-- finds the files through these rows).
--
-- Safe to apply before the app code that stops reading deleted_at ships: the
-- old code only ever hid these rows. Idempotent.

delete from public.post_media where deleted_at is not null;
delete from public.posts      where deleted_at is not null;  -- cascades post_media + notifications

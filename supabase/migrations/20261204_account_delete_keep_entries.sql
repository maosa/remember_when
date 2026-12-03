-- Account deletion: entries can outlive their author, tags and invites survive.
--
-- posts.author_id becomes nullable. When a user deletes their account and
-- chooses to keep their entries in other people's moments, deleteAccount sets
-- author_id = null on those entries first ("Former member"); the cascade still
-- removes every entry that remains attributed to them.
--
-- moment_tags.created_by and moment_members.invited_by become nullable with
-- ON DELETE SET NULL (as 20260319_phase4_moments.sql intended — prod drifted to
-- CASCADE / NO ACTION). Previously a departing user's tags vanished from shared
-- moments, and an editor who had invited someone could not delete their
-- account at all (the users-row delete hit the FK).
--
-- Safe to apply before the matching app code ships. Idempotent.

alter table public.posts alter column author_id drop not null;

alter table public.moment_tags alter column created_by drop not null;
alter table public.moment_tags drop constraint if exists moment_tags_created_by_fkey;
alter table public.moment_tags
  add constraint moment_tags_created_by_fkey
  foreign key (created_by) references public.users(id) on delete set null;

alter table public.moment_members alter column invited_by drop not null;
alter table public.moment_members drop constraint if exists moment_members_invited_by_fkey;
alter table public.moment_members
  add constraint moment_members_invited_by_fkey
  foreign key (invited_by) references public.users(id) on delete set null;

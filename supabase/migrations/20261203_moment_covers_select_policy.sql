-- ─────────────────────────────────────────────────────────────────────────────
-- moment-covers: add an owner-or-editor SELECT policy (needed for upserts)
--
-- PROBLEM
-- Cover uploads use createSignedUploadUrl(path, { upsert: true }) so a new
-- cover of the same type overwrites the old object. Supabase Storage needs
-- SELECT permission (in addition to INSERT and UPDATE) for an upsert: the
-- write returns the new row, and Postgres requires a returned row to pass a
-- SELECT policy. 20260522_storage_rls_tighten.sql removed every SELECT policy
-- on this bucket, so the check failed with
-- "new row violates row-level security policy" even for the moment's owner.
-- (Avatars work for the same flow because that bucket has a SELECT policy;
-- post-media doesn't upsert, so it doesn't need one.)
--
-- FIX
-- A SELECT policy scoped exactly like the INSERT/UPDATE/DELETE policies:
-- only the moment owner or an accepted editor can read the moment's cover
-- objects through the Storage API — the same people who can already write
-- them. Everyone else still receives covers only via service-role signed URLs.
-- ─────────────────────────────────────────────────────────────────────────────

drop policy if exists "moment-covers owner or editor select" on storage.objects;
create policy "moment-covers owner or editor select"
  on storage.objects for select
  using (
    bucket_id = 'moment-covers'
    and exists (
      select 1
      from   public.moments m
      where  m.id::text = split_part(objects.name, '/', 1)
        and (
          m.owner_id = auth.uid()
          or exists (
            select 1
            from   public.moment_members mm
            where  mm.moment_id = m.id
              and  mm.user_id   = auth.uid()
              and  mm.status    = 'accepted'
              and  mm.role      = 'editor'
          )
        )
    )
  );

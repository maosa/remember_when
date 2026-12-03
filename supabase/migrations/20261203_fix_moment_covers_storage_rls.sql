-- ─────────────────────────────────────────────────────────────────────────────
-- Fix moment-covers Storage RLS: qualify the object path column
--
-- PROBLEM
-- 20260522_storage_rls_tighten.sql checked the cover path with an UNQUALIFIED
-- `name` inside a subquery over public.moments:
--
--     exists (select 1 from public.moments m
--             where m.id::text = split_part(name, '/', 1) ...)
--
-- Postgres resolves an unqualified column against the innermost scope first,
-- and public.moments has its own `name` column (the moment's title). So the
-- policy compared the moment's UUID to its title — never equal — and denied
-- every cover INSERT / UPDATE / DELETE. (Postgres stored it as m.name.)
--
-- It went unnoticed until cover uploads moved from the admin client to a
-- user-client signed upload URL (f304eb5, Jul 2026): uploads then failed with
-- "new row violates row-level security policy", and deleteCoverPhoto's
-- user-client remove() silently deleted nothing.
--
-- FIX
-- Recreate the three policies with identical logic but the object path
-- qualified as objects.name. ALWAYS qualify `name` in storage policies whose
-- subqueries touch a table that also has a `name` column.
-- (post-media policies are unaffected: posts has no `name` column.)
-- ─────────────────────────────────────────────────────────────────────────────

drop policy if exists "moment-covers owner or editor insert" on storage.objects;
create policy "moment-covers owner or editor insert"
  on storage.objects for insert
  with check (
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

drop policy if exists "moment-covers owner or editor update" on storage.objects;
create policy "moment-covers owner or editor update"
  on storage.objects for update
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
  )
  with check (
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

drop policy if exists "moment-covers owner or editor delete" on storage.objects;
create policy "moment-covers owner or editor delete"
  on storage.objects for delete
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

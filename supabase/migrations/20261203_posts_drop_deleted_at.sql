-- Posts: switch from soft delete to hard delete — part 2 of 2 (schema).
--
-- Apply only AFTER the app code that no longer selects deleted_at is deployed.
-- Policies below mirror the live definitions, minus the deleted_at checks.

-- posts SELECT
drop policy if exists "Posts visible to moment participants" on public.posts;
create policy "Posts visible to moment participants"
  on public.posts for select
  using (
    exists (
      select 1 from public.moments
      where moments.id = posts.moment_id
        and (
          moments.owner_id = auth.uid()
          or exists (
            select 1 from public.moment_members
            where moment_members.moment_id = moments.id
              and moment_members.user_id = auth.uid()
              and moment_members.status = 'accepted'::moment_member_status
          )
        )
    )
  );

-- posts UPDATE: same rule, name no longer claims it's for soft delete
drop policy if exists "Author or owner can soft-delete post" on public.posts;
drop policy if exists "Author or owner can update post" on public.posts;
create policy "Author or owner can update post"
  on public.posts for update
  using (
    author_id = auth.uid()
    or exists (
      select 1 from public.moments
      where moments.id = posts.moment_id
        and moments.owner_id = auth.uid()
    )
  );

-- post_media SELECT
drop policy if exists "Post media visible to moment participants" on public.post_media;
create policy "Post media visible to moment participants"
  on public.post_media for select
  using (
    exists (
      select 1 from public.posts
      where posts.id = post_media.post_id
        and exists (
          select 1 from public.moments
          where moments.id = posts.moment_id
            and (
              moments.owner_id = auth.uid()
              or exists (
                select 1 from public.moment_members
                where moment_members.moment_id = moments.id
                  and moment_members.user_id = auth.uid()
                  and moment_members.status = 'accepted'::moment_member_status
              )
            )
        )
    )
  );

-- storage INSERT into post-media
drop policy if exists "post-media post author insert" on storage.objects;
create policy "post-media post author insert"
  on storage.objects for insert
  with check (
    bucket_id = 'post-media'
    and exists (
      select 1
      from   public.posts p
      where  p.id::text        = split_part(objects.name, '/', 2)
        and  p.moment_id::text = split_part(objects.name, '/', 1)
        and  p.author_id       = auth.uid()
    )
  );

-- The partial index from 20260325_performance_indexes.sql (absent on prod —
-- it has idx_posts_moment instead — but present on a DB built from the repo
-- files) depends on the column.
drop index if exists public.posts_moment_active_created_idx;

alter table public.posts      drop column if exists deleted_at;
alter table public.post_media drop column if exists deleted_at;

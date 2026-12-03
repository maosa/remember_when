/**
 * Storage cleanup for hard deletes.
 *
 * Deleting a post, a moment or an account removes the database rows (via
 * `on delete cascade`), but Storage objects have no foreign keys — they must be
 * removed explicitly or they linger forever. Every delete path calls one of the
 * helpers here *before* deleting the rows, while the ids are still known.
 *
 * Objects are discovered by listing their folder prefix rather than by reading
 * post_media rows, so files that never got a row (a failed or abandoned upload)
 * are removed too.
 *
 * Layouts:
 *   post-media     {momentId}/{postId}/{file}
 *   moment-covers  {momentId}/cover.{ext}
 *   avatars        {userId}/{file}
 *
 * All helpers are best-effort: Storage errors are logged, never thrown, so a
 * transient Storage failure can't block the user's delete. The orphan sweep
 * (scripts/purge-orphan-post-media.mjs) catches anything left behind.
 *
 * Callers MUST have authorised the delete — these run with the admin client.
 */
import type { createAdminClient } from '@/lib/supabase/admin'

type Admin = ReturnType<typeof createAdminClient>

const PAGE = 1000

/** Lists the direct children of a folder (files and sub-folders) by name. */
async function listNames(admin: Admin, bucket: string, prefix: string): Promise<string[]> {
  const names: string[] = []
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: PAGE, offset })
    if (error) {
      console.error(`[purge] list ${bucket}/${prefix} failed:`, error.message)
      break
    }
    names.push(...(data ?? []).map((o) => o.name))
    if (!data || data.length < PAGE) break
  }
  return names
}

async function removePaths(admin: Admin, bucket: string, paths: string[]): Promise<void> {
  for (let i = 0; i < paths.length; i += PAGE) {
    const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + PAGE))
    if (error) console.error(`[purge] remove from ${bucket} failed:`, error.message)
  }
}

/**
 * A moment's cover may point straight at a post photo. When that photo goes,
 * clear the cover so the moment falls back to "no cover" instead of a broken
 * image.
 */
async function clearCoversPointingAt(admin: Admin, postMediaPaths: string[]): Promise<void> {
  const urls = postMediaPaths.map((p) => `post-media/${p}`)
  for (let i = 0; i < urls.length; i += PAGE) {
    const { error } = await admin
      .from('moments')
      .update({ cover_photo_url: null })
      .in('cover_photo_url', urls.slice(i, i + PAGE))
    if (error) console.error('[purge] clearing covers failed:', error.message)
  }
}

/** Removes specific post-media objects (paths relative to the bucket). */
export async function purgePostMediaPaths(admin: Admin, paths: string[]): Promise<void> {
  if (paths.length === 0) return
  await removePaths(admin, 'post-media', paths)
  await clearCoversPointingAt(admin, paths)
}

/** Removes every file belonging to the given posts. */
export async function purgePostFiles(
  admin: Admin,
  posts: Array<{ id: string; moment_id: string }>,
): Promise<void> {
  const lists = await Promise.all(
    posts.map(async (p) => {
      const folder = `${p.moment_id}/${p.id}`
      const names = await listNames(admin, 'post-media', folder)
      return names.map((n) => `${folder}/${n}`)
    }),
  )
  await purgePostMediaPaths(admin, lists.flat())
}

/** Removes every post file and the uploaded cover of a moment. */
export async function purgeMomentFiles(admin: Admin, momentId: string): Promise<void> {
  const postIds = await listNames(admin, 'post-media', momentId)
  await purgePostFiles(admin, postIds.map((id) => ({ id, moment_id: momentId })))

  const covers = await listNames(admin, 'moment-covers', momentId)
  await removePaths(admin, 'moment-covers', covers.map((n) => `${momentId}/${n}`))
}

/** Removes a user's profile photos. */
export async function purgeAvatarFiles(admin: Admin, userId: string): Promise<void> {
  const names = await listNames(admin, 'avatars', userId)
  await removePaths(admin, 'avatars', names.map((n) => `${userId}/${n}`))
}

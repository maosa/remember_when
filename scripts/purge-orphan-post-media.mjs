// One-off cleanup for the switch from soft to hard delete (Dec 2026).
//
// Removes Storage objects that no live row owns any more:
//   1. post-media files of posts / post_media rows marked deleted_at (run this
//      BEFORE the migration that drops those columns).
//   2. post-media folders whose moment or post no longer exists — left behind
//      by moment and account deletes, which never cleaned Storage.
//   3. moment-covers folders whose moment no longer exists.
//   4. avatars folders whose user no longer exists.
// Any moment cover pointing at a removed post photo is cleared.
//
// Files inside a live post's folder that have no post_media row are NOT
// touched: they may be an upload in progress.
//
//   node scripts/purge-orphan-post-media.mjs          # dry run: list only
//   node scripts/purge-orphan-post-media.mjs --apply  # delete
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const APPLY = process.argv.includes('--apply')
const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const env = Object.fromEntries(
  readFileSync(join(root, '.env.local'), 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => {
      const i = l.indexOf('=')
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()]
    })
)
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY
if (!SUPABASE_URL || !SERVICE_KEY) throw new Error('Missing Supabase env in .env.local')
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

const PAGE = 1000

async function list(bucket, prefix) {
  const out = []
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit: PAGE, offset })
    if (error) throw new Error(`list ${bucket}/${prefix}: ${error.message}`)
    out.push(...data)
    if (data.length < PAGE) break
  }
  return out
}
// A listed entry with a null id is a folder.
const isFolder = (o) => o.id === null

async function filesUnder(bucket, prefix) {
  const out = []
  for (const o of await list(bucket, prefix)) {
    const path = prefix ? `${prefix}/${o.name}` : o.name
    if (isFolder(o)) out.push(...(await filesUnder(bucket, path)))
    else out.push({ path, size: o.metadata?.size ?? 0 })
  }
  return out
}

async function allIds(table) {
  const ids = new Set()
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from(table).select('id').range(from, from + PAGE - 1)
    if (error) throw new Error(`${table}: ${error.message}`)
    data.forEach((r) => ids.add(r.id))
    if (data.length < PAGE) break
  }
  return ids
}

/** Selects soft-deleted rows; returns [] if the column is already dropped. */
async function softDeleted(table, columns) {
  const { data, error } = await db.from(table).select(columns).not('deleted_at', 'is', null)
  if (error) {
    if (/deleted_at/.test(error.message)) return []
    throw new Error(`${table}: ${error.message}`)
  }
  return data
}

const targets = { 'post-media': new Map(), 'moment-covers': new Map(), avatars: new Map() }
const add = (bucket, files, reason) => files.forEach((f) => targets[bucket].set(f.path, { ...f, reason }))

// 1. Soft-deleted posts and media
for (const p of await softDeleted('posts', 'id, moment_id')) {
  add('post-media', await filesUnder('post-media', `${p.moment_id}/${p.id}`), 'deleted post')
}
for (const m of await softDeleted('post_media', 'storage_url')) {
  const path = m.storage_url.replace(/^post-media\//, '')
  const folder = path.split('/').slice(0, -1).join('/')
  const hit = (await list('post-media', folder)).find((o) => `${folder}/${o.name}` === path)
  if (hit) add('post-media', [{ path, size: hit.metadata?.size ?? 0 }], 'deleted media')
}

// 2–4. Folders with no owning row
const [momentIds, postIds, userIds] = await Promise.all([allIds('moments'), allIds('posts'), allIds('users')])
for (const m of await list('post-media', '')) {
  if (!isFolder(m)) continue
  if (!momentIds.has(m.name)) {
    add('post-media', await filesUnder('post-media', m.name), 'moment gone')
    continue
  }
  for (const p of await list('post-media', m.name)) {
    if (isFolder(p) && !postIds.has(p.name)) {
      add('post-media', await filesUnder('post-media', `${m.name}/${p.name}`), 'post gone')
    }
  }
}
for (const m of await list('moment-covers', '')) {
  if (isFolder(m) && !momentIds.has(m.name)) add('moment-covers', await filesUnder('moment-covers', m.name), 'moment gone')
}
for (const u of await list('avatars', '')) {
  if (isFolder(u) && !userIds.has(u.name)) add('avatars', await filesUnder('avatars', u.name), 'user gone')
}

// Report
let total = 0
for (const [bucket, files] of Object.entries(targets)) {
  for (const f of files.values()) {
    total += f.size
    console.log(`${bucket}/${f.path}  (${f.size} B, ${f.reason})`)
  }
}
const count = Object.values(targets).reduce((n, m) => n + m.size, 0)
console.log(`\n${count} file(s), ${(total / 1024).toFixed(1)} KB${APPLY ? '' : ' — dry run, pass --apply to delete'}`)

if (APPLY && count > 0) {
  for (const [bucket, files] of Object.entries(targets)) {
    const paths = [...files.keys()]
    for (let i = 0; i < paths.length; i += PAGE) {
      const { error } = await db.storage.from(bucket).remove(paths.slice(i, i + PAGE))
      if (error) throw new Error(`remove from ${bucket}: ${error.message}`)
    }
  }
  const urls = [...targets['post-media'].keys()].map((p) => `post-media/${p}`)
  for (let i = 0; i < urls.length; i += PAGE) {
    const { error } = await db.from('moments').update({ cover_photo_url: null }).in('cover_photo_url', urls.slice(i, i + PAGE))
    if (error) throw new Error(`clear covers: ${error.message}`)
  }
  console.log('Deleted.')
}

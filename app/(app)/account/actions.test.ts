import { describe, it, expect, vi, beforeEach } from 'vitest'

// ── Mocks ────────────────────────────────────────────────────────────────────
// A chainable stand-in for the Supabase query builder: every filter method
// returns the builder, and awaiting it resolves to whatever `respond` returns
// for that table and operation.
type Op = 'select' | 'update' | 'delete'
let respond: (table: string, op: Op) => { data?: unknown; error?: { message: string } | null }
const calls: Array<{ table: string; op: Op }> = []

function builder(table: string) {
  let op: Op = 'select'
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'neq', 'not', 'in', 'single', 'maybeSingle']) {
    b[m] = () => b
  }
  b.update = () => { op = 'update'; return b }
  b.delete = () => { op = 'delete'; return b }
  b.then = (resolve: (v: unknown) => unknown) => {
    calls.push({ table, op })
    return Promise.resolve({ error: null, ...respond(table, op) }).then(resolve)
  }
  return b
}

const deleteUser = vi.fn(async () => ({ error: null }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: builder, auth: { admin: { deleteUser } } }),
}))
const signOut = vi.fn(async () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  requireUser: async () => ({ id: 'user-1' }),
  createClient: async () => ({ auth: { signOut } }),
}))
const purgePostFiles = vi.fn(async () => {})
const purgeMomentFiles = vi.fn(async () => {})
const purgeAvatarFiles = vi.fn(async () => {})
vi.mock('@/lib/moments/purge', () => ({ purgePostFiles, purgeMomentFiles, purgeAvatarFiles }))
vi.mock('@/lib/audit', () => ({ logAuditEvent: async () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
const redirect = vi.fn(() => { throw new Error('NEXT_REDIRECT') })
vi.mock('next/navigation', () => ({ redirect }))

const { deleteAccount } = await import('./actions')

// ── Tests ────────────────────────────────────────────────────────────────────
describe('deleteAccount', () => {
  beforeEach(() => {
    calls.length = 0
    vi.clearAllMocks()
  })

  it('stops before signing out or purging files when the users-row delete fails', async () => {
    respond = (table, op) => {
      if (table === 'users' && op === 'delete') return { data: null, error: { message: 'violates foreign key' } }
      return { data: [] }
    }

    const res = await deleteAccount(true)

    expect(res?.error).toMatch(/could not delete your account/i)
    expect(deleteUser).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
    expect(purgePostFiles).not.toHaveBeenCalled()
    expect(purgeMomentFiles).not.toHaveBeenCalled()
    expect(purgeAvatarFiles).not.toHaveBeenCalled()
    expect(redirect).not.toHaveBeenCalled()
  })

  it('treats a delete that removed no row as a failure', async () => {
    respond = (table, op) => (table === 'users' && op === 'delete' ? { data: [] } : { data: [] })

    const res = await deleteAccount(false)

    expect(res?.error).toBeTruthy()
    expect(purgePostFiles).not.toHaveBeenCalled()
  })

  it('detaches entries only when asked to keep them', async () => {
    respond = (table, op) => (table === 'users' && op === 'delete' ? { data: [{ id: 'user-1' }] } : { data: [] })

    await expect(deleteAccount(false)).rejects.toThrow('NEXT_REDIRECT')
    expect(calls.some((c) => c.table === 'posts' && c.op === 'update')).toBe(false)

    calls.length = 0
    await expect(deleteAccount(true)).rejects.toThrow('NEXT_REDIRECT')
    expect(calls.some((c) => c.table === 'posts' && c.op === 'update')).toBe(true)
    expect(purgePostFiles).toHaveBeenCalled()
  })
})

'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { KeepOrDeleteChoice } from '@/components/keep-or-delete-choice'
import { deleteAccount } from '../actions'

interface Props {
  username: string
  sharedMoments: { id: string; name: string }[]
  /** Entries the user wrote in moments they don't own. */
  entriesInOthersMoments: number
}

export function DeleteAccountDialog({ username, sharedMoments, entriesInOthersMoments }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Default: keep entries for the group (matches the leave-moment dialog).
  const [deleteEntries, setDeleteEntries] = useState(false)
  const [isPending, startTransition] = useTransition()

  const isBlocked = sharedMoments.length > 0

  // Navigate to a moment from the blocked list. We close the dialog *before*
  // navigating so Base UI releases its body scroll lock (overflow:hidden, which
  // preserves the account page's scroll position) while this page is still
  // mounted. If we let the plain <Link> navigate with the dialog still open, the
  // locked scroll position leaks onto the destination and the moment page lands
  // mid-page instead of at the top. Left-click only — let modifier/middle clicks
  // open a new tab natively.
  function openMoment(e: React.MouseEvent<HTMLAnchorElement>, id: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    setOpen(false)
    requestAnimationFrame(() => router.push(`/moments/${id}`))
  }

  function handleDelete() {
    if (confirmation !== username) {
      setError('Username does not match.')
      return
    }
    setError(null)
    startTransition(async () => {
      const res = await deleteAccount(!deleteEntries)
      // On success deleteAccount() redirects and never returns. A returned
      // error means the guard tripped (e.g. state changed after page load).
      if (res?.error) setError(res.error)
    })
  }

  return (
    <Dialog open={open} onOpenChange={(isOpen) => {
      setOpen(isOpen)
      if (!isOpen) {
        setConfirmation('')
        setError(null)
        setDeleteEntries(false)
      }
    }}>
      <DialogTrigger render={<Button variant="destructive" />}>
        Delete account
      </DialogTrigger>
      <DialogContent finalFocus={isBlocked ? false : undefined}>
        {isBlocked ? (
          <>
            <DialogHeader>
              <DialogTitle>Transfer ownership first</DialogTitle>
            </DialogHeader>
            <DialogBody>
              <p className="text-sm text-rw-text-muted">
                Your account can&rsquo;t be deleted yet. You own moments that are shared with other
                people, and deleting your account would permanently remove them for everyone.
              </p>
              <p className="text-sm text-rw-text-muted">
                To continue, open each moment below and transfer ownership to another member (or
                delete the moment). Once none of your moments are shared with others, you&rsquo;ll be
                able to delete your account.
              </p>
              <div className="space-y-1.5">
                <Label>Moments needing an ownership transfer</Label>
                <ul className="max-h-56 space-y-1 overflow-y-auto rounded-rw-card border border-rw-border-subtle bg-rw-surface p-3">
                  {sharedMoments.map((m) => (
                    <li key={m.id}>
                      <Link
                        href={`/moments/${m.id}`}
                        onClick={(e) => openMoment(e, m.id)}
                        className="block truncate rounded px-2 py-1.5 text-sm text-rw-accent hover:bg-rw-surface-raised/70 hover:underline"
                      >
                        {m.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </DialogBody>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Close</DialogClose>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Delete your account</DialogTitle>
            </DialogHeader>
            <DialogBody>
              <p className="text-sm text-rw-text-muted">
                This permanently deletes your account and any moments you own. This cannot be
                undone.
              </p>
              {entriesInOthersMoments > 0 && (
                <div className="space-y-2">
                  <p className="text-sm text-rw-text-muted">
                    You have {entriesInOthersMoments}{' '}
                    {entriesInOthersMoments === 1 ? 'entry' : 'entries'} in moments other people
                    own. What should happen to {entriesInOthersMoments === 1 ? 'it' : 'them'}?
                  </p>
                  <KeepOrDeleteChoice
                    deleteSelected={deleteEntries}
                    onChange={setDeleteEntries}
                    keep={{
                      label: 'Keep my entries',
                      description:
                        'They stay in those moments for the other members, shown as “Former member” and no longer linked to you.',
                    }}
                    remove={{
                      label: 'Delete my entries',
                      description: 'They are permanently removed, including their photos.',
                    }}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="confirm-username">
                  Type <strong>{username}</strong> to confirm
                </Label>
                <Input
                  id="confirm-username"
                  value={confirmation}
                  onChange={(e) => {
                    setConfirmation(e.target.value)
                    setError(null)
                  }}
                  placeholder={username}
                  autoComplete="off"
                />
                {error && <p className="text-xs text-rw-danger">{error}</p>}
              </div>
            </DialogBody>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button
                variant="destructive"
                onClick={handleDelete}
                disabled={isPending || confirmation !== username}
              >
                {isPending ? 'Deleting…' : 'Delete my account'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

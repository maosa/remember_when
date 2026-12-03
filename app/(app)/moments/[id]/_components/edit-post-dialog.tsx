'use client'

import { useState, useTransition, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { ImageIcon, Mic, Video, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/lib/button-variants'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { uploadWithProgress } from '@/lib/upload-with-progress'
import { mediaTypeFromMime, MAX_MEDIA_BYTES } from '@/lib/upload'
import { createClient } from '@/lib/supabase/client'
import { editPost, prepareEditUpload, type PostWithMedia } from '../actions'

interface Props {
  post: PostWithMedia
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (updated: PostWithMedia) => void
}

const MAX_CHARS = 5000

type NewPreview = {
  kind: 'new'
  file: File
  objectUrl: string
  mediaType: 'photo' | 'video' | 'audio'
}

type ExistingItem = {
  kind: 'existing'
  id: string
  mediaType: 'photo' | 'video' | 'audio'
  storageUrl: string
  removed: boolean
}

export function EditPostDialog({ post, open, onOpenChange, onSaved }: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number[] | null>(null)
  const [content, setContent] = useState(post.content ?? '')
  const [existing, setExisting] = useState<ExistingItem[]>(() =>
    post.media.map((m) => ({ kind: 'existing', id: m.id, mediaType: m.mediaType, storageUrl: m.storageUrl, removed: false }))
  )
  const [newPreviews, setNewPreviews] = useState<NewPreview[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)

  // Always reflect the latest saved post. Using a ref avoids a stale closure:
  // by the time the dialog opens again the parent has re-rendered with the new
  // post prop, so postRef.current is up-to-date when the effect runs.
  // The ref is updated in an effect (not during render); it's declared before the
  // open effect below, so effects run in order and the open effect sees the new post.
  const postRef = useRef(post)
  useEffect(() => {
    postRef.current = post
  })

  useEffect(() => {
    if (open) {
      const p = postRef.current
      setContent(p.content ?? '')
      setExisting(p.media.map((m) => ({ kind: 'existing', id: m.id, mediaType: m.mediaType, storageUrl: m.storageUrl, removed: false })))
      setNewPreviews([])
      setError(null)
      setUploadProgress(null)
      setIsUploading(false)
      setIsDragOver(false)
    }
  }, [open]) // intentionally omit post — we read it via ref to avoid resetting mid-session

  // Revoke object URLs and close
  function handleOpenChange(val: boolean) {
    if (!val) {
      newPreviews.forEach((p) => URL.revokeObjectURL(p.objectUrl))
    }
    onOpenChange(val)
  }

  function handleFiles(files: FileList | null) {
    if (!files) return
    const next: NewPreview[] = []
    for (const file of Array.from(files)) {
      if (file.size > MAX_MEDIA_BYTES) {
        setError(`${file.name} exceeds the 100 MB limit.`)
        return
      }
      const mediaType = mediaTypeFromMime(file.type)
      next.push({ kind: 'new', file, objectUrl: URL.createObjectURL(file), mediaType })
    }
    setNewPreviews((prev) => [...prev, ...next])
  }

  function removeExisting(id: string) {
    setExisting((prev) => prev.map((m) => m.id === id ? { ...m, removed: true } : m))
  }

  function removeNew(idx: number) {
    setNewPreviews((prev) => {
      URL.revokeObjectURL(prev[idx].objectUrl)
      return prev.filter((_, i) => i !== idx)
    })
  }

  function handleSubmit() {
    setError(null)
    const removeMediaIds = existing.filter((m) => m.removed).map((m) => m.id)
    const trimmedContent = content.trim() || null

    if (newPreviews.length === 0) {
      // No new files — send directly to the server action
      startTransition(async () => {
        const res = await editPost(post.id, post.momentId, trimmedContent, removeMediaIds, [])
        if (res.error) { setError(res.error); return }
        if (res.post) onSaved(res.post)
        router.refresh()
        handleOpenChange(false)
      })
      return
    }

    // New files present — use two-phase XHR upload
    void handleMediaSubmit(trimmedContent, removeMediaIds)
  }

  async function handleMediaSubmit(trimmedContent: string | null, removeMediaIds: string[]) {
    setIsUploading(true)
    const progress = new Array<number>(newPreviews.length).fill(0)
    setUploadProgress([...progress])

    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      const userAccessToken = session?.access_token

      // Phase 1: get signed upload URLs
      const prep = await prepareEditUpload(
        post.id,
        post.momentId,
        newPreviews.map((p, i) => ({ name: p.file.name, type: p.file.type, size: p.file.size, index: i })),
      )

      if (prep.error || !prep.uploads) {
        setError(prep.error ?? 'Upload preparation failed.')
        return
      }

      // Phase 2: XHR-upload each new file directly to Storage
      try {
        await Promise.all(
          prep.uploads.map((u) =>
            uploadWithProgress(u.signedUrl, newPreviews[u.index].file, (pct) => {
              progress[u.index] = pct
              setUploadProgress([...progress])
            }, userAccessToken),
          ),
        )
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Upload failed.')
        return
      }

      // Phase 3: finalize edit (delete removed media, insert new media rows, update content)
      startTransition(async () => {
        const res = await editPost(
          post.id,
          post.momentId,
          trimmedContent,
          removeMediaIds,
          prep.uploads!.map((u) => ({ path: u.path, mediaType: u.mediaType })),
        )
        if (res.error) { setError(res.error); return }
        if (res.post) onSaved(res.post)
        router.refresh()
        handleOpenChange(false)
      })
    } finally {
      setIsUploading(false)
      setUploadProgress(null)
    }
  }

  const overallPct = uploadProgress
    ? Math.round(uploadProgress.reduce((a, b) => a + b, 0) / uploadProgress.length)
    : null

  const isBusy = isPending || isUploading
  const visibleExisting = existing.filter((m) => !m.removed)
  const canSubmit = (content.trim().length > 0 || visibleExisting.length > 0 || newPreviews.length > 0) && !isBusy && content.length <= MAX_CHARS

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit entry</DialogTitle>
        </DialogHeader>

        <DialogBody
          className={cn('gap-4 rounded-lg transition-colors', isDragOver && !isBusy && 'ring-2 ring-dashed ring-rw-accent bg-rw-accent-subtle/20')}
          onDragOver={(e) => { e.preventDefault(); if (!isBusy) setIsDragOver(true) }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragOver(false) }}
          onDrop={(e) => { e.preventDefault(); setIsDragOver(false); if (!isBusy) handleFiles(e.dataTransfer.files) }}
        >
          <div className="space-y-1">
            <textarea
              placeholder="Write something…"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={4}
              autoFocus
              className={cn(
                'w-full rounded-rw-input border border-rw-border bg-rw-surface px-2.5 py-2 text-base md:text-sm outline-none resize-none transition-colors',
                'placeholder:text-rw-text-muted focus-visible:border-rw-accent/60 focus-visible:ring-3 focus-visible:ring-rw-accent/20'
              )}
            />
            {content.length > 0 && (
              <div className="flex justify-end">
                <span className={cn('text-xs tabular-nums', content.length > MAX_CHARS * 0.9 ? 'text-rw-danger' : 'text-rw-text-muted')}>
                  {content.length} / {MAX_CHARS}
                </span>
              </div>
            )}
          </div>

          {/* Media grid — existing + new previews */}
          {(visibleExisting.length > 0 || newPreviews.length > 0) && (
            <div className="flex flex-wrap gap-2">
              {visibleExisting.map((m) => (
                <div key={m.id} className="relative size-28 sm:size-40 rounded-lg overflow-hidden bg-rw-surface-raised shrink-0">
                  {m.mediaType === 'photo' && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.storageUrl} alt="Post photo" className="size-full object-cover" />
                  )}
                  {m.mediaType === 'video' && (
                    <video src={m.storageUrl} className="size-full object-cover" muted />
                  )}
                  {m.mediaType === 'audio' && (
                    <div className="size-full flex flex-col items-center justify-center gap-2 p-3">
                      <Mic className="size-6 text-rw-text-muted" />
                      <p className="text-xs text-rw-text-muted truncate max-w-full px-1">Audio</p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removeExisting(m.id)}
                    disabled={isBusy}
                    className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors disabled:pointer-events-none"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
              {newPreviews.map((p, i) => (
                <div key={i} className="relative size-28 sm:size-40 rounded-lg overflow-hidden bg-rw-surface-raised shrink-0 ring-2 ring-rw-accent/30">
                  {p.mediaType === 'photo' && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.objectUrl} alt="New photo preview" className="size-full object-cover" />
                  )}
                  {p.mediaType === 'video' && (
                    <video src={p.objectUrl} className="size-full object-cover" muted />
                  )}
                  {p.mediaType === 'audio' && (
                    <div className="size-full flex flex-col items-center justify-center gap-2 p-3">
                      <Mic className="size-6 text-rw-text-muted" />
                      <p className="text-xs text-rw-text-muted truncate max-w-full px-1">{p.file.name}</p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removeNew(i)}
                    disabled={isBusy}
                    className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors disabled:pointer-events-none"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Media picker */}
          <div className="flex items-center gap-2">
            <div className="flex gap-1.5">
              <label className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5 text-xs cursor-pointer', isBusy && 'pointer-events-none opacity-50')}>
                <input type="file" accept="image/*" multiple className="sr-only" disabled={isBusy}
                  onChange={(e) => { handleFiles(e.target.files); e.target.value = '' }} />
                <ImageIcon className="size-3.5" />
                Photo
              </label>
              <label className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5 text-xs cursor-pointer', isBusy && 'pointer-events-none opacity-50')}>
                <input type="file" accept="video/*" multiple className="sr-only" disabled={isBusy}
                  onChange={(e) => { handleFiles(e.target.files); e.target.value = '' }} />
                <Video className="size-3.5" />
                Video
              </label>
              <label className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5 text-xs cursor-pointer', isBusy && 'pointer-events-none opacity-50')}>
                <input type="file" accept="audio/*" multiple className="sr-only" disabled={isBusy}
                  onChange={(e) => { handleFiles(e.target.files); e.target.value = '' }} />
                <Mic className="size-3.5" />
                Audio
              </label>
            </div>
            <span className="text-xs text-rw-text-muted ml-auto">Max 100 MB per file</span>
          </div>

          {error && <p className="text-sm text-rw-danger">{error}</p>}

          {/* Upload progress bar */}
          {overallPct !== null && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-rw-text-muted">
                <span>Uploading…</span>
                <span>{overallPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-rw-border overflow-hidden">
                <div
                  className="h-full rounded-full bg-rw-accent transition-all duration-150 ease-out"
                  style={{ width: `${overallPct}%` }}
                />
              </div>
            </div>
          )}
        </DialogBody>

        <DialogFooter>
          <Button onClick={handleSubmit} disabled={!canSubmit}>
            {isUploading
              ? `Uploading (${overallPct ?? 0}%)…`
              : isPending
                ? 'Saving…'
                : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

'use client'

import React, { memo, useRef, useMemo, useState, useTransition } from 'react'
import dynamic from 'next/dynamic'
import { Pencil, Trash2, Mic, Play, UserRound } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { deletePost, setPostMediaDimensions, type PostWithMedia } from '../actions'

const EditPostDialog = dynamic(() =>
  import('./edit-post-dialog').then((m) => ({ default: m.EditPostDialog })),
  { ssr: false }
)

const MediaViewer = dynamic(() =>
  import('./media-viewer').then((m) => ({ default: m.MediaViewer })),
  { ssr: false }
)

interface Props {
  post: PostWithMedia
  canDelete: boolean
  canEdit: boolean
}

// ─── Adaptive photo grid ──────────────────────────────────────────────────────

type MediaItem = PostWithMedia['media'][number]

const btnBase = 'overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rw-accent'

// Bounds for a single photo's reserved aspect ratio. Normal phone photos
// (9:16 ≈ 0.56 up to 16:9 ≈ 1.78) fall inside this range and are shown at their
// exact natural ratio — no crop. Only pathological panoramas/strips get clamped.
const PHOTO_MIN_RATIO = 0.5 // tallest portrait we'll reserve (2:1 vertical)
const PHOTO_MAX_RATIO = 2.0 // widest landscape we'll reserve (2:1 horizontal)

function clampRatio(width: number, height: number): number {
  return Math.min(Math.max(width / height, PHOTO_MIN_RATIO), PHOTO_MAX_RATIO)
}

// A lone photo is shown at its natural aspect ratio. When dimensions are known
// (captured at upload, or previously backfilled) we reserve the exact ratio up
// front so there is zero layout shift and no crop. Legacy rows with no stored
// dimensions render at natural size and self-heal: on first decode we persist
// their intrinsic size so every later view is shift-free.
function SinglePhoto({ photo, onOpen }: { photo: MediaItem; onOpen: (id: string) => void }) {
  const hasDims =
    typeof photo.width === 'number' && photo.width > 0 &&
    typeof photo.height === 'number' && photo.height > 0
  const backfilled = useRef(false)

  function handleLoad(e: React.SyntheticEvent<HTMLImageElement>) {
    if (hasDims || backfilled.current) return
    const { naturalWidth, naturalHeight } = e.currentTarget
    if (naturalWidth > 0 && naturalHeight > 0) {
      backfilled.current = true
      // Fire-and-forget: dimensions are cosmetic, so failures are non-fatal.
      void setPostMediaDimensions(photo.id, naturalWidth, naturalHeight)
    }
  }

  return (
    <button type="button" aria-label="Open photo" onClick={() => onOpen(photo.id)} className={`w-full rounded-xl ${btnBase}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo.storageUrl}
        alt="" loading="lazy" decoding="async"
        onLoad={hasDims ? undefined : handleLoad}
        style={hasDims ? { aspectRatio: clampRatio(photo.width!, photo.height!) } : undefined}
        className={
          hasDims
            ? 'w-full object-cover bg-rw-surface-raised'
            : 'w-full max-h-[70vh] object-contain bg-rw-surface-raised'
        }
      />
    </button>
  )
}

function PhotoGrid({ photos, onOpen }: { photos: MediaItem[]; onOpen: (id: string) => void }) {
  const count = photos.length

  if (count === 1) {
    return <SinglePhoto photo={photos[0]} onOpen={onOpen} />
  }

  if (count === 2) {
    return (
      <div className="grid grid-cols-2 gap-1">
        {photos.map((m, i) => (
          <button key={m.id} type="button" aria-label={`Open photo ${i + 1} of ${count}`} onClick={() => onOpen(m.id)} className={`rounded-lg ${btnBase}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={m.storageUrl}
              alt="" loading="lazy" decoding="async"
              className="w-full aspect-square object-cover bg-rw-surface-raised"
            />
          </button>
        ))}
      </div>
    )
  }

  if (count === 3) {
    return (
      <div className="grid grid-cols-2 gap-1">
        <button type="button" aria-label={`Open photo 1 of ${count}`} onClick={() => onOpen(photos[0].id)} className={`col-span-2 rounded-xl ${btnBase}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photos[0].storageUrl}
            alt="" loading="lazy" decoding="async"
            className="w-full aspect-video object-cover bg-rw-surface-raised"
          />
        </button>
        {photos.slice(1).map((m, i) => (
          <button key={m.id} type="button" aria-label={`Open photo ${i + 2} of ${count}`} onClick={() => onOpen(m.id)} className={`rounded-lg ${btnBase}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={m.storageUrl}
              alt="" loading="lazy" decoding="async"
              className="w-full aspect-square object-cover bg-rw-surface-raised"
            />
          </button>
        ))}
      </div>
    )
  }

  // 4+ photos: 2×2 grid; overlay "+N" on the 4th tile when there are more than 4
  const overflow = count - 4
  return (
    <div className="grid grid-cols-2 gap-1">
      {photos.slice(0, 4).map((m, idx) => (
        <button
          key={m.id}
          type="button"
          aria-label={
            idx === 3 && overflow > 0
              ? `Open photo 4 of ${count}, ${overflow} more`
              : `Open photo ${idx + 1} of ${count}`
          }
          onClick={() => onOpen(m.id)}
          className={`relative rounded-lg ${btnBase}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={m.storageUrl}
            alt="" loading="lazy" decoding="async"
            className="w-full aspect-square object-cover bg-rw-surface-raised"
          />
          {idx === 3 && overflow > 0 && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/50">
              <span className="text-white font-semibold text-xl">+{overflow}</span>
            </div>
          )}
        </button>
      ))}
    </div>
  )
}

// ─── Audio row ────────────────────────────────────────────────────────────────

function fmtDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

function AudioRow({ m, label, onClick }: { m: MediaItem; label: string; onClick: () => void }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [duration, setDuration] = useState<string | null>(null)

  return (
    <button
      onClick={onClick}
      className="flex items-center gap-3 w-full text-left rounded-xl border border-rw-border-subtle bg-rw-surface-raised/50 px-3 py-2.5 hover:bg-rw-surface-raised transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rw-accent"
    >
      {/* Hidden audio element — loads only metadata (duration), no full buffering */}
      <audio
        ref={audioRef}
        src={m.storageUrl}
        preload="metadata"
        className="sr-only"
        onLoadedMetadata={() => {
          const d = audioRef.current?.duration
          if (d && isFinite(d)) setDuration(fmtDuration(d))
        }}
      />
      <Mic className="size-4 text-rw-text-muted shrink-0" />
      <span className="text-sm text-rw-text-muted flex-1 truncate">{label}</span>
      {duration && (
        <span className="text-xs text-rw-text-muted tabular-nums shrink-0">{duration}</span>
      )}
      <Play className="size-3.5 text-rw-text-muted shrink-0" />
    </button>
  )
}

// ─── Video thumbnail ──────────────────────────────────────────────────────────

function VideoThumbnail({ m, label, onClick }: { m: MediaItem; label: string; onClick: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [duration, setDuration] = useState<string | null>(null)

  return (
    <button
      type="button"
      aria-label={duration ? `${label}, ${duration}` : label}
      onClick={onClick}
      className="relative w-full rounded-xl overflow-hidden bg-rw-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rw-accent"
    >
      <video
        ref={videoRef}
        src={m.storageUrl}
        preload="metadata"
        className="w-full max-h-72 object-contain pointer-events-none"
        onLoadedMetadata={() => {
          const d = videoRef.current?.duration
          if (d && isFinite(d)) setDuration(fmtDuration(d))
        }}
      />
      <div className="absolute inset-0 flex items-center justify-center bg-black/20">
        <div className="size-12 rounded-full bg-black/50 flex items-center justify-center">
          <Play className="size-6 text-white fill-white ml-0.5" />
        </div>
      </div>
      {duration && (
        <span className="absolute bottom-2 left-2 rounded-sm bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums">
          {duration}
        </span>
      )}
    </button>
  )
}

// ─────────────────────────────────────────────────────────────────────────────

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const URL_REGEX = /(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+|[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.(com|org|net|io|co|app|dev|xyz|info|me|tv|ai)(?:\/[^\s<>"]*)?)/g

function linkifyContent(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  URL_REGEX.lastIndex = 0

  while ((match = URL_REGEX.exec(text)) !== null) {
    const raw = match[0].replace(/[.,;:!?)]+$/, '')
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index))
    const href = raw.startsWith('http') ? raw : `https://${raw}`
    parts.push(
      <a
        key={match.index}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-rw-accent underline underline-offset-2 break-all hover:opacity-80"
        onClick={(e) => e.stopPropagation()}
      >
        {raw}
      </a>
    )
    lastIndex = match.index + raw.length
  }

  if (lastIndex < text.length) parts.push(text.slice(lastIndex))
  return parts
}

export const PostCard = memo(function PostCard({ post, canDelete, canEdit }: Props) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [deleted, setDeleted] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editEverOpened, setEditEverOpened] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [viewerOpen, setViewerOpen] = useState(false)
  const [viewerIndex, setViewerIndex] = useState(0)
  // Track the post's own mutable state so edits reflect immediately
  const [currentPost, setCurrentPost] = useState(post)

  // Must be called before any early return — React's rules of hooks require
  // every hook to be called unconditionally on every render.
  const { photos, videos, audios } = useMemo(() => ({
    photos: currentPost.media.filter((m) => m.mediaType === 'photo'),
    videos: currentPost.media.filter((m) => m.mediaType === 'video'),
    audios: currentPost.media.filter((m) => m.mediaType === 'audio'),
  }), [currentPost.media])

  const mediaWithAttribution = useMemo(() =>
    currentPost.media.map((m) => ({
      ...m,
      authorFirstName: currentPost.authorFirstName,
      authorLastName: currentPost.authorLastName,
      postCreatedAt: currentPost.createdAt,
    })),
    [currentPost]
  )

  if (deleted) return null

  function openViewer(mediaId: string) {
    const idx = currentPost.media.findIndex((m) => m.id === mediaId)
    if (idx >= 0) {
      setViewerIndex(idx)
      setViewerOpen(true)
    }
  }

  function handleDelete() {
    // Close the dialog before the async op so Base UI has already torn down
    // its portal by the time setDeleted(true) unmounts this component.
    // Leaving it open causes Base UI to attempt focus-restoration into an
    // unmounted tree, which crashes the page.
    setConfirmOpen(false)
    setError(null)
    startTransition(async () => {
      const res = await deletePost(currentPost.id, currentPost.momentId)
      if (res.error) setError(res.error)
      else setDeleted(true)
    })
  }

  return (
    <article className="space-y-3 rounded-rw-card border border-rw-border-subtle bg-rw-surface shadow-rw-card p-5">
      {/* Author row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar className="size-8 shrink-0">
            <AvatarImage src={currentPost.authorPhotoUrl ?? undefined} />
            <AvatarFallback className="text-xs">
              {currentPost.authorId === null
                ? <UserRound className="size-4" aria-hidden />
                : <>{currentPost.authorFirstName[0]}{currentPost.authorLastName[0]}</>}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">
              {currentPost.authorFirstName} {currentPost.authorLastName}
            </p>
            <p className="text-xs text-rw-text-muted">
              {formatTimestamp(currentPost.createdAt)}
              {currentPost.editedAt && (
                <span className="ml-1.5">
                  · Edited {formatTimestamp(currentPost.editedAt)}
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Action buttons — only rendered if the user has at least one permission */}
        {(canEdit || canDelete) && (
          <div className="flex items-center gap-0.5 shrink-0">
            {canEdit && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-rw-text-muted hover:text-rw-text-primary"
                onClick={() => { setEditEverOpened(true); setEditOpen(true) }}
              >
                <Pencil className="size-3.5" />
                <span className="sr-only">Edit post</span>
              </Button>
            )}
            {canDelete && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-rw-text-muted hover:text-rw-danger"
                disabled={isPending}
                onClick={() => setConfirmOpen(true)}
              >
                <Trash2 className="size-3.5" />
                <span className="sr-only">Delete post</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Text content */}
      {currentPost.content && (
        <p className="text-sm whitespace-pre-wrap leading-relaxed">{linkifyContent(currentPost.content)}</p>
      )}

      {/* Photos */}
      {photos.length > 0 && (
        <PhotoGrid photos={photos} onOpen={openViewer} />
      )}

      {/* Videos */}
      {videos.map((m, idx) => (
        <VideoThumbnail
          key={m.id}
          m={m}
          label={videos.length === 1 ? 'Play video' : `Play video ${idx + 1} of ${videos.length}`}
          onClick={() => openViewer(m.id)}
        />
      ))}

      {/* Audio */}
      {audios.map((m, idx) => (
        <AudioRow
          key={m.id}
          m={m}
          label={audios.length === 1 ? 'Audio recording' : `Recording ${idx + 1}`}
          onClick={() => openViewer(m.id)}
        />
      ))}

      {error && <p className="text-xs text-rw-danger">{error}</p>}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete this entry?</DialogTitle>
            <DialogDescription>This cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              disabled={isPending}
              onClick={handleDelete}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canEdit && editEverOpened && (
        <EditPostDialog
          post={currentPost}
          open={editOpen}
          onOpenChange={setEditOpen}
          onSaved={(updated) => setCurrentPost(updated)}
        />
      )}

      {viewerOpen && currentPost.media.length > 0 && (
        <MediaViewer
          items={mediaWithAttribution}
          initialIndex={viewerIndex}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </article>
  )
})

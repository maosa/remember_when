'use client'

import { cn } from '@/lib/utils'

interface Option {
  label: string
  description: string
}

interface Props {
  /** true = the "delete" card is selected. */
  deleteSelected: boolean
  onChange: (deleteSelected: boolean) => void
  keep: Option
  remove: Option
}

/**
 * Two option cards asking what happens to a user's entries when they leave a
 * moment or delete their account: keep them for the group, or delete them.
 */
export function KeepOrDeleteChoice({ deleteSelected, onChange, keep, remove }: Props) {
  return (
    <div className="flex flex-col gap-2" role="radiogroup">
      <button
        type="button"
        role="radio"
        aria-checked={!deleteSelected}
        onClick={() => onChange(false)}
        className={cn(
          'flex items-start rounded-lg border p-3 text-left transition-colors',
          !deleteSelected
            ? 'border-rw-accent bg-rw-accent-subtle/30 text-rw-text-primary'
            : 'border-rw-border text-rw-text-muted hover:border-rw-accent hover:text-rw-text-primary'
        )}
      >
        <div>
          <p className="text-sm font-medium">{keep.label}</p>
          <p className="text-xs text-rw-text-muted mt-0.5">{keep.description}</p>
        </div>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={deleteSelected}
        onClick={() => onChange(true)}
        className={cn(
          'flex items-start rounded-lg border p-3 text-left transition-colors',
          deleteSelected
            ? 'border-rw-danger bg-rw-danger-subtle/30 text-rw-text-primary'
            : 'border-rw-border text-rw-text-muted hover:border-rw-danger hover:text-rw-text-primary'
        )}
      >
        <div>
          <p className="text-sm font-medium">{remove.label}</p>
          <p className="text-xs text-rw-text-muted mt-0.5">{remove.description}</p>
        </div>
      </button>
    </div>
  )
}

'use client'

import { useId } from 'react'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import { MONTHS, YEARS, daysInMonth, type DateMode } from '@/lib/date-helpers'

/**
 * Controlled date picker shared by the create- and edit-moment modals.
 *
 * A moment's date can be recorded at three precisions — year only, month+year,
 * or a full date — selected via the mode toggle. Day/month values are clamped
 * whenever the surrounding fields change so an impossible date (e.g. Feb 29 in a
 * non-leap year) can never be produced. State lives in the parent; this
 * component is purely presentational + clamp logic.
 *
 * Day/Month/Year use native <select>s rather than the Base UI Select: Base UI
 * maps options by position index, which drifted when the Day list changed
 * length and committed the wrong value via keyboard/accessibility selection.
 */
export interface MomentDatePickerProps {
  mode: DateMode
  year: string
  month: string
  day: string
  setMode: (mode: DateMode) => void
  setYear: (year: string) => void
  setMonth: (month: string) => void
  setDay: (day: string) => void
}

export function MomentDatePicker({
  mode,
  year,
  month,
  day,
  setMode,
  setYear,
  setMonth,
  setDay,
}: MomentDatePickerProps) {
  const labelId = useId()
  const dayCount = month
    ? daysInMonth(MONTHS.indexOf(month) + 1, year ? parseInt(year) : undefined)
    : 31

  return (
    <div className="space-y-1.5">
      <Label id={labelId}>
        Date <span className="text-rw-text-muted text-xs font-normal">(optional)</span>
      </Label>
      {/* Mode selector */}
      <div className="inline-flex rounded-lg border border-rw-border-subtle bg-rw-surface-raised p-0.5 gap-0.5 text-xs">
        {(['year', 'month-year', 'full'] as DateMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m)
              // Clamp stored day when switching into full mode
              if (m === 'full' && day && month) {
                const max = daysInMonth(MONTHS.indexOf(month) + 1, year ? parseInt(year) : undefined)
                if (parseInt(day) > max) setDay(String(max))
              }
            }}
            className={cn(
              'px-2.5 py-1 rounded-md font-medium transition-colors',
              mode === m
                ? 'bg-rw-bg text-rw-text-primary shadow-sm'
                : 'text-rw-text-muted hover:text-rw-text-primary'
            )}
          >
            {m === 'year' ? 'Year' : m === 'month-year' ? 'Month + Year' : 'Full date'}
          </button>
        ))}
      </div>

      <div role="group" aria-labelledby={labelId} className="flex gap-2">
        {/* Day — 1–N where N = days in selected month/year */}
        {mode === 'full' && (
          <NativeSelect
            aria-label="Day"
            placeholder="Day"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            wrapperClassName="w-20"
            className="h-10"
          >
            {Array.from({ length: dayCount }, (_, i) => i + 1).map((d) => (
              <option key={d} value={String(d)}>{d}</option>
            ))}
          </NativeSelect>
        )}
        {/* Month (month-year + full) */}
        {(mode === 'month-year' || mode === 'full') && (
          <NativeSelect
            aria-label="Month"
            placeholder="Month"
            value={month}
            onChange={(e) => {
              const actual = e.target.value
              setMonth(actual)
              // Clamp day if it's now beyond the new month's max
              if (mode === 'full' && day && actual) {
                const max = daysInMonth(MONTHS.indexOf(actual) + 1, year ? parseInt(year) : undefined)
                if (parseInt(day) > max) setDay(String(max))
              }
            }}
            wrapperClassName="flex-1"
            className="h-10"
          >
            {MONTHS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </NativeSelect>
        )}
        {/* Year */}
        <NativeSelect
          aria-label="Year"
          placeholder="—"
          value={year}
          onChange={(e) => {
            const actual = e.target.value
            setYear(actual)
            // Clamp day if Feb 29 becomes invalid (non-leap year)
            if (mode === 'full' && day && month && actual) {
              const max = daysInMonth(MONTHS.indexOf(month) + 1, parseInt(actual))
              if (parseInt(day) > max) setDay(String(max))
            }
          }}
          wrapperClassName={mode === 'year' ? 'w-28' : 'w-24'}
          className="h-10"
        >
          {YEARS.map((y) => (
            <option key={y} value={String(y)}>{y}</option>
          ))}
        </NativeSelect>
      </div>
    </div>
  )
}

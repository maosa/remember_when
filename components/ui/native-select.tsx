import * as React from "react"
import { ChevronDownIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Styled native `<select>` that matches `SelectTrigger`'s look.
 *
 * Use it where exact value mapping matters more than a custom popup (e.g. long
 * numeric lists like days/years): native selects commit the option's own value
 * for mouse, keyboard, typeahead, screen readers and automation alike, and give
 * touch devices the OS picker. Base UI's Select tracks options by position
 * index, which can drift when the option list changes length.
 */
export interface NativeSelectProps extends React.ComponentProps<"select"> {
  /** Shown (muted) while the value is empty; not selectable. */
  placeholder?: string
  /** Classes for the wrapper — put width/flex sizing here. */
  wrapperClassName?: string
}

function NativeSelect({
  className,
  wrapperClassName,
  placeholder,
  children,
  value,
  ...props
}: NativeSelectProps) {
  const isEmpty = value === "" || value === undefined
  return (
    <div className={cn("relative", wrapperClassName)}>
      <select
        data-slot="native-select"
        data-placeholder={isEmpty && placeholder ? "" : undefined}
        value={value}
        className={cn(
          "h-8 w-full cursor-pointer appearance-none rounded-rw-input border border-rw-border bg-rw-surface py-0 pr-8 pl-2.5 text-base text-rw-text-primary md:text-sm transition-colors outline-none focus-visible:border-rw-accent focus-visible:ring-3 focus-visible:ring-rw-accent/[0.12] disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-rw-danger aria-invalid:ring-3 aria-invalid:ring-rw-danger/10 data-placeholder:text-rw-text-placeholder [&_option]:bg-rw-bg [&_option]:text-rw-text-primary",
          className
        )}
        {...props}
      >
        {placeholder !== undefined && (
          <option value="" disabled hidden>
            {placeholder}
          </option>
        )}
        {children}
      </select>
      <ChevronDownIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-rw-text-muted"
      />
    </div>
  )
}

export { NativeSelect }

'use client'

/**
 * SelectorToggle — exclusive pill selector.
 *
 * Reference: openbot.run/pricing order-form-segment (Monthly/Yearly, EUR/USD/PLN/BRL).
 * Track is a glass capsule. A single pill slides with `--selector-index`
 * (same idea as their `--order-index`). Selected type sits on the pill;
 * the other labels sit on the glass.
 *
 * Use when the user must pick exactly one option from a short list:
 * two or three labels, or a fourth short token that still fits one capsule
 * (currency codes, visibility tiers). Searchable or long lists stay
 * DavinciDroplist (`components/ui/davinci-droplist.tsx`).
 *
 * Visual SSOT: `.selector-toggle*` in `styles/davinci.css`.
 * Each option may carry an optional Lucide icon.
 * DocsAudienceSelector and the feature-showcase audience tabs reuse this.
 */

import * as React from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type SelectorToggleOption<T extends string = string> = {
  value: T
  label: React.ReactNode
  /** Optional Lucide icon shown before the label. */
  icon?: LucideIcon
  disabled?: boolean
}

export type SelectorToggleProps<T extends string = string> = {
  value: T
  onValueChange: (value: T) => void
  options: readonly SelectorToggleOption<T>[]
  /** Accessible name for the radiogroup. */
  ariaLabel: string
  disabled?: boolean
  /** `sm` for dense form rows; `md` matches the openbot pricing size. */
  size?: 'sm' | 'md'
  /** Stretch the capsule to the container so columns share the width. */
  equalWidth?: boolean
  className?: string
}

export function SelectorToggle<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  disabled = false,
  size = 'md',
  equalWidth = false,
  className,
}: SelectorToggleProps<T>) {
  const index = options.findIndex((option) => option.value === value)

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    const enabled = options.filter((option) => !option.disabled)
    const current = enabled.findIndex((option) => option.value === value)
    if (current < 0 || enabled.length === 0) return

    let next = current
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = (current + 1) % enabled.length
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = (current - 1 + enabled.length) % enabled.length
    } else if (event.key === 'Home') {
      next = 0
    } else if (event.key === 'End') {
      next = enabled.length - 1
    } else {
      return
    }

    event.preventDefault()
    onValueChange(enabled[next].value)
  }

  if (options.length === 0) return null

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      data-disabled={disabled ? '' : undefined}
      data-unselected={index < 0 ? '' : undefined}
      onKeyDown={onKeyDown}
      className={cn(
        'selector-toggle',
        size === 'sm' && 'selector-toggle-sm',
        equalWidth && 'selector-toggle-equal',
        className,
      )}
      style={
        {
          '--selector-count': options.length,
          '--selector-index': Math.max(0, index),
        } as React.CSSProperties
      }
    >
      {options.map((option) => {
        const selected = option.value === value
        const Icon = option.icon
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled || option.disabled}
            onClick={() => {
              if (disabled || option.disabled || selected) return
              onValueChange(option.value)
            }}
            className={cn('selector-toggle-option', selected && 'is-selected')}
          >
            <span className="selector-toggle-label">
              {Icon ? <Icon className="selector-toggle-icon" aria-hidden /> : null}
              {option.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export type SelectorChipProps = {
  label: React.ReactNode
  selected?: boolean
  onClick: () => void
  icon?: LucideIcon
  ariaLabel?: string
  disabled?: boolean
}

/** One outlined capsule. Several of these form a multi-select row. */
export function SelectorChip({
  label,
  selected = false,
  onClick,
  icon: Icon,
  ariaLabel,
  disabled = false,
}: SelectorChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={cn('selector-toggle-chip', selected && 'is-selected')}
    >
      {Icon ? <Icon className="selector-toggle-icon" aria-hidden /> : null}
      {label}
    </button>
  )
}

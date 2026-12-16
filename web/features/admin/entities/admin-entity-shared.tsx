'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

/** Copy for the Entities admin lives at `modules.admin.entitiesAdmin.*`. */
export function useEntitiesAdminT() {
  return useTranslations('modules.admin.entitiesAdmin')
}

/** Minimal user shape shared by the owner picker and the representatives editor. */
export interface AdminUserLite {
  id: string
  name: string | null
  email: string | null
  photoURL: string | null
}

export function userDisplayName(user: AdminUserLite, fallback: string): string {
  return user.name?.trim() || user.email?.trim() || user.id || fallback
}

export function UserAvatar({ user, className = 'size-8' }: { user: AdminUserLite; className?: string }) {
  const t = useEntitiesAdminT()
  if (user.photoURL) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={user.photoURL} alt={user.name ?? ''} className={`${className} rounded-full object-cover`} />
  }
  return (
    <span
      className={`${className} inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold`}
    >
      {(userDisplayName(user, t('userUnknown')).charAt(0) || '?').toUpperCase()}
    </span>
  )
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
  busy,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => void | Promise<void>
  busy?: boolean
}) {
  const t = useEntitiesAdminT()
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(event) => {
              event.preventDefault()
              void onConfirm()
            }}
            className={destructive ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : undefined}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Debounced value — used for server-side quick search. */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs)
    return () => window.clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}

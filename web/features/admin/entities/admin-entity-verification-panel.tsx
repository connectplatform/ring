'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { QuickSearchFilter } from '@/components/common/quick-search-filter'
import { ROUTES } from '@/constants/routes'
import { cn } from '@/lib/utils'
import { davinciPanelSurface } from '@/lib/ui/davinci'
import { useEntityTypeLabel } from '@/components/entities/entity-type-icons'
import type { Locale } from '@/i18n/shared'
import { loadMoreAdminEntities } from '@/app/_actions/admin-entities'
import type { AdminEntityListItem } from '@/features/admin/entities/services/admin-list-entities'
import VerificationQueuePanel from '@/features/admin/verification/verification-queue-panel'
import { useDebouncedValue, useEntitiesAdminT } from '@/features/admin/entities/admin-entity-shared'

type StatusChip = 'all' | AdminEntityListItem['verificationStatus']

/**
 * Verification tab — entity identity verification requests plus a status list with a
 * quick-find filter so an admin can jump straight to an entity.
 */
export function AdminEntityVerificationPanel({ locale }: { locale: Locale }) {
  const t = useEntitiesAdminT()
  const typeLabel = useEntityTypeLabel()

  const [status, setStatus] = useState<StatusChip>('all')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 300)
  const [items, setItems] = useState<AdminEntityListItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    loadMoreAdminEntities({
      offset: 0,
      limit: 50,
      filters: {
        lifecycle: 'active',
        verificationStatus: status === 'all' ? undefined : status,
        q: debouncedSearch.trim() || undefined,
      },
    }).then((result) => {
      if (cancelled) return
      setLoading(false)
      if (result.success) {
        setItems(result.items)
        setTotal(result.totalCount)
        setError(null)
      } else {
        setError((result as { error?: string }).error)
      }
    })
    return () => {
      cancelled = true
    }
  }, [status, debouncedSearch])

  const chips: Array<{ value: StatusChip; label: string }> = [
    { value: 'all', label: t('filterAllVerification') },
    { value: 'pending', label: t('verificationPending') },
    { value: 'under_review', label: t('verificationUnderReview') },
    { value: 'verified', label: t('verificationVerified') },
    { value: 'rejected', label: t('verificationRejected') },
    { value: 'none', label: t('verificationNone') },
  ]

  const statusLabel = (value: AdminEntityListItem['verificationStatus']) =>
    chips.find((chip) => chip.value === value)?.label ?? value

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">{t('tabVerification')}</h2>
        <p className="text-sm text-muted-foreground">{t('verificationSubtitle')}</p>
      </div>

      <section className={cn(davinciPanelSurface, 'border-0')}>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--davinci-beam)]" />
            <h3 className="text-base font-semibold">{t('verificationRequests')}</h3>
          </div>
        </div>
        <div className="px-4 pb-4 sm:px-5">
          <VerificationQueuePanel
            locale={locale}
            subjectType="entity_identity"
            entityHref={(entityId) => ROUTES.ADMIN_ENTITY(entityId, locale)}
          />
        </div>
      </section>

      <section className={cn(davinciPanelSurface, 'border-0')}>
        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold">{t('verificationDirectory')}</h3>
            <span className="text-sm text-muted-foreground tabular-nums">{total}</span>
          </div>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label={t('verificationDirectory')}>
            {chips.map((chip) => (
              <button
                key={chip.value}
                type="button"
                role="tab"
                aria-selected={status === chip.value}
                onClick={() => setStatus(chip.value)}
                className={cn(
                  'rounded-full border px-3 py-1 text-sm transition-colors',
                  status === chip.value
                    ? 'border-[var(--davinci-beam)] bg-[color-mix(in_oklch,var(--davinci-beam)_14%,transparent)] text-foreground'
                    : 'border-border text-muted-foreground hover:bg-foreground/5',
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
          <div className="max-w-md">
            <span className="mb-1 block text-xs text-muted-foreground">{t('verificationQuickFind')}</span>
            <QuickSearchFilter
              value={search}
              onChange={setSearch}
              placeholder={t('verificationQuickFindPlaceholder')}
              aria-label={t('verificationQuickFind')}
            />
          </div>
        </div>

        {error ? <p className="px-5 pb-4 text-sm text-destructive">{error}</p> : null}

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('colEntity')}</TableHead>
              <TableHead>{t('colType')}</TableHead>
              <TableHead>{t('colOwner')}</TableHead>
              <TableHead>{t('colVerification')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className={cn(loading && 'opacity-70')}>
            {items.length === 0 && !loading ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  {t('noResults')}
                </TableCell>
              </TableRow>
            ) : null}
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <Link href={ROUTES.ADMIN_ENTITY(item.id, locale)} className="font-medium hover:text-primary">
                    {item.name || item.id}
                  </Link>
                </TableCell>
                <TableCell className="text-sm">{typeLabel(item.type)}</TableCell>
                <TableCell className="text-sm">
                  {item.owner ? item.owner.name || item.owner.email || item.owner.id : t('noOwner')}
                </TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    className={cn(
                      item.verificationStatus === 'verified' && 'border-green-600 text-green-600',
                      item.verificationStatus === 'rejected' && 'border-red-600 text-red-600',
                    )}
                  >
                    {statusLabel(item.verificationStatus)}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  )
}

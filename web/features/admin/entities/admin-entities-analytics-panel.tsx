'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { BarChart3 } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ROUTES } from '@/constants/routes'
import { cn } from '@/lib/utils'
import { davinciGlassSurface, davinciPanelSurface } from '@/lib/ui/davinci'
import type { Locale } from '@/i18n/shared'
import { useEntityTypeLabel } from '@/components/entities/entity-type-icons'
import type { AdminEntityAnalytics } from '@/features/admin/entities/services/admin-entity-analytics'
import { useEntitiesAdminT } from '@/features/admin/entities/admin-entity-shared'

function Breakdown({
  title,
  rows,
  labelFor,
}: {
  title: string
  rows: Array<{ count: number }>
  labelFor: (row: { count: number }, index: number) => string
}) {
  const t = useEntitiesAdminT()
  const max = Math.max(1, ...rows.map((row) => row.count))
  return (
    <div className={cn(davinciGlassSurface, 'p-4')}>
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t('analyticsNoData')}</p>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((row, index) => (
            <li key={`${labelFor(row, index)}-${index}`} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">{labelFor(row, index)}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{row.count}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-foreground/8">
                <div
                  className="h-full rounded-full bg-[var(--davinci-beam)]"
                  style={{ width: `${Math.round((row.count / max) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function CreatedPerDay({ rows }: { rows: AdminEntityAnalytics['createdPerDay'] }) {
  const t = useEntitiesAdminT()
  const max = Math.max(1, ...rows.map((row) => row.count))
  return (
    <div className={cn(davinciGlassSurface, 'p-4')}>
      <h3 className="mb-3 text-sm font-semibold">{t('analyticsCreatedPerDay')}</h3>
      <div className="flex h-32 items-end gap-1" role="img" aria-label={t('analyticsCreatedPerDay')}>
        {rows.map((row) => (
          <div
            key={row.date}
            title={`${row.date}: ${row.count}`}
            className="min-w-0 flex-1 rounded-t-sm bg-[color-mix(in_oklch,var(--davinci-beam)_55%,transparent)]"
            style={{ height: `${Math.max(3, (row.count / max) * 100)}%` }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>{rows[0]?.date}</span>
        <span>{rows[rows.length - 1]?.date}</span>
      </div>
    </div>
  )
}

/** Analytics tab — directory-wide entity analytics with a 7d / 30d range switch. */
export function AdminEntitiesAnalyticsPanel({
  initial,
  locale,
}: {
  initial?: AdminEntityAnalytics
  locale: Locale
}) {
  const t = useEntitiesAdminT()
  const typeLabel = useEntityTypeLabel()
  const [range, setRange] = useState<AdminEntityAnalytics['range']>(initial?.range ?? '30d')
  const [analytics, setAnalytics] = useState<AdminEntityAnalytics>(initial ?? {
    range: '30d',
    totalActive: 0,
    createdInRange: 0,
    byType: [],
    byVerificationStatus: [],
    byModerationStatus: [],
    createdPerDay: [],
    topByMembers: [],
    topByVisits: [],
    scanCap: 5000,
  })
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!initial || range === initial.range) return
    let cancelled = false
    setLoading(true)
    fetch(`/api/admin/entities/analytics?range=${range}`)
      .then(async (res) => (res.ok ? res.json() : { analytics: initial }))
      .then((data) => {
        if (!cancelled) setAnalytics(data.analytics ?? initial)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [range, initial])

  const verificationLabel = (status: string) => {
    const keys: Record<string, 'verificationNone' | 'verificationPending' | 'verificationUnderReview' | 'verificationVerified' | 'verificationRejected'> = {
      none: 'verificationNone',
      pending: 'verificationPending',
      under_review: 'verificationUnderReview',
      verified: 'verificationVerified',
      rejected: 'verificationRejected',
    }
    return keys[status] ? t(keys[status]) : status
  }
  const moderationLabel = (status: string) => {
    const keys: Record<string, 'moderationActive' | 'moderationReported' | 'moderationUnderReview' | 'moderationBlocked'> = {
      active: 'moderationActive',
      reported: 'moderationReported',
      under_review: 'moderationUnderReview',
      blocked: 'moderationBlocked',
    }
    return keys[status] ? t(keys[status]) : status
  }

  return (
    <div className={cn('space-y-4', loading && 'opacity-70')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-[var(--davinci-beam)]" />
          <h2 className="text-lg font-semibold">{t('tabAnalytics')}</h2>
        </div>
        <div className="w-40">
          <Label className="text-xs text-muted-foreground">{t('range')}</Label>
          <Select value={range} onValueChange={(value) => setRange(value as AdminEntityAnalytics['range'])}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="7d">{t('range7d')}</SelectItem>
              <SelectItem value="30d">{t('range30d')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <section className={cn(davinciPanelSurface, 'grid grid-cols-2 gap-3 p-5 sm:p-6 lg:grid-cols-4')}>
        <div className={cn(davinciGlassSurface, 'p-4')}>
          <div className="text-2xl font-bold tabular-nums text-[var(--davinci-beam)]">{analytics.totalActive.toLocaleString()}</div>
          <div className="mt-1 text-sm font-semibold">{t('statsActive')}</div>
        </div>
        <div className={cn(davinciGlassSurface, 'p-4')}>
          <div className="text-2xl font-bold tabular-nums text-[var(--davinci-beam)]">{analytics.createdInRange.toLocaleString()}</div>
          <div className="mt-1 text-sm font-semibold">
            {t('analyticsCreated')} · {range === '7d' ? t('range7d') : t('range30d')}
          </div>
        </div>
        <div className="col-span-2">
          <CreatedPerDay rows={analytics.createdPerDay} />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Breakdown
          title={t('analyticsByType')}
          rows={analytics.byType}
          labelFor={(_row, index) => typeLabel(analytics.byType[index]?.type ?? 'other')}
        />
        <Breakdown
          title={t('analyticsByVerification')}
          rows={analytics.byVerificationStatus}
          labelFor={(_row, index) => verificationLabel(analytics.byVerificationStatus[index]?.status ?? 'none')}
        />
        <Breakdown
          title={t('analyticsByModeration')}
          rows={analytics.byModerationStatus}
          labelFor={(_row, index) => moderationLabel(analytics.byModerationStatus[index]?.status ?? 'active')}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={cn(davinciGlassSurface, 'p-4')}>
          <h3 className="mb-3 text-sm font-semibold">{t('analyticsTopMembers')}</h3>
          <ul className="divide-y divide-border/60">
            {analytics.topByMembers.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <Link href={ROUTES.ADMIN_ENTITY(row.id, locale)} className="min-w-0 truncate hover:text-primary">
                  {row.name || row.id}
                </Link>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t('membersCount', { count: row.memberCount })} · {t('linkedOpportunities', { count: row.opportunityCount })}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className={cn(davinciGlassSurface, 'p-4')}>
          <h3 className="mb-3 text-sm font-semibold">{t('analyticsTopVisits')}</h3>
          <ul className="divide-y divide-border/60">
            {analytics.topByVisits.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <Link href={ROUTES.ADMIN_ENTITY(row.id, locale)} className="min-w-0 truncate hover:text-primary">
                  {row.name || row.id}
                </Link>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {t('visits30d')}: {row.visits30d} · {t('visits7d')}: {row.visits7d}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {analytics.totalActive > analytics.scanCap ? (
        <p className="text-xs text-muted-foreground">{t('analyticsScanCap', { count: analytics.scanCap })}</p>
      ) : null}
    </div>
  )
}

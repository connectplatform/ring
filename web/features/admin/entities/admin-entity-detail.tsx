'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Building2,
  Eye,
  Pause,
  PauseCircle,
  Pencil,
  RotateCcw,
  Shield,
  ShieldAlert,
  Trash2,
  User,
  UserCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ROUTES } from '@/constants/routes'
import { cn } from '@/lib/utils'
import { davinciGlassSurface, davinciPanelSurface } from '@/lib/ui/davinci'
import type { Locale } from '@/i18n/shared'
import { useEntityTypeLabel } from '@/components/entities/entity-type-icons'
import { getAdminEntityForPage } from '@/app/_actions/admin-entities'
import {
  ConfirmDialog,
  UserAvatar,
  useEntitiesAdminT,
  type AdminUserLite,
} from '@/features/admin/entities/admin-entity-shared'

type Detail = Awaited<ReturnType<typeof getAdminEntityForPage>>

function StatusChip({ label, tone }: { label: string; tone?: 'danger' | 'warning' | 'neutral' }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        'text-xs',
        tone === 'danger' ? 'border-red-600 text-red-600' : '',
        tone === 'warning' ? 'border-amber-600 text-amber-600' : '',
        tone === 'neutral' ? 'border-border text-muted-foreground' : '',
      )}
    >
      {label}
    </Badge>
  )
}

function Field({
  label,
  value,
  asLink,
  href,
}: {
  label: string
  value: React.ReactNode
  asLink?: boolean
  href?: string
}) {
  return (
    <div className="flex items-start gap-4">
      <span className="shrink-0 text-xs font-medium text-muted-foreground">{label}</span>
      <div className="min-w-0">
        {asLink && href ? (
          <Link href={href} className="text-sm text-primary hover:underline">
            {value}
          </Link>
        ) : (
          <span className="text-sm truncate block">{value}</span>
        )}
      </div>
    </div>
  )
}

/** Admin entity detail — profile, structure, people, moderation, activity. */
export function AdminEntityDetail({ entityId, locale }: { entityId: string; locale: Locale }) {
  const t = useEntitiesAdminT()
  const router = useRouter()
  const typeLabel = useEntityTypeLabel()
  const [data, setData] = useState<Detail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ action: 'delete' | 'restore' } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getAdminEntityForPage(entityId)
      .then((result) => {
        if (cancelled) return
        setLoading(false)
        if (result.entity) {
          setData(result)
        } else {
          setError('Entity not found')
        }
      })
      .catch(() => {
        if (cancelled) return
        setLoading(false)
        setError('Failed to load entity')
      })
    return () => {
      cancelled = true
    }
  }, [entityId])

  const entity = data?.entity
  if (loading || !entity) {
    return (
      <div className={cn(davinciGlassSurface, 'p-5 sm:p-6')}>
        {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
        {!error && <div className="h-32 flex items-center justify-center text-muted-foreground">Loading…</div>}
      </div>
    )
  }

  const deleted = entity.status === 'deleted'
  const owner: AdminUserLite | null = data.owner ?? null
  const representatives = data.representatives ?? []

  return (
    <div className="space-y-6">
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {notice && <Alert><AlertDescription>{notice}</AlertDescription></Alert>}

      {/* Header */}
      <section className={cn(davinciGlassSurface, 'p-5 sm:p-6')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {entity.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={entity.logo} alt="" className="size-16 shrink-0 rounded-lg object-cover border border-border" />
            ) : (
              <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-muted">
                <Building2 className="size-8 text-muted-foreground" />
              </span>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight truncate">{entity.name}</h1>
                {deleted && <StatusChip label={t('lifecycleDeleted')} tone="danger" />}
              </div>
              <p className="text-sm text-muted-foreground truncate">{typeLabel(entity.type)}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusChip
              label={
                entity.verificationStatus === 'verified'
                  ? t('verificationVerified')
                  : entity.verificationStatus === 'pending'
                    ? t('verificationPending')
                    : entity.verificationStatus === 'under_review'
                      ? t('verificationUnderReview')
                      : entity.verificationStatus === 'rejected'
                        ? t('verificationRejected')
                        : t('verificationNone')
              }
              tone={entity.moderationStatus === 'blocked' ? 'danger' : 'neutral'}
            />
            <Button asChild variant="outline" size="sm" disabled={deleted}>
              <Link href={ROUTES.ENTITY(entityId, locale)}><Eye className="size-4" /> {t('viewPublic')}</Link>
            </Button>
            <Button
              asChild
              variant="default"
              size="sm"
              disabled={deleted || Boolean(confirm)}
              onClick={() => router.push(ROUTES.ADMIN_ENTITY_EDIT(entityId, locale))}
            >
              <Pencil className="mr-1 size-4" /> {t('edit')}
            </Button>
            {deleted ? (
              <Button
                variant="outline"
                size="sm"
                disabled={Boolean(confirm)}
                onClick={() => setConfirm({ action: 'restore' })}
              >
                <RotateCcw className="mr-1 size-4" /> {t('restore')}
              </Button>
            ) : data.hasDependencies ? (
              <Button variant="outline" size="sm" disabled={Boolean(confirm)} onClick={() => {}}>
                <Pause className="mr-1 size-4" /> {t('suspend')}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={Boolean(confirm)}
                className="text-red-600 hover:text-red-700"
                onClick={() => setConfirm({ action: 'delete' })}
              >
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        </div>

        {deleted && (
          <div className="mt-4 flex items-center gap-2 p-3 rounded-lg border border-red-600/20 bg-red-600/5">
            <ShieldAlert className="size-4 text-red-600" />
            <p className="text-sm text-red-700">
              {t('deletedBanner', { date: entity.deletedAt ?? '' })}
            </p>
          </div>
        )}
      </section>

      {/* Profile */}
      <section className={cn(davinciGlassSurface, 'p-5 sm:p-6')}>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {t('detailProfile')}
        </h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label={t('name')} value={entity.name} />
          <Field label={t('type')} value={typeLabel(entity.type)} />
          <Field label={t('shortDescription')} value={entity.shortDescription || '—'} />
          <Field label={t('fullDescription')} value={entity.fullDescription || '—'} />
          <Field label={t('location')} value={entity.location || '—'} />
          <Field label={t('website')} value={entity.website || '—'} asLink href={entity.website || undefined} />
          <Field label={t('contactEmail')} value={entity.contactEmail || '—'} />
          <Field label={t('visibility')} value={t(`visibility${entity.visibility.charAt(0).toUpperCase()}${entity.visibility.slice(1)}` as 'visibilityPublic')} />
          <Field label={t('storeActive')} value={Boolean(entity.storeActivated) ? t('yes') : t('no')} />
          <Field label={t('parentEntity')} value={data.parent ? data.parent.name : t('noParent')} asLink href={data.parent ? ROUTES.ADMIN_ENTITY(data.parent.id, locale) : undefined} />
        </dl>
        <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <span>{t('created')}: {entity.dateAdded}</span>
          <span>{t('updated')}: {entity.lastUpdated}</span>
          {entity.lastUpdatedBy && <span>by {entity.lastUpdatedBy}</span>}
        </div>
      </section>

      {/* People */}
      <section className={cn(davinciGlassSurface, 'p-5 sm:p-6')}>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {t('detailPeople')}
        </h2>
        <div className="mt-4 space-y-4">
          <div className={cn(davinciPanelSurface, 'p-4')}>
            <div className="flex items-center gap-3">
              <UserAvatar user={owner ?? { id: entity.addedBy, name: null, email: null, photoURL: null }} className="size-10" />
              <div className="min-w-0">
                <div className="text-sm font-medium">{owner?.name || owner?.email || entity.addedBy}</div>
                <div className="text-xs text-muted-foreground">{t('owner')}</div>
              </div>
              {owner && owner.id !== entity.addedBy && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={Boolean(confirm)}
                  onClick={() => setConfirm({ action: 'delete' })}
                >
                  Transfer
                </Button>
              )}
            </div>
          </div>

          <div className="border-t border-border/60 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
              {t('reps')}
            </h3>
            {representatives.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('addRepresentative')}</p>
            ) : (
              <ul className="divide-y divide-border/60">
                {representatives.map((entry) => (
                  <li key={entry.user.id} className="flex items-center gap-3 py-3">
                    <UserAvatar user={entry.user} className="size-9" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{entry.user.name || entry.user.email || entry.user.id}</div>
                      <div className="text-xs text-muted-foreground">
                        {entry.role === 'ADMIN'
                          ? t('roleAdmin')
                          : entry.role === 'warehouse-manager'
                            ? t('roleWarehouseManager')
                            : t('roleMember')}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground mt-2">
              Edit representatives and transfer ownership on the edit page.
            </p>
          </div>
        </div>
      </section>

      {/* Moderation */}
      <section className={cn(davinciGlassSurface, 'p-5 sm:p-6')}>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {t('detailModeration')}
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className={cn(davinciPanelSurface, 'p-4')}>
            <span className="text-xs text-muted-foreground">{t('moderationStatus')}</span>
            <div className="mt-1 flex items-center gap-2">
              <Shield className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">{entity.moderationStatus === 'blocked' ? t('moderationBlocked') : t('moderationActive')}</span>
            </div>
          </div>
          <div className={cn(davinciPanelSurface, 'p-4')}>
            <span className="text-xs text-muted-foreground">{t('reports')}</span>
            <div className="mt-1 text-2xl font-bold tabular-nums">{entity.reportCount ?? 0}</div>
          </div>
          <div className={cn(davinciPanelSurface, 'p-4')}>
            <span className="text-xs text-muted-foreground">{t('lastReported')}</span>
            <div className="mt-1 text-sm">{entity.lastReportedAt ? new Date(entity.lastReportedAt).toLocaleDateString(locale) : '—'}</div>
          </div>
        </div>
      </section>

      {/* Activity / mini-analytics */}
      <section className={cn(davinciGlassSurface, 'p-5 sm:p-6')}>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {t('detailAnalytics')}
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className={cn(davinciPanelSurface, 'p-4')}>
            <span className="text-xs text-muted-foreground">{t('membersCount', { count: entity.members?.length ?? 0 })}</span>
          </div>
          <div className={cn(davinciPanelSurface, 'p-4')}>
            <span className="text-xs text-muted-foreground">{t('linkedOpportunities', { count: entity.opportunities?.length ?? 0 })}</span>
          </div>
          <div className={cn(davinciPanelSurface, 'p-4')}>
            <span className="text-xs text-muted-foreground">{t('visits30d')}</span>
            <div className="mt-1 text-2xl font-bold tabular-nums">—</div>
          </div>
          <div className={cn(davinciPanelSurface, 'p-4')}>
            <span className="text-xs text-muted-foreground">{t('visits7d')}</span>
            <div className="mt-1 text-2xl font-bold tabular-nums">—</div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null)
        }}
        title={confirm?.action === 'restore' ? t('restore') : t('delete')}
        description={
          confirm?.action === 'restore' ? t('actionRestoreConfirm') : t('actionDeleteConfirm')
        }
        confirmLabel={confirm?.action === 'restore' ? t('restore') : t('delete')}
        destructive={confirm?.action === 'delete'}
        onConfirm={async () => {
          if (confirm?.action === 'delete') {
            const res = await fetch(`/api/admin/entities/${entityId}`, { method: 'DELETE' })
            if (!res.ok) {
              const data = await res.json().catch(() => ({}))
              setError(data.error || t('actionDeleteFailed'))
            } else {
              setNotice(t('actionDeleteSuccess'))
              router.push(ROUTES.ADMIN_ENTITIES(locale))
            }
          } else {
            const res = await fetch(`/api/admin/entities/${entityId}/restore`, { method: 'POST' })
            if (!res.ok) {
              const data = await res.json().catch(() => ({}))
              setError(data.error || t('actionRestoreFailed'))
            } else {
              setNotice(t('actionRestoreSuccess'))
              router.push(ROUTES.ADMIN_ENTITY(entityId, locale))
            }
          }
          setConfirm(null)
        }}
      />
    </div>
  )
}

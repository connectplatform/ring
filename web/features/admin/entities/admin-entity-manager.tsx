'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Building2, Eye, Pause, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { QuickSearchFilter } from '@/components/common/quick-search-filter'
import { ROUTES } from '@/constants/routes'
import { cn } from '@/lib/utils'
import { davinciPanelSurface } from '@/lib/ui/davinci'
import { useEntityTypeLabel } from '@/components/entities/entity-type-icons'
import type { Locale } from '@/i18n/shared'
import { loadMoreAdminEntities, type AdminEntitiesPage } from '@/app/_actions/admin-entities'
import type { AdminEntityListFilters, AdminEntityListItem } from '@/features/admin/entities/services/admin-list-entities'
import {
  ConfirmDialog,
  UserAvatar,
  useDebouncedValue,
  useEntitiesAdminT,
} from '@/features/admin/entities/admin-entity-shared'

type VerificationFilter = NonNullable<AdminEntityListFilters['verificationStatus']> | 'all'
type ModerationFilter = NonNullable<AdminEntityListFilters['moderationStatus']> | 'all'

const EMPTY_PAGE: AdminEntitiesPage = {
  items: [],
  hasMore: false,
  nextOffset: 0,
  totalCount: 0,
  counts: { active: 0, deleted: 0, blocked: 0, pendingVerification: 0, withStore: 0 },
}

function VerificationBadge({ status }: { status: AdminEntityListItem['verificationStatus'] }) {
  const t = useEntitiesAdminT()
  const labels: Record<AdminEntityListItem['verificationStatus'], string> = {
    none: t('verificationNone'),
    pending: t('verificationPending'),
    under_review: t('verificationUnderReview'),
    verified: t('verificationVerified'),
    rejected: t('verificationRejected'),
  }
  const tone =
    status === 'verified'
      ? 'border-green-600 text-green-600'
      : status === 'rejected'
        ? 'border-red-600 text-red-600'
        : status === 'none'
          ? ''
          : 'border-yellow-600 text-yellow-600'
  return <Badge variant="outline" className={tone}>{labels[status]}</Badge>
}

function ModerationBadge({ status }: { status: AdminEntityListItem['moderationStatus'] }) {
  const t = useEntitiesAdminT()
  const labels: Record<AdminEntityListItem['moderationStatus'], string> = {
    active: t('moderationActive'),
    reported: t('moderationReported'),
    under_review: t('moderationUnderReview'),
    blocked: t('moderationBlocked'),
  }
  return (
    <Badge variant="outline" className={status === 'blocked' ? 'border-red-600 text-red-600' : undefined}>
      {labels[status]}
    </Badge>
  )
}

/** "Entities" tab — filterable directory table with inline delete / restore / suspend. */
export function AdminEntityManager({
  initial,
  locale,
  typeOptions,
}: {
  initial: AdminEntitiesPage
  locale: Locale
  /** Full type catalog for the filter (list pages only carry the types they show). */
  typeOptions: Array<{ id: string; label: string }>
}) {
  const t = useEntitiesAdminT()
  const router = useRouter()
  const typeLabel = useEntityTypeLabel()

  const [page, setPage] = useState<AdminEntitiesPage>(initial)
  const [search, setSearch] = useState('')
  const [type, setType] = useState('all')
  const [verification, setVerification] = useState<VerificationFilter>('all')
  const [moderation, setModeration] = useState<ModerationFilter>('all')
  const [lifecycle, setLifecycle] = useState<'active' | 'deleted'>('active')
  const [isPending, startTransition] = useTransition()

  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [rowBusy, setRowBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ action: 'delete' | 'restore'; item: AdminEntityListItem } | null>(null)

  const debouncedSearch = useDebouncedValue(search, 300)

  const filters: AdminEntityListFilters = {
    q: debouncedSearch || undefined,
    type: type === 'all' ? undefined : type,
    verificationStatus: verification === 'all' ? undefined : verification,
    moderationStatus: moderation === 'all' ? undefined : moderation,
    lifecycle,
  }

  // Reload the first page whenever a filter changes.
  useEffect(() => {
    let cancelled = false
    startTransition(async () => {
      const result = await loadMoreAdminEntities({ offset: 0, limit: 50, filters })
      if (cancelled) return
      if (result.success) {
        setPage(result)
        setError(null)
      } else {
        setError((result as { error?: string }).error ?? 'Failed to load entities')
      }
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, type, verification, moderation, lifecycle])

  const loadMore = () => {
    startTransition(async () => {
      const result = await loadMoreAdminEntities({ offset: page.nextOffset, limit: 50, filters })
      if (!result.success) {
        setError((result as { error?: string }).error ?? 'Failed to load entities')
        return
      }
      setPage({
        ...result,
        items: [...page.items, ...result.items.filter((item) => !page.items.some((existing) => existing.id === item.id))],
      })
    })
  }

  const actOnRow = async (item: AdminEntityListItem, action: 'delete' | 'restore') => {
    setRowBusy(item.id)
    setError(null)
    setNotice(null)
    try {
      const res =
        action === 'delete'
          ? await fetch(`/api/admin/entities/${item.id}`, { method: 'DELETE' })
          : await fetch(`/api/admin/entities/${item.id}/restore`, { method: 'POST' })
      const data = await res.json().catch(() => ({} as { error?: string; dependencies?: unknown }))
      if (!res.ok) {
        if (res.status === 409 && Array.isArray(data.dependencies)) {
          setError(
            t('actionDeleteBlocked', {
              dependencies: (data.dependencies as Array<{ kind: string; count: number }>)
                .map((dependency) => dependencyLabel(dependency.kind, dependency.count))
                .join(', '),
            }),
          )
        } else {
          setError(data.error || (action === 'delete' ? t('actionDeleteFailed') : t('actionRestoreFailed')));
        }
        return
      }
      setNotice(action === 'delete' ? t('actionDeleteSuccess') : t('actionRestoreSuccess'))
      router.refresh()
    } catch {
      setError(action === 'delete' ? t('actionDeleteFailed') : t('actionRestoreFailed'))
    } finally {
      setRowBusy(null)
      setConfirm(null)
    }
  }

  const dependencyLabel = (kind: string, count: number): string => {
    switch (kind) {
      case 'store':
        return t('depStore')
      case 'childEntities':
        return t('depChildren', { count })
      case 'opportunities':
      default:
        return t('depOpportunities', { count })
    }
  }

  const suspend = () => {
    // TODO: wire-in the dependency suspension algorithm
    setNotice(t('actionSuspendMock'))
  }

  return (
    <div className="space-y-6">
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {notice ? <Alert><AlertDescription>{notice}</AlertDescription></Alert> : null}

      <div className={cn(davinciPanelSurface, 'border-0 p-4 sm:p-5')}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-muted-foreground">
            {t('tabEntities')} · {page.totalCount}
          </div>
          <Button asChild size="sm">
            <Link href={ROUTES.ADMIN_ENTITIES_NEW(locale)}>
              <Building2 className="mr-1 size-4" />
              {t('create')}
            </Link>
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="sm:col-span-2 xl:col-span-1">
            <Label className="text-xs text-muted-foreground">{t('searchLabel')}</Label>
            <QuickSearchFilter value={search} onChange={setSearch} placeholder={t('searchPlaceholder')} />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">{t('filterType')}</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('filterAllTypes')}</SelectItem>
                {[...typeOptions]
                  .sort((a, b) => a.label.localeCompare(b.label))
                  .map((option) => (
                    <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">{t('filterVerification')}</Label>
            <Select value={verification} onValueChange={(value) => setVerification(value as VerificationFilter)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('filterAllVerification')}</SelectItem>
                <SelectItem value="none">{t('verificationNone')}</SelectItem>
                <SelectItem value="pending">{t('verificationPending')}</SelectItem>
                <SelectItem value="under_review">{t('verificationUnderReview')}</SelectItem>
                <SelectItem value="verified">{t('verificationVerified')}</SelectItem>
                <SelectItem value="rejected">{t('verificationRejected')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">{t('filterModeration')}</Label>
            <Select value={moderation} onValueChange={(value) => setModeration(value as ModerationFilter)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('filterAllModeration')}</SelectItem>
                <SelectItem value="active">{t('moderationActive')}</SelectItem>
                <SelectItem value="reported">{t('moderationReported')}</SelectItem>
                <SelectItem value="under_review">{t('moderationUnderReview')}</SelectItem>
                <SelectItem value="blocked">{t('moderationBlocked')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">{t('filterLifecycle')}</Label>
            <Select value={lifecycle} onValueChange={(value) => setLifecycle(value as 'active' | 'deleted')}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">{t('lifecycleActive')} ({page.counts.active})</SelectItem>
                <SelectItem value="deleted">{t('lifecycleDeleted')} ({page.counts.deleted})</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className={cn(davinciPanelSurface, 'border-0')}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('colEntity')}</TableHead>
              <TableHead>{t('colType')}</TableHead>
              <TableHead>{t('colOwner')}</TableHead>
              <TableHead>{t('colReps')}</TableHead>
              <TableHead>{t('colVerification')}</TableHead>
              <TableHead>{t('colModeration')}</TableHead>
              <TableHead>{t('colStatus')}</TableHead>
              <TableHead className="text-right">{t('colActions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className={cn(isPending && 'opacity-70')}>
            {page.items.length === 0 && !isPending ? (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  {t('noResults')}
                </TableCell>
              </TableRow>
            ) : null}
            {page.items.map((item) => (
              <TableRow key={item.id} className={cn(item.lifecycle === 'deleted' && 'opacity-60')}>
                <TableCell>
                  <Link href={ROUTES.ADMIN_ENTITY(item.id, locale)} className="flex min-w-0 items-center gap-3">
                    {item.logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.logo} alt="" className="size-8 shrink-0 rounded-md object-cover" />
                    ) : (
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                        <Building2 className="size-4 text-muted-foreground" />
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-medium hover:text-primary">{item.name || item.id}</span>
                      {item.contactEmail ? (
                        <span className="block truncate text-xs text-muted-foreground">{item.contactEmail}</span>
                      ) : null}
                    </span>
                  </Link>
                </TableCell>
                <TableCell className="text-sm">{typeLabel(item.type)}</TableCell>
                <TableCell>
                  {item.owner ? (
                    <span className="flex min-w-0 items-center gap-2">
                      <UserAvatar user={item.owner} className="size-6" />
                      <span className="truncate text-sm">{item.owner.name || item.owner.email || item.owner.id}</span>
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground">{t('noOwner')}</span>
                  )}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{t('repsCount', { count: item.memberCount })}</TableCell>
                <TableCell><VerificationBadge status={item.verificationStatus} /></TableCell>
                <TableCell><ModerationBadge status={item.moderationStatus} /></TableCell>
                <TableCell>
                  <Badge variant={item.lifecycle === 'deleted' ? 'destructive' : 'outline'}>
                    {item.lifecycle === 'deleted' ? t('lifecycleDeleted') : t('lifecycleActive')}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1.5">
                    <Button asChild variant="outline" size="sm" aria-label={t('view')}>
                      <Link href={ROUTES.ADMIN_ENTITY(item.id, locale)}><Eye className="size-4" /></Link>
                    </Button>
                    <Button asChild variant="outline" size="sm" aria-label={t('edit')}>
                      <Link href={ROUTES.ADMIN_ENTITY_EDIT(item.id, locale)}><Pencil className="size-4" /></Link>
                    </Button>
                    {item.lifecycle === 'deleted' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={t('restore')}
                        title={t('restore')}
                        disabled={rowBusy === item.id}
                        onClick={() => setConfirm({ action: 'restore', item })}
                      >
                        <RotateCcw className="size-4" />
                      </Button>
                    ) : item.hasDependencies ? (
                      // In-use entities cannot be deleted — offer Suspend instead (mock until wired).
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={t('suspend')}
                        title={t('suspend')}
                        disabled={rowBusy === item.id}
                        onClick={() => suspend()}
                      >
                        <Pause className="size-4" />
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={t('delete')}
                        title={t('delete')}
                        disabled={rowBusy === item.id}
                        className="text-red-600 hover:text-red-700"
                        onClick={() => setConfirm({ action: 'delete', item })}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {page.hasMore ? (
          <div className="p-4">
            <Button variant="outline" className="w-full" onClick={loadMore} disabled={isPending}>
              {t('loadMore')}
            </Button>
          </div>
        ) : null}
      </div>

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
        busy={rowBusy !== null}
        onConfirm={() => confirm && actOnRow(confirm.item, confirm.action)}
      />
    </div>
  )
}

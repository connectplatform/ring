'use client'

import { Activity, Building2, PauseCircle, Shield, ShieldCheck, Store } from 'lucide-react'
import { cn } from '@/lib/utils'
import { davinciGlassSurface, davinciPanelSurface } from '@/lib/ui/davinci'
import type { AdminEntityCounts } from '@/features/admin/entities/services/admin-list-entities'
import { useEntitiesAdminT } from '@/features/admin/entities/admin-entity-shared'

function StatTile({
  value,
  label,
  icon: Icon,
  tone,
}: {
  value: number
  label: string
  icon: React.ComponentType<{ className?: string }>
  tone?: 'warning' | 'danger'
}) {
  return (
    <div className={cn(davinciGlassSurface, 'p-4')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div
            className={cn(
              'text-2xl font-bold tracking-tight tabular-nums',
              tone === 'danger' ? 'text-red-600' : tone === 'warning' ? 'text-amber-600' : 'text-[var(--davinci-beam)]',
            )}
          >
            {value.toLocaleString()}
          </div>
          <div className="mt-1 text-sm font-semibold text-foreground">{label}</div>
        </div>
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
      </div>
    </div>
  )
}

/** Overview tab — glass stat tiles for the entity directory. */
export function AdminEntitiesStatsHero({ counts, className }: { counts: AdminEntityCounts; className?: string }) {
  const t = useEntitiesAdminT()

  return (
    <section className={cn(davinciPanelSurface, 'p-5 sm:p-6', className)}>
      <div className="mb-4 flex items-center gap-2">
        <Activity className="h-5 w-5 text-[var(--davinci-beam)]" />
        <h2 className="text-lg font-semibold">{t('tabOverview')}</h2>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <StatTile value={counts.active} label={t('statsActive')} icon={Building2} />
        <StatTile value={counts.pendingVerification} label={t('statsPending')} icon={ShieldCheck} tone="warning" />
        <StatTile value={counts.blocked} label={t('statsBlocked')} icon={Shield} tone="danger" />
        <StatTile value={counts.withStore} label={t('statsWithStore')} icon={Store} />
        <StatTile value={counts.deleted} label={t('statsDeleted')} icon={PauseCircle} />
      </div>
    </section>
  )
}

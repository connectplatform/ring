'use client'

import { useMemo, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { AdminEntityCounts } from '@/features/admin/entities/services/admin-list-entities'
import type { Locale } from '@/i18n/shared'
import { AdminEntitiesStatsHero } from '@/features/admin/entities/admin-entities-stats-hero'
import { AdminEntityManager } from '@/features/admin/entities/admin-entity-manager'
import { AdminEntityVerificationPanel } from '@/features/admin/entities/admin-entity-verification-panel'
import { AdminEntitiesAnalyticsPanel } from '@/features/admin/entities/admin-entities-analytics-panel'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { type AdminEntitiesPage } from '@/app/_actions/admin-entities'
import { davinciPanelSurface } from '@/lib/ui/davinci'
import { AdminEntityActivityFeed } from '@/features/admin/entities/admin-entity-activity-feed'

export type EntitiesDashboardTab = 'overview' | 'entities' | 'verification' | 'analytics'

function parseEntitiesTab(raw: string | null): EntitiesDashboardTab {
  if (raw === 'entities' || raw === 'verification' || raw === 'analytics') return raw
  return 'overview'
}

interface AdminEntitiesDashboardClientProps {
  initial: AdminEntitiesPage
  locale: string
}

export function AdminEntitiesDashboardClient({
  initial,
  locale,
}: AdminEntitiesDashboardClientProps) {
  const t = useTranslations('modules.admin.entitiesAdmin')
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()
  const activeTab = parseEntitiesTab(searchParams.get('tab'))

  const setTab = (tab: string) => {
    const next = parseEntitiesTab(tab)
    startTransition(() => {
      const params = new URLSearchParams(searchParams.toString())
      if (next === 'overview') {
        params.delete('tab')
      } else {
        params.set('tab', next)
      }
      const query = params.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    })
  }

  const typeOptions = useMemo(
    () =>
      [...new Set(initial.items.map((item) => ({ id: item.type, label: item.type })))]
        .sort((a, b) => a.label.localeCompare(b.label)),
    [initial.items],
  )

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          {t('dashboardTitle')}
        </h1>
        <p className="text-muted-foreground">
          {t('dashboardDescription') || 'Manage the directory: profiles, owners, representatives, verification and moderation.'}
        </p>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={setTab}
        className={`space-y-6${isPending ? ' opacity-80' : ''}`}
      >
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="overview">{t('tabOverview')}</TabsTrigger>
          <TabsTrigger value="entities">{t('tabEntities')}</TabsTrigger>
          <TabsTrigger value="verification">{t('tabVerification')}</TabsTrigger>
          <TabsTrigger value="analytics">{t('tabAnalytics')}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <AdminEntitiesStatsHero counts={initial.counts} />
          <div className="min-h-0 flex-1">
            <AdminEntityActivityFeed locale={locale as Locale} />
          </div>
        </TabsContent>

        <TabsContent value="entities">
          <AdminEntityManager initial={initial} locale={locale as Locale} typeOptions={typeOptions} />
        </TabsContent>

        <TabsContent value="verification">
          <AdminEntityVerificationPanel locale={locale as Locale} />
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          <AdminEntitiesAnalyticsPanel locale={locale as Locale} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

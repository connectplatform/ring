'use client'

import React, { useState, useEffect, useRef, useTransition, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useSession } from 'next-auth/react'
import type { SerializedEntity } from '@/features/entities/types'
import type { Locale } from '@/i18n/shared'
import { ROUTES } from '@/constants/routes'
import Link from 'next/link'
import { Plus, Search, Pencil, Trash2, Store } from 'lucide-react'
import { EntityDirectoryCard } from '@/features/entities/components/entity-directory-card'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { MyEntitiesCounts, MyEntitiesView } from '@/features/entities/lib/my-entities-views'
import RingRightRailLayout from '@/components/layout/ring-right-rail-layout'
import { DavinciCenterPane } from '@/components/layout/davinci-center-pane'
import EntitiesBrowseRail from '@/components/entities/entities-browse-rail'
import { useRealtimeEntities, useEntityUpdates, applyEntityListUpdate } from '@/hooks/use-realtime-entities'

interface MyEntitiesWrapperProps {
  locale: Locale
  initialEntities: SerializedEntity[]
  initialError: string | null
  lastVisible: string | null
  initialLimit: number
  initialView?: MyEntitiesView
  counts: MyEntitiesCounts
}

const VIEW_TABS: MyEntitiesView[] = ['all', 'store', 'member']

export default function MyEntitiesWrapper({
  locale,
  initialEntities,
  initialError,
  initialView = 'all',
  counts,
}: MyEntitiesWrapperProps) {
  const t = useTranslations('modules.entities')
  const router = useRouter()
  const { data: session } = useSession()
  const [, startTransition] = useTransition()
  const [rightSidebarOpen, setRightSidebarOpen] = useState(false)
  const closeRail = useCallback(() => setRightSidebarOpen(false), [])
  const rightRail = useMemo(
    () => <EntitiesBrowseRail locale={locale} onNavigate={closeRail} />,
    [locale, closeRail],
  )

  const [view, setView] = useState<MyEntitiesView>(initialView)
  const [searchQuery, setSearchQuery] = useState('')
  const [entities, setEntities] = useState<SerializedEntity[]>(initialEntities)
  const [filteredEntities, setFilteredEntities] = useState<SerializedEntity[]>(initialEntities)

  const routerRef = useRef(router)
  routerRef.current = router
  const startTransitionRef = useRef(startTransition)
  startTransitionRef.current = startTransition

  useRealtimeEntities({ autoConnect: Boolean(session), debug: false })
  useEntityUpdates((update) => {
    if (update.type === 'deleted' || update.data) {
      setEntities((prev) => {
        const next = applyEntityListUpdate(prev, update)
        return next.kind === 'next' ? next.entities : prev
      })
      return
    }
    // No snippet — soft refresh via router
    routerRef.current.refresh()
  })

  useEffect(() => {
    setView(initialView)
  }, [initialView])

  useEffect(() => {
    setEntities(initialEntities)
  }, [initialEntities])

  useEffect(() => {
    let filtered = [...entities]
    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      filtered = filtered.filter(
        (entity) =>
          entity.name.toLowerCase().includes(q) ||
          entity.shortDescription?.toLowerCase().includes(q) ||
          entity.location?.toLowerCase().includes(q),
      )
    }
    setFilteredEntities(filtered)
  }, [entities, searchQuery])

  const pushView = useCallback((nextView: MyEntitiesView) => {
    startTransitionRef.current(() => setView(nextView))
    const url = new URL(window.location.href)
    url.searchParams.set('view', nextView)
    routerRef.current.push(url.pathname + url.search)
  }, [])

  const handleSearchChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value)
  }, [])

  const handleTabValueChange = useCallback((v: string) => {
    pushView(v as MyEntitiesView)
  }, [])

  const tabCount = (tab: MyEntitiesView) => {
    if (tab === 'store') return counts.store
    if (tab === 'member') return counts.member
    return counts.all
  }

  if (initialError) {
    return (
      <RingRightRailLayout
        showRightRail
        flushCenterPane
        isOpen={rightSidebarOpen}
        onToggle={setRightSidebarOpen}
        rightRail={rightRail}
      >
        <DavinciCenterPane>
          <Card>
            <CardContent className="pt-6 text-destructive">{initialError}</CardContent>
          </Card>
        </DavinciCenterPane>
      </RingRightRailLayout>
    )
  }

  return (
    <RingRightRailLayout
      showRightRail
      flushCenterPane
      isOpen={rightSidebarOpen}
      onToggle={setRightSidebarOpen}
      rightRail={rightRail}
    >
      <DavinciCenterPane contentClassName="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('myEntities')}</h1>
          <p className="text-muted-foreground mt-1">
            {t('myEntitiesDescription', {
              defaultValue: 'Organizations and profiles you manage on Ring.',
            })}
          </p>
        </div>
        <Button asChild>
          <Link href={ROUTES.ADD_ENTITY(locale)}>
            <Plus className="w-4 h-4 mr-2" />
            {t('addMyEntity')}
          </Link>
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder={t('searchEntities')}
            value={searchQuery}
            onChange={handleSearchChange}
            className="pl-10"
          />
        </div>
      </div>

      <Tabs value={view} onValueChange={handleTabValueChange}>
        <TabsList>
          {VIEW_TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab}>
              {tab === 'all' && t('myEntitiesTabAll', { defaultValue: 'Owned' })}
              {tab === 'store' && (
                <>
                  <Store className="w-3 h-3 mr-1" />
                  {t('myEntitiesTabStore', { defaultValue: 'Stores' })}
                </>
              )}
              {tab === 'member' && t('myEntitiesTabMember', { defaultValue: 'Member of' })}
              <Badge variant="secondary" className="ml-2">
                {tabCount(tab)}
              </Badge>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value={view} className="mt-6">
          {filteredEntities.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>{t('noEntities')}</CardTitle>
                <CardDescription>{t('noEntitiesDescription')}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline">
                  <Link href={ROUTES.ADD_ENTITY(locale)}>{t('createFirstEntity')}</Link>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-col gap-6">
              {filteredEntities.map((entity) => (
                <div key={entity.id} className="space-y-3">
                  <EntityDirectoryCard entity={entity} />
                  <div className="flex flex-wrap items-center gap-2 px-1">
                    {entity.storeActivated ? (
                      <Badge variant="outline">{t('storeActive', { defaultValue: 'Store' })}</Badge>
                    ) : null}
                    {session?.user?.id === entity.addedBy ? (
                      <>
                        <Button asChild size="sm" variant="secondary">
                          <Link href={ROUTES.ENTITY_EDIT(entity.id, locale)}>
                            <Pencil className="mr-1 h-3 w-3" />
                            {t('editEntity', { defaultValue: 'Edit' })}
                          </Link>
                        </Button>
                        <Button asChild size="sm" variant="destructive">
                          <Link href={ROUTES.ENTITY_DELETE(entity.id, locale)}>
                            <Trash2 className="mr-1 h-3 w-3" />
                            {t('deleteEntity', { defaultValue: 'Delete' })}
                          </Link>
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
      </DavinciCenterPane>
    </RingRightRailLayout>
  )
}

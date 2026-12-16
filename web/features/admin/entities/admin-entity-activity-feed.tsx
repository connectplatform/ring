'use client'

import { useEffect, useState } from 'react'
import { Building2, PauseCircle } from 'lucide-react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { davinciGlassSurface } from '@/lib/ui/davinci'
import type { Locale } from '@/i18n/shared'
import { ROUTES } from '@/constants/routes'
import { getAdminEntityActivityFeed } from '@/app/_actions/admin-entities'
import { useEntitiesAdminT } from '@/features/admin/entities/admin-entity-shared'

interface ActivityItem {
  id: string
  name: string
  type: string
  lifecycle: 'active' | 'deleted'
  lastUpdated: string
  lastUpdatedBy: string | null
}

/** Recent entity activity — mirrors AdminRecentActivityFeed but scoped to entities. */
export function AdminEntityActivityFeed({ locale }: { locale: Locale }) {
  const t = useEntitiesAdminT()
  const [items, setItems] = useState<ActivityItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    getAdminEntityActivityFeed()
      .then((result) => {
        if (cancelled) return
        setItems(result)
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (loading) {
    return (
      <div className={cn(davinciGlassSurface, 'p-5 sm:p-6')}>
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-[var(--davinci-beam)]" />
          <h3 className="text-sm font-semibold">{t('detailActivity')}</h3>
        </div>
        <div className="mt-4 h-32 flex items-center justify-center text-muted-foreground">
          Loading…
        </div>
      </div>
    )
  }

  return (
    <div className={cn(davinciGlassSurface, 'p-5 sm:p-6')}>
      <div className="flex items-center gap-2 mb-4">
        <Building2 className="h-5 w-5 text-[var(--davinci-beam)]" />
        <h3 className="text-sm font-semibold">{t('detailActivity')}</h3>
      </div>
      <ul className="space-y-2">
        {items.length === 0 ? (
          <li className="py-6 text-center text-sm text-muted-foreground">
            No recent activity
          </li>
        ) : (
          items.map((item) => (
            <li key={item.id} className="flex items-start gap-3 py-2 text-sm">
              {item.lifecycle === 'deleted' ? (
                <PauseCircle className="shrink-0 size-4 text-muted-foreground" />
              ) : (
                <Building2 className="shrink-0 size-4 text-muted-foreground" />
              )}
              <div className="min-w-0">
                <Link
                  href={ROUTES.ADMIN_ENTITY(item.id, locale as Locale)}
                  className="truncate block font-medium hover:text-primary"
                >
                  {item.name || item.id}
                </Link>
                <div className="truncate text-xs text-muted-foreground">
                  {item.lastUpdated} · {item.lastUpdatedBy || t('noOwner')}
                </div>
              </div>
            </li>
          ))
        )}
      </ul>
    </div>
  )
}

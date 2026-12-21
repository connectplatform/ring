'use client'

import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/routing'
import NextLink from 'next/link'
import { Button } from '@/components/ui/button'
import { davinciCtaPrimary, davinciGlassSurface } from '@/lib/ui/davinci/glass-surface'
import { cn } from '@/lib/utils'
import type { SerializedEntity } from '@/features/entities/types'
import { EntityProfileMedia } from '@/features/entities/components/entity-profile-media'
import {
  entityDirectoryFields,
  entityDirectoryTypeLabel,
  type EntityDirectorySource,
} from '@/features/entities/lib/entity-directory-presentation'

export function EntityDirectoryCard({
  entity,
  detailsHref,
  membersOnlyLabel,
}: {
  entity: SerializedEntity
  /** Override the public entity route, used by the confidential directory. */
  detailsHref?: string
  membersOnlyLabel?: string
}) {
  const t = useTranslations('modules.entities')
  const fields = entityDirectoryFields(entity as SerializedEntity & EntityDirectorySource)
  const typeLabel = entityDirectoryTypeLabel(fields.type, (key) =>
    t.has(key) ? t(key) : undefined,
  )

  return (
    <article className={cn(davinciGlassSurface, '@container overflow-visible p-0')}>
      <EntityProfileMedia
        cover={fields.cover}
        coverOriginal={fields.coverOriginal}
        logo={fields.logo}
        initial={fields.initial}
        typeLabel={typeLabel}
        membersOnlyLabel={
          membersOnlyLabel ?? (entity.visibility === 'member' ? t('membersOnly') : undefined)
        }
      />

      <div className="px-5 pb-5 pt-20">
        <div className="flex flex-col gap-4 @min-[36rem]:flex-row @min-[36rem]:items-center @min-[36rem]:justify-between">
          <div className="min-w-0">
            <h2 className="line-clamp-2 break-words text-2xl font-semibold leading-tight tracking-tight text-foreground">
              {fields.name}
            </h2>
            {fields.shortDescription ? (
              <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                {fields.shortDescription}
              </p>
            ) : null}
          </div>
          <Button asChild className={cn(davinciCtaPrimary, 'h-11 w-full shrink-0 px-6 @min-[36rem]:w-auto')}>
            {detailsHref ? (
              <NextLink href={detailsHref}>{t('viewDetails')}</NextLink>
            ) : (
              <Link href={{ pathname: '/entities/[id]', params: { id: entity.id } }}>
                {t('viewDetails')}
              </Link>
            )}
          </Button>
        </div>
      </div>
    </article>
  )
}

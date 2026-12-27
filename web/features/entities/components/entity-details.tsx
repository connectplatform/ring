'use client'

import React, { useState, useEffect, useRef, type ComponentProps } from 'react'
import { useTranslations } from 'next-intl'
import { useSession } from 'next-auth/react'
import { usePathname, useRouter } from 'next/navigation'
import { ContactForm } from '@/components/common/widgets/contact-form'
import { SerializedEntity } from '@/features/entities/types'
import { SerializedOpportunity } from '@/features/opportunities/types'
import {
  Users, Calendar, MapPin, Phone, Mail, Globe, MessageCircle,
  Briefcase, Package, Award, Eye,
  Clock, CheckCircle, Share2, BookOpen, ChevronLeft,
} from 'lucide-react'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FsModal } from '@/components/ui/fs-modal'
import { apiClient } from '@/lib/api-client'
import { cn, formatDateValue } from '@/lib/utils'
import type { Locale } from '@/i18n/shared'
import { Link } from '@/i18n/routing'
import { ROUTES } from '@/constants/routes'
import { miniAppAwareHref, miniAppGuruEntityPath } from '@/lib/mini-app-request-path'
import EntityModerationActions from '@/features/entities/components/entity-moderation-actions'
import { EntityProfileMedia } from '@/features/entities/components/entity-profile-media'
import {
  entityDirectoryFields,
  entityDirectoryTypeLabel,
  type EntityDirectorySource,
} from '@/features/entities/lib/entity-directory-presentation'
import { Pencil, Trash2 } from 'lucide-react'
import { useRealtimeEntities, useEntityUpdates } from '@/hooks/use-realtime-entities'
import { isPlatformAdmin } from '@/features/auth/user-role'
import { collectProductImageUrls } from '@/features/generative-media/types'
import { DavinciGlassStatBlock, davinciGlassSurface } from '@/lib/ui/davinci'

interface EntityDetailsProps {
  initialEntity: SerializedEntity | null
  initialError: string | null
  chatComponent: React.ReactNode
  locale: Locale
}

export default function EntityDetails({ initialEntity, initialError, chatComponent, locale }: EntityDetailsProps) {
  const t = useTranslations('modules.entities')
  const router = useRouter()
  const [entity, setEntity] = useState<SerializedEntity | null>(initialEntity)
  const [error] = useState<string | null>(initialError)
  const [opportunities, setOpportunities] = useState<SerializedOpportunity[]>([])
  const [products, setProducts] = useState<Array<Record<string, unknown> & { id: string }>>([])
  const [isLoading, setIsLoading] = useState(false)
  const [activeTab, setActiveTab] = useState('overview')
  const [contactOpen, setContactOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [visitStats, setVisitStats] = useState<{
    visits30d: number
    visits7d: number
    inquiries30d: number
  } | null>(null)

  const { data: session } = useSession()
  const canManage = Boolean(
    entity && (session?.user?.id === entity.addedBy || isPlatformAdmin(session?.user?.role)),
  )
  const entityIdRef = useRef(entity?.id)
  entityIdRef.current = entity?.id

  useRealtimeEntities({ autoConnect: Boolean(session), debug: false })
  useEntityUpdates((update) => {
    const currentId = entityIdRef.current
    if (!currentId || update.entityId !== currentId) return
    if (update.type === 'deleted') {
      router.push(ROUTES.ENTITIES(locale))
      return
    }
    if (update.data) {
      setEntity((prev) => (prev ? { ...prev, ...update.data } : prev))
      return
    }
    void apiClient.get(`/api/entities/${currentId}`).then((res) => {
      if (res.success && res.data) setEntity(res.data as SerializedEntity)
    })
  })

  const opportunityIdsKey = entity?.opportunities?.join(',') ?? ''
  useEffect(() => {
    if (!canManage || !entity?.id) {
      setVisitStats(null)
      return
    }
    let cancelled = false
    void apiClient.get(`/api/entities/${entity.id}/analytics`).then((res) => {
      if (cancelled || !res.success || !res.data) return
      const data = res.data as {
        visits30d?: number | null
        visits7d?: number | null
        inquiries30d?: number | null
      }
      if (typeof data.visits30d !== 'number') return
      setVisitStats({
        visits30d: data.visits30d,
        visits7d: typeof data.visits7d === 'number' ? data.visits7d : 0,
        inquiries30d: typeof data.inquiries30d === 'number' ? data.inquiries30d : 0,
      })
    })
    return () => {
      cancelled = true
    }
  }, [canManage, entity?.id])

  useEffect(() => {
    if (entity && entity.opportunities?.length > 0) void loadEntityOpportunities()
    else setOpportunities([])
    if (entity?.id) void loadEntityProducts()
    else setProducts([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity?.id, opportunityIdsKey])

  const loadEntityOpportunities = async () => {
    if (!entity?.opportunities?.length) return
    setIsLoading(true)
    try {
      const responses = await Promise.allSettled(
        entity.opportunities.map((oppId) => apiClient.get(`/api/opportunities/${oppId}`)),
      )
      const loaded = responses
        .filter((result) => result.status === 'fulfilled' && result.value.success)
        .map((result) => (result as PromiseFulfilledResult<{ success: boolean; data: SerializedOpportunity }>).value.data)
      setOpportunities(loaded)
    } catch (loadError) {
      console.error('Failed to load opportunities:', loadError)
    } finally {
      setIsLoading(false)
    }
  }

  const loadEntityProducts = async () => {
    try {
      const response = await apiClient.get(`/api/store/products?entityId=${encodeURIComponent(entity?.id || '')}&limit=24`)
      if (response.success) {
        const body = response.data as { items?: Array<Record<string, unknown> & { id: string }> } | undefined
        setProducts(Array.isArray(body?.items) ? body.items : [])
      }
    } catch (loadError) {
      console.error('Failed to load products:', loadError)
    }
  }

  const openConversation = () => {
    if (session && chatComponent) {
      setChatOpen(true)
      return
    }
    if (session) {
      setContactOpen(true)
      return
    }
    window.location.href = `${ROUTES.LOGIN(locale)}?callbackUrl=${encodeURIComponent(ROUTES.ENTITY(entity?.id || '', locale))}`
  }

  const shareProfile = async () => {
    const url = window.location.href
    try {
      if (navigator.share) {
        await navigator.share({ title: entity?.name, url })
        return
      }
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // The visitor dismissed the share sheet.
    }
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{error}</AlertTitle>
      </Alert>
    )
  }

  if (!entity) {
    return (
      <Alert>
        <AlertTitle>{t('entityNotFound')}</AlertTitle>
      </Alert>
    )
  }

  const viewerCanManage = session?.user?.id === entity.addedBy || isPlatformAdmin(session?.user?.role)

  return (
    <div className="min-w-0 space-y-6 text-foreground">
      <Link
        href="/entities"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" />
        {t('backToDirectory')}
      </Link>

      <EntityHeroSection
        entity={entity}
        t={t}
        canManage={viewerCanManage}
        isOwner={session?.user?.id === entity.addedBy}
        copied={copied}
        visits30d={visitStats?.visits30d ?? null}
        onContact={openConversation}
        onShare={shareProfile}
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="flex h-auto w-full flex-wrap items-center justify-start gap-1 rounded-2xl bg-muted/60 p-1.5">
          <TabsTrigger value="overview" className="rounded-xl px-4 py-2 data-[state=active]:bg-card data-[state=active]:shadow-sm">{t('status.overview')}</TabsTrigger>
          <TabsTrigger value="opportunities" className="rounded-xl px-4 py-2 data-[state=active]:bg-card data-[state=active]:shadow-sm">{t('status.opportunities')}</TabsTrigger>
          <TabsTrigger value="products" className="rounded-xl px-4 py-2 data-[state=active]:bg-card data-[state=active]:shadow-sm">{t('status.products')}</TabsTrigger>
          {visitStats ? (
            <TabsTrigger value="analytics" className="rounded-xl px-4 py-2 data-[state=active]:bg-card data-[state=active]:shadow-sm">{t('status.analytics')}</TabsTrigger>
          ) : null}
          <TabsTrigger value="contact" className="rounded-xl px-4 py-2 data-[state=active]:bg-card data-[state=active]:shadow-sm">{t('status.contact')}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-6">
          <EntityOverviewSection entity={entity} t={t} />
        </TabsContent>
        <TabsContent value="opportunities" className="mt-6">
          <EntityOpportunitiesSection
            opportunities={opportunities}
            isLoading={isLoading}
            t={t}
            onContact={() => setActiveTab('contact')}
          />
        </TabsContent>
        <TabsContent value="products" className="mt-6">
          <EntityProductsSection products={products} entity={entity} t={t} />
        </TabsContent>
        <TabsContent value="analytics" className="mt-6">
          {visitStats ? <EntityAnalyticsSection t={t} stats={visitStats} /> : null}
        </TabsContent>
        <TabsContent value="contact" className="mt-6">
          <EntityContactSection
            entity={entity}
            t={t}
            onChat={openConversation}
            onContact={() => setContactOpen(true)}
          />
        </TabsContent>
      </Tabs>

      <FsModal
        open={chatOpen}
        onOpenChange={setChatOpen}
        title={`${t('chatWith')} ${entity.name}`}
        hideHeaderSeparator
      >
        {chatComponent}
      </FsModal>
      <FsModal
        open={contactOpen}
        onOpenChange={setContactOpen}
        title={`${t('contactEntity')} — ${entity.name}`}
        hideHeaderSeparator
      >
        <ContactForm
          entityId={entity.id}
          entityName={entity.name}
          initialUserInfo={{
            name: session?.user?.name || '',
            email: session?.user?.email || '',
          }}
        />
      </FsModal>
    </div>
  )
}

function EntityHeroSection({
  entity,
  t,
  canManage,
  isOwner,
  copied,
  visits30d,
  onContact,
  onShare,
}: {
  entity: SerializedEntity
  t: ReturnType<typeof useTranslations>
  canManage: boolean
  isOwner: boolean
  copied: boolean
  visits30d: number | null
  onContact: () => void
  onShare: () => void
}) {
  // Mini App: profile rendered at /tg-mini-app/guru/<id> keeps edit/delete under /tg-mini-app.
  const pathname = usePathname()
  const source = entity as SerializedEntity & EntityDirectorySource
  const fields = entityDirectoryFields(source)
  const typeLabel = entityDirectoryTypeLabel(fields.type, (key) => (t.has(key) ? t(key) : undefined))
  const contactButton = (className: string) => (
    <Button onClick={onContact} className={cn('h-11 gap-2 rounded-full px-5', className)}>
      <MessageCircle className="h-4 w-4" />
      {t('contactUs')}
    </Button>
  )

  return (
    <article className="@container overflow-visible rounded-2xl border border-border bg-card shadow-sm">
      <EntityProfileMedia
        cover={fields.cover}
        coverOriginal={fields.coverOriginal}
        logo={fields.logo}
        initial={fields.initial}
        typeLabel={typeLabel}
        membersOnlyLabel={entity.visibility === 'member' ? t('membersOnly') : undefined}
      />
      <div className="px-5 pb-5 pt-20">
        <div className="flex flex-col gap-4 @min-[48rem]:flex-row @min-[48rem]:items-start @min-[48rem]:justify-between">
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold tracking-tight text-foreground @min-[30rem]:text-3xl">
              {fields.name}
            </h1>
            {fields.shortDescription ? (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground @min-[30rem]:text-base">
                {fields.shortDescription}
              </p>
            ) : null}
            <div className="mt-4 @min-[48rem]:hidden">{contactButton('w-full @min-[30rem]:w-auto')}</div>
          </div>
          <div className="hidden shrink-0 @min-[48rem]:block">{contactButton('w-auto')}</div>
        </div>
        <div className={cn(
          'mt-4 flex flex-col gap-3 @min-[30rem]:flex-row @min-[30rem]:items-center',
          visits30d !== null ? '@min-[30rem]:justify-between' : '@min-[30rem]:justify-end',
        )}>
          {visits30d !== null ? (
            <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <Eye className="h-4 w-4" />
              {t('status.profileViews')}: {visits30d}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {canManage ? (
              <>
                <Button asChild variant="secondary" size="sm" className="rounded-full">
                  <Link href={miniAppAwareHref(pathname, `/entities/${entity.id}/edit`, miniAppGuruEntityPath) as ComponentProps<typeof Link>['href']}>
                    <Pencil className="mr-1.5 h-3.5 w-3.5" />
                    {t('editEntity')}
                  </Link>
                </Button>
                <Button asChild size="sm" className="rounded-full bg-destructive/10 text-destructive hover:bg-destructive/15">
                  <Link href={miniAppAwareHref(pathname, `/entities/${entity.id}/delete`, miniAppGuruEntityPath) as ComponentProps<typeof Link>['href']}>
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    {t('deleteEntity')}
                  </Link>
                </Button>
              </>
            ) : null}
            <EntityModerationActions entity={entity} isOwner={isOwner} />
            <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={onShare} aria-label={t('share')}>
              <Share2 className="h-3.5 w-3.5" />
              <span className="sr-only">{copied ? t('linkCopied') : t('share')}</span>
            </Button>
            {copied ? <span className="text-xs text-muted-foreground">{t('linkCopied')}</span> : null}
          </div>
        </div>
        {canManage && !fields.cover ? (
          <Link
            href={miniAppAwareHref(pathname, `/entities/${entity.id}/edit`, miniAppGuruEntityPath) as ComponentProps<typeof Link>['href']}
            className="mt-3 inline-flex text-sm font-medium text-[var(--davinci-beam)] hover:underline"
          >
            {t('addCover')}
          </Link>
        ) : null}
      </div>
    </article>
  )
}

function EntityOverviewSection({
  entity,
  t,
}: {
  entity: SerializedEntity
  t: ReturnType<typeof useTranslations>
}) {
  const fields = entityDirectoryFields(entity as SerializedEntity & EntityDirectorySource)
  const about = entity.fullDescription || fields.shortDescription
  const extraPhotos = (entity.gallery || []).slice(1).filter((photo) => photo?.url)

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DavinciGlassStatBlock beamOnHover={false} value={String(entity.opportunities?.length || 0)} label={t('status.openOpportunities')} />
        <DavinciGlassStatBlock beamOnHover={false} value={String(entity.members?.length || 0)} label={t('status.teamMembers')} />
        <DavinciGlassStatBlock beamOnHover={false} value={entity.storeMetrics?.averageRating?.toFixed(1) || 'N/A'} label={t('status.averageRating')} />
        <DavinciGlassStatBlock beamOnHover={false} value={String(entity.storeMetrics?.totalSales || 0)} label={t('status.totalSales')} />
      </div>

      {about ? (
        <section className={cn(davinciGlassSurface, 'rounded-2xl p-5')}>
          <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
            <BookOpen className="h-5 w-5 text-[var(--davinci-beam)]" />
            {t('about')}
          </h2>
          <p className="leading-relaxed text-muted-foreground">{about}</p>
        </section>
      ) : null}

      {(entity.foundedYear || entity.employeeCount || entity.tags?.length) ? (
        <section className={cn(davinciGlassSurface, 'rounded-2xl p-5')}>
          <h2 className="mb-3 text-lg font-semibold">{t('details')}</h2>
          <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
            {entity.foundedYear ? (
              <span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4" />{t('foundedIn', { year: entity.foundedYear })}</span>
            ) : null}
            {entity.employeeCount ? (
              <span className="inline-flex items-center gap-1.5"><Users className="h-4 w-4" />{t('employees', { count: entity.employeeCount })}</span>
            ) : null}
            {entity.tags?.map((tag) => (
              <Badge key={tag} variant="outline">{tag}</Badge>
            ))}
          </div>
        </section>
      ) : null}

      {entity.services && entity.services.length > 0 ? (
        <section className={cn(davinciGlassSurface, 'rounded-2xl p-5')}>
          <h2 className="mb-3 text-lg font-semibold">{t('services')}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {entity.services.map((service) => (
              <div key={service} className="flex items-center gap-2 text-sm">
                <CheckCircle className="h-4 w-4 shrink-0 text-[var(--davinci-beam)]" />
                {service}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {entity.certifications && entity.certifications.length > 0 ? (
        <section className={cn(davinciGlassSurface, 'rounded-2xl p-5')}>
          <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
            <Award className="h-5 w-5 text-[var(--davinci-beam)]" />
            {t('certifications')}
          </h2>
          <div className="flex flex-wrap gap-2">
            {entity.certifications.map((cert) => (
              <Badge key={cert} variant="outline">{cert}</Badge>
            ))}
          </div>
        </section>
      ) : null}

      {extraPhotos.length > 0 ? (
        <section className={cn(davinciGlassSurface, 'rounded-2xl p-5')}>
          <h2 className="mb-3 text-lg font-semibold">{t('photos')}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {extraPhotos.map((photo) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={photo.url} src={photo.url} alt={photo.description || ''} className="aspect-[1200/630] w-full rounded-xl object-cover" />
            ))}
          </div>
        </section>
      ) : null}

      <section className={cn(davinciGlassSurface, 'rounded-2xl p-5')}>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
          <Clock className="h-5 w-5 text-[var(--davinci-beam)]" />
          {t('status.recentActivity')}
        </h2>
        <div className="space-y-3 text-sm">
          <p>{t('status.profileUpdated')} <span className="text-muted-foreground">· {formatDateValue(entity.lastUpdated)}</span></p>
          <p>{t('status.entityCreated')} <span className="text-muted-foreground">· {formatDateValue(entity.dateAdded)}</span></p>
        </div>
      </section>
    </div>
  )
}

function EntityOpportunitiesSection({
  opportunities,
  isLoading,
  t,
  onContact,
}: {
  opportunities: SerializedOpportunity[]
  isLoading: boolean
  t: ReturnType<typeof useTranslations>
  onContact: () => void
}) {
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold">{t('status.openOpportunities')}</h2>
      {isLoading ? (
        <div className={cn(davinciGlassSurface, 'rounded-2xl p-6 text-sm text-muted-foreground')}>{t('loading')}</div>
      ) : opportunities.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {opportunities.map((opportunity) => (
            <article key={opportunity.id} className={cn(davinciGlassSurface, 'rounded-2xl p-5')}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold">{opportunity.title}</h3>
                {opportunity.budget?.max ? (
                  <p className="shrink-0 text-sm font-semibold text-primary">
                    {opportunity.budget.max} {opportunity.budget.currency || ''}
                  </p>
                ) : null}
              </div>
              <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{opportunity.briefDescription}</p>
              {opportunity.location ? (
                <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" />
                  {opportunity.location}
                </p>
              ) : null}
              <Button asChild size="sm" variant="outline" className="mt-4 rounded-full">
                <Link href={{ pathname: '/opportunities/[id]', params: { id: opportunity.id } }}>
                  {t('viewDetails')}
                </Link>
              </Button>
            </article>
          ))}
        </div>
      ) : (
        <div className={cn(davinciGlassSurface, 'rounded-2xl p-8 text-center')}>
          <Briefcase className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h3 className="font-semibold">{t('status.noOpportunities')}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t('status.noOpportunitiesDescription')}</p>
          <Button className="mt-4 rounded-full" onClick={onContact}>{t('status.contactEntity')}</Button>
        </div>
      )}
    </div>
  )
}

function EntityProductsSection({
  products,
  entity,
  t,
}: {
  products: Array<Record<string, unknown> & { id: string }>
  entity: SerializedEntity
  t: ReturnType<typeof useTranslations>
}) {
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold">{t('status.products')}</h2>
      {products.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {products.map((product) => {
            const image = collectProductImageUrls(product)[0]
            const name = typeof product.name === 'string' ? product.name : ''
            return (
              <article key={product.id} className={cn(davinciGlassSurface, 'rounded-2xl p-4')}>
                <div className="mb-3 aspect-square overflow-hidden rounded-xl bg-muted">
                  {image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={image} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <Package className="h-8 w-8 text-muted-foreground" />
                    </div>
                  )}
                </div>
                <h3 className="font-semibold">{name}</h3>
                <Button asChild size="sm" className="mt-3 rounded-full">
                  <Link href={{ pathname: '/store/[id]', params: { id: product.id } }}>{t('status.viewProduct')}</Link>
                </Button>
              </article>
            )
          })}
        </div>
      ) : (
        <div className={cn(davinciGlassSurface, 'rounded-2xl p-8 text-center')}>
          <Package className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h3 className="font-semibold">{t('status.noProducts')}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t('status.noProductsDescription')}</p>
          {!entity.storeActivated ? (
            <p className="mt-2 text-xs text-muted-foreground">{t('status.storeNotActivated')}</p>
          ) : null}
        </div>
      )}
    </div>
  )
}

function EntityAnalyticsSection({
  t,
  stats,
}: {
  t: ReturnType<typeof useTranslations>
  stats: { visits30d: number; visits7d: number; inquiries30d: number }
}) {
  const tiles = [
    {
      icon: Eye,
      value: String(stats.visits30d),
      label: t('status.profileViews'),
      hint: `${t('status.last7Days')}: ${stats.visits7d}`,
    },
    {
      icon: MessageCircle,
      value: String(stats.inquiries30d),
      label: t('status.inquiries'),
      hint: t('status.last30Days'),
    },
  ]
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">{t('status.analytics')}</h2>
        <p className="text-sm text-muted-foreground">{t('status.analyticsDescription')}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t('status.analyticsSince')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {tiles.map((tile) => (
          <div key={tile.label} className={cn(davinciGlassSurface, 'rounded-2xl p-4')}>
            <tile.icon className="mb-2 h-4 w-4 text-[var(--davinci-beam)]" />
            <div className="text-2xl font-semibold tabular-nums">{tile.value}</div>
            <div className="text-sm font-medium">{tile.label}</div>
            <p className="text-xs text-muted-foreground">{tile.hint}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

function EntityContactSection({
  entity,
  t,
  onChat,
  onContact,
}: {
  entity: SerializedEntity
  t: ReturnType<typeof useTranslations>
  onChat: () => void
  onContact: () => void
}) {
  const location = entity.location?.trim() || t('notSpecified')
  return (
    <div className="@container space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t('contact')}</h2>
        <p className="text-sm text-muted-foreground">{t('status.contactDescription')}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 @min-[54rem]:grid-cols-3">
        <ContactAction
          featured
          icon={MessageCircle}
          title={t('status.quickMessage')}
          body={t('status.quickMessageDescription')}
          action={t('status.startChat')}
          onClick={onChat}
        />
        <ContactAction
          icon={Mail}
          title={t('status.contactForm')}
          body={t('status.contactFormDescription')}
          action={t('status.sendInquiry')}
          onClick={onContact}
        />
        <ContactAction
          icon={Globe}
          title={t('visitWebsite')}
          body={t('status.visitWebsiteDescription')}
          action={entity.website ? t('status.openWebsite') : t('status.noWebsite')}
          href={entity.website || undefined}
          disabled={!entity.website}
        />
      </div>
      <section className={cn(davinciGlassSurface, 'rounded-2xl p-5')}>
        <h3 className="mb-3 text-base font-semibold">{t('status.contactInfo')}</h3>
        <div className="space-y-2">
          <InfoRow icon={MapPin} label={t('location')} value={location} />
          {entity.phoneNumber ? <InfoRow icon={Phone} label={t('status.phone')} value={entity.phoneNumber} href={`tel:${entity.phoneNumber}`} /> : null}
          {entity.contactEmail ? <InfoRow icon={Mail} label={t('status.email')} value={entity.contactEmail} href={`mailto:${entity.contactEmail}`} /> : null}
          {entity.website ? <InfoRow icon={Globe} label={t('website')} value={entity.website} href={entity.website} /> : null}
        </div>
      </section>
    </div>
  )
}

function ContactAction({
  icon: Icon,
  title,
  body,
  action,
  onClick,
  href,
  disabled,
  featured,
}: {
  icon: React.ElementType
  title: string
  body: string
  action: string
  onClick?: () => void
  href?: string
  disabled?: boolean
  featured?: boolean
}) {
  const button = href ? (
      <Button asChild variant="outline" className="rounded-full">
      <a href={href} target="_blank" rel="noopener noreferrer">{action}</a>
    </Button>
  ) : (
    <Button
      type="button"
      onClick={onClick}
      disabled={disabled}
      variant={featured ? 'default' : 'outline'}
      className={cn('rounded-full', disabled && 'bg-muted text-muted-foreground')}
    >
      {action}
    </Button>
  )

  return (
    <article
      className={cn(
        'flex flex-col gap-4 rounded-2xl border border-border bg-card p-4',
        '@min-[34rem]:flex-row @min-[34rem]:items-center @min-[54rem]:flex-col @min-[54rem]:items-stretch',
        featured && 'bg-[color-mix(in_oklch,var(--davinci-beam)_7%,var(--card))]',
      )}
    >
      <div className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
        featured ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
      )}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{body}</p>
      </div>
      <div className="@min-[34rem]:shrink-0 @min-[54rem]:mt-auto [&>*]:w-full @min-[34rem]:[&>*]:w-auto @min-[54rem]:[&>*]:w-full">
        {button}
      </div>
    </article>
  )
}

function InfoRow({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: React.ElementType
  label: string
  value: string
  href?: string
}) {
  const content = (
    <>
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground">{label}</span>
        <span className="block break-words text-sm font-medium">{value}</span>
      </span>
    </>
  )
  const className = 'flex items-start gap-3 rounded-xl bg-muted/40 px-4 py-3.5'
  if (!href) return <div className={className}>{content}</div>
  return (
    <a href={href} className={cn(className, 'hover:bg-muted/70')} target={href.startsWith('http') ? '_blank' : undefined} rel={href.startsWith('http') ? 'noopener noreferrer' : undefined}>
      {content}
    </a>
  )
}

import { headers } from 'next/headers'
import { miniAppAwareCallbackPath } from '@/lib/mini-app-request-path'
import type { Metadata } from 'next'
import type { Session } from 'next-auth'
import { getSiteBaseUrl } from '@/lib/ring-config-core'
import React, { Suspense } from 'react'
import { redirect, notFound } from 'next/navigation'
import { auth } from "@/auth"
import { SessionProvider } from '@/features/auth/components/session-provider'
import { ROUTES } from '@/constants/routes'
import { SerializedEntity } from '@/features/entities/types'
import EntityDetailsWrapper from '@/components/wrappers/entity-details-wrapper'
import { LocalePageProps } from '@/utils/page-props'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { routing } from '@/i18n/routing'
import type { Locale } from '@/i18n/shared'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import {
  entityDirectoryFields,
  type EntityDirectorySource,
} from '@/features/entities/lib/entity-directory-presentation'
import { EntityViewBeacon } from '@/features/entities/components/entity-view-beacon'
import {
  EntityAccessDeniedError,
  EntityNotFoundError,
  loadEntityDetail,
} from '@/features/entities/services/get-entity-by-id'

// Allow caching for entity details with moderate revalidation for content updates

// Define the type for the route params
type EntityParams = { id: string };

/**
 * Fetches a single entity using unified service with proper error handling.
 * 
 * @param id - The ID of the entity to fetch
 * @returns Promise<SerializedEntity> - A promise that resolves to the entity
 * @throws EntityNotFoundError if entity doesn't exist
 * @throws EntityAccessDeniedError if user lacks permissions
 */
async function getEntity(id: string): Promise<SerializedEntity> {
  try {
    return await loadEntityDetail(id)
  } catch (error) {
    if (error instanceof EntityNotFoundError || error instanceof EntityAccessDeniedError) {
      throw error
    }
    throw new Error('Entity retrieval failed')
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>
}): Promise<Metadata> {
  const { locale: localeParam, id } = await params
  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale
  setRequestLocale(locale)
  const t = await getTranslations('entities')

  try {
    const entity = await getEntity(id)
    const fields = entityDirectoryFields(entity as SerializedEntity & EntityDirectorySource)
    const description =
      fields.shortDescription ||
      entity.fullDescription ||
      `Learn more about ${entity.name} on Ring Platform.`
    return buildLocalizedMetadata({
      locale,
      path: 'entities.detail',
      pathname: `/entities/${id}`,
      variables: { name: entity.name, description },
      fallback: {
        title: `${entity.name} | Ring Platform`,
        description,
        ogImage: fields.cover || fields.logo || undefined,
      },
    })
  } catch {
    return buildLocalizedMetadata({
      locale,
      path: 'entities.detail',
      pathname: `/entities/${id}`,
      fallback: {
        title: t('metadata.title'),
        description: t('metaDescription.description'),
      },
    })
  }
}

/**
 * Renders the entity details page.
 * 
 * User steps:
 * 1. User navigates to the entity details page with a specific ID.
 * 2. The page checks user authentication and authorization.
 * 3. If authorized, the page fetches and displays the entity details.
 * 
 * @param props - The page properties including params and searchParams as Promises.
 * @returns Promise<React.ReactNode> - A promise that resolves to the rendered page content.
 */
export default async function EntityPage(props: LocalePageProps<EntityParams>): Promise<React.ReactNode> {
  // Resolve params and searchParams
  const params = await props.params
  const searchParams = await props.searchParams

  // Extract and validate locale
  const validLocale: Locale = routing.locales.includes(params.locale as Locale) ? (params.locale as Locale) : (routing.defaultLocale as Locale)

  const { id } = params

  let entity: SerializedEntity | null = null
  let error: string | null = null
  const session = await auth()

  try {
    entity = await getEntity(id)
  } catch (e) {
    if (e instanceof Error) {
      if (e.name === 'EntityAccessDeniedError') {
        if (e.message.includes('Authentication required')) {
          redirect(`${ROUTES.LOGIN(validLocale)}?callbackUrl=${encodeURIComponent(miniAppAwareCallbackPath((await headers()).get('x-pathname'), ROUTES.ENTITY(id, validLocale)))}`)
        } else {
          redirect(ROUTES.UNAUTHORIZED(validLocale))
        }
      } else if (e.name === 'EntityNotFoundError') {
        return notFound()
      } else {
        error = "An unexpected error occurred. Please try again later."
      }
    } else {
      error = "An unexpected error occurred. Please try again later."
    }
  }

  // Ready to render

  const baseUrl = getSiteBaseUrl()
  const profile = entity
    ? entityDirectoryFields(entity as SerializedEntity & EntityDirectorySource)
    : null
  const effectiveClientSession =
    session ?? ({ expires: '2099-01-01T00:00:00.000Z' } as Session)

  return (
    <>
      {entity ? <EntityViewBeacon entityId={entity.id} locale={validLocale} /> : null}
      {entity && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Organization",
              "name": entity.name,
              "description": profile?.shortDescription || entity.fullDescription || entity.shortDescription,
              "url": `${baseUrl}${ROUTES.ENTITY(entity.id, validLocale)}`,
              ...(entity.website && { "sameAs": [entity.website] }),
              ...((profile?.cover || profile?.logo) && { "image": profile?.cover || profile?.logo }),
              ...(entity.type && { "category": entity.type }),
              "inLanguage": validLocale
            })
          }}
        />
      )}

      <Suspense fallback={
        <div className="flex justify-center items-center h-screen">
          <div className="animate-spin rounded-full h-32 w-32 border-t-2 border-b-2 border-gray-900"></div>
        </div>
      }>
        <SessionProvider session={effectiveClientSession}>
          <EntityDetailsWrapper
            initialEntity={entity}
            initialError={error}
            params={params}
            searchParams={searchParams}
            locale={validLocale}
          />
        </SessionProvider>
      </Suspense>
    </>
  )
}
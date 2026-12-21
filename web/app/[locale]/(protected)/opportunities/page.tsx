import type { Metadata } from 'next'
import type { Session } from 'next-auth'
import { getMessages, setRequestLocale } from 'next-intl/server'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { connection } from 'next/server'
import { auth } from '@/auth'
import { SessionProvider } from '@/features/auth/components/session-provider'
import { resolveSessionUserRole, UserRolesArray } from '@/features/auth/user-role'
import OpportunitiesWrapper from '@/components/wrappers/opportunities-wrapper'
import { withLocale } from '@/constants/routes'
import { catalogRedirectForTypes } from '@/features/opportunities/lib/opportunity-type-policy'
import { parseOpportunityListQuery } from '@/features/opportunities/lib/opportunity-search-params'
import { routing } from '@/i18n/routing'
import { redirect } from 'next/navigation'
import type { Locale } from '@/i18n/shared'
import type { LocalePageProps } from '@/utils/page-props'

/**
 * Opportunities Page - Server Component
 * - Ensures locale and SEO metadata are set up using Next.js and custom helpers
 * - Handles authentication, RBAC, and efficient data-fetching
 * - Implements robust error handling and safe defaults for pagination/filtering
 * - OpportunitiesWrapper is rendered as a server component
 * 
 * // TODO: Use Next.js 16 server actions for mutating logic when adding create/edit/delete features.
 * // TODO: Refactor to fully leverage React 19's Suspense and streaming for paginated/large dataset rendering:
 * //   - Move data-fetching to a suspending boundary (e.g. use React.lazy, Loading.js for skeleton/partial hydration)
 * //   - Convert OpportunitiesWrapper into a server component leveraging React 19 features (if not already).
 * //   - Use Next's partial prerendering or async server component props, if available and beneficial.
 */

/**
 * Generates SEO metadata for /opportunities based on detected locale.
 * Uses server-side detection to ensure correct i18n content for bots/crawlers.
 * 
 * // TODO: When Next.js supports static segment metadata per-locale, migrate to `export const metadata = {...}`
 */
function singleQueryToken(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (!value) return null
  const parts = value.split(',').map((part) => part.trim()).filter(Boolean)
  return parts.length === 1 ? parts[0] : null
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}): Promise<Metadata> {
  const { locale: localeParam } = await params

  // Check if the incoming locale is valid, fall back if not (supports SSR/SSG).
  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale

  // Set the detected/validated locale for downstream Next Intl localization.
  setRequestLocale(locale)

  const query = await searchParams
  const typeToken = singleQueryToken(query.types) ?? singleQueryToken(query.type)
  let path = 'opportunities.list'
  if (typeToken === 'civic_inquiry' || typeToken === 'urban_improvement') {
    const messages = await getMessages()
    const typed = (messages.seo as { opportunities?: Record<string, unknown> } | undefined)
      ?.opportunities?.[typeToken]
    if (typed && typeof typed === 'object') path = `opportunities.${typeToken}`
  }

  let count = 0
  try {
    const { getOpportunitiesForRole } = await import(
      '@/features/opportunities/services/get-opportunities'
    )
    const { UserRolesArray } = await import('@/features/auth/user-role')
    const result = await getOpportunitiesForRole({
      userRole: UserRolesArray.visitor,
      limit: 1000,
    })
    count = result.opportunities.length
  } catch {
    count = 0
  }

  // Public list: indexable. Count fills seo.json {{count}} so crawlers never see the token.
  return buildLocalizedMetadata({
    locale,
    path,
    pathname:
      path === 'opportunities.list' || !typeToken
        ? '/opportunities'
        : `/opportunities?types=${encodeURIComponent(typeToken)}`,
    variables: { count },
    robots: { index: true, follow: true },
  })
}

export default async function OpportunitiesPage(props: LocalePageProps<{}>) {
  // MOCK CODE, TODO: Replace with production-ready database/session provider
  // - Remove direct connection() call if serverless
  // - Integrate with new Next.js 16 Data Cache or App Router DB/session API
  // - Refactor to avoid await on every rendering for performance
  await connection() // MOCK CODE, TODO: 1) Replace this with serverless/session lifecycle helpers. 2) Support per-request DB caching via Next16. 3) Remove/block on demand connection in large scale.

  // Extract and resolve locale and search params provided via Next.js context (typed)
  const params = await props.params
  const searchParams = await props.searchParams

  // Ensure the locale is acceptable and fallback to default if not present/invalid
  const locale: Locale = routing.locales.includes(params.locale as Locale)
    ? (params.locale as Locale)
    : (routing.defaultLocale as Locale)

  const normalizedSearchParams: Record<string, unknown> = {
    ...(searchParams as Record<string, unknown>),
  }
  if (!normalizedSearchParams.types && normalizedSearchParams.type) {
    normalizedSearchParams.types = normalizedSearchParams.type
  }
  const catalogPath = catalogRedirectForTypes(
    parseOpportunityListQuery(normalizedSearchParams).types,
  )
  if (catalogPath) {
    redirect(withLocale(locale, catalogPath))
  }

  // Resolve optional user session (public visitors default to 'visitor' role)
  const session = await auth()
  const userRole = session?.user
    ? resolveSessionUserRole(session.user.role)
    : UserRolesArray.visitor

  // Parse pagination and filtering variables from query params (safe defaults)
  const limit = Number(searchParams.limit ?? '20')
  const startAfter = typeof searchParams.startAfter === 'string' ? searchParams.startAfter : undefined

  // Initialize opportunity results and error state
  let initialOpportunities: any[] = []
  let initialError: string | null = null
  let lastVisible: string | null = null

  try {
    // Dynamically import the RBAC-aware query logic for this user role
    // - Enables tree-shaking and future code-splitting for custom role logic
    // - Can be refactored to a server action in Next 16
    const { searchOpportunities } = await import('@/features/opportunities/services/search-opportunities')

    if (!normalizedSearchParams.categories && normalizedSearchParams.category) {
      normalizedSearchParams.categories = normalizedSearchParams.category
    }

    const parsed = parseOpportunityListQuery(normalizedSearchParams)
    const result = await searchOpportunities({
      ...parsed,
      userRole,
      userId: session?.user?.id,
      limit,
      startAfter,
    })
    initialOpportunities = result.opportunities
    lastVisible = result.lastVisible
  } catch (error) {
    // Gracefully handle and report backend/query errors
    // TODO: Improve error surface for i18n and client reporting (see React 19 Error Boundaries)
    console.error('OpportunitiesPage: Failed to load opportunities', error)
    initialError = 'Failed to load opportunities. Please try again.'
  }

  const effectiveClientSession =
    session ?? ({ expires: '2099-01-01T00:00:00.000Z' } as Session)

  // Render OpportunitiesWrapper as a server/async component
  // TODO: Migrate OpportunitiesWrapper to use React 19's streaming (e.g. Loading.js for skeleton), if large lists
  // TODO: With Next 16, opportunities queries can be inside a <Suspense> boundary for streaming UI.
  return (
    <SessionProvider session={effectiveClientSession}>
      <OpportunitiesWrapper
        locale={locale}
        searchParams={searchParams}
        initialOpportunities={initialOpportunities}
        initialError={initialError}
        lastVisible={lastVisible}
        initialLimit={limit}
      />
    </SessionProvider>
  )
}

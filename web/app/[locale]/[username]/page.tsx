import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { LocalePageProps } from '@/utils/page-props'
import { setRequestLocale, getTranslations } from 'next-intl/server'
import { routing } from '@/i18n/routing'
import type { Locale } from '@/i18n/shared'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { auth } from '@/auth'
import {
  getUserByUsername,
  projectPublicPersonalPage,
} from '@/features/auth/services/get-user-by-username'
import {
  hasMemberPrivileges,
  hasRoleAtLeast,
  resolveSessionUserRole,
  UserRolesArray,
} from '@/features/auth/user-role'
import {
  acceptsProfileDms,
  normalizePublicProfileMedia,
  personalPageMediaVisible,
  showNftListings,
} from '@/features/auth/lib/personal-page-sections'
import { maybePrivatePersonalPageShell } from '@/features/auth/lib/personal-page-route-gate'
import {
  hasBlockedUser,
} from '@/features/auth/services/user-blocklist'
import { isDirectMessagingBlockedBetween } from '@/features/auth/services/user-blocklist-lib'
import { recordPersonalPageView } from '@/features/analytics/lib/personal-page-analytics'
import UserProfileWrapper from '@/components/wrappers/user-profile-wrapper'
import { MessageUserButton } from '@/features/auth/components/message-user-button'
import { BlockUserButton } from '@/features/auth/components/block-user-button'
import { PublicProfileSections } from '@/features/auth/components/public-profile-sections'
import ProfileListings from '@/features/nft-market/components/profile-listings'
import { getNftMarketListings } from '@/features/nft-market/services/listing-query'
import { isMemberCollectionsEnabled, isNftMarketplaceEnabled } from '@/features/nft-gates/config'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/constants/routes'
import Image from 'next/image'
import { CurtainPageProvider } from '@/features/curtain/components/curtain-page-context'
import { listProfilePlaylistsForOwner } from '@/features/mood-player/service'
import { PublicProfilePlaylists } from '@/features/mood-player/components/public-profile-playlists'
import { getMyArticles } from '@/features/news/services/news-service'
import { NewsCard } from '@/features/news/components/news-card'
import { canViewNewsArticle } from '@/features/news/lib/news-visibility-filter'

type PublicProfileParams = { username: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; username: string }>
}): Promise<Metadata> {
  const { locale: localeParam, username } = await params

  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale

  setRequestLocale(locale)

  const user = await getUserByUsername(username)
  if (!user) {
    return {}
  }

  const handle = user.username || username

  if (!user.publicProfile) {
    return {
      title: `@${handle}`,
      description: `Contact @${handle}`,
      robots: { index: false, follow: false },
    }
  }

  const projected = projectPublicPersonalPage(user)
  const displayName = projected.name || handle
  const description = projected.bio || `${displayName} on Ring Platform`

  return buildLocalizedMetadata({
    locale,
    path: 'profile.user',
    pathname: `/${encodeURIComponent(username)}`,
    variables: { username: displayName, description },
    fallback: {
      title: `${displayName} | Profile`,
      description,
    },
  })
}

export default async function PublicProfilePage(
  props: LocalePageProps<PublicProfileParams>,
) {
  const params = await props.params
  const searchParams = props.searchParams ? await props.searchParams : {}

  const validLocale: Locale = routing.locales.includes(params.locale as Locale)
    ? (params.locale as Locale)
    : routing.defaultLocale

  setRequestLocale(validLocale)

  const username = params.username
  const asRaw = (searchParams as Record<string, string | string[] | undefined>).as
  const asValue = Array.isArray(asRaw) ? asRaw[0] : asRaw
  const asVisitor = asValue === 'visitor'

  const user = await getUserByUsername(username)
  if (!user) return notFound()

  const profileUsername = user.username || username
  const session = await auth()
  const isOwner = Boolean(session?.user?.id && session.user.id === user.id)
  const visitorRole = resolveSessionUserRole(session?.user?.role as string)
  const dmsOk = acceptsProfileDms(user.acceptProfileDms)

  let messagingBlocked = false
  if (session?.user?.id && !isOwner) {
    messagingBlocked = await isDirectMessagingBlockedBetween(session.user.id, user.id)
  }
  const contactAllowed = dmsOk && !messagingBlocked

  const canContact =
    Boolean(session?.user?.id) &&
    !isOwner &&
    contactAllowed &&
    hasRoleAtLeast(visitorRole, UserRolesArray.subscriber)

  const privateShell = await maybePrivatePersonalPageShell({
    user,
    session,
    locale: validLocale,
    username,
    surface: 'profile',
  })
  if (privateShell) return privateShell

  const viewAsVisitor = isOwner && asVisitor
  const showOwnerChrome = isOwner && !viewAsVisitor

  const projected = projectPublicPersonalPage(user)
  const media = normalizePublicProfileMedia(user.publicProfileMedia)
  const master = Boolean(user.publicProfile)
  const showPlayer = personalPageMediaVisible(media, 'player', master)
  const showGames = personalPageMediaVisible(media, 'games', master)
  const showGallery = personalPageMediaVisible(media, 'gallery', master)
  const nftOn = showNftListings(user.publicProfileNftListings)

  const ownerRole = visitorRole
  const showCreateCta =
    showOwnerChrome && isMemberCollectionsEnabled() && hasMemberPrivileges(ownerRole)
  const showSellCta = showOwnerChrome && isNftMarketplaceEnabled()
  const initialListings = nftOn
    ? await getNftMarketListings({
        sellerUsername: profileUsername,
        status: 'active',
        limit: 12,
      })
    : null

  void (async () => {
    if (isOwner) return
    await recordPersonalPageView({
      username: profileUsername,
      profileUserId: user.id,
      locale: validLocale,
      path: `/${validLocale}/${profileUsername}`,
    })
  })().catch(() => undefined)

  const t = await getTranslations('modules.profile')
  const profilePlaylists = await listProfilePlaylistsForOwner(user.id)
  const initiallyBlocked =
    session?.user?.id && !isOwner ? await hasBlockedUser(user.id) : false
  const showGuestMessageCta = !session?.user?.id && contactAllowed && !viewAsVisitor

  // Published news by this user — existing one-per-row NewsCard widget.
  // blog-only posts stay on the blog surface (/{username}/{slug}); the rest
  // honor the visitor visibility ladder.
  let authorNews: Awaited<ReturnType<typeof getMyArticles>>['data'] = []
  try {
    const newsResult = await getMyArticles(user.id, { status: 'published', limit: 6 })
    authorNews = (newsResult.data ?? [])
      .filter((article) => article.visibility !== 'blog-only')
      .filter((article) =>
        canViewNewsArticle(article, {
          userRole: isOwner && !viewAsVisitor ? session?.user?.role as string : visitorRole,
          userId: session?.user?.id,
        }),
      )
  } catch {
    authorNews = []
  }

  return (
    <CurtainPageProvider authorUserId={user.id} pageKind="profile">
    <UserProfileWrapper locale={validLocale} username={username}>
      <div className="mx-auto max-w-4xl px-4">
        {showOwnerChrome ? (
          <div className="mb-4 flex flex-wrap gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href={`${ROUTES.PUBLIC_PROFILE(profileUsername, validLocale)}?as=visitor`}>
                {t('viewAsVisitor') || 'View as visitor'}
              </Link>
            </Button>
          </div>
        ) : null}
        {viewAsVisitor ? (
          <div className="mb-4">
            <Button asChild variant="outline" size="sm">
              <Link href={ROUTES.PUBLIC_PROFILE(profileUsername, validLocale)}>
                {t('exitVisitorPreview') || 'Exit visitor preview'}
              </Link>
            </Button>
          </div>
        ) : null}

        <div className="flex items-center gap-4">
          {projected.photoURL && (
            <Image
              src={projected.photoURL}
              alt={projected.name || projected.username || username}
              className="h-20 w-20 rounded-full"
              width={80}
              height={80}
            />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold">
                {projected.name || projected.username || username}
              </h1>
              {!viewAsVisitor ? (
                <MessageUserButton
                  targetUserId={user.id}
                  targetUserName={projected.name || projected.username}
                  locale={validLocale}
                  acceptProfileDms={contactAllowed}
                />
              ) : null}
              {showGuestMessageCta ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={ROUTES.LOGIN(validLocale)}>
                    {t('signInToMessage') || 'Sign in to message'}
                  </Link>
                </Button>
              ) : null}
              {session?.user?.id && !isOwner && !viewAsVisitor ? (
                <BlockUserButton
                  targetUserId={user.id}
                  initiallyBlocked={initiallyBlocked}
                />
              ) : null}
              {showPlayer ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={ROUTES.PUBLIC_PROFILE_PLAYER(profileUsername, validLocale)}>
                    {t('publicNavPlayer') || 'Player'}
                  </Link>
                </Button>
              ) : null}
              {showGames ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={ROUTES.PUBLIC_PROFILE_GAMES(profileUsername, validLocale)}>
                    {t('publicNavGames') || 'Games'}
                  </Link>
                </Button>
              ) : null}
              {showGallery ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={ROUTES.PUBLIC_PROFILE_IMG(profileUsername, validLocale)}>
                    {t('publicNavGallery') || 'Gallery'}
                  </Link>
                </Button>
              ) : null}
              {showOwnerChrome ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={ROUTES.PROFILE_SONGS(validLocale)}>
                    {t('publicNavManageSongs') || 'Manage songs'}
                  </Link>
                </Button>
              ) : null}
            </div>
            {projected.username ? (
              <p className="text-muted-foreground">@{projected.username}</p>
            ) : null}
          </div>
        </div>

        <PublicProfilePlaylists
          playlists={profilePlaylists}
          username={profileUsername}
          locale={validLocale}
          title={t('publicPlaylistsTitle')}
          songCountLabel={(count) => t('publicPlaylistSongCount', { count })}
        />

        <PublicProfileSections
          user={projected}
          canContact={canContact}
          isOwner={isOwner}
          isAuthenticated={Boolean(session?.user?.id)}
          visitorPreview={viewAsVisitor}
          visitorName={session?.user?.name || ''}
          visitorEmail={session?.user?.email || ''}
          signInHref={ROUTES.LOGIN(validLocale)}
        />

        {authorNews.length > 0 ? (
          <section className="mt-10">
            <h2 className="text-xl font-medium">{t('authorNews') || 'News'}</h2>
            <div className="mt-4 space-y-6">
              {authorNews.map((article) => (
                <NewsCard
                  key={article.id}
                  article={article}
                  locale={validLocale}
                />
              ))}
            </div>
          </section>
        ) : null}

        {nftOn && initialListings ? (
          <section className="mt-10">
            <h2 className="text-xl font-medium">{t('nftsForSale') || 'NFTs for sale'}</h2>
            <div className="mt-4">
              <ProfileListings
                username={profileUsername}
                locale={validLocale}
                initialPage={initialListings}
              />
            </div>
          </section>
        ) : null}

        {showOwnerChrome && (showSellCta || showCreateCta) ? (
          <section className="mt-10">
            <h2 className="text-xl font-medium">
              {t('nftExhibition') || 'NFT Exhibition'}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {t('nftExhibitionHint') ||
                'Sell verified KEYS gates or create on-platform member collections.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {showSellCta ? (
                <Button asChild>
                  <Link href={ROUTES.NFT_MARKET_SELL(validLocale)}>
                    {t('sellKeysGate') || 'Sell KEYS gate'}
                  </Link>
                </Button>
              ) : null}
              {showCreateCta ? (
                <Button asChild variant="outline">
                  <Link href={ROUTES.NFT_CREATE(validLocale)}>
                    {t('createMint') || 'Create / mint'}
                  </Link>
                </Button>
              ) : null}
              <Button asChild variant="ghost">
                <Link href={ROUTES.NFT_MARKET(validLocale)}>
                  {t('browseMarket') || 'Browse market'}
                </Link>
              </Button>
            </div>
          </section>
        ) : null}
      </div>
    </UserProfileWrapper>
    </CurtainPageProvider>
  )
}

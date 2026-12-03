import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { HeartHandshake, ExternalLink, Heart, Code2, Users, Server } from 'lucide-react'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { withLocalePath } from '@/lib/hreflang'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { routing } from '@/i18n/routing'
import type { Locale } from '@/i18n/shared'
import { PayPalDonateButton } from '@/features/support/paypal-donate-button'
import {
  getSupportGithubRepoUrl,
  getSupportHostingHref,
  getSupportPaypalFallbackUrl,
  getSupportPaypalHostedButtonId,
} from '@/features/support/config'
import { isSupportEnabled } from '@/lib/ring-config-core'

function resolvePageLocale(localeParam: string): Locale {
  return routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale: localeParam } = await params
  const locale = resolvePageLocale(localeParam)
  if (!isSupportEnabled()) notFound()
  setRequestLocale(locale)
  const t = await getTranslations({ locale, namespace: 'support' })
  return buildLocalizedMetadata({
    locale,
    path: 'support',
    pathname: '/support',
    fallback: { title: t('metaTitle'), description: t('metaDescription') },
  })
}

export default async function SupportPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: localeParam } = await params
  const locale = resolvePageLocale(localeParam)
  if (!isSupportEnabled()) notFound()
  setRequestLocale(locale)
  const t = await getTranslations({ locale, namespace: 'support' })
  const paypalButtonId = getSupportPaypalHostedButtonId()
  const paypalFallbackUrl = paypalButtonId ? getSupportPaypalFallbackUrl(paypalButtonId) : null
  const hostingHref = getSupportHostingHref()
  const githubRepoUrl = getSupportGithubRepoUrl()

  const ways = [
    {
      icon: Server,
      href: hostingHref,
      external: /^https?:\/\//i.test(hostingHref),
      title: t('ways.hosting.title'),
      description: t('ways.hosting.description'),
    },
    {
      icon: Code2,
      href: githubRepoUrl,
      external: true,
      title: t('ways.selfhost.title'),
      description: t('ways.selfhost.description'),
    },
    {
      icon: Users,
      href: withLocalePath(locale, '/docs'),
      external: false,
      title: t('ways.community.title'),
      description: t('ways.community.description'),
    },
  ]

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12">
      <header className="text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-purple-500 to-violet-600 shadow-lg">
          <HeartHandshake className="h-8 w-8 text-white" />
        </div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t('title')}</h1>
      </header>

      <Card className="mt-8 border-purple-200/50 dark:border-purple-800/50">
        <CardContent className="space-y-4 pt-6">
          <p>{t('intro')}</p>
          <p>{t('funding')}</p>
          <p className="flex gap-2">
            <Heart className="mt-1 h-4 w-4 shrink-0 text-purple-500" />
            <span>{t('recipient')}</span>
          </p>
          <div className="flex flex-col items-start gap-3 pt-2 sm:flex-row sm:items-center">
            {paypalButtonId ? (
              <>
                <PayPalDonateButton
                  hostedButtonId={paypalButtonId}
                  alt={t('donateButtonAlt')}
                  title={t('donateButtonTitle')}
                />
                {paypalFallbackUrl ? (
                  <p className="text-sm text-[var(--color-contrast-medium)]">
                    {t.rich('fallback', {
                      link: (chunks) => (
                        <a
                          href={paypalFallbackUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-2 hover:text-purple-600"
                        >
                          {chunks}
                        </a>
                      ),
                    })}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-[var(--color-contrast-medium)]">{t('donateHint', { email: t('donateEmail') })}</p>
            )}
          </div>
        </CardContent>
      </Card>

      <section className="mt-8">
        <h2 className="mb-4 text-xl font-semibold">{t('otherWaysTitle')}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {ways.map((way) => (
            <Card key={way.title} className="transition-shadow hover:shadow-md">
              <CardHeader className="pb-2">
                <way.icon className="mb-2 h-6 w-6 text-[var(--color-contrast-medium)]" />
                <CardTitle className="text-base">{way.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-[var(--color-contrast-medium)]">{way.description}</p>
                {way.external ? (
                  <Button asChild variant="outline" size="sm" className="mt-3">
                    <a href={way.href} target="_blank" rel="noopener noreferrer" aria-label={way.title}>
                      → <ExternalLink className="ml-1 h-3 w-3" />
                    </a>
                  </Button>
                ) : (
                  <Button asChild variant="outline" size="sm" className="mt-3">
                    <Link href={way.href} aria-label={way.title}>
                      →
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <p className="mt-10 text-center text-sm text-[var(--color-contrast-medium)]">{t('closing')}</p>
    </div>
  )
}

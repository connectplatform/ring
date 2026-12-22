import fs from 'fs'
import type { Metadata } from 'next'
import { connection } from 'next/server'
import { notFound } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'
import { Link, toAppHref } from '@/i18n/routing'
import { buildMessages } from '@/lib/i18n'
import { routing } from '@/i18n/routing'
import type { Locale } from '@/i18n/shared'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { ROUTES } from '@/constants/routes'
import { resolveDocFilePath } from '@/lib/docs/docs-path'
import AboutWrapper from '@/components/wrappers/about-wrapper'
import { cn } from '@/lib/utils'
import {
  DavinciGlassChip,
  davinciBeamInnerSurface,
  davinciCtaPrimary,
  davinciGlassSurface,
} from '@/lib/ui/davinci'

const INSET = 'px-4 sm:px-5 lg:px-6'
const BAND_Y = 'py-12 sm:py-14 lg:py-16'

const iconCircle =
  'mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-[color-mix(in_oklch,var(--davinci-beam)_28%,transparent)] bg-[color-mix(in_oklch,var(--davinci-beam)_10%,transparent)]'

type Props = {
  params: Promise<{ locale: string }>
}

type Msg = Record<string, any>

const FEATURE_KEYS = [
  'entities',
  'opportunities',
  'store',
  'news',
  'messages',
  'docs',
] as const

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: localeParam } = await params
  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale
  setRequestLocale(locale)
  return buildLocalizedMetadata({
    locale,
    path: 'intro',
    pathname: '/intro',
  })
}

export default async function IntroPage({ params }: Props) {
  await connection()

  const { locale: localeParam } = await params
  if (!routing.locales.includes(localeParam as Locale)) {
    notFound()
  }
  const locale = localeParam as Locale
  setRequestLocale(locale)

  const messages = await buildMessages(locale)
  const t = (messages.intro || {}) as Msg
  const featuresHubPath = resolveDocFilePath(locale, ['features']).filePath
  const featuresHub = Boolean(featuresHubPath && fs.existsSync(featuresHubPath))
  const featuresHref = featuresHub ? ROUTES.DOCS_FEATURES(locale) : ROUTES.DOCS(locale)

  return (
    <AboutWrapper locale={locale}>
      <div className="w-full min-w-0">
        <section className={cn('relative overflow-hidden text-center', BAND_Y)}>
          <div
            className="pointer-events-none absolute inset-0 bg-[color-mix(in_oklch,var(--davinci-beam)_8%,transparent)]"
            aria-hidden
          />
          <div className={cn('relative mx-auto max-w-4xl space-y-6', INSET)}>
            <DavinciGlassChip>{t.badge}</DavinciGlassChip>
            <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl md:text-5xl">
              {t.hero?.title}
            </h1>
            <p className="mx-auto max-w-3xl text-base leading-relaxed text-muted-foreground sm:text-lg md:text-xl">
              {t.hero?.subtitle}
            </p>
          </div>
        </section>

        <section className={cn(BAND_Y, INSET)}>
          <div className="mx-auto max-w-5xl">
            <div className="mb-8 text-center">
              <h2 className="mb-3 text-2xl font-bold sm:text-3xl">{t.features?.title}</h2>
              <p className="mx-auto max-w-3xl text-base text-muted-foreground sm:text-lg">
                {t.features?.subtitle}
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {FEATURE_KEYS.map((key) => (
                <div key={key} className={cn(davinciGlassSurface, davinciBeamInnerSurface, 'p-4')}>
                  <div className={iconCircle}>
                    <span className="text-sm font-semibold text-[var(--davinci-beam)]" aria-hidden>
                      {t.features?.[key]?.mark}
                    </span>
                  </div>
                  <h3 className="mb-2 text-center text-base font-semibold sm:text-lg">
                    {t.features?.[key]?.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {t.features?.[key]?.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          className={cn(
            BAND_Y,
            'bg-[color-mix(in_oklch,var(--davinci-glass-bg)_80%,hsl(var(--muted)))]',
          )}
        >
          <div className={cn('mx-auto max-w-2xl text-center', INSET)}>
            <h2 className="mb-3 text-2xl font-bold sm:text-3xl">{t.cta?.title}</h2>
            <p className="mb-8 text-base text-muted-foreground sm:text-lg">{t.cta?.subtitle}</p>
            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href={toAppHref(featuresHref)}
                className={cn(
                  davinciCtaPrimary,
                  'inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold sm:text-base',
                )}
              >
                {t.cta?.features}
              </Link>
              <Link
                href={toAppHref(ROUTES.DOCS(locale))}
                className={cn(
                  davinciGlassSurface,
                  'inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold sm:text-base',
                )}
              >
                {t.cta?.docs}
              </Link>
              <Link
                href={toAppHref(ROUTES.ABOUT(locale))}
                className={cn(
                  davinciGlassSurface,
                  'inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold sm:text-base',
                )}
              >
                {t.cta?.about}
              </Link>
            </div>
          </div>
        </section>
      </div>
    </AboutWrapper>
  )
}

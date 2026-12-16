import { connection } from 'next/server'
import { Suspense } from 'react'
import Link from 'next/link'
import type { Metadata } from 'next'
import { setRequestLocale, getTranslations } from 'next-intl/server'
import { auth } from '@/auth'
import { ROUTES, withLocale } from '@/constants/routes'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { isValidLocale, defaultLocale, type Locale } from '@/i18n/shared'
import { SchoolShell, INSET, BAND_Y } from '@/features/school/school-shell'
import { LoginGateCta } from '@/features/school/login-gate-cta'
import { SchoolCourseForm } from '@/features/school/school-author-forms'
import { canAuthorSchoolCourse } from '@/features/school/school-access'
import { getEnrollment, listPublishedCourses, pickLocale } from '@/features/school/school-service'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale: localeParam } = await params
  const locale = isValidLocale(localeParam) ? localeParam : defaultLocale
  setRequestLocale(locale)
  const t = await getTranslations('modules.messenger')
  return buildLocalizedMetadata({
    locale,
    path: 'school',
    pathname: '/school',
    fallback: { title: t('school.seo.title'), description: t('school.seo.description') },
  })
}

export default async function SchoolPage(props: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ entity?: string }>
}) {
  const params = await props.params
  const searchParams = await props.searchParams
  const locale = isValidLocale(params.locale) ? params.locale : defaultLocale
  setRequestLocale(locale)
  return (
    <Suspense fallback={<p className={INSET}>...</p>}>
      <Body locale={locale} entityId={searchParams.entity} />
    </Suspense>
  )
}

async function Body({ locale, entityId }: { locale: Locale; entityId?: string }) {
  await connection()
  const t = await getTranslations('modules.messenger')
  const session = await auth()
  const userId = session?.user?.id
  const role = (session?.user as { role?: string } | undefined)?.role
  let missing = false
  let courses: Awaited<ReturnType<typeof listPublishedCourses>> = []
  try {
    courses = await listPublishedCourses()
  } catch {
    missing = true
  }
  const author = userId ? await canAuthorSchoolCourse(userId, role, entityId || null) : false
  const loginHref = `${ROUTES.LOGIN(locale)}?callbackUrl=${encodeURIComponent(withLocale(locale, '/school'))}`
  const cards = []
  for (const course of courses) {
    const enrollment = userId ? await getEnrollment(course.id, userId) : null
    cards.push({ course, enrolled: Boolean(enrollment) })
  }

  return (
    <SchoolShell>
      <header className={`${BAND_Y} ${INSET} space-y-2`}>
        <h1 className="text-2xl font-bold">{t('school.title')}</h1>
        <p className="text-muted-foreground">{t('school.lead')}</p>
        <Link className="text-sm underline" href={withLocale(locale, '/news')}>{t('school.library')}</Link>
      </header>
      {missing ? <p className={`${INSET} text-sm`}>{t('school.missingTables')}</p> : null}
      {!userId ? <div className={INSET}><LoginGateCta loginHref={loginHref} label={t('school.login')} /></div> : null}
      <section className={`${INSET} grid gap-4`}>
        {cards.map(({ course, enrolled }) => (
            <article key={course.id} className="rounded-xl border p-4">
              <p className="text-xs uppercase text-muted-foreground">{t(`school.visibility.${course.visibility}`)}</p>
              <h2 className="text-lg font-semibold">
                <Link href={withLocale(locale, `/school/${course.slug}`)}>{pickLocale(course.title, locale)}</Link>
              </h2>
              <p className="text-sm text-muted-foreground">{pickLocale(course.summary, locale)}</p>
              {enrolled ? <p className="text-xs">{t('school.enrolled')}</p> : null}
            </article>
          ))}
      </section>
      {author ? <div className={`${BAND_Y} ${INSET}`}><SchoolCourseForm /></div> : null}
    </SchoolShell>
  )
}

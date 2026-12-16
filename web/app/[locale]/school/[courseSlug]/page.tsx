import { Suspense } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import type { Metadata } from 'next'
import { setRequestLocale, getTranslations } from 'next-intl/server'
import { auth } from '@/auth'
import { ROUTES, withLocale } from '@/constants/routes'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { isValidLocale, defaultLocale, type Locale } from '@/i18n/shared'
import { SchoolShell, INSET, BAND_Y } from '@/features/school/school-shell'
import { LoginGateCta } from '@/features/school/login-gate-cta'
import { MemberUpgradeGate } from '@/components/membership/member-upgrade-gate'
import {
  SchoolEnrollForm,
  SchoolLessonForm,
  SchoolQuizForm,
  SchoolSessionForm,
} from '@/features/school/school-author-forms'
import { canAuthorSchoolCourse, hasSchoolMemberAccess } from '@/features/school/school-access'
import {
  getCourseBySlug,
  getEnrollment,
  listClasses,
  listLessons,
  listQuizzes,
  pickLocale,
} from '@/features/school/school-service'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; courseSlug: string }>
}): Promise<Metadata> {
  const { locale: localeParam, courseSlug } = await params
  const locale = isValidLocale(localeParam) ? localeParam : defaultLocale
  setRequestLocale(locale)
  const t = await getTranslations('modules.messenger')
  return buildLocalizedMetadata({
    locale,
    path: 'school',
    pathname: `/school/${courseSlug}`,
    fallback: { title: t('school.seo.title'), description: t('school.seo.description') },
  })
}

export default async function CoursePage(props: { params: Promise<{ locale: string; courseSlug: string }> }) {
  const params = await props.params
  const locale = isValidLocale(params.locale) ? params.locale : defaultLocale
  setRequestLocale(locale)
  return (
    <Suspense fallback={<p className={INSET}>...</p>}>
      <Body locale={locale} courseSlug={params.courseSlug} />
    </Suspense>
  )
}

async function Body({ locale, courseSlug }: { locale: Locale; courseSlug: string }) {
  await connection()
  const t = await getTranslations('modules.messenger')
  const course = await getCourseBySlug(courseSlug).catch(() => null)
  if (!course || !course.published) notFound()
  const session = await auth()
  const userId = session?.user?.id
  const role = (session?.user as { role?: string } | undefined)?.role
  const path = withLocale(locale, `/school/${course.slug}`)
  const loginHref = `${ROUTES.LOGIN(locale)}?callbackUrl=${encodeURIComponent(path)}`
  if (!userId) {
    return (
      <SchoolShell>
        <header className={`${BAND_Y} ${INSET}`}>
          <h1 className="text-2xl font-bold">{pickLocale(course.title, locale)}</h1>
          <p className="mt-2 text-muted-foreground">{pickLocale(course.summary, locale)}</p>
        </header>
        <div className={INSET}><LoginGateCta loginHref={loginHref} label={t('school.login')} /></div>
      </SchoolShell>
    )
  }
  const member = await hasSchoolMemberAccess(userId, role)
  const enrollment = await getEnrollment(course.id, userId)
  const author =
    course.authorUserId === userId || (await canAuthorSchoolCourse(userId, role, course.entityId))
  const lessons = await listLessons(course.id)
  const quizzes = await listQuizzes(course.id)
  const classes = await listClasses(course.id)
  const lockedMember = course.visibility === 'member' && !member && !author && !enrollment
  const needsPay = course.visibility === 'enrolled' && !enrollment && !author

  return (
    <SchoolShell>
      <header className={`${BAND_Y} ${INSET} space-y-2`}>
        <h1 className="text-2xl font-bold">{pickLocale(course.title, locale)}</h1>
        <p className="text-muted-foreground">{pickLocale(course.summary, locale)}</p>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link className="underline" href={withLocale(locale, `/school/${course.slug}/grades`)}>{t('school.nav.grades')}</Link>
          <Link className="underline" href={withLocale(locale, `/school/${course.slug}/live`)}>{t('school.nav.live')}</Link>
        </div>
      </header>
      {lockedMember ? (
        <div className={INSET}><MemberUpgradeGate returnTo={path} /></div>
      ) : null}
      {needsPay ? (
        <div className={`${INSET} space-y-3`}>
          <p>{t('school.pay')}</p>
          {course.storeProductId ? (
            <Link className="underline" href={withLocale(locale, '/store')}>{t('school.store')}</Link>
          ) : null}
          <SchoolEnrollForm courseSlug={course.slug} />
        </div>
      ) : null}
      {!lockedMember && !needsPay && !enrollment && course.visibility !== 'enrolled' ? (
        <div className={INSET}><SchoolEnrollForm courseSlug={course.slug} /></div>
      ) : null}
      <section className={`${INSET} space-y-3`}>
        <h2 className="text-lg font-semibold">{t('school.lessons')}</h2>
        {lessons.map((lesson) => (
          <Link key={lesson.id} className="block rounded border p-3" href={withLocale(locale, `/school/${course.slug}/lessons/${lesson.slug}`)}>
            {pickLocale(lesson.title, locale)}
          </Link>
        ))}
        <h2 className="text-lg font-semibold">{t('school.quizzes')}</h2>
        {quizzes.map((quiz) => (
          <Link key={quiz.id} className="block rounded border p-3" href={withLocale(locale, `/school/${course.slug}/quiz/${quiz.id}`)}>
            {pickLocale(quiz.title, locale)}
          </Link>
        ))}
        {classes[0]?.conversationId ? (
          <Link className="underline" href={withLocale(locale, `/school/${course.slug}/live`)}>{t('school.nav.chat')}</Link>
        ) : null}
      </section>
      {author ? (
        <div className={`${BAND_Y} ${INSET} grid gap-4`}>
          <SchoolLessonForm courseSlug={course.slug} />
          <SchoolSessionForm courseSlug={course.slug} />
          <SchoolQuizForm courseSlug={course.slug} />
        </div>
      ) : null}
    </SchoolShell>
  )
}

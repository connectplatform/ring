import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import Link from 'next/link'
import { setRequestLocale, getTranslations } from 'next-intl/server'
import { auth } from '@/auth'
import { ROUTES, withLocale } from '@/constants/routes'
import { isValidLocale, defaultLocale, type Locale } from '@/i18n/shared'
import { SchoolShell, INSET, BAND_Y } from '@/features/school/school-shell'
import { LoginGateCta } from '@/features/school/login-gate-cta'
import { hasSchoolMemberAccess } from '@/features/school/school-access'
import {
  getCourseBySlug,
  getEnrollment,
  getLesson,
  listClasses,
  listQuizzes,
  pickLocale,
} from '@/features/school/school-service'
import { EmbeddedConversation } from '@/features/chat/components/embedded-conversation'

export default async function LessonPage(props: {
  params: Promise<{ locale: string; courseSlug: string; lessonSlug: string }>
}) {
  const params = await props.params
  const locale = isValidLocale(params.locale) ? params.locale : defaultLocale
  setRequestLocale(locale)
  return (
    <Suspense fallback={<p className={INSET}>...</p>}>
      <Body locale={locale} courseSlug={params.courseSlug} lessonSlug={params.lessonSlug} />
    </Suspense>
  )
}

async function Body({
  locale,
  courseSlug,
  lessonSlug,
}: {
  locale: Locale
  courseSlug: string
  lessonSlug: string
}) {
  await connection()
  const t = await getTranslations('modules.messenger')
  const course = await getCourseBySlug(courseSlug).catch(() => null)
  if (!course) notFound()
  const lesson = await getLesson(course.id, lessonSlug)
  if (!lesson) notFound()
  const session = await auth()
  const userId = session?.user?.id
  const path = withLocale(locale, `/school/${course.slug}/lessons/${lesson.slug}`)
  if (!userId) {
    return (
      <SchoolShell>
        <div className={INSET}>
          <LoginGateCta loginHref={`${ROUTES.LOGIN(locale)}?callbackUrl=${encodeURIComponent(path)}`} label={t('school.login')} />
        </div>
      </SchoolShell>
    )
  }
  const role = (session?.user as { role?: string } | undefined)?.role
  const member = await hasSchoolMemberAccess(userId, role)
  const enrollment = await getEnrollment(course.id, userId)
  const allowed =
    course.authorUserId === userId ||
    course.visibility === 'public' ||
    (course.visibility === 'member' && member) ||
    Boolean(enrollment)
  if (!allowed) notFound()
  const quizzes = (await listQuizzes(course.id)).filter((quiz) => quiz.lessonId === lesson.id)
  const classes = await listClasses(course.id)
  const conversationId = classes.find((row) => row.conversationId)?.conversationId || null
  const video = lesson.videoFilebaseKey
    ? lesson.videoFilebaseKey.startsWith('http')
      ? lesson.videoFilebaseKey
      : `${String(process.env.RINGBASE_PUBLIC_URL || '').replace(/\/$/, '')}/${lesson.videoFilebaseKey}`
    : ''

  return (
    <SchoolShell>
      <article className={`${BAND_Y} ${INSET} space-y-4`}>
        <h1 className="text-2xl font-bold">{pickLocale(lesson.title, locale)}</h1>
        <p className="whitespace-pre-wrap">{pickLocale(lesson.body, locale)}</p>
        {video ? <video className="w-full rounded-xl" controls src={video} /> : null}
        {quizzes.map((quiz) => (
          <Link key={quiz.id} className="underline" href={withLocale(locale, `/school/${course.slug}/quiz/${quiz.id}`)}>
            {pickLocale(quiz.title, locale)}
          </Link>
        ))}
      </article>
      {conversationId ? (
        <div className={`${INSET} h-[28rem]`}>
          <EmbeddedConversation conversationId={conversationId} userId={userId} />
        </div>
      ) : null}
    </SchoolShell>
  )
}

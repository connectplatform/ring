import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { setRequestLocale, getTranslations } from 'next-intl/server'
import { auth } from '@/auth'
import { ROUTES, withLocale } from '@/constants/routes'
import { isValidLocale, defaultLocale, type Locale } from '@/i18n/shared'
import { SchoolShell, INSET, BAND_Y } from '@/features/school/school-shell'
import { LoginGateCta } from '@/features/school/login-gate-cta'
import { SchoolQuizRunner } from '@/features/school/school-quiz-runner'
import { hasSchoolMemberAccess } from '@/features/school/school-access'
import { getCourseBySlug, getEnrollment, getQuiz, pickLocale } from '@/features/school/school-service'

export default async function QuizPage(props: {
  params: Promise<{ locale: string; courseSlug: string; quizId: string }>
}) {
  const params = await props.params
  const locale = isValidLocale(params.locale) ? params.locale : defaultLocale
  setRequestLocale(locale)
  return (
    <Suspense fallback={<p className={INSET}>...</p>}>
      <Body locale={locale} courseSlug={params.courseSlug} quizId={params.quizId} />
    </Suspense>
  )
}

async function Body({ locale, courseSlug, quizId }: { locale: Locale; courseSlug: string; quizId: string }) {
  await connection()
  const t = await getTranslations('modules.messenger')
  const course = await getCourseBySlug(courseSlug).catch(() => null)
  const quiz = await getQuiz(quizId).catch(() => null)
  if (!course || !quiz || quiz.courseId !== course.id) notFound()
  const session = await auth()
  const userId = session?.user?.id
  const path = withLocale(locale, `/school/${course.slug}/quiz/${quiz.id}`)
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
  return (
    <SchoolShell>
      <header className={`${BAND_Y} ${INSET}`}>
        <h1 className="text-2xl font-bold">{pickLocale(quiz.title, locale)}</h1>
      </header>
      <div className={INSET}>
        <SchoolQuizRunner courseSlug={course.slug} quizId={quiz.id} questions={quiz.questions} />
      </div>
    </SchoolShell>
  )
}

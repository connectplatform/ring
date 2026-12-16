import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { setRequestLocale, getTranslations } from 'next-intl/server'
import { auth } from '@/auth'
import { isValidLocale, defaultLocale, type Locale } from '@/i18n/shared'
import { SchoolShell, INSET, BAND_Y } from '@/features/school/school-shell'
import { ShowMath } from '@/features/school/show-math'
import { SchoolGradeForm } from '@/features/school/school-grade-form'
import { canAuthorSchoolCourse } from '@/features/school/school-access'
import { getCourseBySlug, listClasses, listGrades } from '@/features/school/school-service'

export default async function GradesPage(props: { params: Promise<{ locale: string; courseSlug: string }> }) {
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
  if (!course) notFound()
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) notFound()
  const role = (session?.user as { role?: string } | undefined)?.role
  const classes = await listClasses(course.id)
  const teacher =
    course.authorUserId === userId ||
    classes.some((row) => row.teacherUserId === userId) ||
    (await canAuthorSchoolCourse(userId, role, course.entityId))
  const grades = await listGrades(course.id, teacher ? undefined : userId)
  return (
    <SchoolShell>
      <header className={`${BAND_Y} ${INSET}`}>
        <h1 className="text-2xl font-bold">{t('school.grades.title')}</h1>
      </header>
      <ul className={`${INSET} space-y-4`}>
        {grades.map((grade) => (
          <li key={grade.id} className="rounded-xl border p-4">
            <p className="font-medium">{grade.label}</p>
            <p className="text-sm text-muted-foreground">
              {grade.source} · {grade.scorePercent}
              {teacher ? ` · ${grade.studentUserId}` : ''}
            </p>
            {grade.feedback ? <p className="text-sm">{grade.feedback}</p> : null}
            <ShowMath steps={grade.steps} />
          </li>
        ))}
      </ul>
      {teacher ? <div className={`${BAND_Y} ${INSET}`}><SchoolGradeForm courseSlug={course.slug} /></div> : null}
    </SchoolShell>
  )
}

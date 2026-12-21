import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { setRequestLocale, getTranslations } from 'next-intl/server'
import { auth } from '@/auth'
import { isValidLocale, defaultLocale, type Locale } from '@/i18n/shared'
import { SchoolShell, INSET, BAND_Y } from '@/features/school/school-shell'
import { SchoolLiveRoom } from '@/features/school/school-live-room'
import { hasSchoolMemberAccess } from '@/features/school/school-access'
import { getCourseBySlug, getEnrollment, listClasses, pickLocale } from '@/features/school/school-service'
import { pickSchoolClassId } from '@/features/school/pick-school-class'

function recordingUrl(key?: string): string | undefined {
  if (!key) return undefined
  if (key.startsWith('http')) return key
  const base = String(process.env.RINGBASE_PUBLIC_URL || '').replace(/\/$/, '')
  return base ? `${base}/${key}` : undefined
}

export default async function LivePage(props: { params: Promise<{ locale: string; courseSlug: string }> }) {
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
  const member = await hasSchoolMemberAccess(userId, role)
  const enrollment = await getEnrollment(course.id, userId)
  const allowed = course.authorUserId === userId || course.visibility === 'public' || (course.visibility === 'member' && member) || Boolean(enrollment)
  if (!allowed) notFound()
  const classes = await listClasses(course.id)
  const options = classes.map((schoolClass) => ({
    id: schoolClass.id,
    title: pickLocale(schoolClass.title, locale) || t('school.live.classFallback'),
    conversationId: schoolClass.conversationId,
    teacherUserId: schoolClass.teacherUserId,
    sessions: (schoolClass.liveSessions || []).map((row) => ({
      ...row,
      recordingUrl: recordingUrl(row.recordingKey),
    })),
  }))
  const defaultClassId = pickSchoolClassId(classes)
  return (
    <SchoolShell>
      <header className={`${BAND_Y} ${INSET}`}>
        <h1 className="text-2xl font-bold">{t('school.live.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('school.live.lead')}</p>
      </header>
      <div className={INSET}>
        {defaultClassId ? (
          <SchoolLiveRoom
            locale={locale}
            defaultClassId={defaultClassId}
            classes={options}
            viewerUserId={userId}
          />
        ) : (
          <p>{t('school.live.empty')}</p>
        )}
      </div>
    </SchoolShell>
  )
}

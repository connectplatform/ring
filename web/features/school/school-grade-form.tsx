'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { recordManualGradeAction, type SchoolActionState } from '@/features/school/school-actions'

const idle: SchoolActionState = { ok: false }

export function SchoolGradeForm({ courseSlug }: { courseSlug: string }) {
  const t = useTranslations('modules.messenger')
  const [state, action, pending] = useActionState(recordManualGradeAction, idle)
  return (
    <form action={action} className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">{t('school.grades.manual')}</h2>
      <input type="hidden" name="courseSlug" value={courseSlug} />
      <input name="studentUserId" required className="w-full rounded border px-3 py-2" placeholder={t('school.grades.student')} />
      <input name="label" required className="w-full rounded border px-3 py-2" placeholder={t('school.grades.label')} />
      <input name="scorePercent" type="number" min={0} max={100} required className="w-full rounded border px-3 py-2" />
      <textarea name="feedback" className="w-full rounded border px-3 py-2" placeholder={t('school.grades.feedback')} />
      <button disabled={pending} className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground">{t('school.author.save')}</button>
      {state.message ? <p className="text-sm text-muted-foreground">{state.message}</p> : null}
    </form>
  )
}

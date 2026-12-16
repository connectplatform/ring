'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import {
  enrollInCourseAction,
  saveClassSessionAction,
  saveCourseAction,
  saveLessonAction,
  saveQuizAction,
  type SchoolActionState,
} from '@/features/school/school-actions'

const idle: SchoolActionState = { ok: false }

function Note({ state }: { state: SchoolActionState }) {
  if (!state.message) return null
  return <p className="text-sm text-muted-foreground">{state.ok ? state.message : state.message}</p>
}

export function SchoolCourseForm() {
  const t = useTranslations('modules.messenger')
  const [state, action, pending] = useActionState(saveCourseAction, idle)
  return (
    <form action={action} className="space-y-3 rounded-xl border p-4">
      <h2 className="text-lg font-semibold">{t('school.author.course')}</h2>
      <input name="title" required placeholder={t('school.author.title')} className="w-full rounded border px-3 py-2" />
      <textarea name="summary" placeholder={t('school.author.summary')} className="w-full rounded border px-3 py-2" />
      <input name="entityId" placeholder={t('school.author.entity')} className="w-full rounded border px-3 py-2" />
      <input name="storeProductId" placeholder={t('school.author.product')} className="w-full rounded border px-3 py-2" />
      <select name="visibility" className="w-full rounded border px-3 py-2" defaultValue="member">
        <option value="public">{t('school.visibility.public')}</option>
        <option value="member">{t('school.visibility.member')}</option>
        <option value="enrolled">{t('school.visibility.enrolled')}</option>
      </select>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="published" />
        {t('school.author.publish')}
      </label>
      <button disabled={pending} className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground">
        {t('school.author.save')}
      </button>
      <Note state={state} />
    </form>
  )
}

export function SchoolLessonForm({ courseSlug }: { courseSlug: string }) {
  const t = useTranslations('modules.messenger')
  const [state, action, pending] = useActionState(saveLessonAction, idle)
  return (
    <form action={action} className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">{t('school.author.lesson')}</h2>
      <input type="hidden" name="courseSlug" value={courseSlug} />
      <input name="title" required className="w-full rounded border px-3 py-2" placeholder={t('school.author.title')} />
      <textarea name="body" required className="w-full rounded border px-3 py-2" placeholder={t('school.author.body')} />
      <input name="videoFilebaseKey" className="w-full rounded border px-3 py-2" placeholder={t('school.author.video')} />
      <button disabled={pending} className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground">{t('school.author.save')}</button>
      <Note state={state} />
    </form>
  )
}

export function SchoolSessionForm({ courseSlug }: { courseSlug: string }) {
  const t = useTranslations('modules.messenger')
  const [state, action, pending] = useActionState(saveClassSessionAction, idle)
  return (
    <form action={action} className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">{t('school.author.session')}</h2>
      <input type="hidden" name="courseSlug" value={courseSlug} />
      <input name="title" className="w-full rounded border px-3 py-2" placeholder={t('school.author.title')} />
      <input name="startsAt" type="datetime-local" className="w-full rounded border px-3 py-2" />
      <input name="durationMinutes" type="number" min={15} defaultValue={60} className="w-full rounded border px-3 py-2" />
      <button disabled={pending} className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground">{t('school.author.save')}</button>
      <Note state={state} />
    </form>
  )
}

export function SchoolQuizForm({ courseSlug }: { courseSlug: string }) {
  const t = useTranslations('modules.messenger')
  const [state, action, pending] = useActionState(saveQuizAction, idle)
  return (
    <form action={action} className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">{t('school.author.quiz')}</h2>
      <input type="hidden" name="courseSlug" value={courseSlug} />
      <input name="title" className="w-full rounded border px-3 py-2" placeholder={t('school.author.title')} />
      <input name="quizId" className="w-full rounded border px-3 py-2" placeholder={t('school.author.quizId')} />
      <input name="prompt" required className="w-full rounded border px-3 py-2" placeholder={t('school.author.prompt')} />
      <select name="kind" className="w-full rounded border px-3 py-2" defaultValue="single_choice">
        <option value="single_choice">{t('school.quiz.single')}</option>
        <option value="multi_choice">{t('school.quiz.multi')}</option>
        <option value="short_text">{t('school.quiz.short')}</option>
      </select>
      <textarea name="options" className="w-full rounded border px-3 py-2" placeholder={t('school.author.options')} />
      <input name="correct" className="w-full rounded border px-3 py-2" placeholder={t('school.author.correct')} />
      <button disabled={pending} className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground">{t('school.author.save')}</button>
      <Note state={state} />
    </form>
  )
}

export function SchoolEnrollForm({ courseSlug }: { courseSlug: string }) {
  const t = useTranslations('modules.messenger')
  const [state, action, pending] = useActionState(enrollInCourseAction, idle)
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="courseSlug" value={courseSlug} />
      <button disabled={pending} className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground">
        {t('school.enroll')}
      </button>
      <Note state={state} />
    </form>
  )
}

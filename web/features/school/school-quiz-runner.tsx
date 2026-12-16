'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { CrisisCallout } from '@/features/school/crisis-callout'
import { ShowMath } from '@/features/school/show-math'
import { submitQuizAttemptAction, type SchoolActionState } from '@/features/school/school-actions'
import type { QuizQuestion } from '@/lib/school/quiz-scorer'

const idle: SchoolActionState = { ok: false }

export function SchoolQuizRunner({
  courseSlug,
  quizId,
  questions,
}: {
  courseSlug: string
  quizId: string
  questions: QuizQuestion[]
}) {
  const t = useTranslations('modules.messenger')
  const [state, action, pending] = useActionState(submitQuizAttemptAction, idle)
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="courseSlug" value={courseSlug} />
      <input type="hidden" name="quizId" value={quizId} />
      {questions.map((question) => (
        <fieldset key={question.id} className="space-y-2 rounded-xl border p-4">
          <legend className="font-medium">{question.prompt}</legend>
          {question.kind === 'short_text' ? (
            <textarea name={`q_${question.id}`} className="w-full rounded border px-3 py-2" />
          ) : (
            (question.options || []).map((option) => (
              <label key={option} className="flex items-center gap-2 text-sm">
                <input
                  type={question.kind === 'multi_choice' ? 'checkbox' : 'radio'}
                  name={`q_${question.id}`}
                  value={option}
                />
                {option}
              </label>
            ))
          )}
        </fieldset>
      ))}
      <button disabled={pending} className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground">
        {t('school.quiz.submit')}
      </button>
      {state.crisisPaused && state.crisisMessage ? <CrisisCallout message={state.crisisMessage} /> : null}
      {state.ok && state.scorePercent != null ? (
        <p className="text-lg font-semibold">
          {t('school.quiz.result', { score: state.scorePercent })}
        </p>
      ) : null}
      {state.steps?.length ? <ShowMath steps={state.steps} /> : null}
      {state.message && !state.ok && !state.crisisPaused ? (
        <p className="text-sm text-muted-foreground">{state.message}</p>
      ) : null}
    </form>
  )
}

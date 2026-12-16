import { detectCrisisKeywords } from './crisis'

export type QuizKind = 'single_choice' | 'multi_choice' | 'short_text'

export type QuizQuestion = {
  id: string
  kind: QuizKind
  prompt: string
  options?: string[]
  correct: string | string[]
}

export type QuizAnswer = {
  questionId: string
  value: string | string[]
}

export type QuizStep = {
  label: string
  value: string | number
  detail?: string
}

export type QuizScore = {
  scorePercent: number
  passed: boolean
  crisisPaused: boolean
  pendingReview: boolean
  steps: QuizStep[]
}

function norm(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function asList(value: string | string[]): string[] {
  const raw = Array.isArray(value) ? value : value.split(',')
  return raw.map((item) => norm(String(item))).filter(Boolean).sort()
}

function listsEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index])
}

export function scoreQuizAttempt(input: {
  questions: QuizQuestion[]
  answers: QuizAnswer[]
  passPercent: number
}): QuizScore {
  const steps: QuizStep[] = []
  const freeText = input.answers
    .map((answer) => (Array.isArray(answer.value) ? answer.value.join(' ') : answer.value))
    .join('\n')
  if (detectCrisisKeywords(freeText)) {
    return {
      scorePercent: 0,
      passed: false,
      crisisPaused: true,
      pendingReview: false,
      steps: [{ label: 'school.quiz.crisis', value: 'paused' }],
    }
  }

  let earned = 0
  let possible = 0
  let pendingReview = false

  for (const question of input.questions) {
    possible += 1
    const answer = input.answers.find((row) => row.questionId === question.id)
    const given = answer?.value ?? ''
    let correct = false
    if (question.kind === 'multi_choice') {
      correct = listsEqual(asList(given), asList(question.correct))
    } else if (question.kind === 'short_text') {
      const expected = Array.isArray(question.correct) ? question.correct[0] || '' : question.correct
      if (!expected.trim()) {
        pendingReview = true
        steps.push({
          label: question.prompt,
          value: 'review',
          detail: 'teacher review',
        })
        continue
      }
      const text = Array.isArray(given) ? given.join(' ') : given
      correct = norm(text) === norm(expected)
    } else {
      const expected = Array.isArray(question.correct) ? question.correct[0] || '' : question.correct
      const text = Array.isArray(given) ? given[0] || '' : given
      correct = norm(text) === norm(expected)
    }
    if (correct) earned += 1
    steps.push({
      label: question.prompt,
      value: correct ? 1 : 0,
      detail: correct ? 'match' : 'miss',
    })
  }

  const scorePercent = possible === 0 ? 0 : Math.round((earned / possible) * 10000) / 100
  steps.push({
    label: 'school.quiz.score',
    value: scorePercent,
    detail: `${earned}/${possible}`,
  })
  return {
    scorePercent,
    passed: !pendingReview && scorePercent >= input.passPercent,
    crisisPaused: false,
    pendingReview,
    steps,
  }
}

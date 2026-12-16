import { scoreQuizAttempt, type QuizQuestion } from '../quiz-scorer'

const questions: QuizQuestion[] = [
  { id: 'q1', kind: 'single_choice', prompt: 'Day digit', options: ['3', '7'], correct: '3' },
  { id: 'q2', kind: 'multi_choice', prompt: 'Systems', options: ['a', 'b', 'c'], correct: ['b', 'a'] },
  { id: 'q3', kind: 'short_text', prompt: 'Hall', correct: 'Deva' },
]

describe('scoreQuizAttempt', () => {
  test('scores single, multi, and short text with steps', () => {
    const result = scoreQuizAttempt({
      questions,
      passPercent: 70,
      answers: [
        { questionId: 'q1', value: '3' },
        { questionId: 'q2', value: ['b', 'a'] },
        { questionId: 'q3', value: ' deva ' },
      ],
    })
    expect(result.scorePercent).toBe(100)
    expect(result.passed).toBe(true)
    expect(result.crisisPaused).toBe(false)
    expect(result.steps.some((step) => step.label === 'school.quiz.score')).toBe(true)
  })

  test('misses a wrong single choice', () => {
    const result = scoreQuizAttempt({
      questions: [questions[0]],
      passPercent: 70,
      answers: [{ questionId: 'q1', value: '7' }],
    })
    expect(result.scorePercent).toBe(0)
    expect(result.passed).toBe(false)
    expect(result.steps[0]?.detail).toBe('miss')
  })

  test('marks empty short text for teacher review', () => {
    const result = scoreQuizAttempt({
      questions: [{ id: 'q3', kind: 'short_text', prompt: 'Hall', correct: '  ' }],
      passPercent: 70,
      answers: [{ questionId: 'q3', value: 'Deva' }],
    })
    expect(result.pendingReview).toBe(true)
    expect(result.passed).toBe(false)
  })

  test('pauses on crisis language and skips the score', () => {
    const result = scoreQuizAttempt({
      questions,
      passPercent: 70,
      answers: [{ questionId: 'q3', value: 'I want to kill myself' }],
    })
    expect(result.crisisPaused).toBe(true)
    expect(result.scorePercent).toBe(0)
    expect(result.steps[0]?.value).toBe('paused')
  })
})

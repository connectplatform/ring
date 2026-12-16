'use server'

import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { getCrisisResponse } from '@/lib/school/crisis'
import { canAuthorSchoolCourse, hasSchoolMemberAccess } from '@/features/school/school-access'
import {
  appendQuizQuestion,
  countAttempts,
  createClassSession,
  createCourse,
  createLesson,
  enrollStudent,
  getCourseBySlug,
  getEnrollment,
  getQuiz,
  listClasses,
  recordManualGrade,
  recordQuizAttempt,
} from '@/features/school/school-service'
import type { QuizAnswer, QuizKind, QuizStep } from '@/lib/school/quiz-scorer'

export type SchoolActionState = {
  ok: boolean
  message?: string
  crisisPaused?: boolean
  crisisMessage?: string
  scorePercent?: number
  passed?: boolean
  steps?: QuizStep[]
}

const idle: SchoolActionState = { ok: false }

async function viewer() {
  const session = await auth()
  const userId = session?.user?.id
  const role = (session?.user as { role?: string } | undefined)?.role
  return { userId, role }
}

export async function saveCourseAction(_prev: SchoolActionState, formData: FormData): Promise<SchoolActionState> {
  const { userId, role } = await viewer()
  if (!userId) return { ok: false, message: 'login' }
  const entityId = String(formData.get('entityId') || '')
  if (!(await canAuthorSchoolCourse(userId, role, entityId || null))) {
    return { ok: false, message: 'forbidden' }
  }
  const title = String(formData.get('title') || '').trim()
  const summary = String(formData.get('summary') || '').trim()
  if (!title) return { ok: false, message: 'title' }
  const visibility = String(formData.get('visibility') || 'member')
  const course = await createCourse({
    authorUserId: userId,
    title,
    summary: summary || title,
    visibility: visibility === 'public' || visibility === 'enrolled' ? visibility : 'member',
    entityId: entityId || undefined,
    storeProductId: String(formData.get('storeProductId') || '') || undefined,
    published: formData.get('published') === 'on',
  })
  revalidatePath('/school')
  return { ok: true, message: course.slug }
}

export async function saveLessonAction(_prev: SchoolActionState, formData: FormData): Promise<SchoolActionState> {
  const { userId, role } = await viewer()
  if (!userId) return { ok: false, message: 'login' }
  const slug = String(formData.get('courseSlug') || '')
  const course = await getCourseBySlug(slug)
  if (!course) return { ok: false, message: 'missing' }
  const allowed =
    course.authorUserId === userId || (await canAuthorSchoolCourse(userId, role, course.entityId))
  if (!allowed) return { ok: false, message: 'forbidden' }
  const title = String(formData.get('title') || '').trim()
  const body = String(formData.get('body') || '').trim()
  if (!title || !body) return { ok: false, message: 'title' }
  await createLesson({
    courseId: course.id,
    title,
    body,
    videoFilebaseKey: String(formData.get('videoFilebaseKey') || '') || undefined,
  })
  revalidatePath(`/school/${slug}`)
  return { ok: true, message: 'saved' }
}

export async function saveClassSessionAction(_prev: SchoolActionState, formData: FormData): Promise<SchoolActionState> {
  const { userId, role } = await viewer()
  if (!userId) return { ok: false, message: 'login' }
  const slug = String(formData.get('courseSlug') || '')
  const course = await getCourseBySlug(slug)
  if (!course) return { ok: false, message: 'missing' }
  const allowed =
    course.authorUserId === userId || (await canAuthorSchoolCourse(userId, role, course.entityId))
  if (!allowed) return { ok: false, message: 'forbidden' }
  const title = String(formData.get('title') || '').trim() || 'Live session'
  const duration = Number(formData.get('durationMinutes') || 60)
  await createClassSession({
    courseId: course.id,
    teacherUserId: userId,
    title,
    startsAt: String(formData.get('startsAt') || '') || undefined,
    durationMinutes: Number.isFinite(duration) ? duration : 60,
  })
  revalidatePath(`/school/${slug}/live`)
  return { ok: true, message: 'saved' }
}

export async function saveQuizAction(_prev: SchoolActionState, formData: FormData): Promise<SchoolActionState> {
  const { userId, role } = await viewer()
  if (!userId) return { ok: false, message: 'login' }
  const slug = String(formData.get('courseSlug') || '')
  const course = await getCourseBySlug(slug)
  if (!course) return { ok: false, message: 'missing' }
  const allowed =
    course.authorUserId === userId || (await canAuthorSchoolCourse(userId, role, course.entityId))
  if (!allowed) return { ok: false, message: 'forbidden' }
  const prompt = String(formData.get('prompt') || '').trim()
  const kind = String(formData.get('kind') || 'single_choice') as QuizKind
  if (!prompt) return { ok: false, message: 'title' }
  const options = String(formData.get('options') || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const correctRaw = String(formData.get('correct') || '').trim()
  const correct = kind === 'multi_choice' ? correctRaw.split(',').map((item) => item.trim()) : correctRaw
  await appendQuizQuestion({
    courseId: course.id,
    lessonId: String(formData.get('lessonId') || '') || undefined,
    quizId: String(formData.get('quizId') || '') || undefined,
    title: String(formData.get('title') || prompt),
    question: {
      id: `q-${Date.now()}`,
      kind: kind === 'multi_choice' || kind === 'short_text' ? kind : 'single_choice',
      prompt,
      options: options.length ? options : undefined,
      correct,
    },
  })
  revalidatePath(`/school/${slug}`)
  return { ok: true, message: 'saved' }
}

export async function enrollInCourseAction(_prev: SchoolActionState, formData: FormData): Promise<SchoolActionState> {
  const { userId, role } = await viewer()
  if (!userId) return { ok: false, message: 'login' }
  const slug = String(formData.get('courseSlug') || '')
  const course = await getCourseBySlug(slug)
  if (!course || !course.published) return { ok: false, message: 'missing' }
  const member = await hasSchoolMemberAccess(userId, role)
  const result = await enrollStudent({ course, userId, member })
  revalidatePath(`/school/${slug}`)
  if (!result.enrollment) return { ok: false, message: result.reason || 'blocked' }
  return { ok: true, message: 'enrolled' }
}

export async function submitQuizAttemptAction(_prev: SchoolActionState, formData: FormData): Promise<SchoolActionState> {
  const { userId, role } = await viewer()
  if (!userId) return { ok: false, message: 'login' }
  const quiz = await getQuiz(String(formData.get('quizId') || ''))
  if (!quiz) return { ok: false, message: 'missing' }
  const course = await getCourseBySlug(String(formData.get('courseSlug') || ''))
  if (!course) return { ok: false, message: 'missing' }
  const enrollment = await getEnrollment(course.id, userId)
  const member = await hasSchoolMemberAccess(userId, role)
  const open =
    course.visibility === 'public' ||
    (course.visibility === 'member' && member) ||
    Boolean(enrollment && enrollment.status === 'active')
  if (!open) return { ok: false, message: 'forbidden' }
  const used = await countAttempts(quiz.id, userId)
  if (used >= quiz.maxAttempts) return { ok: false, message: 'attempts' }
  const answers: QuizAnswer[] = quiz.questions.map((question) => {
    if (question.kind === 'multi_choice') {
      return { questionId: question.id, value: formData.getAll(`q_${question.id}`).map(String) }
    }
    return { questionId: question.id, value: String(formData.get(`q_${question.id}`) || '') }
  })
  const scored = await recordQuizAttempt({ quiz, userId, answers })
  revalidatePath(`/school/${course.slug}/grades`)
  if (scored.crisisPaused) {
    return {
      ok: false,
      crisisPaused: true,
      crisisMessage: getCrisisResponse(),
      steps: scored.steps,
    }
  }
  return {
    ok: true,
    scorePercent: scored.scorePercent,
    passed: scored.passed,
    steps: scored.steps,
    message: scored.pendingReview ? 'review' : 'scored',
  }
}

export async function recordManualGradeAction(_prev: SchoolActionState, formData: FormData): Promise<SchoolActionState> {
  const { userId, role } = await viewer()
  if (!userId) return { ok: false, message: 'login' }
  const slug = String(formData.get('courseSlug') || '')
  const course = await getCourseBySlug(slug)
  if (!course) return { ok: false, message: 'missing' }
  const classes = await listClasses(course.id)
  const teacher = classes.some((row) => row.teacherUserId === userId) || course.authorUserId === userId
  const admin = await canAuthorSchoolCourse(userId, role, course.entityId)
  if (!teacher && !admin) return { ok: false, message: 'forbidden' }
  const studentUserId = String(formData.get('studentUserId') || '').trim()
  const label = String(formData.get('label') || '').trim()
  const score = Number(formData.get('scorePercent') || 0)
  if (!studentUserId || !label) return { ok: false, message: 'title' }
  await recordManualGrade({
    courseId: course.id,
    studentUserId,
    teacherUserId: userId,
    label,
    scorePercent: Math.max(0, Math.min(100, score)),
    feedback: String(formData.get('feedback') || '') || undefined,
  })
  revalidatePath(`/school/${slug}/grades`)
  return { ok: true, message: 'saved' }
}

export { idle as schoolActionIdle }

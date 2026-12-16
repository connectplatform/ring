import 'server-only'

import { getSharedPgPool } from '@/lib/database/shared-pg-pool'
import { ConversationService } from '@/features/chat/services/conversation-service'
import { createNotification } from '@/features/notifications/services/notification-service'
import { NotificationType } from '@/features/notifications/types'
import { getSchoolConfig } from '@/lib/school/config'
import { findPaidStoreOrder } from '@/features/school/school-access'
import {
  scoreQuizAttempt,
  type QuizAnswer,
  type QuizQuestion,
  type QuizStep,
} from '@/lib/school/quiz-scorer'

export type LocaleBag = { en: string; uk: string; ru: string }

export type SchoolCourse = {
  id: string
  slug: string
  entityId: string | null
  authorUserId: string
  visibility: 'public' | 'member' | 'enrolled'
  storeProductId: string | null
  title: LocaleBag
  summary: LocaleBag
  published: boolean
}

export type SchoolLesson = {
  id: string
  courseId: string
  slug: string
  sortOrder: number
  title: LocaleBag
  body: LocaleBag
  videoFilebaseKey: string | null
}

export type SchoolClass = {
  id: string
  courseId: string
  title: LocaleBag
  teacherUserId: string
  conversationId: string | null
  startsAt: string | null
  endsAt: string | null
  liveSessions: Array<{
    id: string
    startsAt: string
    durationMinutes: number
    status: string
    recordingKey?: string
  }>
}

export type SchoolQuiz = {
  id: string
  courseId: string
  lessonId: string | null
  title: LocaleBag
  passPercent: number
  maxAttempts: number
  questions: QuizQuestion[]
}

export type SchoolEnrollment = {
  id: string
  courseId: string
  classId: string | null
  userId: string
  role: 'teacher' | 'assistant' | 'student'
  status: string
  orderReference: string | null
}

export type SchoolGrade = {
  id: string
  courseId: string
  studentUserId: string
  gradedByUserId: string | null
  source: 'quiz' | 'manual'
  label: string
  scorePercent: number
  feedback: string | null
  steps: QuizStep[]
}

const conversations = new ConversationService()

function bag(value: unknown): LocaleBag {
  const rec = value && typeof value === 'object' ? (value as Record<string, string>) : {}
  const en = rec.en || rec.uk || rec.ru || ''
  return { en, uk: rec.uk || en, ru: rec.ru || en }
}

export function pickLocale(bagValue: LocaleBag, locale: string): string {
  if (locale === 'uk') return bagValue.uk || bagValue.en
  if (locale === 'ru') return bagValue.ru || bagValue.en
  return bagValue.en
}

function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return slug || `course-${Date.now()}`
}

async function pool() {
  return getSharedPgPool()
}

export async function listPublishedCourses(): Promise<SchoolCourse[]> {
  const db = await pool()
  const { rows } = await db.query(
    `SELECT * FROM evolvement_school_courses WHERE published = true ORDER BY updated_at DESC LIMIT 80`,
  )
  return rows.map(mapCourse)
}

export async function getCourseBySlug(slug: string): Promise<SchoolCourse | null> {
  const db = await pool()
  const { rows } = await db.query(`SELECT * FROM evolvement_school_courses WHERE slug = $1 LIMIT 1`, [slug])
  return rows[0] ? mapCourse(rows[0]) : null
}

export async function listLessons(courseId: string): Promise<SchoolLesson[]> {
  const db = await pool()
  const { rows } = await db.query(
    `SELECT * FROM evolvement_school_lessons WHERE course_id = $1 ORDER BY sort_order ASC, created_at ASC`,
    [courseId],
  )
  return rows.map(mapLesson)
}

export async function getLesson(courseId: string, slug: string): Promise<SchoolLesson | null> {
  const db = await pool()
  const { rows } = await db.query(
    `SELECT * FROM evolvement_school_lessons WHERE course_id = $1 AND slug = $2 LIMIT 1`,
    [courseId, slug],
  )
  return rows[0] ? mapLesson(rows[0]) : null
}

export async function listClasses(courseId: string): Promise<SchoolClass[]> {
  const db = await pool()
  const { rows } = await db.query(
    `SELECT * FROM evolvement_school_classes WHERE course_id = $1 ORDER BY starts_at NULLS LAST, created_at ASC`,
    [courseId],
  )
  return rows.map(mapClass)
}

export async function listQuizzes(courseId: string): Promise<SchoolQuiz[]> {
  const db = await pool()
  const { rows } = await db.query(
    `SELECT * FROM evolvement_school_quizzes WHERE course_id = $1 ORDER BY created_at ASC`,
    [courseId],
  )
  return rows.map(mapQuiz)
}

export async function getQuiz(quizId: string): Promise<SchoolQuiz | null> {
  const db = await pool()
  const { rows } = await db.query(`SELECT * FROM evolvement_school_quizzes WHERE id = $1 LIMIT 1`, [quizId])
  return rows[0] ? mapQuiz(rows[0]) : null
}

export async function getEnrollment(courseId: string, userId: string): Promise<SchoolEnrollment | null> {
  const db = await pool()
  const { rows } = await db.query(
    `SELECT * FROM evolvement_school_enrollments WHERE course_id = $1 AND user_id = $2 LIMIT 1`,
    [courseId, userId],
  )
  return rows[0] ? mapEnrollment(rows[0]) : null
}

export async function listGrades(courseId: string, studentUserId?: string): Promise<SchoolGrade[]> {
  const db = await pool()
  const { rows } = studentUserId
    ? await db.query(
        `SELECT * FROM evolvement_school_grades WHERE course_id = $1 AND student_user_id = $2 ORDER BY created_at DESC`,
        [courseId, studentUserId],
      )
    : await db.query(
        `SELECT * FROM evolvement_school_grades WHERE course_id = $1 ORDER BY created_at DESC LIMIT 200`,
        [courseId],
      )
  return rows.map(mapGrade)
}

export async function countAttempts(quizId: string, userId: string): Promise<number> {
  const db = await pool()
  const { rows } = await db.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM evolvement_school_attempts WHERE quiz_id = $1 AND user_id = $2 AND crisis_paused = false`,
    [quizId, userId],
  )
  return Number(rows[0]?.n || 0)
}

export async function createCourse(input: {
  authorUserId: string
  title: string
  summary: string
  visibility: SchoolCourse['visibility']
  entityId?: string
  storeProductId?: string
  published: boolean
}): Promise<SchoolCourse> {
  const db = await pool()
  const base = slugify(input.title)
  const slug = `${base}-${Math.random().toString(36).slice(2, 6)}`
  const text = { en: input.title, uk: input.title, ru: input.title }
  const summary = { en: input.summary, uk: input.summary, ru: input.summary }
  const { rows } = await db.query(
    `INSERT INTO evolvement_school_courses
      (slug, entity_id, author_user_id, visibility, store_product_id, title, summary, published)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)
     RETURNING *`,
    [
      slug,
      input.entityId || null,
      input.authorUserId,
      input.visibility,
      input.storeProductId || null,
      JSON.stringify(text),
      JSON.stringify(summary),
      input.published,
    ],
  )
  return mapCourse(rows[0])
}

export async function createLesson(input: {
  courseId: string
  title: string
  body: string
  videoFilebaseKey?: string
}): Promise<SchoolLesson> {
  const db = await pool()
  const slug = slugify(input.title)
  const { rows } = await db.query(
    `INSERT INTO evolvement_school_lessons (course_id, slug, sort_order, title, body, video_filebase_key)
     VALUES ($1, $2, COALESCE((SELECT MAX(sort_order) FROM evolvement_school_lessons WHERE course_id = $1), 0) + 1, $3::jsonb, $4::jsonb, $5)
     RETURNING *`,
    [
      input.courseId,
      slug,
      JSON.stringify({ en: input.title, uk: input.title, ru: input.title }),
      JSON.stringify({ en: input.body, uk: input.body, ru: input.body }),
      input.videoFilebaseKey || null,
    ],
  )
  return mapLesson(rows[0])
}

export async function createClassSession(input: {
  courseId: string
  teacherUserId: string
  title: string
  startsAt?: string
  durationMinutes: number
}): Promise<SchoolClass> {
  const db = await pool()
  const session = {
    id: `live-${Date.now()}`,
    startsAt: input.startsAt || new Date().toISOString(),
    durationMinutes: input.durationMinutes,
    status: 'scheduled',
  }
  const { rows } = await db.query(
    `INSERT INTO evolvement_school_classes
      (course_id, title, teacher_user_id, starts_at, live_sessions)
     VALUES ($1, $2::jsonb, $3, $4, $5::jsonb)
     RETURNING *`,
    [
      input.courseId,
      JSON.stringify({ en: input.title, uk: input.title, ru: input.title }),
      input.teacherUserId,
      input.startsAt || null,
      JSON.stringify([session]),
    ],
  )
  const created = mapClass(rows[0])
  await db.query(
    `INSERT INTO evolvement_school_enrollments (course_id, class_id, user_id, role, status)
     VALUES ($1, $2, $3, 'teacher', 'active')
     ON CONFLICT (course_id, user_id) DO UPDATE SET class_id = EXCLUDED.class_id, role = 'teacher', status = 'active'`,
    [input.courseId, created.id, input.teacherUserId],
  )
  return created
}

export async function appendQuizQuestion(input: {
  courseId: string
  lessonId?: string
  quizId?: string
  title: string
  question: QuizQuestion
  passPercent?: number
}): Promise<SchoolQuiz> {
  const db = await pool()
  const pass = input.passPercent || getSchoolConfig().defaultPassPercent
  if (!input.quizId) {
    const { rows } = await db.query(
      `INSERT INTO evolvement_school_quizzes (course_id, lesson_id, title, pass_percent, questions)
       VALUES ($1, $2, $3::jsonb, $4, $5::jsonb)
       RETURNING *`,
      [
        input.courseId,
        input.lessonId || null,
        JSON.stringify({ en: input.title, uk: input.title, ru: input.title }),
        pass,
        JSON.stringify([input.question]),
      ],
    )
    return mapQuiz(rows[0])
  }
  const { rows } = await db.query(
    `UPDATE evolvement_school_quizzes
        SET questions = questions || $2::jsonb
      WHERE id = $1
      RETURNING *`,
    [input.quizId, JSON.stringify([input.question])],
  )
  return mapQuiz(rows[0])
}

export async function enrollStudent(input: {
  course: SchoolCourse
  userId: string
  member: boolean
}): Promise<{ enrollment: SchoolEnrollment | null; reason?: string }> {
  if (input.course.visibility === 'member' && !input.member) {
    return { enrollment: null, reason: 'member' }
  }
  let orderReference: string | null = null
  if (input.course.visibility === 'enrolled' && input.course.storeProductId) {
    const paid = await findPaidStoreOrder(input.userId, input.course.storeProductId)
    if (!paid) return { enrollment: null, reason: 'payment' }
    orderReference = paid.orderReference
  }
  const classes = await listClasses(input.course.id)
  const classRow = classes[0] || null
  const db = await pool()
  const { rows } = await db.query(
    `INSERT INTO evolvement_school_enrollments (course_id, class_id, user_id, role, status, order_reference)
     VALUES ($1, $2, $3, 'student', 'active', $4)
     ON CONFLICT (course_id, user_id) DO UPDATE
       SET status = 'active',
           class_id = COALESCE(evolvement_school_enrollments.class_id, EXCLUDED.class_id),
           order_reference = COALESCE(EXCLUDED.order_reference, evolvement_school_enrollments.order_reference)
     RETURNING *`,
    [input.course.id, classRow?.id || null, input.userId, orderReference],
  )
  const enrollment = mapEnrollment(rows[0])
  if (classRow) {
    await ensureClassChat(classRow, input.userId)
  }
  await notifyUser(input.userId, 'School enrollment', `You are enrolled in ${pickLocale(input.course.title, 'en')}.`, `/school/${input.course.slug}`)
  return { enrollment }
}

export async function recordQuizAttempt(input: {
  quiz: SchoolQuiz
  userId: string
  answers: QuizAnswer[]
}): Promise<{
  crisisPaused: boolean
  scorePercent: number
  passed: boolean
  steps: QuizStep[]
  pendingReview: boolean
}> {
  const scored = scoreQuizAttempt({
    questions: input.quiz.questions,
    answers: input.answers,
    passPercent: input.quiz.passPercent,
  })
  const db = await pool()
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO evolvement_school_attempts
      (quiz_id, user_id, answers, score_percent, passed, steps, crisis_paused)
     VALUES ($1, $2, $3::jsonb, $4, $5, $6::jsonb, $7)
     RETURNING id`,
    [
      input.quiz.id,
      input.userId,
      JSON.stringify(input.answers),
      scored.scorePercent,
      scored.passed,
      JSON.stringify(scored.steps),
      scored.crisisPaused,
    ],
  )
  if (!scored.crisisPaused) {
    await db.query(
      `INSERT INTO evolvement_school_grades
        (course_id, student_user_id, graded_by_user_id, source, quiz_attempt_id, label, score_percent, steps)
       VALUES ($1, $2, $2, 'quiz', $3, $4, $5, $6::jsonb)`,
      [
        input.quiz.courseId,
        input.userId,
        rows[0]?.id,
        pickLocale(input.quiz.title, 'en'),
        scored.scorePercent,
        JSON.stringify(scored.steps),
      ],
    )
  }
  return scored
}

export async function recordManualGrade(input: {
  courseId: string
  studentUserId: string
  teacherUserId: string
  label: string
  scorePercent: number
  feedback?: string
}): Promise<void> {
  const steps: QuizStep[] = [
    { label: input.label, value: input.scorePercent, detail: 'manual mark' },
  ]
  const db = await pool()
  await db.query(
    `INSERT INTO evolvement_school_grades
      (course_id, student_user_id, graded_by_user_id, source, label, score_percent, feedback, steps)
     VALUES ($1, $2, $3, 'manual', $4, $5, $6, $7::jsonb)`,
    [
      input.courseId,
      input.studentUserId,
      input.teacherUserId,
      input.label,
      input.scorePercent,
      input.feedback || null,
      JSON.stringify(steps),
    ],
  )
  const course = await getCourseById(input.courseId)
  await notifyUser(
    input.studentUserId,
    'School mark',
    `${input.label}: ${input.scorePercent}`,
    course ? `/school/${course.slug}/grades` : '/school',
  )
}

async function getCourseById(id: string): Promise<SchoolCourse | null> {
  const db = await pool()
  const { rows } = await db.query(`SELECT * FROM evolvement_school_courses WHERE id = $1 LIMIT 1`, [id])
  return rows[0] ? mapCourse(rows[0]) : null
}

async function ensureClassChat(classRow: SchoolClass, studentUserId: string): Promise<void> {
  if (studentUserId === classRow.teacherUserId) return
  try {
    if (!classRow.conversationId) {
      const conversation = await conversations.createConversation({
        type: 'group',
        creatorUserId: classRow.teacherUserId,
        participantIds: [classRow.teacherUserId, studentUserId],
        metadata: { groupName: pickLocale(classRow.title, 'en') || 'Class' },
      })
      const db = await pool()
      await db.query(`UPDATE evolvement_school_classes SET conversation_id = $2 WHERE id = $1`, [
        classRow.id,
        conversation.id,
      ])
      return
    }
    await conversations.addParticipant(classRow.conversationId, studentUserId, 'member', classRow.teacherUserId)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (!message.includes('already a participant')) {
      console.error('[evolvement-school] class chat skipped:', error)
    }
  }
}

async function notifyUser(userId: string, title: string, body: string, actionUrl: string): Promise<void> {
  try {
    await createNotification({
      userId,
      type: NotificationType.SYSTEM_UPDATE,
      title,
      body,
      actionUrl,
    })
  } catch (error) {
    console.error('[evolvement-school] notification skipped:', error)
  }
}

function mapCourse(row: Record<string, unknown>): SchoolCourse {
  return {
    id: String(row.id),
    slug: String(row.slug),
    entityId: row.entity_id ? String(row.entity_id) : null,
    authorUserId: String(row.author_user_id),
    visibility: (row.visibility as SchoolCourse['visibility']) || 'member',
    storeProductId: row.store_product_id ? String(row.store_product_id) : null,
    title: bag(row.title),
    summary: bag(row.summary),
    published: Boolean(row.published),
  }
}

function mapLesson(row: Record<string, unknown>): SchoolLesson {
  return {
    id: String(row.id),
    courseId: String(row.course_id),
    slug: String(row.slug),
    sortOrder: Number(row.sort_order || 1),
    title: bag(row.title),
    body: bag(row.body),
    videoFilebaseKey: row.video_filebase_key ? String(row.video_filebase_key) : null,
  }
}

function mapClass(row: Record<string, unknown>): SchoolClass {
  const sessions = Array.isArray(row.live_sessions) ? row.live_sessions : []
  return {
    id: String(row.id),
    courseId: String(row.course_id),
    title: bag(row.title),
    teacherUserId: String(row.teacher_user_id),
    conversationId: row.conversation_id ? String(row.conversation_id) : null,
    startsAt: row.starts_at ? new Date(String(row.starts_at)).toISOString() : null,
    endsAt: row.ends_at ? new Date(String(row.ends_at)).toISOString() : null,
    liveSessions: sessions as SchoolClass['liveSessions'],
  }
}

function mapQuiz(row: Record<string, unknown>): SchoolQuiz {
  return {
    id: String(row.id),
    courseId: String(row.course_id),
    lessonId: row.lesson_id ? String(row.lesson_id) : null,
    title: bag(row.title),
    passPercent: Number(row.pass_percent || 70),
    maxAttempts: Number(row.max_attempts || 3),
    questions: Array.isArray(row.questions) ? (row.questions as QuizQuestion[]) : [],
  }
}

function mapEnrollment(row: Record<string, unknown>): SchoolEnrollment {
  return {
    id: String(row.id),
    courseId: String(row.course_id),
    classId: row.class_id ? String(row.class_id) : null,
    userId: String(row.user_id),
    role: (row.role as SchoolEnrollment['role']) || 'student',
    status: String(row.status || 'active'),
    orderReference: row.order_reference ? String(row.order_reference) : null,
  }
}

function mapGrade(row: Record<string, unknown>): SchoolGrade {
  return {
    id: String(row.id),
    courseId: String(row.course_id),
    studentUserId: String(row.student_user_id),
    gradedByUserId: row.graded_by_user_id ? String(row.graded_by_user_id) : null,
    source: row.source === 'manual' ? 'manual' : 'quiz',
    label: String(row.label || ''),
    scorePercent: Number(row.score_percent || 0),
    feedback: row.feedback ? String(row.feedback) : null,
    steps: Array.isArray(row.steps) ? (row.steps as QuizStep[]) : [],
  }
}

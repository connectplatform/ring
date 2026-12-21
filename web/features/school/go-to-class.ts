import 'server-only'

import { getSharedPgPool } from '@/lib/database/shared-pg-pool'
import { setNxPx } from '@/lib/redis/set-nx'
import { isOnClassPage } from '@/lib/school/class-presence'
import { readUserVisibility } from '@/lib/redis/user-visible'
import { publishToUserTunnel } from '@/lib/tunnel/publisher'
import { createNotification } from '@/features/notifications/services/notification-service'
import {
  NotificationChannel,
  NotificationPriority,
  NotificationType,
} from '@/features/notifications/types'

const DEDUPE_MS = 14 * 24 * 60 * 60 * 1000

type RecipientRow = {
  user_id: string
  slug: string
  teacher_user_id: string
}

/**
 * One Go to class push per user per class. The first trigger wins:
 * the scheduler at starts_at, or the teacher opening the room.
 * Skips anyone whose live page is currently heartbeating presence.
 */
export async function notifyGoToClass(
  classId: string,
  exceptUserId?: string | null,
): Promise<{ sent: number; skipped: number }> {
  const pool = await getSharedPgPool()
  const { rows } = await pool.query<RecipientRow>(
    `SELECT DISTINCT e.user_id, co.slug, c.teacher_user_id
     FROM evolvement_school_classes c
     JOIN evolvement_school_courses co ON co.id = c.course_id
     JOIN evolvement_school_enrollments e
       ON e.course_id = c.course_id AND e.status = 'active'
     WHERE c.id::text = $1
     UNION
     SELECT c.teacher_user_id, co.slug, c.teacher_user_id
     FROM evolvement_school_classes c
     JOIN evolvement_school_courses co ON co.id = c.course_id
     WHERE c.id::text = $1 AND c.teacher_user_id IS NOT NULL`,
    [classId],
  )

  let sent = 0
  let skipped = 0
  const slug = rows[0]?.slug
  if (!slug) return { sent, skipped }

  const seen = new Set<string>()
  for (const row of rows) {
    const userId = row.user_id
    if (!userId || seen.has(userId)) continue
    seen.add(userId)
    if (exceptUserId && userId === exceptUserId) {
      skipped += 1
      continue
    }
    const visibility = await readUserVisibility(userId)
    if ((await isOnClassPage(classId, userId)) && visibility === 'visible') {
      skipped += 1
      continue
    }
    const { claimed } = await setNxPx(`school:go-to-class:${classId}:${userId}`, DEDUPE_MS)
    if (!claimed) {
      skipped += 1
      continue
    }
    if (visibility === 'visible') {
      await publishToUserTunnel(userId, 'calls:incoming', {
        callId: classId,
        conversationId: classId,
        classId,
        fromUserId: row.teacher_user_id,
        fromUserName: 'Class',
        media: 'video',
        reason: 'room-open',
        actionUrl: `/school/${slug}/live`,
      }).catch(() => {})
      sent += 1
      continue
    }
    try {
      await createNotification({
        userId,
        type: NotificationType.GO_TO_CLASS,
        priority: NotificationPriority.HIGH,
        title: 'Go to class',
        body: 'Your class is open. Join from the live page.',
        data: {
          actionUrl: `/school/${slug}/live`,
          metadata: {
            kind: 'go_to_class',
            classId,
            courseSlug: slug,
          },
        },
        channels: [NotificationChannel.PUSH, NotificationChannel.IN_APP],
        actionText: 'Go to class',
        actionUrl: `/school/${slug}/live`,
      })
      sent += 1
    } catch (error) {
      console.warn('[school] go-to-class push failed', error)
      skipped += 1
    }
  }
  return { sent, skipped }
}

/** Fan-out only when the class teacher is the one who opened the room. */
export async function notifyTeacherOpenedClass(classId: string, userId: string): Promise<void> {
  const pool = await getSharedPgPool()
  const { rows } = await pool.query<{ teacher_user_id: string | null }>(
    `SELECT teacher_user_id FROM evolvement_school_classes WHERE id::text = $1 LIMIT 1`,
    [classId],
  )
  if (rows[0]?.teacher_user_id !== userId) return
  await notifyGoToClass(classId, userId)
}

/** Classes whose start time fell in the last 10 minutes. */
export async function notifyDueClasses(): Promise<{ classes: number; sent: number }> {
  const pool = await getSharedPgPool()
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id::text AS id
     FROM evolvement_school_classes
     WHERE starts_at IS NOT NULL
       AND starts_at <= NOW()
       AND starts_at > NOW() - INTERVAL '10 minutes'`,
  )
  let sent = 0
  for (const row of rows) {
    const result = await notifyGoToClass(row.id)
    sent += result.sent
  }
  return { classes: rows.length, sent }
}

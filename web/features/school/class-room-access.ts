import 'server-only'

import { getSharedPgPool } from '@/lib/database/shared-pg-pool'

/** Enrolled student or the class teacher may join `class-{id}`. */
export async function canJoinClassRoom(classId: string, userId: string): Promise<boolean> {
  const pool = await getSharedPgPool()
  try {
    const { rows } = await pool.query<{ ok: boolean }>(
      `SELECT (
         EXISTS (
           SELECT 1 FROM evolvement_school_classes c
           WHERE c.id::text = $1 AND c.teacher_user_id = $2
         )
         OR EXISTS (
           SELECT 1 FROM evolvement_school_enrollments e
           JOIN evolvement_school_classes c ON c.course_id = e.course_id
           WHERE c.id::text = $1 AND e.user_id = $2 AND e.status = 'active'
         )
       ) AS ok`,
      [classId, userId],
    )
    return Boolean(rows[0]?.ok)
  } catch {
    return false
  }
}

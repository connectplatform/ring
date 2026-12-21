/** A class session the live page can join. */
export type PickableSession = {
  startsAt: string
  durationMinutes: number
  status: string
}

export type PickableClass = {
  id: string
  liveSessions: PickableSession[]
}

const OPEN_STATUS = new Set(['open', 'live', 'in_progress'])
const CLOSED_STATUS = new Set(['cancelled', 'canceled', 'ended', 'complete', 'completed', 'recorded'])

/** True when the session is marked open, or the clock is still inside its window. */
export function sessionIsOpen(session: PickableSession, now: number): boolean {
  const status = session.status.trim().toLowerCase()
  if (OPEN_STATUS.has(status)) return true
  if (CLOSED_STATUS.has(status)) return false
  const start = Date.parse(session.startsAt)
  if (!Number.isFinite(start)) return false
  const minutes = Number.isFinite(session.durationMinutes) ? session.durationMinutes : 0
  const end = start + Math.max(0, minutes) * 60_000
  return now >= start && now < end
}

/**
 * Prefer the class with the latest still-open session.
 * Otherwise keep the first row from listClasses (starts_at order).
 */
export function pickSchoolClassId(classes: PickableClass[], now = Date.now()): string | null {
  if (classes.length === 0) return null
  let best: { id: string; startsAt: number } | null = null
  for (const schoolClass of classes) {
    for (const session of schoolClass.liveSessions) {
      if (!sessionIsOpen(session, now)) continue
      const startsAt = Date.parse(session.startsAt)
      const rank = Number.isFinite(startsAt) ? startsAt : 0
      if (!best || rank > best.startsAt) best = { id: schoolClass.id, startsAt: rank }
    }
  }
  return best?.id ?? classes[0].id
}

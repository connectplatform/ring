import { pickSchoolClassId, sessionIsOpen } from '@/features/school/pick-school-class'

const now = Date.parse('2026-12-16T18:00:00.000Z')

describe('pickSchoolClassId', () => {
  it('keeps the first class when nothing is open', () => {
    const id = pickSchoolClassId(
      [
        { id: 'first', liveSessions: [{ startsAt: '2026-12-01T18:00:00.000Z', durationMinutes: 30, status: 'ended' }] },
        { id: 'second', liveSessions: [] },
      ],
      now,
    )
    expect(id).toBe('first')
  })

  it('picks the class whose open session started latest', () => {
    const id = pickSchoolClassId(
      [
        { id: 'morning', liveSessions: [{ startsAt: '2026-12-16T09:00:00.000Z', durationMinutes: 60, status: 'live' }] },
        { id: 'evening', liveSessions: [{ startsAt: '2026-12-16T17:30:00.000Z', durationMinutes: 60, status: 'scheduled' }] },
      ],
      now,
    )
    expect(id).toBe('evening')
  })

  it('treats a scheduled window that covers now as open', () => {
    expect(sessionIsOpen({ startsAt: '2026-12-16T17:30:00.000Z', durationMinutes: 60, status: 'scheduled' }, now)).toBe(true)
    expect(sessionIsOpen({ startsAt: '2026-12-16T17:30:00.000Z', durationMinutes: 60, status: 'ended' }, now)).toBe(false)
  })
})

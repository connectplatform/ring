import 'server-only'

import type { DatabaseFilter } from '@/lib/database/interfaces/IDatabaseService'
import { notDeletedEntityFilter } from '@/features/entities/lib/entity-lifecycle'
import { countEntitiesIncludingDeleted, queryEntitiesIncludingDeleted } from '@/features/entities/services/entity-repository'
import { getEntityVisitStats } from '@/features/analytics/lib/entity-page-analytics'
import { requireEntityAdmin } from '@/features/admin/entities/services/admin-entity-access'

export type AdminEntityAnalyticsRange = '7d' | '30d'

export interface AdminEntityAnalytics {
  range: AdminEntityAnalyticsRange
  totalActive: number
  createdInRange: number
  byType: Array<{ type: string; count: number }>
  byVerificationStatus: Array<{ status: string; count: number }>
  byModerationStatus: Array<{ status: string; count: number }>
  /** Entities created per day inside the range (oldest first, gaps filled with 0). */
  createdPerDay: Array<{ date: string; count: number }>
  topByMembers: Array<{ id: string; name: string; memberCount: number; opportunityCount: number }>
  topByVisits: Array<{ id: string; name: string; visits30d: number; visits7d: number }>
  /** Effective in-memory aggregation scan cap used for this response. */
  scanCap: number
}

/** Cap for the in-memory aggregation scan; entities beyond it are not counted in breakdowns. */
export const DEFAULT_ADMIN_ENTITY_AGGREGATE_SCAN_CAP = 5000
export const ADMIN_ENTITY_AGGREGATE_SCAN_CAP = DEFAULT_ADMIN_ENTITY_AGGREGATE_SCAN_CAP

/** Resolve scan cap from ADMIN_ENTITY_AGGREGATE_SCAN_CAP env var (default 5000, clamped 100..100000). */
export function getAdminEntityAggregateScanCap(): number {
  const raw = process.env.ADMIN_ENTITY_AGGREGATE_SCAN_CAP
  if (!raw) return DEFAULT_ADMIN_ENTITY_AGGREGATE_SCAN_CAP
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed) || parsed < 100) return DEFAULT_ADMIN_ENTITY_AGGREGATE_SCAN_CAP
  return Math.min(parsed, 100_000)
}
const TOP_LIMIT = 10
const VISIT_TOP_LIMIT = 5

type EntityRow = Record<string, unknown> & { id: string }

function tally(rows: EntityRow[], field: string): Array<{ key: string; count: number }> {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const key = String(row[field] ?? 'none')
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count)
}

function dayKey(ms: number): string {
  return new Date(ms).toISOString().split('T')[0] ?? ''
}

/**
 * Directory-wide entity analytics. Breakdowns are aggregated in memory from one
 * bounded scan; visit stats are fetched only for the most-visited candidates.
 */
export async function getAdminEntityAnalytics(range: AdminEntityAnalyticsRange = '30d'): Promise<AdminEntityAnalytics> {
  await requireEntityAdmin()

  const rangeDays = range === '7d' ? 7 : 30
  const rangeStartMs = Date.now() - rangeDays * 24 * 60 * 60 * 1000

  const scanCap = getAdminEntityAggregateScanCap()
  const filters: DatabaseFilter[] = [notDeletedEntityFilter()]
  const [scan, totalActive, createdInRange] = await Promise.all([
    queryEntitiesIncludingDeleted({
      filters,
      orderBy: [{ field: 'dateAdded', direction: 'desc' }],
      pagination: { limit: scanCap },
    }),
    countEntitiesIncludingDeleted(filters),
    countEntitiesIncludingDeleted([
      ...filters,
      { field: 'dateAdded', operator: '>=', value: new Date(rangeStartMs).toISOString() },
    ]),
  ])

  const rows: EntityRow[] = scan.success && scan.data ? scan.data : []

  // createdPerDay — fill every day in the range so the chart has no holes.
  const perDay = new Map<string, number>()
  const end = new Date()
  end.setHours(23, 59, 59, 999)
  for (let i = rangeDays - 1; i >= 0; i -= 1) {
    perDay.set(dayKey(end.getTime() - i * 24 * 60 * 60 * 1000), 0)
  }
  for (const row of rows) {
    const ms = new Date(String(row.dateAdded ?? '')).getTime()
    if (!Number.isFinite(ms) || ms < rangeStartMs) continue
    const key = dayKey(ms)
    if (perDay.has(key)) perDay.set(key, (perDay.get(key) ?? 0) + 1)
  }

  const memberCount = (row: EntityRow) => (Array.isArray(row.members) ? row.members.length : 0)
  const opportunityCount = (row: EntityRow) => (Array.isArray(row.opportunities) ? row.opportunities.length : 0)

  const topByMembers = [...rows]
    .sort((a, b) => memberCount(b) - memberCount(a) || opportunityCount(b) - opportunityCount(a))
    .slice(0, TOP_LIMIT)
    .map((row) => ({
      id: row.id,
      name: String(row.name ?? ''),
      memberCount: memberCount(row),
      opportunityCount: opportunityCount(row),
    }))

  // Visit stats cost one query per entity, so only the largest teams are measured.
  const visitCandidates = topByMembers.slice(0, VISIT_TOP_LIMIT)
  const topByVisits = (
    await Promise.all(
      visitCandidates.map(async (row) => {
        const stats = await getEntityVisitStats(row.id)
        return { id: row.id, name: String(row.name ?? ''), visits30d: stats.visits30d, visits7d: stats.visits7d }
      }),
    )
  ).sort((a, b) => b.visits30d - a.visits30d)

  return {
    range,
    totalActive: totalActive.success ? totalActive.data ?? 0 : rows.length,
    createdInRange: createdInRange.success ? createdInRange.data ?? 0 : 0,
    byType: tally(rows, 'type').map((entry) => ({ type: entry.key, count: entry.count })),
    byVerificationStatus: tally(rows, 'verificationStatus').map((entry) => ({ status: entry.key, count: entry.count })),
    byModerationStatus: tally(rows, 'moderationStatus').map((entry) => ({ status: entry.key, count: entry.count })),
    createdPerDay: [...perDay.entries()].map(([date, count]) => ({ date, count })),
    topByMembers,
    topByVisits,
    scanCap,
  }
}

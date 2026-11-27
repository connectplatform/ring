/**
 * Civic petition signing (advisory signatures on `civic_petition` opportunities).
 *
 * Concurrency: the signature is recorded with ONE atomic UPDATE. Postgres locks
 * the row, and a concurrent signer re-evaluates the WHERE clause on the newest
 * row version (READ COMMITTED), so no signature is lost and nobody signs twice.
 * The previous route read metadata, appended in JS and wrote it back, which
 * dropped signatures when two people signed at once.
 */
import type { Pool } from 'pg'

export const PETITION_TYPE = 'civic_petition'
export const DEFAULT_SIGNATURE_TARGET = 250

type Doc = Record<string, unknown>

function asRecord(value: unknown): Doc | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Doc) : null
}

/** Opportunity body (unwraps the legacy nested `data` shape). */
export function opportunityBody(raw: Doc): Doc {
  return asRecord(raw.data) ?? raw
}

export function opportunityMetadata(raw: Doc): Doc {
  return asRecord(opportunityBody(raw).metadata) ?? asRecord(raw.metadata) ?? {}
}

/** Same rule the petition UI used: type or metadata.civicKind is `civic_petition`. */
export function isPetitionOpportunity(raw: Doc): boolean {
  const body = opportunityBody(raw)
  return body.type === PETITION_TYPE || opportunityMetadata(raw).civicKind === PETITION_TYPE
}

/** Only live petitions accept signatures. */
export function isPetitionOpenForSigning(raw: Doc): boolean {
  return opportunityBody(raw).status === 'active'
}

export function readSignatureState(metadata: Doc): {
  signedUserIds: string[]
  signatureCount: number
  signatureTarget: number
} {
  const signedUserIds = Array.isArray(metadata.signedUserIds)
    ? metadata.signedUserIds.map(String).filter(Boolean)
    : []
  const parsedTarget = Number(metadata.signatureTarget)
  const signatureTarget =
    Number.isFinite(parsedTarget) && parsedTarget > 0 ? parsedTarget : DEFAULT_SIGNATURE_TARGET
  const parsedCount = Number(metadata.signatureCount)
  const count =
    Number.isFinite(parsedCount) && parsedCount >= 0 ? parsedCount : Math.max(1, signedUserIds.length)
  return { signedUserIds, signatureCount: Math.max(count, signedUserIds.length), signatureTarget }
}

/**
 * Atomic append. The WHERE clause re-checks petition type, `active` status and
 * "not yet signed" under the row lock, so a status change or a duplicate click
 * racing this call cannot slip through. Returns null when nothing was updated.
 */
// Every value is computed from o.data (the locked, newest row version), never
// from a CTE/subquery snapshot: under concurrency Postgres re-evaluates the
// target row after the lock wait, but a CTE would still hold the stale copy.
const SIGNED = `(CASE WHEN jsonb_typeof(o.data->'metadata'->'signedUserIds') = 'array'
      THEN o.data->'metadata'->'signedUserIds' ELSE '[]'::jsonb END)`
const META = `COALESCE(o.data->'metadata', '{}'::jsonb)`

export const SIGN_PETITION_SQL = `
UPDATE opportunities o
   SET data = jsonb_set(
         jsonb_set(
           o.data,
           '{metadata}',
           ${META} || jsonb_build_object(
             'signedUserIds', ${SIGNED} || to_jsonb($2::text),
             'signatureCount', GREATEST(
               COALESCE(
                 CASE WHEN o.data->'metadata'->>'signatureCount' ~ '^[0-9]+$'
                      THEN (o.data->'metadata'->>'signatureCount')::bigint END,
                 GREATEST(1, jsonb_array_length(${SIGNED}))
               ) + 1,
               jsonb_array_length(${SIGNED}) + 1
             ),
             'signatureTarget', COALESCE(
               CASE WHEN o.data->'metadata'->>'signatureTarget' ~ '^[0-9]+([.][0-9]+)?$'
                         AND (o.data->'metadata'->>'signatureTarget')::numeric > 0
                    THEN o.data->'metadata'->'signatureTarget' END,
               to_jsonb($3::int)
             )
           ),
           true
         ),
         '{updatedAt}',
         to_jsonb($4::text),
         true
       ),
       updated_at = NOW()
 WHERE o.id = $1
   AND o.data->>'status' = 'active'
   AND (o.data->>'type' = '${PETITION_TYPE}' OR o.data->'metadata'->>'civicKind' = '${PETITION_TYPE}')
   AND NOT (${SIGNED} ? $2::text)
RETURNING o.data->'metadata' AS metadata
`

export async function appendPetitionSignature(
  pool: Pick<Pool, 'query'>,
  opportunityId: string,
  userId: string,
  nowIso: string = new Date().toISOString(),
): Promise<Doc | null> {
  const result = await pool.query(SIGN_PETITION_SQL, [
    opportunityId,
    userId,
    DEFAULT_SIGNATURE_TARGET,
    nowIso,
  ])
  const row = result.rows?.[0] as { metadata?: unknown } | undefined
  return row ? asRecord(row.metadata) ?? {} : null
}

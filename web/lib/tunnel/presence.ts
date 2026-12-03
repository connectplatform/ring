/**
 * Tunnel presence fan-out.
 *
 * Presence source of truth: the unified hub's live socket registry
 * (isUserConnected) — no client heartbeat-merge games. Conversation
 * enrichment (enrichParticipants) reads it at fetch time; this module adds
 * LIVE fan-out: on socket connect/disconnect, publish presence:update to
 * every conversation channel the user participates in, so open threads and
 * rosters flip the online dot within a second.
 *
 * Node-only by construction (imports `db` + publisher) and imported ONLY from
 * server contexts: `app/api/tunnel/sse/route.ts` and the custom WS server
 * (`lib/tunnel/native-ws/attach.ts`, loaded by `server.ts` via `node --import
 * tsx`). Do NOT add `import 'server-only'` here: the `server-only` package
 * resolves to its throwing stub outside the RSC `react-server` condition, so
 * the guard crashes the custom server process (dev and k8s prod both run
 * `tsx server.ts`) on the first WS auth / SSE publish. Client bundling is
 * already prevented by the `@/lib/database` import chain.
 */

import { db } from '@/lib/database'
import { publishToChannel } from '@/lib/tunnel/publisher'

export type PresenceUpdate = {
  userId: string
  online: boolean
  lastSeenAt?: number | null
}

/** Conversation IDs where the user is a participant (presence fan-out targets). */
async function conversationIdsForUser(userId: string): Promise<string[]> {
  try {
    const result = await db().queryDocs<{ id: string }>({
      collection: 'conversations',
      filters: [
        { field: 'participants', operator: 'jsonb-contains', value: [{ userId }] },
      ],
    })
    if (!result.success || !result.data) return []
    return result.data.map((c) => c.id)
  } catch {
    return []
  }
}

/**
 * Fire-and-forget presence fan-out. Called from the WSS attach lifecycle and
 * the SSE route register/dispose paths. Never throws.
 */
export async function publishPresenceForUser(
  userId: string,
  online: boolean,
): Promise<void> {
  try {
    if (!userId) return
    let lastSeenAt: number | null = null
    try {
      const { getTunnelHub } = await import('@/lib/tunnel/hub')
      lastSeenAt = getTunnelHub().getUserLastSeen(userId)
    } catch {
      /* non-fatal */
    }
    const ids = await conversationIdsForUser(userId)
    if (ids.length === 0) return
    await Promise.allSettled(
      ids.map((id) =>
        publishToChannel(`conversation:${id}`, 'presence:update', {
          userId,
          online,
          lastSeenAt,
        } satisfies PresenceUpdate),
      ),
    )
  } catch {
    /* non-fatal — enrichment re-reads presence on next fetch */
  }
}

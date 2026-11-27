/**
 * Community stub SSOT — no-op handler so webhook-dispatcher imports resolve on community builds.
 * Real project-order processing lives on Empire ring-ringdom-org
 * (ringdom-clones/ring-ringdom-org/web/lib/payments/conductor/handlers/project-order.ts).
 */
import 'server-only'

export async function handleProjectOrderWayForPayWebhook(
  _payload: Record<string, unknown>,
): Promise<boolean> {
  return false
}

export async function handleProjectOrderStripeWebhook(
  _event: { data?: { object?: unknown } },
): Promise<boolean> {
  return false
}

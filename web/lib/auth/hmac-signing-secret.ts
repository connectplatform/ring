/**
 * Shared HMAC signing secret for small server-side tokens (curtain offer
 * attribution, Telegram link intent, ...).
 *
 * Fail closed: in production there is NO hardcoded fallback. When neither
 * AUTH_SECRET nor NEXTAUTH_SECRET is set (or only the Docker build placeholder
 * reached runtime) this returns null and callers must refuse to sign or verify.
 * Outside production a per-purpose dev key keeps local setups working.
 *
 * Secrets are read through dynamic keys so `next build` cannot inline the
 * Docker build placeholder (see lib/auth/edge-jwt.ts).
 */

export const DOCKER_BUILD_PLACEHOLDER_SECRET = 'ring-docker-build-placeholder-not-for-runtime'

const MIN_SECRET_LENGTH = 16

const warned = new Set<string>()

function runtimeEnv(name: string): string | undefined {
  const value = process.env[name]
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function isProductionRuntime(): boolean {
  return runtimeEnv('NODE_ENV') === 'production'
}

function warnOnce(purpose: string, message: string): void {
  const key = `${purpose}:${message}`
  if (warned.has(key)) return
  warned.add(key)
  console.error(`[hmac-signing-secret] ${purpose}: ${message}`)
}

/**
 * Resolve the signing secret for `purpose`, or null when signing must be refused.
 */
export function resolveHmacSigningSecret(purpose: string): string | null {
  const candidates = [runtimeEnv('AUTH_SECRET'), runtimeEnv('NEXTAUTH_SECRET')]
  for (const secret of candidates) {
    if (!secret) continue
    if (secret === DOCKER_BUILD_PLACEHOLDER_SECRET) continue
    if (secret.length < MIN_SECRET_LENGTH && isProductionRuntime()) continue
    return secret
  }
  if (isProductionRuntime()) {
    warnOnce(
      purpose,
      'AUTH_SECRET / NEXTAUTH_SECRET missing, too short or the build placeholder; refusing to sign or verify tokens'
    )
    return null
  }
  return `ring-${purpose}-dev-only`
}

/** Test hook: reset the one-time warning cache. */
export function __resetHmacSigningSecretWarnings(): void {
  warned.clear()
}

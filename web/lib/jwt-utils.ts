import { jwtVerify, SignJWT } from 'jose';
import { resolveHmacSigningSecret } from '@/lib/auth/hmac-signing-secret';

/**
 * JWT secret for token signing and verification.
 * No hardcoded fallback in production: returns null (fail closed) when
 * AUTH_SECRET / NEXTAUTH_SECRET is missing.
 */
function jwtSecret(): Uint8Array | null {
  const secret = resolveHmacSigningSecret('jwt-utils');
  return secret ? new TextEncoder().encode(secret) : null;
}

/**
 * Verify and decode a JWT token
 * 
 * @param token - The JWT token string to verify
 * @returns The decoded payload if valid, null if invalid or expired
 * 
 * @example
 * ```typescript
 * const payload = await verifyToken('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...');
 * if (payload) {
 *   console.log('User ID:', payload.sub);
 * }
 * ```
 */
export async function verifyToken(token: string) {
  const secret = jwtSecret();
  if (!secret) return null;
  try {
    const { payload } = await jwtVerify(token, secret);
    return payload;
  } catch (error) {
    return null;
  }
}

/**
 * Create a new JWT token with the provided payload
 * 
 * @param payload - The data to encode in the JWT token
 * @returns A signed JWT token string with 1-hour expiration
 * 
 * @example
 * ```typescript
 * const token = await createToken({
 *   sub: 'user123',
 *   email: 'user@example.com',
 *   role: 'admin'
 * });
 * ```
 */
export async function createToken(payload: any) {
  const secret = jwtSecret();
  if (!secret) throw new Error('createToken: AUTH_SECRET is not configured');
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(secret);
  return token;
}


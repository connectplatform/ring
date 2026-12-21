import { NextResponse } from 'next/server'
import { readFirebaseWebConfig } from '@/lib/firebase-public-env'

/**
 * Per-clone Firebase web config for /firebase-messaging-sw.js (a service worker cannot read
 * process.env). The SW calls importScripts('/api/firebase-messaging-config'); this route answers with
 * `self.RING_FIREBASE_CONFIG = {...}` built from the clone's NEXT_PUBLIC_FIREBASE_* values.
 *
 * - Literal `process.env.NEXT_PUBLIC_*` reads on purpose: Next inlines them at build time
 *   (Docker build-args), so this works in the standalone runtime image without runtime env.
 * - Missing or placeholder config answers `self.RING_FIREBASE_CONFIG = null;` and the SW no-ops.
 * - /api/* is excluded from proxy.ts, so no locale redirect or auth gate touches this route.
 * - These values are the same public web config already shipped in the client bundle.
 * Cache-Control: no-store keeps the response fresh. Do not export `dynamic`:
 * Next 16 cacheComponents rejects that segment config.
 */

export function GET() {
  const config = readFirebaseWebConfig({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
  })

  const body = 'self.RING_FIREBASE_CONFIG = ' + JSON.stringify(config) + ';\n'

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
    },
  })
}

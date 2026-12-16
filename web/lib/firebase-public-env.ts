/**
 * Public Firebase / FCM env helpers — no Firebase SDK imports.
 * Safe in Route Handlers, tests, and `'use client'` hooks.
 */

const PLACEHOLDER_VALUE = /^(your_|demo-|changeme|replace_me|xxx|todo)/i

export function isFirebasePlaceholderValue(value: string | undefined): boolean {
  if (!value?.trim()) return true
  const trimmed = value.trim()
  if (PLACEHOLDER_VALUE.test(trimmed)) return true
  if (trimmed.toLowerCase() === 'demo-api-key') return true
  return false
}

/** Web Push certificate from Firebase Console (public). Trimmed; null if missing/placeholder. */
export function getFcmVapidKey(): string | null {
  const key = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim()
  if (!key || isFirebasePlaceholderValue(key)) return null
  return key
}

export function validateFcmVapidKey(): boolean {
  return getFcmVapidKey() !== null
}

export interface FirebaseWebConfig {
  apiKey: string
  authDomain?: string
  projectId: string
  storageBucket?: string
  messagingSenderId: string
  appId: string
  measurementId?: string
}

/**
 * Per-clone Firebase web config for the FCM service worker. Pass literal
 * `process.env.NEXT_PUBLIC_FIREBASE_*` reads (so Next can inline them). Returns null unless the
 * fields Firebase Messaging needs (apiKey, projectId, appId, messagingSenderId) are real values.
 * No fallback project: a clone without its own config must not borrow another project's.
 */
export function readFirebaseWebConfig(source: {
  apiKey?: string
  authDomain?: string
  projectId?: string
  storageBucket?: string
  messagingSenderId?: string
  appId?: string
  measurementId?: string
}): FirebaseWebConfig | null {
  const clean = (value: string | undefined): string | undefined => {
    const trimmed = value?.trim()
    return trimmed && !isFirebasePlaceholderValue(trimmed) ? trimmed : undefined
  }
  const apiKey = clean(source.apiKey)
  const projectId = clean(source.projectId)
  const appId = clean(source.appId)
  const messagingSenderId = clean(source.messagingSenderId)
  if (!apiKey || !projectId || !appId || !messagingSenderId) return null
  const authDomain = clean(source.authDomain)
  const storageBucket = clean(source.storageBucket)
  const measurementId = clean(source.measurementId)
  return {
    apiKey,
    projectId,
    appId,
    messagingSenderId,
    ...(authDomain ? { authDomain } : {}),
    ...(storageBucket ? { storageBucket } : {}),
    ...(measurementId ? { measurementId } : {}),
  }
}

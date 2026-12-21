/**
 * Public Firebase / FCM env helpers — no Firebase SDK imports.
 * Safe in Route Handlers, tests, and `'use client'` hooks.
 */

import concrete from '@/ring-config.json'

const PLACEHOLDER_VALUE = /^(your_|demo-|changeme|replace_me|xxx|todo)/i

type FirebaseIntegrationFlags = {
  enabled?: boolean
  fcmEnabled?: boolean
  firestoreEnabled?: boolean
}

function firebaseFlags(): FirebaseIntegrationFlags {
  const integrations = (concrete as { integrations?: { firebase?: FirebaseIntegrationFlags } })
    .integrations
  return integrations?.firebase ?? {}
}

/** Cloud Messaging — independent of Auth/Firestore. */
export function isFcmFeatureEnabled(): boolean {
  return firebaseFlags().fcmEnabled === true
}

/** Firebase Auth / general client app. Off for FCM-only clones. */
export function isFirebaseAuthEnabled(): boolean {
  return firebaseFlags().enabled === true
}

/** Client Firestore. Off for FCM-only clones. */
export function isFirebaseFirestoreEnabled(): boolean {
  return firebaseFlags().firestoreEnabled === true
}

const clientCredentials = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
}

/**
 * True when all required Firebase client fields are present and not template placeholders.
 */
export function validateFirebaseConfig(): boolean {
  const requiredFields = [
    'apiKey',
    'authDomain',
    'projectId',
    'appId',
    'messagingSenderId',
  ] as const

  for (const field of requiredFields) {
    const value = clientCredentials[field]
    if (isFirebasePlaceholderValue(value)) {
      if (typeof window !== 'undefined' && process.env.NODE_ENV === 'development') {
        console.warn(
          `Firebase configuration missing or placeholder for "${field}". Set NEXT_PUBLIC_FIREBASE_* vars in .env.local to enable FCM push.`,
        )
      }
      return false
    }
  }

  return true
}

/** Client FCM is usable when the clone enables FCM, app config, and Console Web Push certificate are present. */
export function isFcmConfigured(): boolean {
  return isFcmFeatureEnabled() && validateFirebaseConfig() && validateFcmVapidKey()
}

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

/**
 * Member mail credential encryption (AES-256-GCM via lib/crypto.ts).
 * Key: EMAIL_CRM_SECRET_KEY (min 32 chars). Never reuse WALLET_ENCRYPTION_KEY.
 */

import { decryptData, encryptData } from '@/lib/crypto'

export class CrmSecretKeyMissingError extends Error {
  constructor() {
    super('EMAIL_CRM_SECRET_KEY is not configured')
    this.name = 'CrmSecretKeyMissingError'
  }
}

export function getCrmSecretKey(): string {
  const key = process.env.EMAIL_CRM_SECRET_KEY?.trim() || ''
  if (key.length < 32) throw new CrmSecretKeyMissingError()
  return key
}

export function isCrmSecretKeyConfigured(): boolean {
  try {
    getCrmSecretKey()
    return true
  } catch {
    return false
  }
}

export function encryptCrmSecret(plain: string): string {
  return encryptData(plain, getCrmSecretKey())
}

export function decryptCrmSecret(cipher: string | null | undefined): string {
  if (!cipher) return ''
  return decryptData(cipher, getCrmSecretKey())
}

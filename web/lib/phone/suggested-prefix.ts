/**
 * Suggested E.164 country calling code for empty phone inputs.
 * Uses the clone contact phone when it yields a calling code; otherwise +380
 * (same UA default as normalizeToE164).
 */
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import ringConfig from '@/ring-config.json'

function callingCodeFromContact(raw: string): string | null {
  try {
    const parsed = parsePhoneNumberFromString(raw)
    if (parsed?.countryCallingCode) return `+${parsed.countryCallingCode}`
  } catch {
    // Fall through to digit heuristics when metadata is unavailable.
  }

  const digits = raw.replace(/[^\d+]/g, '')
  const national = digits.startsWith('+') ? digits.slice(1) : digits.replace(/\D/g, '')
  if (!national) return null
  if (national === '38' || national.startsWith('380')) return '+380'
  if (national === '1' || national.startsWith('1')) return '+1'
  const match = national.match(/^[1-9]\d{0,2}/)
  return match ? `+${match[0]}` : null
}

export function suggestedPhonePrefix(contactPhone?: string | null): string {
  const raw = String(
    contactPhone ?? (ringConfig as { contact?: { phone?: string } }).contact?.phone ?? '',
  ).trim()
  return (raw && callingCodeFromContact(raw)) || '+380'
}

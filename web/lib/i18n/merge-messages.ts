export type JsonRecord = Record<string, unknown>

/** Deep-merge next-intl message trees. Later scopes win on leaf keys. */
export function mergeMessageRecords(target: JsonRecord, source: JsonRecord): JsonRecord {
  const out: JsonRecord = { ...target }
  for (const [key, value] of Object.entries(source)) {
    const existing = out[key]
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      existing &&
      typeof existing === 'object' &&
      !Array.isArray(existing)
    ) {
      out[key] = mergeMessageRecords(existing as JsonRecord, value as JsonRecord)
    } else {
      out[key] = value
    }
  }
  return out
}

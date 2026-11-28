/**
 * Pure helpers for bot message copy (client and server safe, no I/O).
 * Shared by the public bot commands and the order status notifier.
 */
export type BotCopyMessages = Record<string, unknown>

export function escapeTelegramHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Dotted lookup in a loaded namespace. Null when missing or not a string. */
export function lookupBotCopy(messages: BotCopyMessages, path: string): string | null {
  let node: unknown = messages
  for (const part of path.split('.')) {
    if (!node || typeof node !== 'object') return null
    node = (node as BotCopyMessages)[part]
  }
  return typeof node === 'string' ? node : null
}

/** `{name}` interpolation for bot copy (values are HTML-escaped by the caller). */
export function fillTemplate(template: string, vars: Record<string, string> = {}): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => (key in vars ? vars[key] : all))
}

/** Telegram requires HTTPS for web_app buttons; returns undefined (no keyboard) otherwise. */
export function webAppKeyboard(text: string, url: string | null | undefined): unknown | undefined {
  if (!url || !/^https:\/\//i.test(url)) return undefined
  return { inline_keyboard: [[{ text, web_app: { url } }]] }
}

/**
 * Ring Platform locale configuration — routing, preferences, SEO, client scripts.
 *
 * Deploy overrides:
 * - `NEXT_PUBLIC_SUPPORTED_LOCALES` — comma-separated (default: `en,uk,ru,es,de`)
 * - `NEXT_PUBLIC_DEFAULT_LOCALE` — must appear in supported list (default: `en`)
 */

export const FALLBACK_SUPPORTED_LOCALES = ['en', 'uk', 'ru', 'es', 'de'] as const
export const FALLBACK_DEFAULT_LOCALE = 'en' as const

export type Locale = (typeof FALLBACK_SUPPORTED_LOCALES)[number]

export type LegacyBrowserGateCopy = {
  title: string
  description: string
  minimumRequirements: string
  chrome: string
  safari: string
  firefox: string
  downloadChrome: string
  downloadFirefox: string
  dismiss: string
}

const SITE_NAME = process.env.NEXT_PUBLIC_LEGACY_BROWSER_SITE_NAME?.trim() || 'Ring Platform'

function parseLocaleList(raw: string | undefined): string[] {
  if (!raw?.trim()) {
    return [...FALLBACK_SUPPORTED_LOCALES]
  }
  const parsed = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  return parsed.length > 0 ? parsed : [...FALLBACK_SUPPORTED_LOCALES]
}

const envDefault = process.env.NEXT_PUBLIC_DEFAULT_LOCALE?.trim().toLowerCase()
const parsedList = parseLocaleList(process.env.NEXT_PUBLIC_SUPPORTED_LOCALES)

export const DEFAULT_LOCALE: Locale = (
  envDefault && parsedList.includes(envDefault)
    ? envDefault
    : parsedList.includes(FALLBACK_DEFAULT_LOCALE)
      ? FALLBACK_DEFAULT_LOCALE
      : (parsedList[0] as Locale)
) as Locale

export const SUPPORTED_LOCALES: readonly Locale[] = (
  parsedList.includes(DEFAULT_LOCALE)
    ? (parsedList as Locale[])
    : ([DEFAULT_LOCALE, ...parsedList] as Locale[])
) as readonly Locale[]

export const supportedLocales = SUPPORTED_LOCALES
export const defaultLocale = DEFAULT_LOCALE

export function isValidLocale(input: string): input is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(input)
}

export function resolveLocale(input: string | undefined | null): Locale {
  if (input && isValidLocale(input)) return input
  return DEFAULT_LOCALE
}

/**
 * Map Telegram `user.language_code` (ISO 639-1, optional region) onto a Ring locale.
 * `ua` is a common alias for Ukrainian; unknown codes return null (caller keeps URL locale).
 */
export function localeFromTelegramLanguageCode(
  code: string | undefined | null,
): Locale | null {
  if (!code) return null
  const primary = code.trim().toLowerCase().replace(/_/g, '-').split('-')[0] || ''
  const aliases: Record<string, string> = {
    ua: 'uk',
    ukr: 'uk',
    rus: 'ru',
    eng: 'en',
    spa: 'es',
    ger: 'de',
    deu: 'de',
  }
  const mapped = aliases[primary] || primary
  return isValidLocale(mapped) ? mapped : null
}

/**
 * Complete a partial locale map to Record<Locale, T>, filling gaps from `en`.
 * Use for widget/demo copy when new locales (es/de) land before full translations.
 */
export function completeLocaleRecord<T>(
  partial: Partial<Record<Locale, T>> & Pick<Record<Locale, T>, 'en'>,
): Record<Locale, T> {
  const out = {} as Record<Locale, T>
  for (const loc of FALLBACK_SUPPORTED_LOCALES) {
    out[loc] = (partial[loc] ?? partial.en) as T
  }
  return out
}

export const LOCALE_DISPLAY_LABELS: Readonly<Record<string, string>> = {
  en: 'EN',
  uk: 'UA',
  ru: 'RU',
  es: 'ES',
  de: 'DE',
}

export const LOCALE_NATIVE_TITLES: Readonly<Record<string, string>> = {
  en: 'English',
  uk: 'Українська',
  ru: 'Русский',
  es: 'Español',
  de: 'Deutsch',
}

export const INTL_DATE_LOCALE: Readonly<Record<string, string>> = {
  en: 'en-US',
  uk: 'uk-UA',
  ru: 'ru-RU',
  es: 'es-ES',
  de: 'de-DE',
}

export const OPEN_GRAPH_LOCALE: Readonly<Record<string, string>> = {
  en: 'en_US',
  uk: 'uk_UA',
  ru: 'ru_RU',
  es: 'es_ES',
  de: 'de_DE',
}

export const LOCALE_PAYMENT_DISPLAY: Readonly<Record<string, string>> = {
  en: 'EN',
  uk: 'UA',
  ru: 'RU',
  es: 'ES',
  de: 'DE',
}

export const LEGACY_BROWSER_GATE: Readonly<Record<string, LegacyBrowserGateCopy>> = {
  en: {
    title: 'Browser upgrade recommended',
    description: `Upgrade for the full ${SITE_NAME} experience.`,
    minimumRequirements: 'Full interactive support:',
    chrome: 'Chrome/Edge 111+ (March 2023)',
    safari: 'Safari 16.4+ (March 2023)',
    firefox: 'Firefox 111+ (March 2023)',
    downloadChrome: 'Download Chrome',
    downloadFirefox: 'Download Firefox',
    dismiss: 'Dismiss',
  },
  uk: {
    title: 'Рекомендуємо оновити браузер',
    description: `Оновіть браузер для повної роботи ${SITE_NAME}.`,
    minimumRequirements: 'Повна інтерактивна підтримка:',
    chrome: 'Chrome/Edge 111+ (березень 2023)',
    safari: 'Safari 16.4+ (березень 2023)',
    firefox: 'Firefox 111+ (березень 2023)',
    downloadChrome: 'Завантажити Chrome',
    downloadFirefox: 'Завантажити Firefox',
    dismiss: 'Закрити',
  },
  ru: {
    title: 'Рекомендуем обновить браузер',
    description: `Обновите браузер для полной работы ${SITE_NAME}.`,
    minimumRequirements: 'Полная интерактивная поддержка:',
    chrome: 'Chrome/Edge 111+ (март 2023)',
    safari: 'Safari 16.4+ (март 2023)',
    firefox: 'Firefox 111+ (март 2023)',
    downloadChrome: 'Скачать Chrome',
    downloadFirefox: 'Скачать Firefox',
    dismiss: 'Закрыть',
  },
  es: {
    title: 'Se recomienda actualizar el navegador',
    description: `Actualiza el navegador para usar ${SITE_NAME} por completo.`,
    minimumRequirements: 'Soporte interactivo completo:',
    chrome: 'Chrome/Edge 111+ (marzo 2023)',
    safari: 'Safari 16.4+ (marzo 2023)',
    firefox: 'Firefox 111+ (marzo 2023)',
    downloadChrome: 'Descargar Chrome',
    downloadFirefox: 'Descargar Firefox',
    dismiss: 'Cerrar',
  },
  de: {
    title: 'Browser-Update empfohlen',
    description: `Aktualisieren Sie den Browser für die volle ${SITE_NAME}-Erfahrung.`,
    minimumRequirements: 'Volle interaktive Unterstützung:',
    chrome: 'Chrome/Edge 111+ (März 2023)',
    safari: 'Safari 16.4+ (März 2023)',
    firefox: 'Firefox 111+ (März 2023)',
    downloadChrome: 'Chrome herunterladen',
    downloadFirefox: 'Firefox herunterladen',
    dismiss: 'Schließen',
  },
}

export function getClientLocaleConfig(): {
  defaultLocale: string
  supportedLocales: readonly string[]
} {
  return {
    defaultLocale: DEFAULT_LOCALE,
    supportedLocales: SUPPORTED_LOCALES,
  }
}

export function localeDisplayLabel(code: string): string {
  return LOCALE_DISPLAY_LABELS[code] ?? code.toUpperCase()
}

export function localeNativeTitle(code: string): string {
  return LOCALE_NATIVE_TITLES[code] ?? code
}

export function intlDateLocale(locale: string): string {
  return INTL_DATE_LOCALE[locale] ?? INTL_DATE_LOCALE[DEFAULT_LOCALE] ?? 'en-US'
}

export function openGraphLocaleTag(locale: string): string {
  return OPEN_GRAPH_LOCALE[locale] ?? OPEN_GRAPH_LOCALE[DEFAULT_LOCALE] ?? 'en_US'
}

export function openGraphAlternateLocaleTags(locale: string): string[] {
  const primary = openGraphLocaleTag(locale)
  return SUPPORTED_LOCALES.map((loc) => openGraphLocaleTag(loc)).filter(
    (tag) => tag !== primary,
  )
}

export function paymentDisplayLocale(locale: string): string {
  return LOCALE_PAYMENT_DISPLAY[locale] ?? LOCALE_PAYMENT_DISPLAY[DEFAULT_LOCALE] ?? 'EN'
}

export function pickLocaleText(
  locale: string,
  texts: Partial<Record<string, string>> & Record<string, string>,
): string
export function pickLocaleText(
  locale: string,
  defaultText: string,
  uk?: string,
  ru?: string,
): string
export function pickLocaleText(
  locale: string,
  defaultTextOrTexts: string | (Partial<Record<string, string>> & Record<string, string>),
  uk?: string,
  ru?: string,
): string {
  if (typeof defaultTextOrTexts === 'object') {
    const texts = defaultTextOrTexts
    if (texts[locale]) return texts[locale]!
    if (texts[DEFAULT_LOCALE]) return texts[DEFAULT_LOCALE]!
    for (const loc of SUPPORTED_LOCALES) {
      if (texts[loc]) return texts[loc]!
    }
    return Object.values(texts)[0] ?? ''
  }

  const texts: Record<string, string> = { [DEFAULT_LOCALE]: defaultTextOrTexts }
  if (uk !== undefined) texts.uk = uk
  if (ru !== undefined) texts.ru = ru
  if (defaultTextOrTexts && DEFAULT_LOCALE !== 'en') texts.en = defaultTextOrTexts
  return pickLocaleText(locale, texts)
}

export function editorContentLocale(locale: string): Locale {
  return resolveLocale(locale)
}

const LOCALE_SELECT_FLAGS: Partial<Record<string, string>> = {
  en: '🇺🇸',
  uk: '🇺🇦',
  ru: '🇷🇺',
  es: '🇪🇸',
  de: '🇩🇪',
}

export function getLocaleSelectOptions(): Array<{ value: Locale; label: string }> {
  return SUPPORTED_LOCALES.map((value) => {
    const flag = localeFlagEmoji(value)
    const title = localeNativeTitle(value)
    return {
      value,
      label: flag ? `${flag} ${title}` : title,
    }
  })
}

export function localeFlagEmoji(code: string): string {
  return LOCALE_SELECT_FLAGS[code] ?? ''
}

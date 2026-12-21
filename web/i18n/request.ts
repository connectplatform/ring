import { getRequestConfig } from 'next-intl/server'
import { loadRequestMessages, readRequestPathname } from '@/lib/i18n/load-request-messages'
import { routing } from './routing-config'

export default getRequestConfig(async ({ requestLocale }) => {
  const locale = (await requestLocale) ?? routing.defaultLocale
  const finalLocale = routing.locales.includes(locale as (typeof routing.locales)[number])
    ? locale
    : routing.defaultLocale

  const { messages } = await loadRequestMessages(finalLocale, await readRequestPathname())

  return {
    locale: finalLocale,
    messages,
  }
})

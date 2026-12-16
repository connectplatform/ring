import { ignoreAcceptLanguageForBarePath } from '@/lib/proxy-intl'
import { toAppHref } from '@/i18n/routing'

describe('ignoreAcceptLanguageForBarePath', () => {
  it('leaves English-default sites on Accept-Language negotiation', () => {
    expect(ignoreAcceptLanguageForBarePath('/contact', 'en')).toBe(false)
    expect(ignoreAcceptLanguageForBarePath('/uk/contact', 'en')).toBe(false)
  })

  it('ignores the browser language only on an unprefixed path when Ukrainian is default', () => {
    expect(ignoreAcceptLanguageForBarePath('/contact', 'uk')).toBe(true)
    expect(ignoreAcceptLanguageForBarePath('/', 'uk')).toBe(true)
    expect(ignoreAcceptLanguageForBarePath('/en/contact', 'uk')).toBe(false)
    expect(ignoreAcceptLanguageForBarePath('/uk/contact', 'uk')).toBe(false)
  })
})

describe('toAppHref opportunity login', () => {
  it('strips one locale prefix and keeps the filtered callback', () => {
    const callback = encodeURIComponent('/en/opportunities?types=urban_improvement,volunteer_initiative')
    expect(toAppHref(`/en/login?callbackUrl=${callback}`)).toBe(`/login?callbackUrl=${callback}`)
  })

  it('leaves an already bare login path unchanged', () => {
    expect(toAppHref('/login?callbackUrl=%2Fopportunities')).toBe('/login?callbackUrl=%2Fopportunities')
  })
})

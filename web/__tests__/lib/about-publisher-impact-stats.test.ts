import { describe, expect, it } from '@jest/globals'
import { getAboutPublisherImpactStats } from '@/lib/about-publisher-impact-stats'

function messages(map: Record<string, string>) {
  const t = ((key: string) => map[key] ?? '') as ((key: string) => string) & {
    has: (key: string) => boolean
  }
  t.has = (key: string) => Object.prototype.hasOwnProperty.call(map, key)
  return t
}

describe('getAboutPublisherImpactStats', () => {
  it('returns no stats when a clone sets no *Value keys', () => {
    const t = messages({
      'sections.impact.stats.deployments': 'Ring Deployments',
      'sections.impact.stats.value': 'Economic Value Created',
      'sections.impact.stats.benefiting': 'People Benefiting',
      'sections.impact.stats.countries': 'Countries Reached',
    })
    expect(getAboutPublisherImpactStats(t)).toEqual([])
  })

  it('skips missing or blank values and keeps only clone-provided figures', () => {
    const t = messages({
      'sections.impact.stats.deploymentsValue': '7',
      'sections.impact.stats.deployments': 'Services you can buy today',
      'sidebar.impact.deployments': 'Sellable Ringdom services',
      'sections.impact.stats.valueValue': '   ',
      'sections.impact.stats.value': 'Public map views',
      'sections.impact.stats.countriesValue': 'Open source',
      'sections.impact.stats.countries': 'Platform core',
    })
    expect(getAboutPublisherImpactStats(t)).toEqual([
      {
        value: '7',
        label: 'Services you can buy today',
        hint: 'Sellable Ringdom services',
      },
      {
        value: 'Open source',
        label: 'Platform core',
        hint: '',
      },
    ])
  })
})
